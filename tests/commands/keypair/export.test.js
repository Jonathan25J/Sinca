jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/keypairService');
jest.mock('../../../utils/services/CryptoService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');
jest.mock('../../../utils/helpers/CommandValidationHelper');
jest.mock('../../../logger', () => ({ error: jest.fn(), info: jest.fn() }));

const keypairService           = require('../../../database/management/services/keypairService');
const cryptoService            = require('../../../utils/services/CryptoService');
const embedBuilderFactory      = require('../../../utils/factory/EmbedBuilderFactory');
const commandValidationHelper  = require('../../../utils/helpers/CommandValidationHelper');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const command = require('../../../commands/keypair/export');

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
    commandValidationHelper.validateNameOrId = jest.fn().mockResolvedValue(true);
});

describe('keypair export', () => {
    it('exports data and execute', () => {
        expect(command.data).toBeDefined();
        expect(typeof command.execute).toBe('function');
    });

    it('returns early when validateNameOrId fails', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockReturnValue(null);
        commandValidationHelper.validateNameOrId = jest.fn().mockResolvedValue(false);

        await command.execute(interaction);

        expect(keypairService.exportKeypair).not.toHaveBeenCalled();
    });

    it('shows not found when keypair does not exist', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => key === 'name' ? 'mykey' : null);
        keypairService.exportKeypair = jest.fn().mockResolvedValue(null);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Keypair not found.');
    });

    it('exports keypair successfully', async () => {
        const nodeCrypto = require('node:crypto');
        const kp = nodeCrypto.generateKeyPairSync('x25519');
        const pubDer  = kp.publicKey.export({ type: 'spki', format: 'der' });
        const privDer = kp.privateKey.export({ type: 'pkcs8', format: 'der' });

        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => key === 'name' ? 'mykey' : null);
        keypairService.exportKeypair = jest.fn().mockResolvedValue({
            name: 'mykey',
            public_key:      Buffer.from(pubDer).toString('base64'),
            private_key_enc: 'encprivkey',
        });
        cryptoService._decryptPrivateKey = jest.fn().mockReturnValue(privDer);

        await command.execute(interaction);

        expect(mockEmbed.setTitle).toHaveBeenCalledWith('Export: mykey');
        expect(mockEmbed.addFields).toHaveBeenCalled();
    });

    it('handles decryption error during export', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => key === 'name' ? 'mykey' : null);
        keypairService.exportKeypair = jest.fn().mockResolvedValue({
            name: 'mykey',
            public_key:      'bad-key',
            private_key_enc: 'encprivkey',
        });
        cryptoService._decryptPrivateKey = jest.fn().mockImplementation(() => { throw new Error('decrypt fail'); });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Failed to export keypair.');
    });

    it('exports keypair by id', async () => {
        const nodeCrypto = require('node:crypto');
        const kp = nodeCrypto.generateKeyPairSync('x25519');
        const pubDer  = kp.publicKey.export({ type: 'spki', format: 'der' });
        const privDer = kp.privateKey.export({ type: 'pkcs8', format: 'der' });

        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => key === 'id' ? 'uuid-1' : null);
        keypairService.exportKeypair = jest.fn().mockResolvedValue({
            name: 'mykey',
            public_key:      Buffer.from(pubDer).toString('base64'),
            private_key_enc: 'encprivkey',
        });
        cryptoService._decryptPrivateKey = jest.fn().mockReturnValue(privDer);

        await command.execute(interaction);

        expect(mockEmbed.setTitle).toHaveBeenCalledWith('Export: mykey');
    });
});
