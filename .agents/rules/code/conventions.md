# Code Conventions

## Style

- **Do not use `'use strict'`**: The project targets Node.js 23 in CommonJS mode. Strict mode is unnecessary and must not be added to new or existing files.

## Formatting

- **Prettier is enforced on every commit**: A Husky `pre-commit` hook runs `lint-staged`, which applies `prettier --write` to all staged `*.js`, `*.json`, and `*.md` files.
- Prettier config lives in `prettier.config.js` (120-char print width, single quotes, ES5 trailing commas).
- Do not disable or skip Prettier — let it format automatically.

## Module / Class Exports

Every service class and utility class **must export a class instance** (singleton), never bare functions.

```js
// ✅ Correct
class MyService {
  async doWork() {
    /* … */
  }
}
const myService = new MyService();
module.exports = myService;

// ❌ Wrong
module.exports = {
  doWork() {
    /* … */
  },
};
```

The class file name must exactly match the class name (PascalCase). Example: class `CryptoService` lives in `CryptoService.js`.

## Utils Folder Structure

Every file in `utils/` must live inside one of these category subfolders. The category must be reflected in the class name:

| Subfolder             | Class name suffix | Purpose                                                                                                                                                                                                                                                             |
| --------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `utils/services/`     | `Service`         | Broad, cross-cutting application services — self-contained modules that encapsulate a complete domain of logic (e.g. cryptographic operations). Use this for stateful or complex services that are shared across many parts of the application.                     |
| `utils/factory/`      | `Factory`         | Factory classes that construct and pre-configure instances of framework or library objects. Use this for centralising construction logic so consumers always receive correctly initialised objects.                                                                 |
| `utils/helpers/`      | `Helper`          | Focused, narrow-purpose helpers that coordinate specific tasks within a single context (e.g. validating slash command inputs, resolving message context). Helpers are lean — they do not own state or define broad application domains.                             |
| `utils/provisioning/` | `Provisioning`    | Modules that ensure the application's required data and runtime configuration are present and available. Use this for startup provisioning (e.g. loading secrets, provisioning user keypairs) and for providing shared constant values used across the application. |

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

### Database Service Input Validation

All public database service methods validate their inputs at the entry point using `utils/helpers/ServiceInputValidator.js`:

- **Discord snowflake IDs** (`userId`, `channelId`): call `serviceInputValidator.assertSnowflake(value, label)`.
- **UUIDs** (`keypairId`, `keymappingId`, etc.): call `serviceInputValidator.assertUuid(value, label)`.
- **Names**: call `serviceInputValidator.assertName(value, label)` to reject empty or excessively long strings.
- Optional UUID/name parameters (e.g. `receiverKeypairId`) are validated only when the value is not `null`/`undefined`.

These are defensive programmer-error guards — they throw `Error` with `code: 'INVALID_INPUT'` and are never expected to fire in production (the command layer validates user input before calling services). Do **not** use i18n messages for these errors.

## Internationalization (i18n)

All user-facing strings must be defined in `locales/en.json` and accessed via `I18nService.t(key, replacements)`. Never hardcode user-facing text in source or test files.

- **Locale files** live in `locales/` as `{locale}.json` (e.g. `en.json`).
- **Keys** use dot-separated paths organised by domain: `keypair.create.title`, `common.errors.messageFetchFailed`, `validation.provideNameOrId`.
- **Placeholders** use `{{name}}` syntax: `"reservedName": "\"{{name}}\" is a reserved keypair name."`.
- **Service-level messages** belong under `{domain}.service.*` (e.g. `keypair.service.notFound`).
- **Tests** must import `I18nService` and use `i18n.t()` for all message assertions — never compare against raw English strings.
