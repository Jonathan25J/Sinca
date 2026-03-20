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
const userService = require('../../../../database/management/services/userService');

const mockClient = db.pool._mockClient;

describe('UserService', () => {
    beforeEach(() => {
        mockClient.query.mockReset();
        mockClient.release.mockReset();
        mockClient.query.mockResolvedValue({ rows: [] });
    });

    // -------------------------------------------------------------------------
    // createUser
    // -------------------------------------------------------------------------
    describe('createUser', () => {
        it('returns true when a new user is created', async () => {
            mockClient.query.mockResolvedValueOnce({ rows: [{ id: 'u1' }] }); // INSERT returns row
            const result = await userService.createUser('u1');
            expect(result).toBe(true);
        });

        it('returns false when the user already exists (INSERT returns no rows)', async () => {
            mockClient.query.mockResolvedValueOnce({ rows: [] }); // ON CONFLICT DO NOTHING
            const result = await userService.createUser('u1');
            expect(result).toBe(false);
        });
    });

    // -------------------------------------------------------------------------
    // getUserById
    // -------------------------------------------------------------------------
    describe('getUserById', () => {
        it('returns the user row when found', async () => {
            const row = { id: 'u1', auto_decrypt: false };
            mockClient.query.mockResolvedValueOnce({ rows: [row] });
            const result = await userService.getUserById('u1');
            expect(result).toEqual(row);
        });

        it('returns null when not found', async () => {
            mockClient.query.mockResolvedValueOnce({ rows: [] });
            const result = await userService.getUserById('u999');
            expect(result).toBeNull();
        });
    });

    // -------------------------------------------------------------------------
    // getAutoDecrypt
    // -------------------------------------------------------------------------
    describe('getAutoDecrypt', () => {
        it('returns the auto_decrypt flag from the DB', async () => {
            mockClient.query.mockResolvedValueOnce({ rows: [{ auto_decrypt: true }] });
            const result = await userService.getAutoDecrypt('u1');
            expect(result).toBe(true);
        });

        it('returns false when no row exists', async () => {
            mockClient.query.mockResolvedValueOnce({ rows: [] });
            const result = await userService.getAutoDecrypt('u_missing');
            expect(result).toBe(false);
        });
    });

    // -------------------------------------------------------------------------
    // setAutoDecrypt
    // -------------------------------------------------------------------------
    describe('setAutoDecrypt', () => {
        it('executes an UPDATE query with the correct values', async () => {
            mockClient.query.mockResolvedValueOnce({ rows: [] });
            await userService.setAutoDecrypt('u1', true);
            expect(mockClient.query).toHaveBeenCalledWith(
                expect.stringContaining('UPDATE discord_user'),
                [true, 'u1'],
            );
        });
    });
});
