const fs = require('node:fs');
const path = require('node:path');
const { Client, Collection, GatewayIntentBits, SlashCommandSubcommandBuilder, Partials } = require('discord.js');
const logger = require('./logger');
const migrationRunner = require('./database/migrations/runner');
require('./utils/provisioning/SecretsProvisioning');

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.DirectMessages,
        GatewayIntentBits.MessageContent,
    ],
    partials: [Partials.Channel],
});

client.commands = new Collection();

const foldersPath = path.join(__dirname, 'commands');
const commandFolders = fs.readdirSync(foldersPath);

for (const folder of commandFolders) {
    const commandsPath = path.join(foldersPath, folder);
    const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith('.js'));
    for (const file of commandFiles) {
        const filePath = path.join(commandsPath, file);
        try {
            const command = require(filePath);

            if (command.data instanceof SlashCommandSubcommandBuilder) continue;

            if ('data' in command && 'execute' in command) {
                client.commands.set(command.data.name, command);
            } else {
                logger.warn(`The command at ${filePath} is missing a required "data" or "execute" property.`);
            }
        } catch (err) {
            logger.error(`Failed to load command at ${filePath}:`, err);
        }
    }
}

const eventsPath = path.join(__dirname, 'events');
const eventFiles = fs.readdirSync(eventsPath).filter(file => file.endsWith('.js'));

for (const file of eventFiles) {
    const filePath = path.join(eventsPath, file);
    try {
        const event = require(filePath);
        if (event.once) {
            client.once(event.name, (...args) => event.execute(...args));
        } else {
            client.on(event.name, (...args) => event.execute(...args));
        }
    } catch (err) {
        logger.error(`Failed to load event at ${filePath}:`, err);
    }
}

(async () => {
    try {
        await migrationRunner.run();
    } catch (err) {
        logger.error('Database migration failed, aborting startup:', err);
        process.exit(1);
    }

    client.login(process.env.APP_TOKEN);
})();