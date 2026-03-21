// ---- Set up KEY_ENCRYPTION_KEY before any module loads CryptoService ----
process.env.KEY_ENCRYPTION_KEY = 'b'.repeat(64);

jest.mock('pg');
jest.mock('../../../../utils/provisioning/SecretsProvisioning', () => ({}));

const { _mockClient: mockClient } = require('pg');
const db = require('../../../../database/management/databaseManagement');
const keypairService = require('../../../../database/management/services/keypairService');
const i18n = require('../../../../utils/services/I18nService');

const { USER_ID, IMPORTER_ID, OTHER_USER_ID: OTHER_USER, KP_ID_1, KP_ID_2, KP_ID_5, KP_SHARED, SENDER_ID, RECIPIENT_ID } = require('../../../helpers/TestIdsProvisioning');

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
            queueQueryResults([{ id: KP_ID_1 }]);
            const id = await keypairService.createKeypair(USER_ID, 'mykey');
            expect(typeof id).toBe('string');
        });

        it('throws for a reserved name "default"', async () => {
            await expect(keypairService.createKeypair(USER_ID, 'default')).rejects.toThrow(i18n.t('keypair.service.reservedName', { name: 'default' }));
        });

        it('throws for a reserved name "daily"', async () => {
            await expect(keypairService.createKeypair(USER_ID, 'daily')).rejects.toThrow(i18n.t('keypair.service.reservedName', { name: 'daily' }));
        });

        it('is case-insensitive for reserved names', async () => {
            await expect(keypairService.createKeypair(USER_ID, 'DEFAULT')).rejects.toThrow();
        });
    });

    // -------------------------------------------------------------------------
    // listKeypairs
    // -------------------------------------------------------------------------
    describe('listKeypairs', () => {
        it('returns an array of keypair rows', async () => {
            const rows = [
                { id: KP_ID_1, name: 'default', is_default: true },
                { id: KP_ID_2, name: 'work',    is_default: false },
            ];
            queueQueryResults(rows);
            const result = await keypairService.listKeypairs(USER_ID);
            expect(result).toEqual(rows);
        });

        it('returns an empty array when user has no keypairs', async () => {
            queueQueryResults([]);
            const result = await keypairService.listKeypairs(USER_ID);
            expect(result).toEqual([]);
        });
    });

    // -------------------------------------------------------------------------
    // getKeypairByName
    // -------------------------------------------------------------------------
    describe('getKeypairByName', () => {
        it('returns the keypair row when found', async () => {
            const row = { id: KP_ID_1, name: 'work', public_key: 'pk', private_key_enc: 'enc' };
            queueQueryResults([row]);
            const result = await keypairService.getKeypairByName(USER_ID, 'work');
            expect(result).toEqual(row);
        });

        it('returns null when not found', async () => {
            queueQueryResults([]);
            const result = await keypairService.getKeypairByName(USER_ID, 'missing');
            expect(result).toBeNull();
        });
    });

    // -------------------------------------------------------------------------
    // getKeypairById
    // -------------------------------------------------------------------------
    describe('getKeypairById', () => {
        it('returns the keypair row when found', async () => {
            const row = { id: KP_ID_1, name: 'work', user_id: USER_ID };
            queueQueryResults([row]);
            const result = await keypairService.getKeypairById(KP_ID_1);
            expect(result).toEqual(row);
        });

        it('returns null when not found', async () => {
            queueQueryResults([]);
            const result = await keypairService.getKeypairById(KP_SHARED);
            expect(result).toBeNull();
        });
    });

    // -------------------------------------------------------------------------
    // removeKeypair
    // -------------------------------------------------------------------------
    describe('removeKeypair', () => {
        it('removes the keypair and returns success', async () => {
            queueQueryResults(
                [{ id: KP_ID_1, is_default: false, is_daily: false }],  // _findUserKeypair
                [],                                                        // DELETE
            );
            const result = await keypairService.removeKeypair(USER_ID, { name: 'work' });
            expect(result).toEqual({ success: true });
        });

        it('returns failure when keypair is not found', async () => {
            queueQueryResults([]);
            const result = await keypairService.removeKeypair(USER_ID, { name: 'missing' });
            expect(result).toEqual({ success: false, reason: i18n.t('keypair.service.notFound') });
        });

        it('returns failure when keypair is the default', async () => {
            queueQueryResults([{ id: KP_ID_1, is_default: true, is_daily: false }]);
            const result = await keypairService.removeKeypair(USER_ID, { name: 'default' });
            expect(result).toEqual({ success: false, reason: i18n.t('keypair.service.defaultCannotBe', { action: 'removed' }) });
        });

        it('returns failure when keypair is the daily keypair', async () => {
            queueQueryResults([{ id: KP_ID_2, is_default: false, is_daily: true }]);
            const result = await keypairService.removeKeypair(USER_ID, { id: KP_ID_2 });
            expect(result).toEqual({ success: false, reason: i18n.t('keypair.service.dailyCannotBe', { action: 'removed' }) });
        });

        it('finds keypair by id when id selector is used', async () => {
            queueQueryResults(
                [{ id: KP_ID_5, is_default: false, is_daily: false }],
                [],
            );
            const result = await keypairService.removeKeypair(USER_ID, { id: KP_ID_5 });
            expect(result).toEqual({ success: true });
        });
    });

    // -------------------------------------------------------------------------
    // renameKeypair
    // -------------------------------------------------------------------------
    describe('renameKeypair', () => {
        it('renames the keypair and returns success', async () => {
            queueQueryResults(
                [{ id: KP_ID_1, is_default: false, is_daily: false }], // _guardMutableKeypair
                [],                                                       // UPDATE
            );
            const result = await keypairService.renameKeypair(USER_ID, { name: 'work' }, 'newname');
            expect(result).toEqual({ success: true });
        });

        it('returns failure for a reserved new name', async () => {
            const result = await keypairService.renameKeypair(USER_ID, { name: 'work' }, 'default');
            expect(result).toEqual({ success: false, reason: i18n.t('keypair.service.reservedName', { name: 'default' }) });
        });

        it('returns failure when keypair is not found', async () => {
            queueQueryResults([]);
            const result = await keypairService.renameKeypair(USER_ID, { name: 'missing' }, 'newname');
            expect(result).toEqual({ success: false, reason: i18n.t('keypair.service.notFound') });
        });

        it('returns failure when keypair is the daily keypair', async () => {
            queueQueryResults([{ id: KP_ID_2, is_default: false, is_daily: true }]);
            const result = await keypairService.renameKeypair(USER_ID, { name: 'daily' }, 'newname');
            expect(result).toEqual({ success: false, reason: i18n.t('keypair.service.dailyCannotBe', { action: 'renamed' }) });
        });

        it('returns failure on unique constraint violation (23505)', async () => {
            const dupErr = Object.assign(new Error('dup'), { code: '23505' });
            queueQueryResults(
                [{ id: KP_ID_1, is_default: false, is_daily: false }],
                dupErr,
            );
            const result = await keypairService.renameKeypair(USER_ID, { name: 'work' }, 'existing');
            expect(result).toEqual({ success: false, reason: i18n.t('keypair.service.duplicateName', { name: 'existing' }) });
        });

        it('rethrows non-duplicate errors', async () => {
            const dbErr = Object.assign(new Error('network error'), { code: '08006' });
            queueQueryResults(
                [{ id: KP_ID_1, is_default: false, is_daily: false }],
                dbErr,
            );
            await expect(keypairService.renameKeypair(USER_ID, { name: 'work' }, 'newname')).rejects.toThrow('network error');
        });
    });

    // -------------------------------------------------------------------------
    // shareKeypair
    // -------------------------------------------------------------------------
    describe('shareKeypair', () => {
        it('shares the keypair and returns success with id', async () => {
            queueQueryResults(
                [{ id: KP_ID_1, is_default: false, is_daily: false }],
                [],
            );
            const result = await keypairService.shareKeypair(USER_ID, { name: 'work' }, 'password');
            expect(result).toEqual({ success: true, id: KP_ID_1 });
        });

        it('returns failure when keypair is default', async () => {
            queueQueryResults([{ id: KP_ID_1, is_default: true, is_daily: false }]);
            const result = await keypairService.shareKeypair(USER_ID, { name: 'default' }, 'password');
            expect(result).toEqual({ success: false, reason: i18n.t('keypair.service.defaultCannotBe', { action: 'shared' }) });
        });

        it('returns failure when keypair is the daily keypair', async () => {
            queueQueryResults([{ id: KP_ID_2, is_default: false, is_daily: true }]);
            const result = await keypairService.shareKeypair(USER_ID, { name: 'daily' }, 'password');
            expect(result).toEqual({ success: false, reason: i18n.t('keypair.service.dailyCannotBe', { action: 'shared' }) });
        });
    });

    // -------------------------------------------------------------------------
    // stopShareKeypair
    // -------------------------------------------------------------------------
    describe('stopShareKeypair', () => {
        it('revokes sharing and returns success', async () => {
            queueQueryResults(
                [{ id: KP_ID_1, is_default: false, is_daily: false }], // _findUserKeypair
                [],                                                       // UPDATE
            );
            const result = await keypairService.stopShareKeypair(USER_ID, { name: 'work' });
            expect(result).toEqual({ success: true });
        });

        it('returns failure when keypair is not found', async () => {
            queueQueryResults([]);
            const result = await keypairService.stopShareKeypair(USER_ID, { name: 'missing' });
            expect(result).toEqual({ success: false, reason: i18n.t('keypair.service.notFound') });
        });
    });

    // -------------------------------------------------------------------------
    // importKeypair
    // -------------------------------------------------------------------------
    describe('importKeypair', () => {
        const sharedKp = {
            id:                      KP_SHARED,
            user_id:                 OTHER_USER,
            name:                    'shared-key',
            public_key:              'pk',
            private_key_enc:         'enc',
            signing_public_key:      'spk',
            signing_private_key_enc: 'senc',
            share_password_hash:     null, // will be replaced
        };

        it('returns failure when keypair is not found or not shared', async () => {
            queueQueryResults([]);
            const result = await keypairService.importKeypair(IMPORTER_ID, KP_SHARED, 'pass', null);
            expect(result).toEqual({ success: false, reason: i18n.t('keypair.service.notFoundOrNotShared') });
        });

        it('returns failure when user tries to import their own keypair', async () => {
            const ownKp = { ...sharedKp, user_id: IMPORTER_ID, share_password_hash: 'salt:hash' };
            queueQueryResults([ownKp]);
            const result = await keypairService.importKeypair(IMPORTER_ID, KP_SHARED, 'pass', null);
            expect(result).toEqual({ success: false, reason: i18n.t('keypair.service.cannotImportOwn') });
        });

        it('returns failure when password is incorrect', async () => {
            const correctHash = require('../../../../database/management/services/passwordService').hashPassword('correct-pass');
            const kpWithHash = { ...sharedKp, share_password_hash: correctHash };
            queueQueryResults([kpWithHash]);
            const result = await keypairService.importKeypair(IMPORTER_ID, KP_SHARED, 'wrong-pass', null);
            expect(result).toEqual({ success: false, reason: i18n.t('keypair.service.incorrectPassword') });
        });

        it('imports successfully with a correct password', async () => {
            const correctHash = require('../../../../database/management/services/passwordService').hashPassword('correct');
            const kpWithHash = { ...sharedKp, share_password_hash: correctHash };
            queueQueryResults(
                [kpWithHash],              // SELECT shared keypair
                [{ id: KP_ID_1 }],         // INSERT returning id
            );
            const result = await keypairService.importKeypair(IMPORTER_ID, KP_SHARED, 'correct', 'my-imported');
            expect(result).toEqual({ success: true, id: KP_ID_1, name: 'my-imported' });
        });

        it('uses auto-name when customName is null', async () => {
            const correctHash = require('../../../../database/management/services/passwordService').hashPassword('correct');
            const kpWithHash = { ...sharedKp, share_password_hash: correctHash };
            queueQueryResults(
                [kpWithHash],
                [{ id: KP_ID_1 }],
            );
            const result = await keypairService.importKeypair(IMPORTER_ID, KP_SHARED, 'correct', null);
            expect(result.success).toBe(true);
            expect(result.name).toMatch(/^imported-/);
        });

        it('generates the auto-name using the first 8 characters of the keypair id', async () => {
            const correctHash = require('../../../../database/management/services/passwordService').hashPassword('correct');
            const kpWithHash = { ...sharedKp, share_password_hash: correctHash };
            queueQueryResults(
                [kpWithHash],
                [{ id: KP_ID_1 }],
            );
            // KP_SHARED.slice(0, 8) === '00000000'
            const result = await keypairService.importKeypair(IMPORTER_ID, KP_SHARED, 'correct', null);
            expect(result.name).toBe('imported-00000000');
        });

        it('returns failure on duplicate name (23505)', async () => {
            const correctHash = require('../../../../database/management/services/passwordService').hashPassword('correct');
            const kpWithHash = { ...sharedKp, share_password_hash: correctHash };
            const dupErr = Object.assign(new Error('dup'), { code: '23505' });
            queueQueryResults([kpWithHash], dupErr);
            const result = await keypairService.importKeypair(IMPORTER_ID, KP_SHARED, 'correct', null);
            expect(result.success).toBe(false);
            expect(result.reason).toBe(i18n.t('keypair.service.importNameConflict', { name: 'imported-00000000' }));
        });
    });

    // -------------------------------------------------------------------------
    // exportKeypair
    // -------------------------------------------------------------------------
    describe('exportKeypair', () => {
        it('returns the keypair row by name', async () => {
            const row = { id: KP_ID_1, name: 'work', public_key: 'pk', private_key_enc: 'enc' };
            queueQueryResults([row]);
            const result = await keypairService.exportKeypair(USER_ID, { name: 'work' });
            expect(result).toEqual(row);
        });

        it('returns the keypair row by id', async () => {
            const row = { id: KP_ID_1, name: 'work', public_key: 'pk', private_key_enc: 'enc' };
            queueQueryResults([row]);
            const result = await keypairService.exportKeypair(USER_ID, { id: KP_ID_1 });
            expect(result).toEqual(row);
        });

        it('returns null when not found', async () => {
            queueQueryResults([]);
            const result = await keypairService.exportKeypair(USER_ID, { name: 'missing' });
            expect(result).toBeNull();
        });
    });

    // -------------------------------------------------------------------------
    // findKeypairForPayload
    // -------------------------------------------------------------------------
    describe('findKeypairForPayload', () => {
        it('returns the matching keypair row', async () => {
            const row = { id: KP_ID_1, name: 'work', private_key_enc: 'enc', share_id: null, is_recipient: true };
            queueQueryResults([row]);
            const result = await keypairService.findKeypairForPayload(USER_ID, SENDER_ID, RECIPIENT_ID);
            expect(result).toEqual(row);
        });

        it('returns null when no matching keypair', async () => {
            queueQueryResults([]);
            const result = await keypairService.findKeypairForPayload(USER_ID, SENDER_ID, RECIPIENT_ID);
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
                [{ id: KP_ID_1 }],                               // provisionDefaultKeypair SELECT
                [{ id: KP_ID_2, created_at: today }],            // rotateDailyKeypair SELECT → not stale
            );
            // withTransaction issues BEGIN/COMMIT via client.query; we mock all calls uniformly.
            await expect(keypairService.provisionUserKeypairs(USER_ID)).resolves.toBeUndefined();
        });

        it('inserts the default keypair when none exists', async () => {
            const today = new Date();
            queueQueryResults(
                [],                                              // BEGIN
                [],                                              // createUser INSERT → user exists
                [],                                              // _provisionDefaultKeypair SELECT → no default
                                                                 // _provisionDefaultKeypair INSERT default (consumed by default)
                [{ id: KP_ID_2, created_at: today }],           // _rotateDailyKeypair SELECT → not stale
            );
            await keypairService.provisionUserKeypairs(USER_ID);
            const sqlCalls = mockClient.query.mock.calls.map(c => c[0]).filter(s => typeof s === 'string');
            expect(sqlCalls.some(s => s.includes("'default'") && s.includes('is_default'))).toBe(true);
        });

        it('does not insert the default keypair when it already exists', async () => {
            const today = new Date();
            queueQueryResults(
                [],
                [],
                [{ id: KP_ID_1 }],                               // exists → skip INSERT
                [{ id: KP_ID_2, created_at: today }],
            );
            await keypairService.provisionUserKeypairs(USER_ID);
            const sqlCalls = mockClient.query.mock.calls.map(c => c[0]).filter(s => typeof s === 'string');
            const insertDefaultCalls = sqlCalls.filter(s => s.toUpperCase().includes('INSERT') && s.includes('is_default'));
            expect(insertDefaultCalls).toHaveLength(0);
        });

        it('inserts the daily keypair when none exists', async () => {
            queueQueryResults(
                [],                                              // BEGIN
                [],                                              // createUser
                [{ id: KP_ID_1 }],                               // _provisionDefaultKeypair → exists
                [],                                              // _rotateDailyKeypair SELECT → no daily
                                                                 // _rotateDailyKeypair INSERT daily (consumed by default)
            );
            await keypairService.provisionUserKeypairs(USER_ID);
            const sqlCalls = mockClient.query.mock.calls.map(c => c[0]).filter(s => typeof s === 'string');
            expect(sqlCalls.some(s => s.includes("'daily'") && s.includes('is_daily'))).toBe(true);
        });

        it('rotates a stale daily keypair with an UPDATE', async () => {
            const yesterday = new Date(Date.now() - 86_400_000);
            queueQueryResults(
                [],
                [],
                [{ id: KP_ID_1 }],
                [{ id: KP_ID_2, created_at: yesterday }],        // stale
                                                                 // UPDATE consumed by default
            );
            await keypairService.provisionUserKeypairs(USER_ID);
            const sqlCalls = mockClient.query.mock.calls.map(c => c[0]).filter(s => typeof s === 'string');
            expect(sqlCalls.some(s => s.includes('UPDATE keypair SET public_key'))).toBe(true);
        });

        it('does not rotate a daily keypair created today', async () => {
            const today = new Date();
            queueQueryResults(
                [],
                [],
                [{ id: KP_ID_1 }],
                [{ id: KP_ID_2, created_at: today }],            // not stale
            );
            await keypairService.provisionUserKeypairs(USER_ID);
            const sqlCalls = mockClient.query.mock.calls.map(c => c[0]).filter(s => typeof s === 'string');
            expect(sqlCalls.some(s => s.includes('UPDATE keypair SET public_key'))).toBe(false);
        });
    });
});
