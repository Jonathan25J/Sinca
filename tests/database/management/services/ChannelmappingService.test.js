jest.mock('pg');
jest.mock('../../../../utils/provisioning/SecretsProvisioning', () => ({}));

const { _mockClient: mockClient } = require('pg');
const db = require('../../../../database/management/databaseManagement');
const channelmappingService = require('../../../../database/management/services/channelmappingService');
const i18n = require('../../../../utils/services/I18nService');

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
                [],                     // BEGIN (from pool.connect mock)
                [],                     // check for existing mappings → none
                [{ id: 'cm1' }],        // INSERT
            );
            const result = await channelmappingService.createChannelMapping('u1', 'home', 'ch1', 'skp1', null, null);
            expect(result).toEqual({ success: true, id: 'cm1', isDefault: true });
        });

        it('creates a non-default mapping when one already exists for the channel', async () => {
            queueQueryResults(
                [],
                [{ id: 'cm0' }],        // existing mapping found
                [{ id: 'cm2' }],
            );
            const result = await channelmappingService.createChannelMapping('u1', 'second', 'ch1', 'skp1', null, null);
            expect(result).toEqual({ success: true, id: 'cm2', isDefault: false });
        });

        it('returns failure on duplicate name (23505)', async () => {
            const dupErr = Object.assign(new Error('dup'), { code: '23505' });
            queueQueryResults([], [], dupErr);
            const result = await channelmappingService.createChannelMapping('u1', 'dup', 'ch1', 'skp1', null, null);
            expect(result).toEqual({ success: false, reason: i18n.t('channelmapping.service.duplicateName', { name: 'dup' }) });
        });
    });

    // -------------------------------------------------------------------------
    // getChannelMapping
    // -------------------------------------------------------------------------
    describe('getChannelMapping', () => {
        it('returns the default channel mapping row', async () => {
            const row = { id: 'cm1', channel_id: 'ch1', is_default: true };
            queueQueryResults([row]);
            const result = await channelmappingService.getChannelMapping('u1', 'ch1');
            expect(result).toEqual(row);
        });

        it('returns null when no default mapping exists', async () => {
            queueQueryResults([]);
            const result = await channelmappingService.getChannelMapping('u1', 'ch-empty');
            expect(result).toBeNull();
        });
    });

    // -------------------------------------------------------------------------
    // getChannelMappingByName
    // -------------------------------------------------------------------------
    describe('getChannelMappingByName', () => {
        it('returns the mapping when found', async () => {
            const row = { id: 'cm1', name: 'home', channel_id: 'ch1' };
            queueQueryResults([row]);
            const result = await channelmappingService.getChannelMappingByName('u1', 'home');
            expect(result).toEqual(row);
        });

        it('returns null when not found', async () => {
            queueQueryResults([]);
            const result = await channelmappingService.getChannelMappingByName('u1', 'missing');
            expect(result).toBeNull();
        });
    });

    // -------------------------------------------------------------------------
    // listChannelMappings
    // -------------------------------------------------------------------------
    describe('listChannelMappings', () => {
        it('returns all enriched channel mapping rows', async () => {
            const rows = [
                { id: 'cm1', channel_id: 'ch1', name: 'home', is_default: true, sender_keypair_name: 'default' },
            ];
            queueQueryResults(rows);
            const result = await channelmappingService.listChannelMappings('u1');
            expect(result).toEqual(rows);
        });

        it('returns an empty array when no mappings exist', async () => {
            queueQueryResults([]);
            const result = await channelmappingService.listChannelMappings('u1');
            expect(result).toEqual([]);
        });
    });

    // -------------------------------------------------------------------------
    // removeChannelMapping
    // -------------------------------------------------------------------------
    describe('removeChannelMapping', () => {
        it('removes a non-default mapping without promoting another', async () => {
            queueQueryResults(
                [],                                          // BEGIN
                [{ id: 'cm2', channel_id: 'ch1', is_default: false }], // SELECT
                [],                                          // DELETE
                // No promotion UPDATE needed
            );
            const result = await channelmappingService.removeChannelMapping('u1', 'second');
            expect(result).toEqual({ success: true });
        });

        it('does not call the promotion UPDATE when removing a non-default mapping', async () => {
            queueQueryResults(
                [],
                [{ id: 'cm2', channel_id: 'ch1', is_default: false }],
                [],
            );
            await channelmappingService.removeChannelMapping('u1', 'second');
            const sqlCalls = mockClient.query.mock.calls.map(c => c[0]).filter(s => typeof s === 'string');
            expect(sqlCalls.some(s => s.includes('is_default = TRUE') && s.includes('SELECT id FROM channelmapping'))).toBe(false);
        });

        it('removes the default mapping and promotes the next oldest', async () => {
            queueQueryResults(
                [],
                [{ id: 'cm1', channel_id: 'ch1', is_default: true }],  // SELECT
                [],                                                       // DELETE
                [],                                                       // UPDATE promotion
            );
            const result = await channelmappingService.removeChannelMapping('u1', 'home');
            expect(result).toEqual({ success: true });
        });

        it('calls the promotion UPDATE with the correct channel_id when removing the default', async () => {
            queueQueryResults(
                [],
                [{ id: 'cm1', channel_id: 'ch1', is_default: true }],
                [],
                [],
            );
            await channelmappingService.removeChannelMapping('u1', 'home');
            const sqlCalls = mockClient.query.mock.calls.map(c => c[0]).filter(s => typeof s === 'string');
            expect(sqlCalls.some(s => s.includes('is_default = TRUE') && s.includes('SELECT id FROM channelmapping'))).toBe(true);
        });

        it('returns failure when mapping is not found', async () => {
            queueQueryResults([], []);
            const result = await channelmappingService.removeChannelMapping('u1', 'missing');
            expect(result).toEqual({ success: false, reason: i18n.t('common.errors.channelmappingNotFoundByName', { name: 'missing' }) });
        });
    });

    // -------------------------------------------------------------------------
    // editChannelMapping
    // -------------------------------------------------------------------------
    describe('editChannelMapping', () => {
        it('returns failure when mapping is not found', async () => {
            queueQueryResults([], []);
            const result = await channelmappingService.editChannelMapping('u1', 'missing', null, undefined, undefined, undefined);
            expect(result).toEqual({ success: false, reason: i18n.t('common.errors.channelmappingNotFoundByName', { name: 'missing' }) });
        });

        it('returns failure when nothing to update', async () => {
            queueQueryResults(
                [],
                [{ id: 'cm1', channel_id: 'ch1', is_default: true }],
            );
            const result = await channelmappingService.editChannelMapping('u1', 'home', null, undefined, undefined, undefined);
            expect(result).toEqual({ success: false, reason: i18n.t('channelmapping.service.nothingToUpdate') });
        });

        it('renames the mapping successfully', async () => {
            queueQueryResults(
                [],
                [{ id: 'cm1', channel_id: 'ch1', is_default: true }],
                [],
            );
            const result = await channelmappingService.editChannelMapping('u1', 'home', 'renamed', undefined, undefined, undefined);
            expect(result).toEqual({ success: true });
        });

        it('updates the sender keypair', async () => {
            queueQueryResults(
                [],
                [{ id: 'cm1', channel_id: 'ch1', is_default: true }],
                [],
            );
            const result = await channelmappingService.editChannelMapping('u1', 'home', null, 'new-skp-id', undefined, undefined);
            expect(result).toEqual({ success: true });
        });

        it('clears the receiver when receiverData is null', async () => {
            queueQueryResults(
                [],
                [{ id: 'cm1', channel_id: 'ch1', is_default: true }],
                [],
            );
            const result = await channelmappingService.editChannelMapping('u1', 'home', null, undefined, null, undefined);
            expect(result).toEqual({ success: true });
        });

        it('sets receiver from receiverData object', async () => {
            queueQueryResults(
                [],
                [{ id: 'cm1', channel_id: 'ch1', is_default: true }],
                [],
            );
            const result = await channelmappingService.editChannelMapping(
                'u1', 'home', null, undefined,
                { keypairId: 'rkp1', keymappingId: null },
                undefined,
            );
            expect(result).toEqual({ success: true });
        });

        it('promotes the mapping to default when isDefault is true and it was not default', async () => {
            queueQueryResults(
                [],
                [{ id: 'cm2', channel_id: 'ch1', is_default: false }], // not currently default
                [],  // demote others
                [],  // UPDATE SET
            );
            const result = await channelmappingService.editChannelMapping('u1', 'second', null, undefined, undefined, true);
            expect(result).toEqual({ success: true });
        });

        it('skips the demotion UPDATE when mapping is already the default', async () => {
            queueQueryResults(
                [],
                [{ id: 'cm1', channel_id: 'ch1', is_default: true }], // already default
            );
            const result = await channelmappingService.editChannelMapping('u1', 'home', null, undefined, undefined, true);
            // Nothing to update when already default and no other fields changed
            expect(result).toEqual({ success: false, reason: i18n.t('channelmapping.service.nothingToUpdate') });
            const sqlCalls = mockClient.query.mock.calls.map(c => c[0]).filter(s => typeof s === 'string');
            expect(sqlCalls.some(s => s.includes('SET is_default = FALSE'))).toBe(false);
        });

        it('returns failure on duplicate name (23505)', async () => {
            const dupErr = Object.assign(new Error('dup'), { code: '23505' });
            queueQueryResults(
                [],
                [{ id: 'cm1', channel_id: 'ch1', is_default: true }],
                dupErr,
            );
            const result = await channelmappingService.editChannelMapping('u1', 'home', 'dup-name', undefined, undefined, undefined);
            expect(result).toEqual({ success: false, reason: i18n.t('channelmapping.service.duplicateName', { name: 'dup-name' }) });
        });

        it('rethrows unexpected errors', async () => {
            const err = Object.assign(new Error('conn lost'), { code: '08001' });
            queueQueryResults(
                [],
                [{ id: 'cm1', channel_id: 'ch1', is_default: true }],
                err,
            );
            await expect(
                channelmappingService.editChannelMapping('u1', 'home', 'newname', undefined, undefined, undefined),
            ).rejects.toThrow('conn lost');
        });
    });
});
