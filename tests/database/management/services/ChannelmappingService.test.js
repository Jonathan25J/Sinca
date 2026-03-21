jest.mock('pg');
jest.mock('../../../../utils/provisioning/SecretsProvisioning', () => ({}));

const { _mockClient: mockClient } = require('pg');
const db = require('../../../../database/management/databaseManagement');
const channelmappingService = require('../../../../database/management/services/channelmappingService');
const i18n = require('../../../../utils/services/I18nService');

const { USER_ID, CH_ID_1, CH_ID_2, KP_ID_1: KP_SENDER, KP_ID_2: KP_SENDER2, KP_ID_3: KP_RECV, CM_ID_1, CM_ID_2 } = require('../../../helpers/TestIdsProvisioning');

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

describe('ChannelmappingService', () => {

    // -------------------------------------------------------------------------
    // createChannelMapping
    // -------------------------------------------------------------------------
    describe('createChannelMapping', () => {
        it('creates a default mapping when no mapping exists for the channel', async () => {
            queueQueryResults(
                [],                       // BEGIN (from pool.connect mock)
                [],                       // check for existing mappings → none
                [{ id: CM_ID_1 }],        // INSERT
            );
            const result = await channelmappingService.createChannelMapping(USER_ID, 'home', CH_ID_1, KP_SENDER, null, null);
            expect(result).toEqual({ success: true, id: CM_ID_1, isDefault: true });
        });

        it('creates a non-default mapping when one already exists for the channel', async () => {
            queueQueryResults(
                [],
                [{ id: CM_ID_1 }],        // existing mapping found
                [{ id: CM_ID_2 }],
            );
            const result = await channelmappingService.createChannelMapping(USER_ID, 'second', CH_ID_1, KP_SENDER, null, null);
            expect(result).toEqual({ success: true, id: CM_ID_2, isDefault: false });
        });

        it('returns failure on duplicate name (23505)', async () => {
            const dupErr = Object.assign(new Error('dup'), { code: '23505' });
            queueQueryResults([], [], dupErr);
            const result = await channelmappingService.createChannelMapping(USER_ID, 'dup', CH_ID_1, KP_SENDER, null, null);
            expect(result).toEqual({ success: false, reason: i18n.t('channelmapping.service.duplicateName', { name: 'dup' }) });
        });
    });

    // -------------------------------------------------------------------------
    // getChannelMapping
    // -------------------------------------------------------------------------
    describe('getChannelMapping', () => {
        it('returns the default channel mapping row', async () => {
            const row = { id: CM_ID_1, channel_id: CH_ID_1, is_default: true };
            queueQueryResults([row]);
            const result = await channelmappingService.getChannelMapping(USER_ID, CH_ID_1);
            expect(result).toEqual(row);
        });

        it('returns null when no default mapping exists', async () => {
            queueQueryResults([]);
            const result = await channelmappingService.getChannelMapping(USER_ID, CH_ID_2);
            expect(result).toBeNull();
        });
    });

    // -------------------------------------------------------------------------
    // getChannelMappingByName
    // -------------------------------------------------------------------------
    describe('getChannelMappingByName', () => {
        it('returns the mapping when found', async () => {
            const row = { id: CM_ID_1, name: 'home', channel_id: CH_ID_1 };
            queueQueryResults([row]);
            const result = await channelmappingService.getChannelMappingByName(USER_ID, 'home');
            expect(result).toEqual(row);
        });

        it('returns null when not found', async () => {
            queueQueryResults([]);
            const result = await channelmappingService.getChannelMappingByName(USER_ID, 'missing');
            expect(result).toBeNull();
        });
    });

    // -------------------------------------------------------------------------
    // listChannelMappings
    // -------------------------------------------------------------------------
    describe('listChannelMappings', () => {
        it('returns all enriched channel mapping rows', async () => {
            const rows = [
                { id: CM_ID_1, channel_id: CH_ID_1, name: 'home', is_default: true, sender_keypair_name: 'default' },
            ];
            queueQueryResults(rows);
            const result = await channelmappingService.listChannelMappings(USER_ID);
            expect(result).toEqual(rows);
        });

        it('returns an empty array when no mappings exist', async () => {
            queueQueryResults([]);
            const result = await channelmappingService.listChannelMappings(USER_ID);
            expect(result).toEqual([]);
        });
    });

    // -------------------------------------------------------------------------
    // removeChannelMapping
    // -------------------------------------------------------------------------
    describe('removeChannelMapping', () => {
        it('removes a non-default mapping without promoting another', async () => {
            queueQueryResults(
                [],                                                                 // BEGIN
                [{ id: CM_ID_2, channel_id: CH_ID_1, is_default: false }],         // SELECT
                [],                                                                 // DELETE
                // No promotion UPDATE needed
            );
            const result = await channelmappingService.removeChannelMapping(USER_ID, 'second');
            expect(result).toEqual({ success: true });
        });

        it('does not call the promotion UPDATE when removing a non-default mapping', async () => {
            queueQueryResults(
                [],
                [{ id: CM_ID_2, channel_id: CH_ID_1, is_default: false }],
                [],
            );
            await channelmappingService.removeChannelMapping(USER_ID, 'second');
            const sqlCalls = mockClient.query.mock.calls.map(c => c[0]).filter(s => typeof s === 'string');
            expect(sqlCalls.some(s => s.includes('is_default = TRUE') && s.includes('SELECT id FROM channelmapping'))).toBe(false);
        });

        it('removes the default mapping and promotes the next oldest', async () => {
            queueQueryResults(
                [],
                [{ id: CM_ID_1, channel_id: CH_ID_1, is_default: true }],   // SELECT
                [],                                                            // DELETE
                [],                                                            // UPDATE promotion
            );
            const result = await channelmappingService.removeChannelMapping(USER_ID, 'home');
            expect(result).toEqual({ success: true });
        });

        it('calls the promotion UPDATE with the correct channel_id when removing the default', async () => {
            queueQueryResults(
                [],
                [{ id: CM_ID_1, channel_id: CH_ID_1, is_default: true }],
                [],
                [],
            );
            await channelmappingService.removeChannelMapping(USER_ID, 'home');
            const sqlCalls = mockClient.query.mock.calls.map(c => c[0]).filter(s => typeof s === 'string');
            expect(sqlCalls.some(s => s.includes('is_default = TRUE') && s.includes('SELECT id FROM channelmapping'))).toBe(true);
        });

        it('returns failure when mapping is not found', async () => {
            queueQueryResults([], []);
            const result = await channelmappingService.removeChannelMapping(USER_ID, 'missing');
            expect(result).toEqual({ success: false, reason: i18n.t('common.errors.channelmappingNotFoundByName', { name: 'missing' }) });
        });
    });

    // -------------------------------------------------------------------------
    // editChannelMapping
    // -------------------------------------------------------------------------
    describe('editChannelMapping', () => {
        it('returns failure when mapping is not found', async () => {
            queueQueryResults([], []);
            const result = await channelmappingService.editChannelMapping(USER_ID, 'missing', null, undefined, undefined, undefined);
            expect(result).toEqual({ success: false, reason: i18n.t('common.errors.channelmappingNotFoundByName', { name: 'missing' }) });
        });

        it('returns failure when nothing to update', async () => {
            queueQueryResults(
                [],
                [{ id: CM_ID_1, channel_id: CH_ID_1, is_default: true }],
            );
            const result = await channelmappingService.editChannelMapping(USER_ID, 'home', null, undefined, undefined, undefined);
            expect(result).toEqual({ success: false, reason: i18n.t('channelmapping.service.nothingToUpdate') });
        });

        it('renames the mapping successfully', async () => {
            queueQueryResults(
                [],
                [{ id: CM_ID_1, channel_id: CH_ID_1, is_default: true }],
                [],
            );
            const result = await channelmappingService.editChannelMapping(USER_ID, 'home', 'renamed', undefined, undefined, undefined);
            expect(result).toEqual({ success: true });
        });

        it('updates the sender keypair', async () => {
            queueQueryResults(
                [],
                [{ id: CM_ID_1, channel_id: CH_ID_1, is_default: true }],
                [],
            );
            const result = await channelmappingService.editChannelMapping(USER_ID, 'home', null, KP_SENDER2, undefined, undefined);
            expect(result).toEqual({ success: true });
        });

        it('clears the receiver when receiverData is null', async () => {
            queueQueryResults(
                [],
                [{ id: CM_ID_1, channel_id: CH_ID_1, is_default: true }],
                [],
            );
            const result = await channelmappingService.editChannelMapping(USER_ID, 'home', null, undefined, null, undefined);
            expect(result).toEqual({ success: true });
        });

        it('sets receiver from receiverData object', async () => {
            queueQueryResults(
                [],
                [{ id: CM_ID_1, channel_id: CH_ID_1, is_default: true }],
                [],
            );
            const result = await channelmappingService.editChannelMapping(
                USER_ID, 'home', null, undefined,
                { keypairId: KP_RECV, keymappingId: null },
                undefined,
            );
            expect(result).toEqual({ success: true });
        });

        it('promotes the mapping to default when isDefault is true and it was not default', async () => {
            queueQueryResults(
                [],
                [{ id: CM_ID_2, channel_id: CH_ID_1, is_default: false }], // not currently default
                [],  // demote others
                [],  // UPDATE SET
            );
            const result = await channelmappingService.editChannelMapping(USER_ID, 'second', null, undefined, undefined, true);
            expect(result).toEqual({ success: true });
        });

        it('skips the demotion UPDATE when mapping is already the default', async () => {
            queueQueryResults(
                [],
                [{ id: CM_ID_1, channel_id: CH_ID_1, is_default: true }], // already default
            );
            const result = await channelmappingService.editChannelMapping(USER_ID, 'home', null, undefined, undefined, true);
            // Nothing to update when already default and no other fields changed
            expect(result).toEqual({ success: false, reason: i18n.t('channelmapping.service.nothingToUpdate') });
            const sqlCalls = mockClient.query.mock.calls.map(c => c[0]).filter(s => typeof s === 'string');
            expect(sqlCalls.some(s => s.includes('SET is_default = FALSE'))).toBe(false);
        });

        it('returns failure on duplicate name (23505)', async () => {
            const dupErr = Object.assign(new Error('dup'), { code: '23505' });
            queueQueryResults(
                [],
                [{ id: CM_ID_1, channel_id: CH_ID_1, is_default: true }],
                dupErr,
            );
            const result = await channelmappingService.editChannelMapping(USER_ID, 'home', 'dup-name', undefined, undefined, undefined);
            expect(result).toEqual({ success: false, reason: i18n.t('channelmapping.service.duplicateName', { name: 'dup-name' }) });
        });

        it('rethrows unexpected errors', async () => {
            const err = Object.assign(new Error('conn lost'), { code: '08001' });
            queueQueryResults(
                [],
                [{ id: CM_ID_1, channel_id: CH_ID_1, is_default: true }],
                err,
            );
            await expect(
                channelmappingService.editChannelMapping(USER_ID, 'home', 'newname', undefined, undefined, undefined),
            ).rejects.toThrow('conn lost');
        });
    });
});
