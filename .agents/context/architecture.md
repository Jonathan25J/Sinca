# Architecture Overview

Sinca is a Discord bot built with Node.js and discord.js v14. It listens for slash command interactions from Discord users and persists user data in a PostgreSQL database. The bot is containerized and designed to run alongside its database via Docker Compose.

---

# Technologies

- **Runtime**: Node.js 23.5
- **Discord integration**: discord.js v14
- **Database**: PostgreSQL 17.2 (via `pg` driver — no ORM)
- **Logging**: Winston (console transport only)
- **Configuration**: dotenv (`.env` file)
- **Containerization**: Docker + Docker Compose
- **Linting**: ESLint 9

---

# Project Structure

```
index.js                  # Application entry point — bootstraps client, commands, and events
deploy-commands.js        # CLI utility — registers slash commands with the Discord API
logger.js                 # Shared Winston logger instance
commands/
  utility/                # Slash command modules (one file per command)
events/
  ready.js                # Discord event handlers (one file per event)
  interactionCreate.js    # Routes slash command interactions to their handler
database/
  management/
    databaseManagement.js # pg.Pool singleton, executeQuery, and connectionHandling HOF
    services/
      userService.js      # Domain service for Discord user persistence
  migrations/
    runner.js             # Migration runner — applies pending .sql files in order
    001_create_discord_user.sql  # Initial schema: discord_user table
```

---

# Core Components

| Component | Responsibility |
|---|---|
| `index.js` | Bootstraps the discord.js `Client`, dynamically loads commands from `commands/` and event handlers from `events/`, then logs in. |
| `deploy-commands.js` | Standalone CLI script — reads the same `commands/` directory and registers all slash commands with Discord via the REST API. Run separately before or after deployment. |
| `logger.js` | Shared singleton logger (Winston). All modules import this directly. |
| `databaseManagement.js` | Holds a `pg.Pool` singleton, exposes `executeQuery`, and provides the `connectionHandling` higher-order function that wraps service methods with pool acquire/release lifecycle. |
| `userService.js` | Singleton service wrapping CRUD operations on the `discord_user` table. All methods are auto-wrapped by `connectionHandling` at module load time. |

---

# Entry Points

- **`node index.js`** — runs pending DB migrations then starts the bot (also the Docker `CMD`).
- **`node deploy-commands.js`** — one-shot CLI to register/refresh slash commands with Discord. Must be run manually when commands are added or changed.
- **`node database/migrations/runner.js`** (or `npm run migrate`) — standalone CLI to apply pending migrations.

---

# Data Layer

- **Database**: PostgreSQL, deployed as a Docker service (`postgres:17.2`).
- **Driver**: `pg` (node-postgres) — raw SQL, no ORM.
- **Connection strategy**: A shared `pg.Pool` is used; `connectionHandling` acquires a client from the pool and releases it after each operation.
- **Schema**: Defined in `database/migrations/` as numbered `.sql` files.
- **Migrations**: Custom lightweight runner (`database/migrations/runner.js`). On startup it creates a `schema_migrations` table if absent, then applies each `.sql` file not yet recorded there, in sorted order, each in its own transaction.

---

# Dependencies

### Internal
- All modules depend on `logger.js` for logging.
- `userService.js` depends on `databaseManagement.js` for connection and query primitives.
- `index.js` dynamically imports everything under `commands/` and `events/` at startup.

### External
| Package | Purpose |
|---|---|
| `discord.js` | Discord bot framework and REST client |
| `pg` | PostgreSQL client |
| `dotenv` | Environment variable loading |
| `winston` | Structured logging |

---

# Architectural Patterns

- **Event-driven**: The bot reacts to Discord gateway events. Command execution is driven by the `interactionCreate` event.
- **Command pattern**: Each slash command is a self-contained module exposing `{ data, execute }`. Commands are dynamically discovered and registered in a `Collection` at startup.
- **Decorator / Higher-order function**: `connectionHandling` automatically wraps all `UserService` prototype methods with DB connect/disconnect logic, keeping service methods free of connection boilerplate.
- **Singleton services**: `userService` is exported as a pre-instantiated singleton.

---

# Technical Risks / Debt
- **Console-only logging**: Winston only writes to stdout. For production use, a file or remote transport (e.g., Datadog, Logtail) should be added.
- **No migration rollback**: The custom migration runner applies migrations but has no down/rollback mechanism. Reverting a bad migration requires manual SQL.
