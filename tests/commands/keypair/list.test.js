jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/keypairService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');

const keypairService      = require('../../../database/management/services/keypairService');
const embedBuilderFactory = require('../../../utils/factory/EmbedBuilderFactory');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const i18n    = require('../../../utils/services/I18nService');
const command = require('../../../commands/keypair/list');

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
});

describe('keypair list', () => {
    it('shows empty state when no keypairs', async () => {
        const interaction = makeInteraction();
        keypairService.listKeypairs = jest.fn().mockResolvedValue([]);

        await command.execute(interaction);

        expect(interaction.deferReply).toHaveBeenCalledWith({ flags: 64 });
        expect(mockEmbed.setDescription).toHaveBeenCalledWith(i18n.t('keypair.list.empty'));
    });

    it('lists keypairs without tags', async () => {
        const interaction = makeInteraction();
        keypairService.listKeypairs = jest.fn().mockResolvedValue([
            { id: 'uuid-1', name: 'mykey', is_default: false, is_daily: false, is_shared: false },
        ]);

        await command.execute(interaction);

        expect(mockEmbed.setTitle).toHaveBeenCalledWith(i18n.t('keypair.list.title'));
        expect(mockEmbed.addFields).toHaveBeenCalledWith([{ name: 'mykey', value: 'uuid-1' }]);
    });

    it('lists multiple keypairs with different tags', async () => {
        const interaction = makeInteraction();
        keypairService.listKeypairs = jest.fn().mockResolvedValue([
            { id: 'uuid-1', name: 'kp1', is_default: true,  is_daily: false, is_shared: false },
            { id: 'uuid-2', name: 'kp2', is_default: false, is_daily: true,  is_shared: false },
            { id: 'uuid-3', name: 'kp3', is_default: false, is_daily: false, is_shared: false },
        ]);

        await command.execute(interaction);

        expect(mockEmbed.addFields).toHaveBeenCalledWith([
            { name: `kp1  (${i18n.t('keypair.list.tagDefault')})`, value: 'uuid-1' },
            { name: `kp2  (${i18n.t('keypair.list.tagDaily')})`,   value: 'uuid-2' },
            { name: 'kp3',            value: 'uuid-3' },
        ]);
    });
});
