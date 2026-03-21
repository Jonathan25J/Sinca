const { REST, Routes, SlashCommandSubcommandBuilder } = require('discord.js');
const fs = require('node:fs');
const path = require('node:path');
const logger = require('./logger');
require('./utils/provisioning/SecretsProvisioning');

const commands = [];
// Grab all the command folders from the commands directory you created earlier
const foldersPath = path.join(__dirname, 'commands');
const commandFolders = fs.readdirSync(foldersPath);

for (const folder of commandFolders) {
  // Grab all the command files from the commands directory you created earlier
  const commandsPath = path.join(foldersPath, folder);
  const commandFiles = fs.readdirSync(commandsPath).filter((file) => file.endsWith('.js'));
  // Grab the SlashCommandBuilder#toJSON() output of each command's data for deployment
  for (const file of commandFiles) {
    const filePath = path.join(commandsPath, file);
    const command = require(filePath);

    // Skip subcommands
    if (command.data instanceof SlashCommandSubcommandBuilder) continue;

    if ('data' in command && 'execute' in command) {
      commands.push(command.data.toJSON());
    } else {
      logger.warn(`[WARNING] The command at ${filePath} is missing a required "data" or "execute" property.`);
    }
  }
}

// Construct and prepare an instance of the REST module
if (!process.env.APP_TOKEN) {
  logger.error('APP_TOKEN is not set in the environment');
  process.exit(1);
}
if (!process.env.APP_CLIENT_ID) {
  logger.error('APP_CLIENT_ID is not set in the environment');
  process.exit(1);
}
const rest = new REST().setToken(process.env.APP_TOKEN);

// and deploy your commands!
(async () => {
  try {
    logger.info(`Started refreshing ${commands.length} application (/) commands.`);

    // The put method is used to fully refresh all commands in the guild with the current set
    const data = await rest.put(Routes.applicationCommands(process.env.APP_CLIENT_ID), { body: commands });

    logger.info(`Successfully reloaded ${data.length} application (/) commands.`);
  } catch (error) {
    // Log detailed error information to help debugging.
    try {
      logger.error('Failed to refresh application commands:', error && (error.stack || error));
      // also print a console error so CI logs show the full object
      console.error('deploy-commands error:', error);
    } catch (logErr) {
      // fallback — ensure we at least write something
      console.error('deploy-commands caught an error (and logging failed):', error, logErr);
    }
    process.exit(1);
  }
})();
