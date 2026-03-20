jest.mock('discord.js', () => ({
    EmbedBuilder: jest.fn().mockImplementation(() => ({
        setColor: jest.fn().mockReturnThis(),
        setDescription: jest.fn().mockReturnThis(),
        setTitle: jest.fn().mockReturnThis(),
        addFields: jest.fn().mockReturnThis(),
    })),
}));

const embedBuilderFactory = require('../../../utils/factory/EmbedBuilderFactory');
const { EmbedBuilder } = require('discord.js');

describe('EmbedBuilderFactory', () => {
    beforeEach(() => {
        EmbedBuilder.mockClear();
    });

    describe('create', () => {
        it('returns a new EmbedBuilder instance on each call', () => {
            const e1 = embedBuilderFactory.create();
            const e2 = embedBuilderFactory.create();
            expect(EmbedBuilder).toHaveBeenCalledTimes(2);
            expect(e1).toBeDefined();
            expect(e2).toBeDefined();
        });

        it('calls setColor with the default colour', () => {
            const embed = embedBuilderFactory.create();
            expect(embed.setColor).toHaveBeenCalledWith('#d82127');
        });

        it('returns the builder (allows chaining)', () => {
            const embed = embedBuilderFactory.create();
            const chained = embed.setColor('#d82127');
            expect(chained).toBe(embed);
        });
    });
});
