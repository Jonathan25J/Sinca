jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/keypairService');
jest.mock('../../../database/management/services/userService');
jest.mock('../../../utils/services/CryptoService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');
jest.mock('../../../utils/helpers/MessageContextHelper');
jest.mock('../../../logger', () => ({ error: jest.fn(), info: jest.fn() }));

const { ModalBuilder, TextInputBuilder } = require('discord.js');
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

    it('handles null embeds via optional chaining without throwing', async () => {
        const interaction = makeInteraction({ targetMessage: { embeds: null, id: 'msg-1' } });
        await command.execute(interaction);
        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('does not contain an encrypted payload'));
    });

    it('reply includes ephemeral flag when embed has no description', async () => {
        const interaction = makeInteraction({ targetMessage: { embeds: [{ description: null }] } });
        await command.execute(interaction);
        expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({ flags: 64 }));
    });

    it('auto-decrypt shows "other party keypair no longer exists" when getKeypairById returns null for otherKp', async () => {
        const payload = makePayload();
        const interaction = makeInteraction({ targetMessage: { embeds: [{ description: payload }], id: 'msg-1' } });
        interaction.targetMessage = { embeds: [{ description: payload }], id: 'msg-1' };
        cryptoService.deserializePayload = jest.fn().mockReturnValue({ s: SENDER_UUID, r: RECIPIENT_UUID });
        userService.getAutoDecrypt = jest.fn().mockResolvedValue(true);
        const ownKp = { id: RECIPIENT_UUID, is_recipient: true, private_key_enc: 'enc', share_id: null };
        keypairService.findKeypairForPayload = jest.fn().mockResolvedValue(ownKp);
        keypairService.getKeypairById = jest.fn().mockResolvedValue(null); // otherKp = null

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining("other party's keypair no longer exists"));
    });

    it('auto-decrypt shows "sender keypair no longer exists" when ownKp is sender and senderKp lookup returns null', async () => {
        const payload = makePayload();
        const interaction = makeInteraction({ targetMessage: { embeds: [{ description: payload }], id: 'msg-1' } });
        interaction.targetMessage = { embeds: [{ description: payload }], id: 'msg-1' };
        cryptoService.deserializePayload = jest.fn().mockReturnValue({ s: SENDER_UUID, r: RECIPIENT_UUID });
        userService.getAutoDecrypt = jest.fn().mockResolvedValue(true);

        const ownKp       = { id: SENDER_UUID,    is_recipient: false, private_key_enc: 'enc' };
        const recipientKp = { id: RECIPIENT_UUID, signing_public_key: 'spk2' };
        keypairService.findKeypairForPayload = jest.fn().mockResolvedValue(ownKp);
        keypairService.getKeypairById = jest.fn()
            .mockResolvedValueOnce(recipientKp) // otherKp (recipient)
            .mockResolvedValueOnce(null);       // senderKp = null

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining("sender's keypair no longer exists"));
    });

});

describe('message decryptContext buildDecryptModal', () => {
    it('showModal called with a ModalBuilder instance (not undefined)', async () => {
        const payload = makePayload();
        const interaction = makeInteraction({ targetMessage: { embeds: [{ description: payload }], id: 'msg-1' } });
        interaction.channelId = 'chan-1';
        interaction.targetMessage = { embeds: [{ description: payload }], id: 'msg-1' };
        cryptoService.deserializePayload = jest.fn().mockReturnValue({ s: SENDER_UUID, r: RECIPIENT_UUID });
        userService.getAutoDecrypt = jest.fn().mockResolvedValue(false);

        await command.execute(interaction);

        expect(interaction.showModal).toHaveBeenCalledWith(expect.any(Object));
        // ModalBuilder was used, verify a new instance was created
        const modalInstance = ModalBuilder.mock.instances[0];
        expect(modalInstance).toBeDefined();
    });

    it('ModalBuilder customId includes MODAL_PREFIX and channelId/messageId', async () => {
        const payload = makePayload();
        const interaction = makeInteraction({ targetMessage: { embeds: [{ description: payload }], id: 'msg-7' } });
        interaction.channelId = 'chan-99';
        interaction.targetMessage = { embeds: [{ description: payload }], id: 'msg-7' };
        cryptoService.deserializePayload = jest.fn().mockReturnValue({ s: SENDER_UUID, r: RECIPIENT_UUID });
        userService.getAutoDecrypt = jest.fn().mockResolvedValue(false);

        await command.execute(interaction);

        const modal = interaction.showModal.mock.calls[0][0];
        expect(modal.setCustomId).toHaveBeenCalledWith(expect.stringContaining('sinca-decrypt'));
        expect(modal.setCustomId).toHaveBeenCalledWith(expect.stringContaining('chan-99'));
        expect(modal.setCustomId).toHaveBeenCalledWith(expect.stringContaining('msg-7'));
    });

});

