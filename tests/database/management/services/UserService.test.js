jest.mock('pg');
jest.mock('../../../../utils/provisioning/SecretsProvisioning', () => ({}));

const { _mockClient: mockClient } = require('pg');
const db = require('../../../../database/management/databaseManagement');
const userService = require('../../../../database/management/services/userService');

const { USER_ID } = require('../../../helpers/TestIdsProvisioning');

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
            mockClient.query.mockResolvedValueOnce({ rows: [{ id: USER_ID }] }); // INSERT returns row
            const result = await userService.createUser(USER_ID);
            expect(result).toBe(true);
        });

        it('returns false when the user already exists (INSERT returns no rows)', async () => {
            mockClient.query.mockResolvedValueOnce({ rows: [] }); // ON CONFLICT DO NOTHING
            const result = await userService.createUser(USER_ID);
            expect(result).toBe(false);
        });
    });

    // -------------------------------------------------------------------------
    // getUserById
    // -------------------------------------------------------------------------
    describe('getUserById', () => {
        it('returns the user row when found', async () => {
            const row = { id: USER_ID, auto_decrypt: false };
            mockClient.query.mockResolvedValueOnce({ rows: [row] });
            const result = await userService.getUserById(USER_ID);
            expect(result).toEqual(row);
        });

        it('returns null when not found', async () => {
            mockClient.query.mockResolvedValueOnce({ rows: [] });
            const result = await userService.getUserById('999999999999999999');
            expect(result).toBeNull();
        });
    });

    // -------------------------------------------------------------------------
    // getAutoDecrypt
    // -------------------------------------------------------------------------
    describe('getAutoDecrypt', () => {
        it('returns the auto_decrypt flag from the DB', async () => {
            mockClient.query.mockResolvedValueOnce({ rows: [{ auto_decrypt: true }] });
            const result = await userService.getAutoDecrypt(USER_ID);
            expect(result).toBe(true);
        });

        it('returns false when no row exists', async () => {
            mockClient.query.mockResolvedValueOnce({ rows: [] });
            const result = await userService.getAutoDecrypt('999999999999999999');
            expect(result).toBe(false);
        });
    });

    // -------------------------------------------------------------------------
    // setAutoDecrypt
    // -------------------------------------------------------------------------
    describe('setAutoDecrypt', () => {
        it('executes an UPDATE query with the correct values', async () => {
            mockClient.query.mockResolvedValueOnce({ rows: [] });
            await userService.setAutoDecrypt(USER_ID, true);
            expect(mockClient.query).toHaveBeenCalledWith(
                expect.stringContaining('UPDATE discord_user'),
                [true, USER_ID],
            );
        });
    });
});
