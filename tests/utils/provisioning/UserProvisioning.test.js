// Prevent real DB + secrets loading
jest.mock('pg', () => {
    const mockClient = { query: jest.fn(), release: jest.fn() };
    return {
        Pool: jest.fn().mockImplementation(() => ({
            connect: jest.fn().mockResolvedValue(mockClient),
            _mockClient: mockClient,
        })),
    };
});
jest.mock('../../../utils/provisioning/SecretsProvisioning', () => ({}));
jest.mock('../../../database/management/services/keypairService', () => ({
    provisionUserKeypairs: jest.fn(),
}));

const keypairService  = require('../../../database/management/services/keypairService');
const userProvisioning = require('../../../utils/provisioning/UserProvisioning');

describe('UserProvisioning', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        // Reset the internal cache between tests.
        userProvisioning._cache.clear();
        keypairService.provisionUserKeypairs.mockResolvedValue(undefined);
    });

    describe('ensureProvisioned', () => {
        it('calls provisionUserKeypairs on the first call for a user', async () => {
            await userProvisioning.ensureProvisioned('u1');
            expect(keypairService.provisionUserKeypairs).toHaveBeenCalledTimes(1);
            expect(keypairService.provisionUserKeypairs).toHaveBeenCalledWith('u1');
        });

        it('does not call provisionUserKeypairs again within the same day', async () => {
            await userProvisioning.ensureProvisioned('u1');
            await userProvisioning.ensureProvisioned('u1');
            await userProvisioning.ensureProvisioned('u1');
            expect(keypairService.provisionUserKeypairs).toHaveBeenCalledTimes(1);
        });

        it('provisions different users independently', async () => {
            await userProvisioning.ensureProvisioned('u1');
            await userProvisioning.ensureProvisioned('u2');
            expect(keypairService.provisionUserKeypairs).toHaveBeenCalledTimes(2);
            expect(keypairService.provisionUserKeypairs).toHaveBeenCalledWith('u1');
            expect(keypairService.provisionUserKeypairs).toHaveBeenCalledWith('u2');
        });

        it('re-provisions a user when the cached date is yesterday', async () => {
            const yesterday = new Date(Date.now() - 86_400_000).toDateString();
            userProvisioning._cache.set('u1', yesterday);
            await userProvisioning.ensureProvisioned('u1');
            expect(keypairService.provisionUserKeypairs).toHaveBeenCalledTimes(1);
        });

        it('updates the cache with todays date after provisioning', async () => {
            await userProvisioning.ensureProvisioned('u1');
            expect(userProvisioning._cache.get('u1')).toBe(new Date().toDateString());
        });
    });
});
