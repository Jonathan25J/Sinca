jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/keypairService');
jest.mock('../../../utils/services/CryptoService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');

const keypairService      = require('../../../database/management/services/keypairService');
const cryptoService       = require('../../../utils/services/CryptoService');
const embedBuilderFactory = require('../../../utils/factory/EmbedBuilderFactory');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const command = require('../../../commands/message/decrypt');

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
});

describe('message decrypt', () => {
    it('exports data and execute', () => {
        expect(command.data).toBeDefined();
        expect(typeof command.execute).toBe('function');
    });

    it('shows error for invalid payload format', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'content') return 'bad-payload';
            if (key === 'keypair') return 'mykey';
            return null;
        });
        cryptoService.deserializePayload = jest.fn().mockImplementation(() => { throw new Error('Malformed'); });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Invalid encrypted message format.');
    });

    it('shows error when keypair not found', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'content') return 'validpayload';
            if (key === 'keypair') return 'notexist';
            return null;
        });
        cryptoService.deserializePayload = jest.fn().mockReturnValue({ s: 'uuid-s', r: 'uuid-r', sig: 'sig' });
        keypairService.getKeypairByName = jest.fn().mockResolvedValue(null);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining("don't have a keypair"));
    });

    it('shows error when message not encrypted for this keypair', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'content') return 'validpayload';
            if (key === 'keypair') return 'mykey';
            return null;
        });
        cryptoService.deserializePayload = jest.fn().mockReturnValue({ s: 'uuid-s', r: 'uuid-r', sig: 'sig' });
        keypairService.getKeypairByName  = jest.fn().mockResolvedValue({ id: 'uuid-other', name: 'mykey', share_id: null });
        keypairService.getKeypairById    = jest.fn().mockResolvedValue({ id: 'uuid-sender', signing_public_key: 'spk', share_id: null });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('was not encrypted for'));
    });

    it('shows error when other party keypair no longer exists', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'content') return 'validpayload';
            if (key === 'keypair') return 'mykey';
            return null;
        });
        cryptoService.deserializePayload = jest.fn().mockReturnValue({ s: 'uuid-s', r: 'uuid-r', sig: 'sig' });
        // ownKp is the recipient
        keypairService.getKeypairByName  = jest.fn().mockResolvedValue({ id: 'uuid-r', name: 'mykey', share_id: null });
        keypairService.getKeypairById    = jest.fn().mockResolvedValue(null); // both sender and recipient resolve to null

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining("other party's keypair"));
    });

    it('decrypts successfully as recipient', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'content') return 'validpayload';
            if (key === 'keypair') return 'mykey';
            return null;
        });
        const parsed = { s: 'uuid-s', r: 'uuid-r', sig: 'sig' };
        cryptoService.deserializePayload = jest.fn().mockReturnValue(parsed);
        keypairService.getKeypairByName  = jest.fn().mockResolvedValue({ id: 'uuid-r', name: 'mykey', private_key_enc: 'enc', share_id: null });
        keypairService.getKeypairById    = jest.fn().mockResolvedValue({ id: 'uuid-s', signing_public_key: 'spk', share_id: null });
        cryptoService.decryptMessage     = jest.fn().mockReturnValue('Hello, world!');

        await command.execute(interaction);

        expect(mockEmbed.setTitle).toHaveBeenCalledWith('Decrypted Message');
        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Hello, world!');
    });

    it('shows error when decryption fails', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'content') return 'validpayload';
            if (key === 'keypair') return 'mykey';
            return null;
        });
        const parsed = { s: 'uuid-s', r: 'uuid-r', sig: 'sig' };
        cryptoService.deserializePayload = jest.fn().mockReturnValue(parsed);
        keypairService.getKeypairByName  = jest.fn().mockResolvedValue({ id: 'uuid-r', name: 'mykey', private_key_enc: 'enc', share_id: null });
        keypairService.getKeypairById    = jest.fn().mockResolvedValue({ id: 'uuid-s', signing_public_key: 'spk', share_id: null });
        cryptoService.decryptMessage     = jest.fn().mockImplementation(() => { throw new Error('Decrypt failed'); });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('Decryption failed'));
    });

    it('decrypts successfully as sender', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'content') return 'validpayload';
            if (key === 'keypair') return 'mykey';
            return null;
        });
        const parsed = { s: 'uuid-s', r: 'uuid-r', sig: 'sig' };
        cryptoService.deserializePayload = jest.fn().mockReturnValue(parsed);
        // ownKp is the sender
        keypairService.getKeypairByName  = jest.fn().mockResolvedValue({ id: 'uuid-s', name: 'mykey', private_key_enc: 'enc', share_id: null });
        keypairService.getKeypairById    = jest.fn()
            .mockResolvedValueOnce({ id: 'uuid-s', signing_public_key: 'spk', share_id: null })  // senderKp
            .mockResolvedValueOnce({ id: 'uuid-r', signing_public_key: 'spk2', share_id: null }); // recipientKp
        cryptoService.decryptMessage     = jest.fn().mockReturnValue('Hello from sender!');

        await command.execute(interaction);

        expect(mockEmbed.setTitle).toHaveBeenCalledWith('Decrypted Message');
    });

    it('decrypts successfully via share_id resolution', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'content') return 'validpayload';
            if (key === 'keypair') return 'mykey';
            return null;
        });
        // payload.r matches ownKp.share_id — imported copy of the recipient keypair
        const parsed = { s: 'uuid-s', r: 'uuid-r-original', sig: 'sig' };
        cryptoService.deserializePayload = jest.fn().mockReturnValue(parsed);
        keypairService.getKeypairByName  = jest.fn().mockResolvedValue({ id: 'uuid-r-imported', name: 'mykey', private_key_enc: 'enc', share_id: 'uuid-r-original' });
        keypairService.getKeypairById    = jest.fn().mockResolvedValue({ id: 'uuid-s', signing_public_key: 'spk', share_id: null });
        cryptoService.decryptMessage     = jest.fn().mockReturnValue('Hello via share_id!');

        await command.execute(interaction);

        expect(mockEmbed.setTitle).toHaveBeenCalledWith('Decrypted Message');
        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Hello via share_id!');
    });
});