describe('message decryptContext handleModal — isRecipient/isSender conditions', () => {
    function makeModalInteraction() {
        const interaction = makeInteraction();
        interaction.fields.getTextInputValue = jest.fn().mockReturnValue('mykey');
        return interaction;
    }

    it('deferReply in handleModal is called with ephemeral flag', async () => {
        const payload = makePayload();
        const interaction = makeModalInteraction();
        messageContextHelper.fetchTargetMessage  = jest.fn().mockResolvedValue({ embeds: [{ description: payload }] });
        messageContextHelper.resolveKeypairByName = jest.fn().mockResolvedValue(null);

        await command.handleModal(interaction, ['ch', 'msg']);

        expect(interaction.deferReply).toHaveBeenCalledWith({ flags: 64 });
    });

    it('handles null embeds via optional chaining without throwing in handleModal', async () => {
        const interaction = makeModalInteraction();
        messageContextHelper.fetchTargetMessage = jest.fn().mockResolvedValue({ embeds: null });

        await command.handleModal(interaction, ['ch', 'msg']);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('no longer contains'));
    });

    it('is recipient via ownKp.share_id === parsed.r (second isRecipient condition)', async () => {
        const payload = makePayload();
        const interaction = makeModalInteraction();
        messageContextHelper.fetchTargetMessage = jest.fn().mockResolvedValue({ embeds: [{ description: payload }] });
        const parsed = { s: SENDER_UUID, r: 'uuid-r-original' };
        cryptoService.deserializePayload = jest.fn().mockReturnValue(parsed);
        messageContextHelper.resolveKeypairByName = jest.fn().mockResolvedValue({
            id: 'uuid-r-imported', private_key_enc: 'enc', share_id: 'uuid-r-original',
        });
        keypairService.getKeypairById = jest.fn().mockResolvedValue({
            id: SENDER_UUID, signing_public_key: 'spk', share_id: null,
        });
        cryptoService.decryptMessage = jest.fn().mockReturnValue('msg');

        await command.handleModal(interaction, ['ch', 'msg']);

        expect(mockEmbed.setTitle).toHaveBeenCalledWith('Decrypted Message');
    });

    it('is recipient via recipientKp.share_id === ownKp.id (third isRecipient condition)', async () => {
        const payload = makePayload();
        const interaction = makeModalInteraction();
        messageContextHelper.fetchTargetMessage = jest.fn().mockResolvedValue({ embeds: [{ description: payload }] });
        const parsed = { s: SENDER_UUID, r: 'uuid-r-pkg' };
        cryptoService.deserializePayload = jest.fn().mockReturnValue(parsed);
        messageContextHelper.resolveKeypairByName = jest.fn().mockResolvedValue({
            id: 'uuid-original', private_key_enc: 'enc', share_id: null,
        });
        keypairService.getKeypairById = jest.fn().mockImplementation((id) => {
            if (id === SENDER_UUID)   return Promise.resolve({ id: SENDER_UUID,   signing_public_key: 'spk',  share_id: null });
            if (id === 'uuid-r-pkg') return Promise.resolve({ id: 'uuid-r-pkg', signing_public_key: 'spk2', share_id: 'uuid-original' });
            return Promise.resolve(null);
        });
        cryptoService.decryptMessage = jest.fn().mockReturnValue('msg');

        await command.handleModal(interaction, ['ch', 'msg']);

        expect(mockEmbed.setTitle).toHaveBeenCalledWith('Decrypted Message');
    });

    it('is sender via senderKp.share_id === ownKp.id (third isSender condition)', async () => {
        const payload = makePayload();
        const interaction = makeModalInteraction();
        messageContextHelper.fetchTargetMessage = jest.fn().mockResolvedValue({ embeds: [{ description: payload }] });
        const parsed = { s: 'uuid-s-pkg', r: RECIPIENT_UUID };
        cryptoService.deserializePayload = jest.fn().mockReturnValue(parsed);
        messageContextHelper.resolveKeypairByName = jest.fn().mockResolvedValue({
            id: 'uuid-original', private_key_enc: 'enc', share_id: null,
        });
        keypairService.getKeypairById = jest.fn().mockImplementation((id) => {
            if (id === 'uuid-s-pkg')    return Promise.resolve({ id: 'uuid-s-pkg',    signing_public_key: 'spk',  share_id: 'uuid-original' });
            if (id === RECIPIENT_UUID) return Promise.resolve({ id: RECIPIENT_UUID, signing_public_key: 'spk2', share_id: null });
            return Promise.resolve(null);
        });
        cryptoService.decryptMessage = jest.fn().mockReturnValue('sent via share!');

        await command.handleModal(interaction, ['ch', 'msg']);

        expect(mockEmbed.setTitle).toHaveBeenCalledWith('Decrypted Message');
    });

    it('calls decryptMessage with true as third arg when user is sender (not recipient)', async () => {
        const payload = makePayload();
        const interaction = makeModalInteraction();
        messageContextHelper.fetchTargetMessage = jest.fn().mockResolvedValue({ embeds: [{ description: payload }] });
        const parsed = { s: SENDER_UUID, r: RECIPIENT_UUID };
        cryptoService.deserializePayload = jest.fn().mockReturnValue(parsed);
        messageContextHelper.resolveKeypairByName = jest.fn().mockResolvedValue({
            id: SENDER_UUID, private_key_enc: 'enc', share_id: null,
        });
        keypairService.getKeypairById = jest.fn()
            .mockResolvedValueOnce({ id: SENDER_UUID,    signing_public_key: 'spk',  share_id: null })
            .mockResolvedValueOnce({ id: RECIPIENT_UUID, signing_public_key: 'spk2', share_id: null });
        cryptoService.decryptMessage = jest.fn().mockReturnValue('plaintext');

        await command.handleModal(interaction, ['ch', 'msg']);

        expect(cryptoService.decryptMessage).toHaveBeenCalledWith(parsed, 'enc', true, 'spk');
    });

    it('is NOT recipient when recipientKp.share_id is truthy but !== ownKp.id', async () => {
        const payload = makePayload();
        const interaction = makeModalInteraction();
        messageContextHelper.fetchTargetMessage = jest.fn().mockResolvedValue({ embeds: [{ description: payload }] });
        const parsed = { s: SENDER_UUID, r: RECIPIENT_UUID };
        cryptoService.deserializePayload = jest.fn().mockReturnValue(parsed);
        messageContextHelper.resolveKeypairByName = jest.fn().mockResolvedValue({
            id: 'uuid-other', private_key_enc: 'enc', share_id: null,
        });
        keypairService.getKeypairById = jest.fn().mockResolvedValue({
            id: 'uuid-some', share_id: 'uuid-not-mine', signing_public_key: 'spk',
        });

        await command.handleModal(interaction, ['ch', 'msg']);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('was not encrypted for'));
    });

    it('is NOT sender when ownKp.share_id is truthy but does not match parsed.s', async () => {
        const payload = makePayload();
        const interaction = makeModalInteraction();
        messageContextHelper.fetchTargetMessage = jest.fn().mockResolvedValue({ embeds: [{ description: payload }] });
        const parsed = { s: SENDER_UUID, r: RECIPIENT_UUID };
        cryptoService.deserializePayload = jest.fn().mockReturnValue(parsed);
        messageContextHelper.resolveKeypairByName = jest.fn().mockResolvedValue({
            id: 'uuid-me', private_key_enc: 'enc', share_id: 'uuid-share',
        });
        keypairService.getKeypairById = jest.fn().mockResolvedValue({
            id: 'uuid-some', share_id: null, signing_public_key: 'spk',
        });

        await command.handleModal(interaction, ['ch', 'msg']);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('was not encrypted for'));
    });

    it('handles null recipientKp via optional chaining without throwing', async () => {
        const payload = makePayload();
        const interaction = makeModalInteraction();
        messageContextHelper.fetchTargetMessage = jest.fn().mockResolvedValue({ embeds: [{ description: payload }] });
        const parsed = { s: SENDER_UUID, r: RECIPIENT_UUID };
        cryptoService.deserializePayload = jest.fn().mockReturnValue(parsed);
        messageContextHelper.resolveKeypairByName = jest.fn().mockResolvedValue({
            id: 'uuid-other', private_key_enc: 'enc', share_id: null,
        });
        keypairService.getKeypairById = jest.fn().mockResolvedValue(null);

        await command.handleModal(interaction, ['ch', 'msg']);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('was not encrypted for'));
    });
});

