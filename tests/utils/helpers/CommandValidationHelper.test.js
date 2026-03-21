jest.mock('discord.js', () => ({
    EmbedBuilder: jest.fn().mockImplementation(() => ({
        setColor: jest.fn().mockReturnThis(),
        setDescription: jest.fn().mockReturnThis(),
    })),
}));

const commandValidationHelper = require('../../../utils/helpers/CommandValidationHelper');

function makeInteraction() {
    return {
        editReply: jest.fn().mockResolvedValue(undefined),
    };
}

describe('CommandValidationHelper', () => {
    describe('validateNameOrId', () => {
        it('returns true when only name is provided', async () => {
            const interaction = makeInteraction();
            const result = await commandValidationHelper.validateNameOrId(interaction, 'myname', null);
            expect(result).toBe(true);
            expect(interaction.editReply).not.toHaveBeenCalled();
        });

        it('returns true when only id is provided', async () => {
            const interaction = makeInteraction();
            const result = await commandValidationHelper.validateNameOrId(interaction, null, 'some-id');
            expect(result).toBe(true);
            expect(interaction.editReply).not.toHaveBeenCalled();
        });

        it('returns false and replies when neither name nor id is provided', async () => {
            const interaction = makeInteraction();
            const result = await commandValidationHelper.validateNameOrId(interaction, null, null);
            expect(result).toBe(false);
            expect(interaction.editReply).toHaveBeenCalledTimes(1);
            const callArg = interaction.editReply.mock.calls[0][0];
            expect(callArg).toHaveProperty('embeds');
            expect(callArg.embeds[0].setDescription).toHaveBeenCalledWith(
                'Provide either a `name` or an `id`.',
            );
        });

        it('returns false and replies when both name and id are provided', async () => {
            const interaction = makeInteraction();
            const result = await commandValidationHelper.validateNameOrId(interaction, 'myname', 'some-id');
            expect(result).toBe(false);
            expect(interaction.editReply).toHaveBeenCalledTimes(1);
            const callArg = interaction.editReply.mock.calls[0][0];
            expect(callArg).toHaveProperty('embeds');
            expect(callArg.embeds[0].setDescription).toHaveBeenCalledWith(
                'Provide only one of `name` or `id`, not both.',
            );
        });

        it('returns true when name is an empty string but id is provided', async () => {
            const interaction = makeInteraction();
            // Empty string is falsy, treated as "no name provided"
            const result = await commandValidationHelper.validateNameOrId(interaction, '', 'some-id');
            expect(result).toBe(true);
        });
    });
});
