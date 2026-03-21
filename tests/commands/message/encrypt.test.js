jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/keypairService');
jest.mock('../../../database/management/services/keymappingService');
jest.mock('../../../database/management/services/channelmappingService');
jest.mock('../../../utils/services/CryptoService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');
jest.mock('../../../utils/provisioning/ConstantProvisioning', () => ({
    MAX_PLAINTEXT_LEN: 2000,
    UUID_RE: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
}));
jest.mock('../../../logger', () => ({ error: jest.fn(), info: jest.fn() }));

const keypairService        = require('../../../database/management/services/keypairService');
const keymappingService     = require('../../../database/management/services/keymappingService');
const channelmappingService = require('../../../database/management/services/channelmappingService');
const cryptoService         = require('../../../utils/services/CryptoService');
const embedBuilderFactory   = require('../../../utils/factory/EmbedBuilderFactory');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const command = require('../../../commands/message/encrypt');

const SENDER_UUID    = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const RECIPIENT_UUID = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

const senderKp    = { id: SENDER_UUID, user_id: 'user-123', name: 'mykey', public_key: 'spub', signing_private_key_enc: 'spriv', private_key_enc: 'priv' };
const recipientKp = { id: RECIPIENT_UUID, user_id: 'other-user', name: 'theirkey', public_key: 'rpub' };

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
    cryptoService.encryptMessage  = jest.fn().mockReturnValue({ ephemeralPubKey: 'epk', wrappedKeySender: {}, wrappedKeyRecipient: {}, messageEnc: {}, sig: 'sig' });
    cryptoService.serializePayload = jest.fn().mockReturnValue('serialized-payload');
});

