# Architecture Overview

Sinca is a Discord bot built with Node.js and discord.js v14. It listens for slash command interactions from Discord users and persists user data in a PostgreSQL database. The bot is containerized and designed to run alongside its database via Docker Compose.

---

# Technologies

- **Runtime**: Node.js 23.5
- **Discord integration**: discord.js v14
- **Database**: PostgreSQL 18.3 (via `pg` driver — no ORM)
- **Logging**: Winston (console + file transports — `logs/app.log`)
- **Configuration**: dotenv (`.env` file)
- **Containerization**: Docker + Docker Compose
- **Linting**: ESLint 9
- **Formatting**: Prettier (config: `prettier.config.js`) — enforced on commit via Husky + lint-staged

---

# Project Structure

```
index.js                  # Application entry point — bootstraps client, commands, and events
deploy-commands.js        # CLI utility — registers slash commands with the Discord API
logger.js                 # Shared Winston logger instance
utils/
  services/
    CryptoService.js    # CryptoService singleton — ECDH key generation, AES-256-GCM encrypt/decrypt, payload serialization
    I18nService.js      # I18nService singleton — loads locale JSON files, resolves dot-separated keys with {{placeholder}} replacement
  factory/
    EmbedBuilderFactory.js # EmbedBuilderFactory singleton — pre-colors every embed
  provisioning/
    SecretsProvisioning.js # SecretsProvisioning singleton — loads dotenv + Docker secrets at startup
    UserProvisioning.js # UserProvisioning singleton — ensures default & daily keypairs once per calendar day
    ConstantProvisioning.js        # Shared constants (UUID_RE, RESERVED_NAMES, MAX_PLAINTEXT_LEN)
  helpers/
    CommandValidationHelper.js # Shared slash-command validation helpers (e.g. validateNameOrId)
    MessageContextHelper.js    # Shared singleton helper for context menu commands — fetchTargetMessage, resolveKeypairByName
    ServiceInputValidator.js   # Reusable service-layer input validator — assertSnowflake, assertUuid, assertName
commands/
  utility/              # Slash command modules (one file per command)
  keypair/
    keypair.js          # /keypair parent — mounts subcommands, dispatches via switch
    create.js           # /keypair create  — { data, execute }
    list.js             # /keypair list    — { data, execute }
    remove.js           # /keypair remove  — { data, execute }
    edit.js             # /keypair edit    — { data, execute } (rename a keypair)
    export.js           # /keypair export  — { data, execute }
    import.js           # /keypair import  — { data, execute }
    share.js            # /keypair share   — { data, execute }
    stopShare.js        # /keypair stopshare — { data, execute }
  message/
    message.js          # /message parent — mounts subcommands, dispatches via switch
    encrypt.js          # /message encrypt — { data, execute }
    decrypt.js          # /message decrypt — { data, execute }
    decryptContext.js   # "Decrypt Message" context menu — { data, execute, handleModal }
  keymapping/
    keymapping.js       # /keymapping parent — mounts subcommands, dispatches via switch
    create.js           # /keymapping create  — { data, execute }
    list.js             # /keymapping list    — { data, execute }
    remove.js           # /keymapping remove  — { data, execute }
    edit.js             # /keymapping edit    — { data, execute } (rename a keymapping)
  channelmapping/
    channelmapping.js   # /channelmapping parent — mounts subcommands, dispatches via switch
    create.js           # /channelmapping create  — { data, execute }
    remove.js           # /channelmapping remove  — { data, execute }
    list.js             # /channelmapping list    — { data, execute }
    edit.js             # /channelmapping edit    — { data, execute }
  settings/
    settings.js         # /settings parent — mounts subcommands, dispatches via switch
    autoDecrypt.js      # /settings auto-decrypt — { data, execute } (toggle auto-decrypt per user)
events/
  ready.js              # Discord event handlers (one file per event)
  interactionCreate.js  # Routes interactions to handlers; runs provisioning middleware before dispatch
locales/
  en.json               # English locale — single source of truth for all user-facing messages
database/
  management/
    databaseManagement.js # pg.Pool singleton, executeQuery, withClient, withTransaction HOFs
    services/
      userService.js      # Domain service for discord_user CRUD; exposes getAutoDecrypt/setAutoDecrypt for the auto-decrypt user setting
      keypairService.js   # Domain service for keypair CRUD, default/daily provisioning, sharing and import; exposes findKeypairForPayload for auto-decrypt
      keymappingService.js # Domain service for keymapping CRUD (user-defined name→keypair-ID aliases); exposes renameKeymapping; removeKeymapping is blocked if the keymapping is referenced by a channelmapping
      channelmappingService.js # Domain service for channelmapping CRUD — per-channel default keypair config; exposes create/get/list/remove/edit
      passwordService.js  # Singleton scrypt helper — hashPassword, verifyPassword
  migrations/
    runner.js                              # Migration runner — applies pending SQL files in order
    up/
      001_create_discord_user.sql          # discord_user table
      002_create_keypair.sql               # keypair table
      003_create_keymapping.sql            # keymapping table
      004_add_keypair_sharing.sql          # is_shared + share_password_hash columns on keypair
      005_keypair_composite_pk.sql         # share_id column on keypair (NULL for originals; set to original UUID on imported copies)
      006_add_user_auto_decrypt.sql        # auto_decrypt BOOLEAN column on discord_user (default FALSE)
      007_create_channelmapping.sql        # channelmapping table (per-user, per-channel default keypairs)
      008_add_signing_keypair.sql         # signing_public_key + signing_private_key_enc columns on keypair
      009_channelmapping_multiple_per_channel.sql # name column, is_default column, drop unique constraint, name unique constraint, partial unique index
    down:
      004_add_keypair_sharing.down.sql     # rollback: drop sharing columns
      005_keypair_composite_pk.down.sql    # rollback: drop share_id column
      006_add_user_auto_decrypt.down.sql   # rollback: drop auto_decrypt column
      007_create_channelmapping.down.sql   # rollback: drop channelmapping table
      008_add_signing_keypair.down.sql    # rollback: drop signing columns
      009_channelmapping_multiple_per_channel.down.sql # rollback: drop name + is_default, remove non-default rows, restore unique constraint
```

