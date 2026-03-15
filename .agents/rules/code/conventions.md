# Code Conventions

## Module / Class Exports

Every service class and utility class **must export a class instance** (singleton), never bare functions.

```js
// ✅ Correct
class MyService {
    async doWork() { /* … */ }
}
const myService = new MyService();
module.exports = myService;

// ❌ Wrong
module.exports = { doWork() { /* … */ } };
```

The class file name must exactly match the class name (PascalCase). Example: class `CryptoService` lives in `CryptoService.js`.

## Utils Folder Structure

Every file in `utils/` must live inside one of these category subfolders. The category must be reflected in the class name:

| Subfolder | Class name suffix | Example |
|---|---|---|
| `utils/services/` | `Service` | `CryptoService` in `utils/services/CryptoService.js` |
| `utils/factory/` | `Factory` | `EmbedBuilderFactory` in `utils/factory/EmbedBuilderFactory.js` |
| `utils/helpers/` | `Helper` (or descriptive noun for pure-data modules) | `InteractionHelper`, `CommandValidationHelper`, `Constants` |
| `utils/provisioning/` | `Provisioning` | `UserProvisioning` in `utils/provisioning/UserProvisioning.js` |

No files may sit directly in `utils/` — they must always be inside a category subfolder.

## Database Migrations

- Forward migrations go in `database/migrations/up/` as `NNN_<description>.sql`.
- Rollback migrations go in `database/migrations/down/` as `NNN_<description>.down.sql`.
- Number sequentially; never rename or renumber existing migration files.

## Discord Embed Content

- **Avoid backtick code notation in embed field values for listings**: In list or create success embeds, show names and IDs as plain text — do not wrap them in backticks or code fences.
- **Use backticks only for inline parameter references and error context**: In error or validation messages it is appropriate to use `` `name` `` or `` `id` `` backtick notation when referencing the exact user-supplied value or option name that caused the error.

## Discord Command Structure

Commands follow a strict structural pattern:

### Parent Commands (`SlashCommandBuilder`)
```js
// commands/<group>/<group>.js
module.exports = {
    data: new SlashCommandBuilder()
        .setName('group-name')
        .setDescription('…')
        .setContexts(InteractionContextType.PrivateChannel, InteractionContextType.Guild)
        .addSubcommand(createCommand.data)
        // …,
    async execute(interaction) {
        switch (interaction.options.getSubcommand()) {
            case 'create': await createCommand.execute(interaction); break;
            // …
            default: await interaction.reply({ content: 'Unknown subcommand.', flags: MessageFlags.Ephemeral }); break;
        }
    },
};
```

### Subcommands (`SlashCommandSubcommandBuilder`)
```js
// commands/<group>/create.js
module.exports = {
    data: new SlashCommandSubcommandBuilder()
        .setName('create')
        .setDescription('…'),
    async execute(interaction) { … },
};
```

### Context Menu Commands (`ContextMenuCommandBuilder`)
```js
// commands/<group>/myContextCmd.js
module.exports = {
    data: new ContextMenuCommandBuilder()…,
    async execute(interaction) { … },
    // optional modal handler, routed from interactionCreate:
    async handleModal(interaction, args) { … },
};
```

- Always `deferReply` at the top of every `execute` for commands that do async work.
- Ephemeral replies for private/sensitive output (key listings, decrypted content).
- Non-ephemeral for public output (encrypted messages meant to be shared by others).

## Database Access

- Always use `withClient(fn)` or `withTransaction(fn)` from `databaseManagement.js`.
- Never hold pool clients across `await` boundaries outside these HOFs.
- Raw SQL only — no ORM, no query builder.

## Provisioning

User provisioning (default + daily keypairs) is handled **once** per interaction by `utils/provisioning/UserProvisioning.js`, called from `events/interactionCreate.js`. Individual commands must **never** call `provisionUserKeypairs` directly.

## Shared Validation

Use `utils/helpers/CommandValidationHelper.js` for common option validation (e.g. `validateNameOrId`). Do not duplicate validation logic across commands.
