// Mock dependencies before requiring the module under test.
jest.mock('discord.js', () => ({
    EmbedBuilder: jest.fn().mockImplementation(() => ({
        setColor: jest.fn().mockReturnThis(),
        setDescription: jest.fn().mockReturnThis(),
    })),
}));

jest.mock('../../../database/management/services/keypairService', () => ({
    getKeypairByName: jest.fn(),
}));

const messageContextHelper = require('../../../utils/helpers/MessageContextHelper');
const keypairService = require('../../../database/management/services/keypairService');
const i18n = require('../../../utils/services/I18nService');

function makeInteraction(channelMessages = {}) {
    return {
        client: {
            channels: {
                fetch: jest.fn(),
            },
        },
        editReply: jest.fn().mockResolvedValue(undefined),
    };
}

describe('MessageContextHelper', () => {
    describe('fetchTargetMessage', () => {
        it('returns the fetched message on success', async () => {
            const fakeMessage = { id: '999', content: 'hello' };
            const fakeChannel = { messages: { fetch: jest.fn().mockResolvedValue(fakeMessage) } };
            const interaction = makeInteraction();
            interaction.client.channels.fetch.mockResolvedValue(fakeChannel);

            const result = await messageContextHelper.fetchTargetMessage(interaction, 'ch-1', 'msg-1');
            expect(result).toBe(fakeMessage);
            expect(interaction.editReply).not.toHaveBeenCalled();
        });

        it('returns null and replies with an error when channel.fetch throws', async () => {
            const interaction = makeInteraction();
            interaction.client.channels.fetch.mockRejectedValue(new Error('Channel not found'));

            const result = await messageContextHelper.fetchTargetMessage(interaction, 'ch-bad', 'msg-1');
            expect(result).toBeNull();
            expect(interaction.editReply).toHaveBeenCalledTimes(1);
            const callArg = interaction.editReply.mock.calls[0][0];
            expect(callArg.embeds[0].setDescription).toHaveBeenCalledWith(
                i18n.t('common.errors.messageFetchFailed'),
            );
        });

        it('returns null and replies when messages.fetch throws', async () => {
            const fakeChannel = { messages: { fetch: jest.fn().mockRejectedValue(new Error('msg gone')) } };
            const interaction = makeInteraction();
            interaction.client.channels.fetch.mockResolvedValue(fakeChannel);

            const result = await messageContextHelper.fetchTargetMessage(interaction, 'ch-1', 'msg-deleted');
            expect(result).toBeNull();
            expect(interaction.editReply).toHaveBeenCalledTimes(1);
        });
    });

    describe('resolveKeypairByName', () => {
        afterEach(() => jest.clearAllMocks());

        it('returns the keypair when found', async () => {
            const fakeKp = { id: 'kp-uuid', name: 'mykey' };
            keypairService.getKeypairByName.mockResolvedValue(fakeKp);
            const interaction = makeInteraction();

            const result = await messageContextHelper.resolveKeypairByName(interaction, 'user-1', 'mykey');
            expect(result).toBe(fakeKp);
            expect(interaction.editReply).not.toHaveBeenCalled();
        });

        it('returns null and replies when keypair is not found', async () => {
            keypairService.getKeypairByName.mockResolvedValue(null);
            const interaction = makeInteraction();

            const result = await messageContextHelper.resolveKeypairByName(interaction, 'user-1', 'missing');
            expect(result).toBeNull();
            expect(interaction.editReply).toHaveBeenCalledTimes(1);
            const callArg = interaction.editReply.mock.calls[0][0];
            expect(callArg.embeds[0].setDescription).toHaveBeenCalledWith(
                i18n.t('common.errors.keypairNotFoundByName', { name: 'missing' }),
            );
        });

        it('returns null (not undefined) when getKeypairByName returns undefined', async () => {
            keypairService.getKeypairByName.mockResolvedValue(undefined);
            const interaction = makeInteraction();

            const result = await messageContextHelper.resolveKeypairByName(interaction, 'user-1', 'gone');
            expect(result).toBeNull();
        });
    });
});