describe('message encrypt', () => {
    it('exports data and execute', () => {
        expect(command.data).toBeDefined();
        expect(typeof command.execute).toBe('function');
    });

    describe('with explicit keypair and no receiver (self-encrypt)', () => {
        it('encrypts for self when no receiver given', async () => {
            const interaction = makeInteraction();
            interaction.options.getString.mockImplementation((key) => {
                if (key === 'content') return 'Hello!';
                if (key === 'keypair') return 'mykey';
                return null;
            });
            keypairService.getKeypairByName = jest.fn().mockResolvedValue(senderKp);

            await command.execute(interaction);

            expect(interaction.deleteReply).toHaveBeenCalled();
            expect(interaction.followUp).toHaveBeenCalled();
        });
    });

    describe('with explicit receiver by keypair ID', () => {
        it('encrypts for recipient by UUID', async () => {
            const interaction = makeInteraction();
            interaction.options.getString.mockImplementation((key) => {
                if (key === 'content')          return 'Hello!';
                if (key === 'keypair')          return 'mykey';
                if (key === 'receiver_keypair') return RECIPIENT_UUID;
                return null;
            });
            keypairService.getKeypairByName = jest.fn().mockResolvedValue(senderKp);
            keypairService.getKeypairById   = jest.fn().mockResolvedValue(recipientKp);

            await command.execute(interaction);

            expect(interaction.followUp).toHaveBeenCalled();
        });
    });

    describe('with channel mapping', () => {
        it('uses channel mapping when no keypair or receiver option given', async () => {
            const interaction = makeInteraction();
            interaction.options.getString.mockReturnValue(null);
            const mapping = { sender_keypair_id: SENDER_UUID, receiver_keypair_id: RECIPIENT_UUID };
            channelmappingService.getChannelMapping = jest.fn().mockResolvedValue(mapping);
            keypairService.getKeypairById = jest.fn()
                .mockResolvedValueOnce(senderKp)
                .mockResolvedValueOnce(senderKp)  // sender in resolveSenderKp
                .mockResolvedValueOnce(recipientKp); // receiver

            await command.execute(interaction);

            expect(interaction.followUp).toHaveBeenCalled();
        });

        it('shows error when channel mapping name not found', async () => {
            const interaction = makeInteraction();
            interaction.options.getString.mockImplementation((key) => {
                if (key === 'content')       return 'Hello!';
                if (key === 'channelmapping') return 'mymap';
                return null;
            });
            channelmappingService.getChannelMappingByName = jest.fn().mockResolvedValue(null);

            await command.execute(interaction);

            expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('No channel mapping named'));
        });
    });

    describe('error paths', () => {
        it('shows error when sender keypair not found by name', async () => {
            const interaction = makeInteraction();
            interaction.options.getString.mockImplementation((key) => {
                if (key === 'content') return 'Hello!';
                if (key === 'keypair') return 'badkey';
                return null;
            });
            keypairService.getKeypairByName = jest.fn().mockResolvedValue(null);

            await command.execute(interaction);

            expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining("don't have a keypair"));
        });

        it('shows error when no keypair and no channel mapping', async () => {
            const interaction = makeInteraction();
            interaction.options.getString.mockImplementation((key) => {
                if (key === 'content')          return 'Hello!';
                if (key === 'receiver_keypair') return 'somereceiver';
                return null;
            });

            await command.execute(interaction);

            expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('No keypair provided'));
        });

        it('shows error when recipient keypair not found by ID', async () => {
            const interaction = makeInteraction();
            interaction.options.getString.mockImplementation((key) => {
                if (key === 'content')          return 'Hello!';
                if (key === 'keypair')          return 'mykey';
                if (key === 'receiver_keypair') return RECIPIENT_UUID;
                return null;
            });
            keypairService.getKeypairByName = jest.fn().mockResolvedValue(senderKp);
            keypairService.getKeypairById   = jest.fn().mockResolvedValue(null);

            await command.execute(interaction);

            expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('No keypair found with ID'));
        });

        it('shows error when recipient is own keypair', async () => {
            const ownRecipient = { ...recipientKp, user_id: 'user-123' };
            const interaction = makeInteraction();
            interaction.options.getString.mockImplementation((key) => {
                if (key === 'content')          return 'Hello!';
                if (key === 'keypair')          return 'mykey';
                if (key === 'receiver_keypair') return RECIPIENT_UUID;
                return null;
            });
            keypairService.getKeypairByName = jest.fn().mockResolvedValue(senderKp);
            keypairService.getKeypairById   = jest.fn().mockResolvedValue(ownRecipient);

            await command.execute(interaction);

            expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('cannot encrypt a message to your own keypair'));
        });

        it('shows error when receiver keymapping not found', async () => {
            const interaction = makeInteraction();
            interaction.options.getString.mockImplementation((key) => {
                if (key === 'content')          return 'Hello!';
                if (key === 'keypair')          return 'mykey';
                if (key === 'receiver_keypair') return 'unknownmap';
                return null;
            });
            keypairService.getKeypairByName     = jest.fn().mockResolvedValue(senderKp);
            keymappingService.getKeymappingByName = jest.fn().mockResolvedValue(null);

            await command.execute(interaction);

            expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('No keypair ID or keymapping named'));
        });

        it('shows error when encryption throws', async () => {
            const interaction = makeInteraction();
            interaction.options.getString.mockImplementation((key) => {
                if (key === 'content')          return 'Hello!';
                if (key === 'keypair')          return 'mykey';
                if (key === 'receiver_keypair') return RECIPIENT_UUID;
                return null;
            });
            keypairService.getKeypairByName  = jest.fn().mockResolvedValue(senderKp);
            keypairService.getKeypairById    = jest.fn().mockResolvedValue(recipientKp);
            cryptoService.encryptMessage     = jest.fn().mockImplementation(() => { throw new Error('crypto fail'); });

            await command.execute(interaction);

            expect(mockEmbed.setDescription).toHaveBeenCalledWith('Encryption failed.');
        });

        it('shows error when channel mapping sender keypair no longer exists', async () => {
            const interaction = makeInteraction();
            interaction.options.getString.mockReturnValue(null);
            const mapping = { sender_keypair_id: SENDER_UUID, receiver_keypair_id: null };
            channelmappingService.getChannelMapping = jest.fn().mockResolvedValue(mapping);
            keypairService.getKeypairById = jest.fn().mockResolvedValue(null);

            await command.execute(interaction);

            expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('channel mapping sender keypair no longer exists'));
        });

        it('shows error when channel mapping receiver keypair no longer exists', async () => {
            const interaction = makeInteraction();
            interaction.options.getString.mockReturnValue(null);
            const mapping = { sender_keypair_id: SENDER_UUID, receiver_keypair_id: RECIPIENT_UUID };
            channelmappingService.getChannelMapping = jest.fn().mockResolvedValue(mapping);
            keypairService.getKeypairById = jest.fn()
                .mockResolvedValueOnce(senderKp)   // sender keypair found
                .mockResolvedValueOnce(null);       // receiver keypair not found

            await command.execute(interaction);

            expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('channel mapping receiver keypair no longer exists'));
        });
    });

    describe('optional mention user', () => {
        it('includes mention in payload when user option set', async () => {
            const mockUser = { id: 'other-user', toString: () => '<@other-user>' };
            const interaction = makeInteraction();
            interaction.options.getString.mockImplementation((key) => {
                if (key === 'content') return 'Hello!';
                if (key === 'keypair') return 'mykey';
                return null;
            });
            interaction.options.getUser = jest.fn().mockReturnValue(mockUser);
            keypairService.getKeypairByName = jest.fn().mockResolvedValue(senderKp);

            await command.execute(interaction);

            expect(interaction.followUp).toHaveBeenCalled();
        });
    });
});
