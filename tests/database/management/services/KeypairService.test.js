// ---- Set up KEY_ENCRYPTION_KEY before any module loads CryptoService ----
process.env.KEY_ENCRYPTION_KEY = 'b'.repeat(64);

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
const keypairService = require('../../../../database/management/services/keypairService');

const mockClient = db.pool._mockClient;

/**
 * Helper: set up sequential mock return values for mockClient.query.
 * Each call to query() returns the next item in the sequence.
 */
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

describe('KeypairService', () => {

    // -------------------------------------------------------------------------
    // createKeypair
    // -------------------------------------------------------------------------
    describe('createKeypair', () => {
        it('returns the new keypair UUID', async () => {
            queueQueryResults([{ id: 'new-uuid' }]);
            const id = await keypairService.createKeypair('u1', 'mykey');
            expect(typeof id).toBe('string');
        });

        it('throws for a reserved name "default"', async () => {
            await expect(keypairService.createKeypair('u1', 'default')).rejects.toThrow('"default" is a reserved keypair name.');
        });

        it('throws for a reserved name "daily"', async () => {
            await expect(keypairService.createKeypair('u1', 'daily')).rejects.toThrow('"daily" is a reserved keypair name.');
        });

        it('is case-insensitive for reserved names', async () => {
            await expect(keypairService.createKeypair('u1', 'DEFAULT')).rejects.toThrow();
        });
    });

    // -------------------------------------------------------------------------
    // listKeypairs
    // -------------------------------------------------------------------------
    describe('listKeypairs', () => {
        it('returns an array of keypair rows', async () => {
            const rows = [
                { id: 'kp1', name: 'default', is_default: true },
                { id: 'kp2', name: 'work',    is_default: false },
            ];
            queueQueryResults(rows);
            const result = await keypairService.listKeypairs('u1');
            expect(result).toEqual(rows);
        });

        it('returns an empty array when user has no keypairs', async () => {
            queueQueryResults([]);
            const result = await keypairService.listKeypairs('u1');
            expect(result).toEqual([]);
        });
    });

    // -------------------------------------------------------------------------
    // getKeypairByName
    // -------------------------------------------------------------------------
    describe('getKeypairByName', () => {
        it('returns the keypair row when found', async () => {
            const row = { id: 'kp1', name: 'work', public_key: 'pk', private_key_enc: 'enc' };
            queueQueryResults([row]);
            const result = await keypairService.getKeypairByName('u1', 'work');
            expect(result).toEqual(row);
        });

        it('returns null when not found', async () => {
            queueQueryResults([]);
            const result = await keypairService.getKeypairByName('u1', 'missing');
            expect(result).toBeNull();
        });
    });

    // -------------------------------------------------------------------------
    // getKeypairById
    // -------------------------------------------------------------------------
    describe('getKeypairById', () => {
        it('returns the keypair row when found', async () => {
            const row = { id: 'kp1', name: 'work', user_id: 'u1' };
            queueQueryResults([row]);
            const result = await keypairService.getKeypairById('kp1');
            expect(result).toEqual(row);
        });

        it('returns null when not found', async () => {
            queueQueryResults([]);
            const result = await keypairService.getKeypairById('missing-uuid');
            expect(result).toBeNull();
        });
    });

    // -------------------------------------------------------------------------
    // removeKeypair
    // -------------------------------------------------------------------------
    describe('removeKeypair', () => {
        it('removes the keypair and returns success', async () => {
            queueQueryResults(
                [{ id: 'kp1', is_default: false, is_daily: false }],  // _findUserKeypair
                [],                                                      // DELETE
            );
            const result = await keypairService.removeKeypair('u1', { name: 'work' });
            expect(result).toEqual({ success: true });
        });

        it('returns failure when keypair is not found', async () => {
            queueQueryResults([]);
            const result = await keypairService.removeKeypair('u1', { name: 'missing' });
            expect(result).toEqual({ success: false, reason: 'Keypair not found.' });
        });

        it('returns failure when keypair is the default', async () => {
            queueQueryResults([{ id: 'kp1', is_default: true, is_daily: false }]);
            const result = await keypairService.removeKeypair('u1', { name: 'default' });
            expect(result).toEqual({ success: false, reason: 'The default keypair cannot be removed.' });
        });

        it('returns failure when keypair is the daily keypair', async () => {
            queueQueryResults([{ id: 'kp2', is_default: false, is_daily: true }]);
            const result = await keypairService.removeKeypair('u1', { id: 'kp2' });
            expect(result).toEqual({ success: false, reason: 'The daily keypair cannot be removed.' });
        });

        it('finds keypair by id when id selector is used', async () => {
            queueQueryResults(
                [{ id: 'kp5', is_default: false, is_daily: false }],
                [],
            );
            const result = await keypairService.removeKeypair('u1', { id: 'kp5' });
            expect(result).toEqual({ success: true });
        });
    });

    // -------------------------------------------------------------------------
    // renameKeypair
    // -------------------------------------------------------------------------
    describe('renameKeypair', () => {
        it('renames the keypair and returns success', async () => {
            queueQueryResults(
                [{ id: 'kp1', is_default: false, is_daily: false }], // _guardMutableKeypair
                [],                                                     // UPDATE
            );
            const result = await keypairService.renameKeypair('u1', { name: 'work' }, 'newname');
            expect(result).toEqual({ success: true });
        });

        it('returns failure for a reserved new name', async () => {
            const result = await keypairService.renameKeypair('u1', { name: 'work' }, 'default');
            expect(result).toEqual({ success: false, reason: '"default" is a reserved keypair name.' });
        });

        it('returns failure when keypair is not found', async () => {
            queueQueryResults([]);
            const result = await keypairService.renameKeypair('u1', { name: 'missing' }, 'newname');
            expect(result).toEqual({ success: false, reason: 'Keypair not found.' });
        });

        it('returns failure on unique constraint violation (23505)', async () => {
            const dupErr = Object.assign(new Error('dup'), { code: '23505' });
            queueQueryResults(
                [{ id: 'kp1', is_default: false, is_daily: false }],
                dupErr,
            );
            const result = await keypairService.renameKeypair('u1', { name: 'work' }, 'existing');
            expect(result).toEqual({ success: false, reason: 'You already have a keypair named `existing`.' });
        });

        it('rethrows non-duplicate errors', async () => {
            const dbErr = Object.assign(new Error('network error'), { code: '08006' });
            queueQueryResults(
                [{ id: 'kp1', is_default: false, is_daily: false }],
                dbErr,
            );
            await expect(keypairService.renameKeypair('u1', { name: 'work' }, 'newname')).rejects.toThrow('network error');
        });
    });

    // -------------------------------------------------------------------------
    // shareKeypair
    // -------------------------------------------------------------------------
    describe('shareKeypair', () => {
        it('shares the keypair and returns success with id', async () => {
            queueQueryResults(
                [{ id: 'kp1', is_default: false, is_daily: false }],
                [],
            );
            const result = await keypairService.shareKeypair('u1', { name: 'work' }, 'password');
            expect(result).toEqual({ success: true, id: 'kp1' });
        });

        it('returns failure when keypair is default', async () => {
            queueQueryResults([{ id: 'kp1', is_default: true, is_daily: false }]);
            const result = await keypairService.shareKeypair('u1', { name: 'default' }, 'password');
            expect(result).toEqual({ success: false, reason: 'The default keypair cannot be shared.' });
        });
    });

    // -------------------------------------------------------------------------
    // stopShareKeypair
    // -------------------------------------------------------------------------
    describe('stopShareKeypair', () => {
        it('revokes sharing and returns success', async () => {
            queueQueryResults(
                [{ id: 'kp1', is_default: false, is_daily: false }], // _findUserKeypair
                [],                                                     // UPDATE
            );
            const result = await keypairService.stopShareKeypair('u1', { name: 'work' });
            expect(result).toEqual({ success: true });
        });

        it('returns failure when keypair is not found', async () => {
            queueQueryResults([]);
            const result = await keypairService.stopShareKeypair('u1', { name: 'missing' });
            expect(result).toEqual({ success: false, reason: 'Keypair not found.' });
        });
    });

    // -------------------------------------------------------------------------
    // importKeypair
    // -------------------------------------------------------------------------
    describe('importKeypair', () => {
        const sharedKp = {
            id: 'shared-id',
            user_id: 'other-user',
            name: 'shared-key',
            public_key: 'pk',
            private_key_enc: 'enc',
            signing_public_key: 'spk',
            signing_private_key_enc: 'senc',
            share_password_hash: null, // will be replaced
        };

        it('returns failure when keypair is not found or not shared', async () => {
            queueQueryResults([]);
            const result = await keypairService.importKeypair('importer', 'shared-id', 'pass', null);
            expect(result).toEqual({ success: false, reason: 'Keypair not found or not shared.' });
        });

        it('returns failure when user tries to import their own keypair', async () => {
            const ownKp = { ...sharedKp, user_id: 'importer', share_password_hash: 'salt:hash' };
            queueQueryResults([ownKp]);
            const result = await keypairService.importKeypair('importer', 'shared-id', 'pass', null);
            expect(result).toEqual({ success: false, reason: 'You cannot import your own keypair.' });
        });

        it('returns failure when password is incorrect', async () => {
            const correctHash = require('../../../../database/management/services/passwordService').hashPassword('correct-pass');
            const kpWithHash = { ...sharedKp, share_password_hash: correctHash };
            queueQueryResults([kpWithHash]);
            const result = await keypairService.importKeypair('importer', 'shared-id', 'wrong-pass', null);
            expect(result).toEqual({ success: false, reason: 'Incorrect password.' });
        });

        it('imports successfully with a correct password', async () => {
            const correctHash = require('../../../../database/management/services/passwordService').hashPassword('correct');
            const kpWithHash = { ...sharedKp, share_password_hash: correctHash };
            queueQueryResults(
                [kpWithHash],         // SELECT shared keypair
                [{ id: 'new-import-id' }], // INSERT returning id
            );
            const result = await keypairService.importKeypair('importer', 'shared-id', 'correct', 'my-imported');
            expect(result).toEqual({ success: true, id: 'new-import-id', name: 'my-imported' });
        });

        it('uses auto-name when customName is null', async () => {
            const correctHash = require('../../../../database/management/services/passwordService').hashPassword('correct');
            const kpWithHash = { ...sharedKp, share_password_hash: correctHash };
            queueQueryResults(
                [kpWithHash],
                [{ id: 'new-import-id' }],
            );
            const result = await keypairService.importKeypair('importer', 'shared-id', 'correct', null);
            expect(result.success).toBe(true);
            expect(result.name).toMatch(/^imported-/);
        });

        it('returns failure on duplicate name (23505)', async () => {
            const correctHash = require('../../../../database/management/services/passwordService').hashPassword('correct');
            const kpWithHash = { ...sharedKp, share_password_hash: correctHash };
            const dupErr = Object.assign(new Error('dup'), { code: '23505' });
            queueQueryResults([kpWithHash], dupErr);
            const result = await keypairService.importKeypair('importer', 'shared-id', 'correct', null);
            expect(result.success).toBe(false);
            expect(result.reason).toMatch(/already have a keypair named/);
        });
    });

    // -------------------------------------------------------------------------
    // exportKeypair
    // -------------------------------------------------------------------------
    describe('exportKeypair', () => {
        it('returns the keypair row by name', async () => {
            const row = { id: 'kp1', name: 'work', public_key: 'pk', private_key_enc: 'enc' };
            queueQueryResults([row]);
            const result = await keypairService.exportKeypair('u1', { name: 'work' });
            expect(result).toEqual(row);
        });

        it('returns the keypair row by id', async () => {
            const row = { id: 'kp1', name: 'work', public_key: 'pk', private_key_enc: 'enc' };
            queueQueryResults([row]);
            const result = await keypairService.exportKeypair('u1', { id: 'kp1' });
            expect(result).toEqual(row);
        });

        it('returns null when not found', async () => {
            queueQueryResults([]);
            const result = await keypairService.exportKeypair('u1', { name: 'missing' });
            expect(result).toBeNull();
        });
    });

    // -------------------------------------------------------------------------
    // findKeypairForPayload
    // -------------------------------------------------------------------------
    describe('findKeypairForPayload', () => {
        it('returns the matching keypair row', async () => {
            const row = { id: 'kp1', name: 'work', private_key_enc: 'enc', share_id: null, is_recipient: true };
            queueQueryResults([row]);
            const result = await keypairService.findKeypairForPayload('u1', 'sender-id', 'recipient-id');
            expect(result).toEqual(row);
        });

        it('returns null when no matching keypair', async () => {
            queueQueryResults([]);
            const result = await keypairService.findKeypairForPayload('u1', 'sender-id', 'recipient-id');
            expect(result).toBeNull();
        });
    });

    // -------------------------------------------------------------------------
    // provisionUserKeypairs (smoke test — verifies it runs without throwing)
    // -------------------------------------------------------------------------
    describe('provisionUserKeypairs', () => {
        it('runs transaction queries and returns without throwing', async () => {
            // BEGIN, createUser INSERT (returns no row = user exists),
            // _provisionDefaultKeypair SELECT (returns row = exists),
            // _rotateDailyKeypair SELECT (returns row from today = not stale),
            // COMMIT
            const today = new Date();
            queueQueryResults(
                [],                                              // BEGIN (no-op at query level)
                [],                                              // createUser INSERT → user exists
                [{ id: 'default-kp' }],                          // provisionDefaultKeypair SELECT
                [{ id: 'daily-kp', created_at: today }],          // rotateDailyKeypair SELECT → not stale
            );
            // withTransaction issues BEGIN/COMMIT via client.query; we mock all calls uniformly.
            await expect(keypairService.provisionUserKeypairs('u1')).resolves.toBeUndefined();
        });
    });
});
