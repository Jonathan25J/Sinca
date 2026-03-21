jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/keypairService');
jest.mock('../../../database/management/services/userService');
jest.mock('../../../utils/services/CryptoService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');
jest.mock('../../../utils/helpers/MessageContextHelper');
jest.mock('../../../logger', () => ({ error: jest.fn(), info: jest.fn() }));

const keypairService        = require('../../../database/management/services/keypairService');
const userService           = require('../../../database/management/services/userService');
const cryptoService         = require('../../../utils/services/CryptoService');
const embedBuilderFactory   = require('../../../utils/factory/EmbedBuilderFactory');
const messageContextHelper  = require('../../../utils/helpers/MessageContextHelper');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const command = require('../../../commands/message/decryptContext');

const SENDER_UUID    = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const RECIPIENT_UUID = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

let mockEmbed;

function makePayload() {
    // build a minimal valid-looking base64 payload string
    const raw = { v: 5, s: SENDER_UUID.replace(/-/g,''), r: RECIPIENT_UUID.replace(/-/g,''),
        e: 'ZQ==', ks: { i:'iv', t:'tag', c:'ct' }, kr: { i:'iv', t:'tag', c:'ct' },
        m: { i:'iv', t:'tag', c:'ct' }, sig: 'c2ln' };
    return Buffer.from(JSON.stringify(raw)).toString('base64');
}

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
});

describe('message decryptContext execute', () => {
    it('exports data, execute and handleModal', () => {
        expect(command.data).toBeDefined();
        expect(typeof command.execute).toBe('function');
        expect(typeof command.handleModal).toBe('function');
    });

    it('replies with error when target message has no embed', async () => {
        const interaction = makeInteraction({ targetMessage: { embeds: [] } });
        await command.execute(interaction);
        expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({ flags: 64 }));
        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('does not contain an encrypted payload'));
    });

    it('replies with error when embed description is null', async () => {
        const interaction = makeInteraction({ targetMessage: { embeds: [{ description: null }] } });
        await command.execute(interaction);
        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('does not contain an encrypted payload'));
    });

    it('replies with error for invalid payload in embed', async () => {
        const interaction = makeInteraction({ targetMessage: { embeds: [{ description: 'not-base64-payload' }] } });
        cryptoService.deserializePayload = jest.fn().mockImplementation(() => { throw new Error('Malformed'); });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('does not contain a valid Sinca'));
    });

    it('shows modal when auto-decrypt is disabled', async () => {
        const payload = makePayload();
        const interaction = makeInteraction({ targetMessage: { embeds: [{ description: payload }] } });
        interaction.channelId = 'chan-1';
        interaction.targetMessage = { embeds: [{ description: payload }], id: 'msg-1' };
        cryptoService.deserializePayload = jest.fn().mockReturnValue({ s: SENDER_UUID, r: RECIPIENT_UUID });
        userService.getAutoDecrypt = jest.fn().mockResolvedValue(false);

        await command.execute(interaction);

        expect(interaction.showModal).toHaveBeenCalled();
    });

    it('auto-decrypts when auto-decrypt is enabled', async () => {
        const payload = makePayload();
        const interaction = makeInteraction({ targetMessage: { embeds: [{ description: payload }] } });
        interaction.targetMessage = { embeds: [{ description: payload }], id: 'msg-1' };
        const parsed = { s: SENDER_UUID, r: RECIPIENT_UUID };
        cryptoService.deserializePayload = jest.fn().mockReturnValue(parsed);
        userService.getAutoDecrypt = jest.fn().mockResolvedValue(true);

        const ownKp   = { id: RECIPIENT_UUID, is_recipient: true, private_key_enc: 'enc', share_id: null };
        const otherKp = { id: SENDER_UUID, signing_public_key: 'spk', share_id: null };
        keypairService.findKeypairForPayload = jest.fn().mockResolvedValue(ownKp);
        keypairService.getKeypairById        = jest.fn().mockResolvedValue(otherKp);
        cryptoService.decryptMessage         = jest.fn().mockReturnValue('Decrypted!');

        await command.execute(interaction);

        expect(mockEmbed.setTitle).toHaveBeenCalledWith('Decrypted Message');
    });

    it('auto-decrypt shows error when no keypair found', async () => {
        const payload = makePayload();
        const interaction = makeInteraction({ targetMessage: { embeds: [{ description: payload }] } });
        interaction.targetMessage = { embeds: [{ description: payload }], id: 'msg-1' };
        cryptoService.deserializePayload = jest.fn().mockReturnValue({ s: SENDER_UUID, r: RECIPIENT_UUID });
        userService.getAutoDecrypt = jest.fn().mockResolvedValue(true);
        keypairService.findKeypairForPayload = jest.fn().mockResolvedValue(null);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('No keypair found'));
    });

    it('auto-decrypts when user is sender', async () => {
        const payload = makePayload();
        const interaction = makeInteraction({ targetMessage: { embeds: [{ description: payload }] } });
        interaction.targetMessage = { embeds: [{ description: payload }], id: 'msg-1' };
        cryptoService.deserializePayload = jest.fn().mockReturnValue({ s: SENDER_UUID, r: RECIPIENT_UUID });
        userService.getAutoDecrypt = jest.fn().mockResolvedValue(true);

        const ownKp      = { id: SENDER_UUID,    is_recipient: false, private_key_enc: 'enc', share_id: null };
        const recipientKp = { id: RECIPIENT_UUID, signing_public_key: 'spk2', share_id: null };
        const senderKp   = { id: SENDER_UUID,    signing_public_key: 'spk',  share_id: null };
        keypairService.findKeypairForPayload = jest.fn().mockResolvedValue(ownKp);
        keypairService.getKeypairById        = jest.fn()
            .mockResolvedValueOnce(recipientKp)  // otherKp (recipient)
            .mockResolvedValueOnce(senderKp);    // senderKp fetched separately
        cryptoService.decryptMessage         = jest.fn().mockReturnValue('Sent by me!');

        await command.execute(interaction);

        expect(mockEmbed.setTitle).toHaveBeenCalledWith('Decrypted Message');
        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Sent by me!');
    });

    it('auto-decrypt shows error when decryption fails', async () => {
        const payload = makePayload();
        const interaction = makeInteraction({ targetMessage: { embeds: [{ description: payload }] } });
        interaction.targetMessage = { embeds: [{ description: payload }], id: 'msg-1' };
        cryptoService.deserializePayload = jest.fn().mockReturnValue({ s: SENDER_UUID, r: RECIPIENT_UUID });
        userService.getAutoDecrypt = jest.fn().mockResolvedValue(true);

        const ownKp    = { id: RECIPIENT_UUID, is_recipient: true, private_key_enc: 'enc', share_id: null };
        const senderKp = { id: SENDER_UUID, signing_public_key: 'spk', share_id: null };
        keypairService.findKeypairForPayload = jest.fn().mockResolvedValue(ownKp);
        keypairService.getKeypairById        = jest.fn().mockResolvedValue(senderKp);
        cryptoService.decryptMessage         = jest.fn().mockImplementation(() => { throw new Error('crypto fail'); });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('Decryption failed'));
    });
});

