const { SlashCommandBuilder } = require('discord.js');
const embedBuilderFactory = require('../../utils/factory/EmbedBuilderFactory');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('ping')
        .setDescription('Replies with Pong!')
        .setDMPermission(true),
    async execute(interaction) {
        await interaction.reply({ embeds: [embedBuilderFactory.create().setDescription('Pong!')] });
    },
};