describe('message decryptContext extractPayload', () => {
    it('strips mention prefix (\\n\\n separator) before deserializing payload', async () => {
        const payload = makePayload();
        const description = `<@user-123>\n\n${payload}`;
        const interaction = makeInteraction();
        interaction.fields.getTextInputValue = jest.fn().mockReturnValue('mykey');
        messageContextHelper.fetchTargetMessage = jest.fn().mockResolvedValue({ embeds: [{ description }] });
        messageContextHelper.resolveKeypairByName = jest.fn().mockResolvedValue({
            id: RECIPIENT_UUID, private_key_enc: 'enc', share_id: null,
        });
        const parsed = { s: SENDER_UUID, r: RECIPIENT_UUID };
        cryptoService.deserializePayload = jest.fn().mockReturnValue(parsed);
        keypairService.getKeypairById = jest.fn().mockResolvedValue({
            id: SENDER_UUID, signing_public_key: 'spk', share_id: null,
        });
        cryptoService.decryptMessage = jest.fn().mockReturnValue('Hello!');

        await command.handleModal(interaction, ['ch', 'msg']);

        // deserializePayload should have been called with just the payload, not the mention prefix
        expect(cryptoService.deserializePayload).toHaveBeenCalledWith(payload);
    });

    it('handles description without separator by using full description', async () => {
        const payload = makePayload();
        const interaction = makeInteraction();
        interaction.fields.getTextInputValue = jest.fn().mockReturnValue('mykey');
        messageContextHelper.fetchTargetMessage = jest.fn().mockResolvedValue({ embeds: [{ description: payload }] });
        messageContextHelper.resolveKeypairByName = jest.fn().mockResolvedValue({
            id: RECIPIENT_UUID, private_key_enc: 'enc', share_id: null,
        });
        const parsed = { s: SENDER_UUID, r: RECIPIENT_UUID };
        cryptoService.deserializePayload = jest.fn().mockReturnValue(parsed);
        keypairService.getKeypairById = jest.fn().mockResolvedValue({
            id: SENDER_UUID, signing_public_key: 'spk', share_id: null,
        });
        cryptoService.decryptMessage = jest.fn().mockReturnValue('Hello!');

        await command.handleModal(interaction, ['ch', 'msg']);

        expect(cryptoService.deserializePayload).toHaveBeenCalledWith(payload);
    });
});
