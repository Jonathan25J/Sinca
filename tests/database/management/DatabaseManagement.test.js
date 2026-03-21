jest.mock('pg');
jest.mock('../../../utils/provisioning/SecretsProvisioning', () => ({}));

const { _mockClient: mockClient } = require('pg');
const db = require('../../../database/management/databaseManagement');

describe('DatabaseManagement', () => {

    beforeEach(() => {
        mockClient.query.mockReset();
        mockClient.release.mockReset();
        // By default, query resolves with empty rows.
        mockClient.query.mockResolvedValue({ rows: [] });
    });

    // -------------------------------------------------------------------------
    // executeQuery
    // -------------------------------------------------------------------------
    describe('executeQuery', () => {
        it('returns rows from the query result', async () => {
            mockClient.query.mockResolvedValueOnce({ rows: [{ id: 1 }] });
            const rows = await db.executeQuery(mockClient, 'SELECT 1', []);
            expect(rows).toEqual([{ id: 1 }]);
        });

        it('calls client.query with the correct SQL and values', async () => {
            mockClient.query.mockResolvedValueOnce({ rows: [] });
            await db.executeQuery(mockClient, 'SELECT $1', ['hello']);
            expect(mockClient.query).toHaveBeenCalledWith('SELECT $1', ['hello']);
        });

        it('rethrows on query error', async () => {
            mockClient.query.mockRejectedValueOnce(new Error('DB error'));
            await expect(db.executeQuery(mockClient, 'BAD SQL', [])).rejects.toThrow('DB error');
        });
    });

    // -------------------------------------------------------------------------
    // query
    // -------------------------------------------------------------------------
    describe('query', () => {
        it('returns rows for the given SQL and values', async () => {
            mockClient.query.mockResolvedValueOnce({ rows: [{ id: 1 }] });
            const rows = await db.query('SELECT $1', [1]);
            expect(rows).toEqual([{ id: 1 }]);
        });

        it('releases the client after the query', async () => {
            await db.query('SELECT 1', []);
            expect(mockClient.release).toHaveBeenCalledTimes(1);
        });

        it('rethrows and releases the client on error', async () => {
            mockClient.query.mockRejectedValueOnce(new Error('DB error'));
            await expect(db.query('BAD SQL', [])).rejects.toThrow('DB error');
            expect(mockClient.release).toHaveBeenCalledTimes(1);
        });
    });

    // -------------------------------------------------------------------------
    // withClient
    // -------------------------------------------------------------------------
    describe('withClient', () => {
        it('passes the client to the callback and releases it', async () => {
            const fn = jest.fn().mockResolvedValue('result');
            const result = await db.withClient(fn);
            expect(fn).toHaveBeenCalledWith(mockClient);
            expect(mockClient.release).toHaveBeenCalledTimes(1);
            expect(result).toBe('result');
        });

        it('releases the client even when the callback throws', async () => {
            const fn = jest.fn().mockRejectedValue(new Error('callback error'));
            await expect(db.withClient(fn)).rejects.toThrow('callback error');
            expect(mockClient.release).toHaveBeenCalledTimes(1);
        });
    });

    // -------------------------------------------------------------------------
    // withTransaction
    // -------------------------------------------------------------------------
    describe('withTransaction', () => {
        it('begins, runs callback, and commits on success', async () => {
            const fn = jest.fn().mockResolvedValue('tx-result');
            const result = await db.withTransaction(fn);
            expect(mockClient.query).toHaveBeenNthCalledWith(1, 'BEGIN');
            expect(fn).toHaveBeenCalledWith(mockClient);
            expect(mockClient.query).toHaveBeenNthCalledWith(2, 'COMMIT');
            expect(mockClient.release).toHaveBeenCalledTimes(1);
            expect(result).toBe('tx-result');
        });

        it('rolls back and rethrows when callback throws', async () => {
            const fn = jest.fn().mockRejectedValue(new Error('tx error'));
            await expect(db.withTransaction(fn)).rejects.toThrow('tx error');
            const queries = mockClient.query.mock.calls.map(c => c[0]);
            expect(queries).toContain('BEGIN');
            expect(queries).toContain('ROLLBACK');
            expect(queries).not.toContain('COMMIT');
            expect(mockClient.release).toHaveBeenCalledTimes(1);
        });

        it('releases the client even when ROLLBACK itself throws', async () => {
            mockClient.query
                .mockResolvedValueOnce({ rows: [] })             // BEGIN succeeds
                .mockRejectedValueOnce(new Error('ROLLBACK failed')); // ROLLBACK throws
            const fn = jest.fn().mockRejectedValue(new Error('tx error'));
            await expect(db.withTransaction(fn)).rejects.toThrow();
            expect(mockClient.release).toHaveBeenCalledTimes(1);
        });
    });
});
