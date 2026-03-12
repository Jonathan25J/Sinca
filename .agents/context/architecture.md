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
database/
  management/
    databaseManagement.js # Low-level DB connection and query utilities
    services/
      userService.js      # Domain service for Discord user persistence
  scripts/
    create/
      tables.sql          # SQL schema (run on container init via docker-entrypoint-initdb.d)
```

---

# Core Components

| Component | Responsibility |
|---|---|
| `index.js` | Bootstraps the discord.js `Client`, dynamically loads commands from `commands/` and event handlers from `events/`, then logs in. |
| `deploy-commands.js` | Standalone CLI script — reads the same `commands/` directory and registers all slash commands with Discord via the REST API. Run separately before or after deployment. |
| `logger.js` | Shared singleton logger (Winston). All modules import this directly. |
| `databaseManagement.js` | Creates per-request `pg.Client` instances, exposes `executeQuery`, and provides the `connectionHandling` higher-order function that wraps service methods with connect/disconnect lifecycle. |
| `userService.js` | Singleton service wrapping CRUD operations on the `discord_user` table. All methods are auto-wrapped by `connectionHandling` at module load time. |

---

# Entry Points

- **`node index.js`** — starts the bot (also the Docker `CMD`).
- **`node deploy-commands.js`** — one-shot CLI to register/refresh slash commands with Discord. Must be run manually when commands are added or changed.

---

# Data Layer

- **Database**: PostgreSQL, deployed as a Docker service (`postgres:17.2`).
- **Driver**: `pg` (node-postgres) — raw SQL, no ORM.
- **Connection strategy**: A new `pg.Client` is created and destroyed per operation via the `connectionHandling` wrapper. No connection pooling.
- **Schema**: `database/scripts/create/tables.sql` is mounted as a Docker init script (`docker-entrypoint-initdb.d`) and executed on container first-start. The file is currently empty — schema is not yet defined in source control.
- **Migrations**: No migration framework is in use.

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

- **No connection pooling**: Each database operation opens and closes a fresh TCP connection. Under moderate load this will degrade performance and exhaust database connection limits. Should be replaced with `pg.Pool`.
- **Empty schema file**: `tables.sql` is empty. The live schema is not tracked in source control, creating a risk of environment drift and making fresh deployments non-functional without manual intervention.
- **No migration system**: Schema changes have no versioning or rollback mechanism. A tool like `node-postgres-migrate` or `Flyway` should be considered.
- **Missing `interactionCreate` event handler**: The workspace only shows `events/ready.js`. Without an `interactionCreate` handler, slash commands are loaded into memory but can never be executed. This file needs to be created (or may exist but not be visible in the current workspace snapshot).
- **No command subcommand routing**: Subcommands are explicitly skipped during command loading (`SlashCommandSubcommandBuilder` check) but there is no visible routing mechanism to delegate to them.
- **Console-only logging**: Winston only writes to stdout. For production use, a file or remote transport (e.g., Datadog, Logtail) should be added.
- **No error handling on startup**: Dynamic `require()` calls for commands and events have no try/catch; a broken module will crash the process on boot.
