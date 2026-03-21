jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/userService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');

const userService         = require('../../../database/management/services/userService');
const embedBuilderFactory = require('../../../utils/factory/EmbedBuilderFactory');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const command = require('../../../commands/settings/autoDecrypt');

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
    userService.setAutoDecrypt = jest.fn().mockResolvedValue(undefined);
});

describe('settings autoDecrypt', () => {
    it('exports data and execute', () => {
        expect(command.data).toBeDefined();
        expect(typeof command.execute).toBe('function');
    });

    it('enables auto-decrypt', async () => {
        const interaction = makeInteraction();
        interaction.options.getBoolean = jest.fn().mockReturnValue(true);

        await command.execute(interaction);

        expect(interaction.deferReply).toHaveBeenCalledWith({ flags: 64 });
        expect(userService.setAutoDecrypt).toHaveBeenCalledWith('user-123', true);
        expect(mockEmbed.setTitle).toHaveBeenCalledWith('Settings Updated');
        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Auto-decrypt is now **enabled**.');
    });

    it('disables auto-decrypt', async () => {
        const interaction = makeInteraction();
        interaction.options.getBoolean = jest.fn().mockReturnValue(false);

        await command.execute(interaction);

        expect(userService.setAutoDecrypt).toHaveBeenCalledWith('user-123', false);
        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Auto-decrypt is now **disabled**.');
    });
});
