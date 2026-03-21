jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/keypairService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');
jest.mock('../../../logger', () => ({ error: jest.fn(), info: jest.fn() }));

const keypairService      = require('../../../database/management/services/keypairService');
const embedBuilderFactory = require('../../../utils/factory/EmbedBuilderFactory');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const i18n    = require('../../../utils/services/I18nService');
const command = require('../../../commands/keypair/create');

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
});

describe('keypair create', () => {
    it('creates keypair successfully', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockReturnValue('mykey');
        keypairService.createKeypair = jest.fn().mockResolvedValue('uuid-123');

        await command.execute(interaction);

        expect(interaction.deferReply).toHaveBeenCalledWith({ flags: 64 });
        expect(keypairService.createKeypair).toHaveBeenCalledWith('user-123', 'mykey');
        expect(interaction.editReply).toHaveBeenCalled();
        expect(mockEmbed.setTitle).toHaveBeenCalledWith(i18n.t('keypair.create.title'));
    });

    it('handles duplicate name error (23505)', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockReturnValue('mykey');
        const err = Object.assign(new Error('duplicate'), { code: '23505' });
        keypairService.createKeypair = jest.fn().mockRejectedValue(err);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(i18n.t('keypair.create.duplicateName', { name: 'mykey' }));
    });

    it('handles reserved keypair name error', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockReturnValue('default');
        const err = new Error(i18n.t('keypair.service.reservedName', { name: 'default' }));
        err.code = 'RESERVED_NAME';
        keypairService.createKeypair = jest.fn().mockRejectedValue(err);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(i18n.t('keypair.service.reservedName', { name: 'default' }));
    });

    it('handles generic error', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockReturnValue('mykey');
        keypairService.createKeypair = jest.fn().mockRejectedValue(new Error('db error'));

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(i18n.t('keypair.create.failed'));
    });

});