---

# Core Components

| Component                                | Responsibility                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.js`                               | Bootstraps the discord.js `Client`, dynamically loads commands from `commands/` and event handlers from `events/`, then logs in.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `deploy-commands.js`                     | Standalone CLI script — reads the same `commands/` directory and registers all slash commands with Discord via the REST API. Run separately before or after deployment.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `logger.js`                              | Shared singleton logger (Winston). All modules import this directly.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `CryptoService.js`                       | Pure utility: ECDH P-256 keypair generation, ECIES hybrid message encryption (ephemeral keypair + dual wrapped session key for sender and recipient, providing forward secrecy), AES-256-GCM with AAD (ephemeral public key bound to all GCM operations), ECDSA-P256 sender authentication (signature over AAD stored in payload and verified on decrypt), sensitive buffer zeroing, private-key at-rest encryption via `KEY_ENCRYPTION_KEY`, and payload serialization (v4).                                                                                                                                                                                                                                                                                                                        |
| `EmbedBuilderFactory.js`                 | Singleton factory. `create()` returns a new `EmbedBuilder` pre-configured with the bot's default colour.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `I18nService.js`                         | Singleton internationalization service. Loads locale JSON files from `locales/`, resolves dot-separated keys via `t(key, replacements)`, and supports `{{placeholder}}` token substitution. All user-facing strings are centralised in `locales/en.json`. `setLocale(locale)` switches the active language at runtime.                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `UserProvisioning.js`                    | Singleton called once per interaction in `interactionCreate.js`. Maintains an in-memory `Map<userId, dateString>` cache; on first call each calendar day it invokes `keypairService.provisionUserKeypairs(userId)` to ensure default and daily keypairs exist, then caches the result so subsequent interactions skip the database round-trip.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `CommandValidationHelper.js`             | Singleton exposing shared validation helpers for slash commands. `validateNameOrId(interaction, name, id)` checks mutual exclusivity, sends an error embed if invalid, and returns a boolean.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `ServiceInputValidator.js`               | Singleton exposing defensive input-format guards for database service methods. Throws `Error` with `code: 'INVALID_INPUT'` on failure. `assertSnowflake(value, label)` validates a Discord snowflake ID (17–19 decimal digits); `assertUuid(value, label)` validates a UUID using `ConstantProvisioning.UUID_RE`; `assertName(value, label)` validates a non-empty string of at most 100 characters. Each public service method calls the relevant guards before touching the database.                                                                                                                                                                                                                                                                                                              |
| `MessageContextHelper.js`                | Shared singleton helper for context menu commands. `fetchTargetMessage` fetches the source message from a channel. `resolveKeypairByName` looks up a keypair by name and replies with an error embed on failure.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `Constants.js`                           | Singleton holding shared constants: `UUID_RE`, `RESERVED_NAMES`, `MAX_PLAINTEXT_LEN`. Lives in `utils/provisioning/`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `SecretsProvisioning.js`                 | Singleton that loads all application configuration at startup. Calls `dotenv` for non-sensitive values, then reads 4 Docker secret files (`APP_TOKEN`, `APP_CLIENT_ID`, `KEY_ENCRYPTION_KEY`, `POSTGRES_PASSWORD`) from `SECRETS_DIR` (`/run/secrets` in Docker; `./secrets` locally via `.env`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `databaseManagement.js`                  | Holds a `pg.Pool` singleton, exposes `executeQuery`, `pool`, `withClient`, and `withTransaction`. `withClient(fn)` acquires a pool client, passes it to `fn`, then releases it in `finally`. `withTransaction(fn)` additionally wraps `fn` in BEGIN/COMMIT with automatic ROLLBACK on error.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `userService.js`                         | Singleton service wrapping CRUD operations on the `discord_user` table. Each method acquires its own client via `withClient`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `keypairService.js`                      | Manages EC keypairs. `provisionUserKeypairs(userId)` idempotently upserts the user row, provisions a permanent default keypair, and rotates the daily keypair — all in a single transaction. Provides create/list/remove/rename/lookup/share/import operations via `withClient`. Internally uses `_findUserKeypair(client, userId, selector)` and `_guardMutableKeypair(client, userId, selector, action)` helpers to centralise lookup and default/daily guard logic. Keypairs have a single UUID primary key; imported keypairs get a fresh UUID but carry the original keypair's UUID in `share_id`, allowing decryption of messages encrypted to the original ID. `getKeypairById(id)` looks up any keypair row by UUID; callers enforce ownership constraints via the returned `user_id` field. |
| `keymappingService.js`                   | Manages user-defined keymappings (name → recipient keypair UUID). Provides create/list/remove/rename/lookup operations via `withClient`. `removeKeymapping` checks for channelmapping references before deleting.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `channelmappingService.js`               | Manages per-channel keypair configs. Each mapping has a user-unique name for easy reference. Multiple mappings are allowed per (user, channel) pair; exactly one is marked `is_default` and used by `/message encrypt` when no explicit mapping is specified. The first mapping created for a channel is automatically set as default. Stores sender keypair (required), optional receiver keypair, and optional receiver keymapping reference. Provides create/getDefault/getByName/list/remove/edit operations (identified by name). Removing the default mapping auto-promotes the oldest remaining one.                                                                                                                                                                                          |
| `encrypt.js`                             | `/message encrypt` accepts `keypair`, `receiver_keypair`, and `channelmapping` as optional. If `channelmapping` name is given, that specific mapping is used. Otherwise, if `keypair` or `receiver_keypair` is omitted, falls back to the default channel mapping for the current channel. If neither is available, an error is returned. Receiver falls back to channel mapping receiver if not provided; defaults to self-encrypt if no receiver anywhere.                                                                                                                                                                                                                                                                                                                                         |
| `settingsCommand` (`commands/settings/`) | `/settings auto-decrypt` persists the `auto_decrypt` boolean on the `discord_user` row. When enabled, the "Decrypt Message" context menu command automatically resolves the correct keypair and decrypts without showing a modal.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `passwordService.js`                     | Singleton scrypt helper. `hashPassword(password)` generates a salted hash; `verifyPassword(password, stored)` does a timing-safe comparison. Used by `keypairService` for keypair sharing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `crypto.js`                              | Pure utility module: ECDH P-256 keypair generation, ECIES hybrid message encryption (ephemeral keypair + dual wrapped session key for sender and recipient, providing forward secrecy), AES-256-GCM with AAD (ephemeral public key bound to all GCM operations), ECDSA-P256 sender authentication, sensitive buffer zeroing, private-key at-rest encryption via `KEY_ENCRYPTION_KEY`, and payload serialization (v4).                                                                                                                                                                                                                                                                                                                                                                                |

---

# Entry Points

- **`node index.js`** — runs pending DB migrations then starts the bot (also the Docker `CMD`).
- **`node deploy-commands.js`** — one-shot CLI to register/refresh slash commands with Discord. Must be run manually when commands are added or changed.
- **`npm run migrate`** — apply all pending migrations.
- **`npm run migrate:rollback [version]`** — roll back the most recent migration (or a specific version).

---

# Data Layer

- **Database**: PostgreSQL, deployed as a Docker service (`postgres:18.3`).
- **Driver**: `pg` (node-postgres) — raw SQL, no ORM.
- **Connection strategy**: A shared `pg.Pool` is used. `withClient(fn)` handles acquire/release; `withTransaction(fn)` additionally wraps in BEGIN/COMMIT/ROLLBACK.
- **Schema**: Defined in `database/migrations/up/` as numbered `.sql` files, with paired `.down.sql` files in `database/migrations/down/` for rollback.
- **Migrations**: Custom lightweight runner (`database/migrations/runner.js`). On startup it creates a `schema_migrations` table if absent, then applies each `.sql` file in `up/` not yet recorded there, in sorted order, each in its own transaction. Supports rollback via `rollbackLast()` or `rollbackMigration(version)`.

---

# Dependencies

### Internal

- All modules depend on `logger.js` for logging.
- `userService.js`, `keypairService.js`, and `keymappingService.js` depend on `databaseManagement.js`.
- `keypairService.js` depends on `utils/services/CryptoService.js` for keypair generation.
- `utils/provisioning/SecretsProvisioning.js` is required by `index.js`, `deploy-commands.js`, `CryptoService.js`, `databaseManagement.js`, and `runner.js` to load secrets at startup.
- `utils/provisioning/UserProvisioning.js` depends on `keypairService.js` and is consumed only by `events/interactionCreate.js`.
- `utils/helpers/CommandValidationHelper.js` depends on `utils/factory/EmbedBuilderFactory.js` and is consumed by keypair and keymapping subcommands that accept name/id options.
- `utils/helpers/MessageContextHelper.js` depends on `utils/factory/EmbedBuilderFactory.js` and `keypairService.js`; consumed by `decryptContext.js`.
- `utils/services/I18nService.js` is consumed by all command modules, database services, and helpers for user-facing strings. Loads `locales/en.json` by default.
- `index.js` dynamically imports everything under `commands/` and `events/` at startup.

### External

| Package      | Purpose                               |
| ------------ | ------------------------------------- |
| `discord.js` | Discord bot framework and REST client |
| `pg`         | PostgreSQL client                     |
| `dotenv`     | Environment variable loading          |
| `winston`    | Structured logging                    |

### Environment Variables

| Variable             | Description                                                                                                                                                                                  |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_TOKEN`          | Discord bot token                                                                                                                                                                            |
| `APP_CLIENT_ID`      | Discord application client ID                                                                                                                                                                |
| `DB_HOST`            | PostgreSQL host                                                                                                                                                                              |
| `DB_PORT`            | PostgreSQL port                                                                                                                                                                              |
| `DB_NAME`            | PostgreSQL database name                                                                                                                                                                     |
| `DB_USER`            | PostgreSQL user                                                                                                                                                                              |
| `DB_PASSWORD`        | PostgreSQL password                                                                                                                                                                          |
| `KEY_ENCRYPTION_KEY` | **64-character hex string (32 bytes)** — used to encrypt EC private keys at rest with AES-256-GCM. Generate with: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |

---

# Architectural Patterns

- **Event-driven**: The bot reacts to Discord gateway events. Command execution is driven by the `interactionCreate` event.
- **Command pattern**: Each subcommand is a self-contained module exporting `{ data: SlashCommandSubcommandBuilder, execute }`. Parent command files mount subcommands via `.addSubcommand(cmd.data)` and dispatch with a `switch` on `getSubcommand()`. Commands are dynamically discovered and registered in a `Collection` at startup.
- **Singleton services**: All service and utility classes export a pre-instantiated singleton (e.g. `keypairService`, `userService`, `commandValidationHelper`, `userProvisioning`).
- **Centralized provisioning middleware**: `userProvisioning.ensureProvisioned(userId)` runs once per interaction in `interactionCreate.js`, covering all command types and modals. Individual commands never call `provisionUserKeypairs` directly. The middleware uses a date-keyed in-memory cache so only the first interaction per user per calendar day hits the database.

---

# Technical Risks / Debt

- No known outstanding technical debt.
