jest.mock('pg', () => {
    const mockClient = {
        query:   jest.fn(),
        release: jest.fn(),
    };
    const MockPool = jest.fn().mockImplementation(() => ({
        connect: jest.fn().mockResolvedValue(mockClient),
        _mockClient: mockClient,
    }));
    return { Pool: MockPool };
});

jest.mock('../../../../utils/provisioning/SecretsProvisioning', () => ({}));

const db = require('../../../../database/management/databaseManagement');
const keymappingService = require('../../../../database/management/services/keymappingService');

const mockClient = db.pool._mockClient;

function queueQueryResults(...results) {
    mockClient.query.mockReset();
    mockClient.release.mockReset();
    let idx = 0;
    mockClient.query.mockImplementation(() => {
        if (idx < results.length) {
            const r = results[idx++];
            if (r instanceof Error) return Promise.reject(r);
            return Promise.resolve({ rows: r });
        }
        return Promise.resolve({ rows: [] });
    });
}

describe('KeymappingService', () => {

    // -------------------------------------------------------------------------
    // createKeymapping
    // -------------------------------------------------------------------------
    describe('createKeymapping', () => {
        it('returns the new keymapping UUID', async () => {
            queueQueryResults([{ id: 'km-uuid' }]);
            const id = await keymappingService.createKeymapping('u1', 'myalias', 'kp-uuid');
            expect(id).toBe('km-uuid');
        });

        it('rethrows unexpected database errors', async () => {
            queueQueryResults(new Error('db fail'));
            await expect(keymappingService.createKeymapping('u1', 'name', 'kp-id')).rejects.toThrow('db fail');
        });
    });

    // -------------------------------------------------------------------------
    // listKeymappings
    // -------------------------------------------------------------------------
    describe('listKeymappings', () => {
        it('returns an array of keymapping rows', async () => {
            const rows = [
                { id: 'km1', name: 'alice', keypair_id: 'kp1' },
                { id: 'km2', name: 'bob',   keypair_id: 'kp2' },
            ];
            queueQueryResults(rows);
            const result = await keymappingService.listKeymappings('u1');
            expect(result).toEqual(rows);
        });

        it('returns an empty array when no keymappings exist', async () => {
            queueQueryResults([]);
            const result = await keymappingService.listKeymappings('u1');
            expect(result).toEqual([]);
        });
    });

    // -------------------------------------------------------------------------
    // removeKeymapping
    // -------------------------------------------------------------------------
    describe('removeKeymapping', () => {
        it('removes the keymapping and returns success', async () => {
            queueQueryResults(
                [{ id: 'km1' }],    // SELECT keymapping
                [],                  // SELECT channelmapping usage → none
                [],                  // DELETE
            );
            const result = await keymappingService.removeKeymapping('u1', 'myalias');
            expect(result).toEqual({ success: true });
        });

        it('returns failure when keymapping is not found', async () => {
            queueQueryResults([]);
            const result = await keymappingService.removeKeymapping('u1', 'missing');
            expect(result).toEqual({ success: false, reason: 'Keymapping not found.' });
        });

        it('returns failure when keymapping is referenced by a channelmapping', async () => {
            queueQueryResults(
                [{ id: 'km1' }],  // SELECT keymapping
                [{ '1': 1 }],      // SELECT channelmapping usage → referenced
            );
            const result = await keymappingService.removeKeymapping('u1', 'myalias');
            expect(result).toEqual({
                success: false,
                reason: 'This keymapping is in use by a channel mapping and cannot be removed.',
            });
        });
    });

    // -------------------------------------------------------------------------
    // getKeymappingByName
    // -------------------------------------------------------------------------
    describe('getKeymappingByName', () => {
        it('returns the keymapping row when found', async () => {
            const row = { id: 'km1', name: 'alice', keypair_id: 'kp1' };
            queueQueryResults([row]);
            const result = await keymappingService.getKeymappingByName('u1', 'alice');
            expect(result).toEqual(row);
        });

        it('returns null when not found', async () => {
            queueQueryResults([]);
            const result = await keymappingService.getKeymappingByName('u1', 'unknown');
            expect(result).toBeNull();
        });
    });

    // -------------------------------------------------------------------------
    // renameKeymapping
    // -------------------------------------------------------------------------
    describe('renameKeymapping', () => {
        it('renames and returns success', async () => {
            queueQueryResults(
                [{ id: 'km1' }], // SELECT keymapping
                [],               // UPDATE
            );
            const result = await keymappingService.renameKeymapping('u1', 'old', 'new');
            expect(result).toEqual({ success: true });
        });

        it('returns failure when keymapping is not found', async () => {
            queueQueryResults([]);
            const result = await keymappingService.renameKeymapping('u1', 'missing', 'new');
            expect(result).toEqual({ success: false, reason: 'Keymapping not found.' });
        });

        it('returns failure on unique constraint violation', async () => {
            const dupErr = Object.assign(new Error('dup'), { code: '23505' });
            queueQueryResults([{ id: 'km1' }], dupErr);
            const result = await keymappingService.renameKeymapping('u1', 'old', 'existing');
            expect(result).toEqual({ success: false, reason: 'You already have a keymapping named `existing`.' });
        });

        it('rethrows non-duplicate errors', async () => {
            const err = Object.assign(new Error('conn reset'), { code: '08006' });
            queueQueryResults([{ id: 'km1' }], err);
            await expect(keymappingService.renameKeymapping('u1', 'old', 'new')).rejects.toThrow('conn reset');
        });
    });
});
