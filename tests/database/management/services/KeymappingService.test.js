jest.mock('pg');
jest.mock('../../../../utils/provisioning/SecretsProvisioning', () => ({}));

const { _mockClient: mockClient } = require('pg');
const db = require('../../../../database/management/databaseManagement');
const keymappingService = require('../../../../database/management/services/keymappingService');
const i18n = require('../../../../utils/services/I18nService');

const { USER_ID, KP_ID_1, KP_ID_2, KM_ID_1, KM_ID_2 } = require('../../../helpers/TestIdsProvisioning');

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
            queueQueryResults([{ id: KM_ID_1 }]);
            const id = await keymappingService.createKeymapping(USER_ID, 'myalias', KP_ID_1);
            expect(id).toBe(KM_ID_1);
        });

        it('rethrows unexpected database errors', async () => {
            queueQueryResults(new Error('db fail'));
            await expect(keymappingService.createKeymapping(USER_ID, 'name', KP_ID_1)).rejects.toThrow('db fail');
        });
    });

    // -------------------------------------------------------------------------
    // listKeymappings
    // -------------------------------------------------------------------------
    describe('listKeymappings', () => {
        it('returns an array of keymapping rows', async () => {
            const rows = [
                { id: KM_ID_1, name: 'alice', keypair_id: KP_ID_1 },
                { id: KM_ID_2, name: 'bob',   keypair_id: KP_ID_2 },
            ];
            queueQueryResults(rows);
            const result = await keymappingService.listKeymappings(USER_ID);
            expect(result).toEqual(rows);
        });

        it('returns an empty array when no keymappings exist', async () => {
            queueQueryResults([]);
            const result = await keymappingService.listKeymappings(USER_ID);
            expect(result).toEqual([]);
        });
    });

    // -------------------------------------------------------------------------
    // removeKeymapping
    // -------------------------------------------------------------------------
    describe('removeKeymapping', () => {
        it('removes the keymapping and returns success', async () => {
            queueQueryResults(
                [{ id: KM_ID_1 }],  // SELECT keymapping
                [],                  // SELECT channelmapping usage → none
                [],                  // DELETE
            );
            const result = await keymappingService.removeKeymapping(USER_ID, 'myalias');
            expect(result).toEqual({ success: true });
        });

        it('returns failure when keymapping is not found', async () => {
            queueQueryResults([]);
            const result = await keymappingService.removeKeymapping(USER_ID, 'missing');
            expect(result).toEqual({ success: false, reason: i18n.t('keymapping.service.notFound') });
        });

        it('returns failure when keymapping is referenced by a channelmapping', async () => {
            queueQueryResults(
                [{ id: KM_ID_1 }],  // SELECT keymapping
                [{ '1': 1 }],        // SELECT channelmapping usage → referenced
            );
            const result = await keymappingService.removeKeymapping(USER_ID, 'myalias');
            expect(result).toEqual({
                success: false,
                reason: i18n.t('keymapping.service.inUseByChannelMapping'),
            });
        });
    });

    // -------------------------------------------------------------------------
    // getKeymappingByName
    // -------------------------------------------------------------------------
    describe('getKeymappingByName', () => {
        it('returns the keymapping row when found', async () => {
            const row = { id: KM_ID_1, name: 'alice', keypair_id: KP_ID_1 };
            queueQueryResults([row]);
            const result = await keymappingService.getKeymappingByName(USER_ID, 'alice');
            expect(result).toEqual(row);
        });

        it('returns null when not found', async () => {
            queueQueryResults([]);
            const result = await keymappingService.getKeymappingByName(USER_ID, 'unknown');
            expect(result).toBeNull();
        });
    });

    // -------------------------------------------------------------------------
    // renameKeymapping
    // -------------------------------------------------------------------------
    describe('renameKeymapping', () => {
        it('renames and returns success', async () => {
            queueQueryResults(
                [{ id: KM_ID_1 }], // SELECT keymapping
                [],                 // UPDATE
            );
            const result = await keymappingService.renameKeymapping(USER_ID, 'old', 'new');
            expect(result).toEqual({ success: true });
        });

        it('returns failure when keymapping is not found', async () => {
            queueQueryResults([]);
            const result = await keymappingService.renameKeymapping(USER_ID, 'missing', 'new');
            expect(result).toEqual({ success: false, reason: i18n.t('keymapping.service.notFound') });
        });

        it('returns failure on unique constraint violation', async () => {
            const dupErr = Object.assign(new Error('dup'), { code: '23505' });
            queueQueryResults([{ id: KM_ID_1 }], dupErr);
            const result = await keymappingService.renameKeymapping(USER_ID, 'old', 'existing');
            expect(result).toEqual({ success: false, reason: i18n.t('keymapping.service.duplicateName', { name: 'existing' }) });
        });

        it('rethrows non-duplicate errors', async () => {
            const err = Object.assign(new Error('conn reset'), { code: '08006' });
            queueQueryResults([{ id: KM_ID_1 }], err);
            await expect(keymappingService.renameKeymapping(USER_ID, 'old', 'new')).rejects.toThrow('conn reset');
        });
    });
});
