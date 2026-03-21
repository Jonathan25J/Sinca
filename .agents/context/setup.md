# Project Setup

## Prerequisites

- Node.js 23.5+
- Docker & Docker Compose (for PostgreSQL)

## Running Locally

```bash
# Start the database
docker compose up -d database

# Install dependencies
npm install

# Copy environment template and fill in values
cp .env.example .env

# Register slash commands with Discord (run once, or after adding/changing commands)
node deploy-commands.js

# Start the bot
node index.js
```

## Database Migrations

```bash
npm run migrate                   # Apply all pending migrations
npm run migrate:rollback          # Roll back the most recent migration
npm run migrate:rollback <N>      # Roll back to a specific migration version
```

## Environment Variables

| Variable             | Description                                                                                                                                                                 |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_TOKEN`          | Discord bot token                                                                                                                                                           |
| `APP_CLIENT_ID`      | Discord application client ID                                                                                                                                               |
| `DB_HOST`            | PostgreSQL host                                                                                                                                                             |
| `DB_PORT`            | PostgreSQL port                                                                                                                                                             |
| `DB_NAME`            | PostgreSQL database name                                                                                                                                                    |
| `DB_USER`            | PostgreSQL user                                                                                                                                                             |
| `DB_PASSWORD`        | PostgreSQL password                                                                                                                                                         |
| `KEY_ENCRYPTION_KEY` | **64-character hex string (32 bytes)** — used to encrypt EC private keys at rest. Generate with: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |

## Docker Deployment

```bash
# Build and start all services (bot + postgres)
docker compose up --build

# Run migrations inside the bot container
docker compose exec app npm run migrate
```