describe('message decryptContext handleModal', () => {
    it('handles modal submit successfully', async () => {
        const payload = makePayload();
        const targetMsg = { embeds: [{ description: payload }] };
        const interaction = makeInteraction();
        interaction.fields.getTextInputValue = jest.fn().mockReturnValue('mykey');
        messageContextHelper.fetchTargetMessage  = jest.fn().mockResolvedValue(targetMsg);
        messageContextHelper.resolveKeypairByName = jest.fn().mockResolvedValue({
            id: RECIPIENT_UUID, private_key_enc: 'enc', share_id: null,
        });
        const parsed = { s: SENDER_UUID, r: RECIPIENT_UUID };
        cryptoService.deserializePayload = jest.fn().mockReturnValue(parsed);
        keypairService.getKeypairById    = jest.fn().mockResolvedValue({ id: SENDER_UUID, signing_public_key: 'spk', share_id: null });
        cryptoService.decryptMessage     = jest.fn().mockReturnValue('Hello!');

        await command.handleModal(interaction, ['chan-1', 'msg-1']);

        expect(mockEmbed.setTitle).toHaveBeenCalledWith('Decrypted Message');
    });

    it('returns early when fetchTargetMessage fails', async () => {
        const interaction = makeInteraction();
        interaction.fields.getTextInputValue = jest.fn().mockReturnValue('mykey');
        messageContextHelper.fetchTargetMessage = jest.fn().mockResolvedValue(null);

        await command.handleModal(interaction, ['chan-1', 'msg-1']);

        expect(interaction.editReply).not.toHaveBeenCalled();
    });

    it('shows error when modal target message has no embed', async () => {
        const interaction = makeInteraction();
        interaction.fields.getTextInputValue = jest.fn().mockReturnValue('mykey');
        messageContextHelper.fetchTargetMessage = jest.fn().mockResolvedValue({ embeds: [] });

        await command.handleModal(interaction, ['chan-1', 'msg-1']);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('no longer contains'));
    });

    it('shows not-for-keypair error', async () => {
        const payload = makePayload();
        const targetMsg = { embeds: [{ description: payload }] };
        const interaction = makeInteraction();
        interaction.fields.getTextInputValue = jest.fn().mockReturnValue('mykey');
        messageContextHelper.fetchTargetMessage  = jest.fn().mockResolvedValue(targetMsg);
        messageContextHelper.resolveKeypairByName = jest.fn().mockResolvedValue({
            id: 'other-id', private_key_enc: 'enc', share_id: null,
        });
        const parsed = { s: SENDER_UUID, r: RECIPIENT_UUID };
        cryptoService.deserializePayload = jest.fn().mockReturnValue(parsed);
        keypairService.getKeypairById    = jest.fn().mockResolvedValue({ id: SENDER_UUID, signing_public_key: 'spk', share_id: null });

        await command.handleModal(interaction, ['chan-1', 'msg-1']);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('was not encrypted for'));
    });

    it('shows error when decryption throws in handleModal', async () => {
        const payload = makePayload();
        const targetMsg = { embeds: [{ description: payload }] };
        const interaction = makeInteraction();
        interaction.fields.getTextInputValue = jest.fn().mockReturnValue('mykey');
        messageContextHelper.fetchTargetMessage  = jest.fn().mockResolvedValue(targetMsg);
        messageContextHelper.resolveKeypairByName = jest.fn().mockResolvedValue({
            id: RECIPIENT_UUID, private_key_enc: 'enc', share_id: null,
        });
        const parsed = { s: SENDER_UUID, r: RECIPIENT_UUID };
        cryptoService.deserializePayload = jest.fn().mockReturnValue(parsed);
        keypairService.getKeypairById    = jest.fn().mockResolvedValue({ id: SENDER_UUID, signing_public_key: 'spk', share_id: null });
        cryptoService.decryptMessage     = jest.fn().mockImplementation(() => { throw new Error('Decrypt failed'); });

        await command.handleModal(interaction, ['chan-1', 'msg-1']);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('Decryption failed'));
    });

    it('uses "default" keypair when modal name is empty', async () => {
        const payload = makePayload();
        const targetMsg = { embeds: [{ description: payload }] };
        const interaction = makeInteraction();
        interaction.fields.getTextInputValue = jest.fn().mockReturnValue('');
        messageContextHelper.fetchTargetMessage   = jest.fn().mockResolvedValue(targetMsg);
        messageContextHelper.resolveKeypairByName = jest.fn().mockResolvedValue({
            id: RECIPIENT_UUID, private_key_enc: 'enc', share_id: null,
        });
        const parsed = { s: SENDER_UUID, r: RECIPIENT_UUID };
        cryptoService.deserializePayload = jest.fn().mockReturnValue(parsed);
        keypairService.getKeypairById    = jest.fn().mockResolvedValue({ id: SENDER_UUID, signing_public_key: 'spk', share_id: null });
        cryptoService.decryptMessage     = jest.fn().mockReturnValue('Hello!');

        await command.handleModal(interaction, ['chan-1', 'msg-1']);

        expect(messageContextHelper.resolveKeypairByName).toHaveBeenCalledWith(
            interaction, 'user-123', 'default',
        );
    });

    it('shows error for invalid payload in re-fetched embed', async () => {
        const targetMsg = { embeds: [{ description: 'bad-payload' }] };
        const interaction = makeInteraction();
        interaction.fields.getTextInputValue = jest.fn().mockReturnValue('mykey');
        messageContextHelper.fetchTargetMessage = jest.fn().mockResolvedValue(targetMsg);
        cryptoService.deserializePayload = jest.fn().mockImplementation(() => { throw new Error('bad'); });

        await command.handleModal(interaction, ['chan-1', 'msg-1']);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Invalid encrypted message format.');
    });
});
