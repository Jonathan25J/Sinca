<img align="right" src="./assets/images/icons/app-icon.jpg" width=200 height=200>

# Sinca

[![Release](https://img.shields.io/github/release/Jonathan25J/Sinca.svg)](https://github.com/Jonathan25J/Sinca/releases/latest)
[![License](https://img.shields.io/github/license/Jonathan25J/Sinca.svg)](https://github.com/Jonathan25J/Sinca/blob/main/LICENSE)
[![Build](https://github.com/Jonathan25J/Sinca/actions/workflows/docker-compose.yml/badge.svg)](https://github.com/Jonathan25J/Sinca/actions/workflows/docker-compose.yml)
![!JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=000&)

The Sinca app allows users to encrypt their messages on Discord. Users can create keypairs to encrypt and decrypt messages and also share them with others to create protected groupchats. The user will have by default two keypairs: default and daily. The default keypair is simply the default keypair and the daily keypair will change every day. It's not possible to remove these keypairs.

> **Disclaimer:**
> - The raw content of a message is still send to discord via a slash command, so if discord stores slash command data then it could retrieve the original message
> - The app is largely made with AI to experiment with it. All the code is personally reviewed but that doesn't change the fact that it is still generated with AI


## Commands Overview

-- **deploy-commands**: Register and deploy the bot's slash commands to Discord.

- **Keypair commands (/keypair ...)**:
	- `/keypair create`: Create a new named keypair.
	- `/keypair edit`: Edit the name of a existing keypair (e.g., rename).
	- `/keypair list`: List all the user created keypairs.
	- `/keypair remove`: Remove a non-default, non-daily keypair.
	- `/keypair export`: Export a keypair (including encrypted private key) for backup.
	- `/keypair import`: Import a shared keypair with password.
	- `/keypair share`: Share a password-protected keypair.
	- `/keypair stopShare`: Stop sharing a previously shared keypair.

- **Keymapping commands (/keymapping ...)**:
	- `/keymapping create`: Create a keymapping: making an alias for the id of another users keypair.
	- `/keymapping list`: List existing keymappings.
	- `/keymapping remove`: Remove a keymapping (blocked if the keymapping is in use by a channel mapping).
	- `/keymapping rename`: Rename an existing keymapping.

- **Channel mapping commands (/channelmapping ...)**:
	- `/channelmapping create`: Set default sender (and optional receiver) keypairs for a channel, so `/message encrypt` only requires the message content.
	- `/channelmapping list`: List existing channel mappings.
	- `/channelmapping remove`: Remove the channel mapping for a channel.
	- `/channelmapping edit`: Update the sender keypair, receiver keypair, or clear the receiver of an existing channel mapping.

- **Message commands (/message ...)**:
	- `/message encrypt`: Encrypt a message. Provide content only when a channel mapping is configured; otherwise also supply a sender keypair and optional receiver keypair.
	- `/message decrypt`: Decrypt a message using a selected keypair.
	- `/message decrypt-context`: Decrypt message using the app menu.

- **Settings commands (/settings ...)**:
	- `/settings auto-decrypt`: Enable or disable automatic keypair resolution when decrypting via the context menu.

## Invite app
It's not possible to invite this app.

## Hosting

### Prerequisites
- [Node.js](https://nodejs.org/en) (v20 or later)
- [Docker Engine](https://docs.docker.com/engine/) with Docker Compose

### 1 — Create a Discord application and bot
1. Go to the [Discord Developer Portal](https://discord.com/developers/applications) and create a new application.
2. Open the **Bot** tab and click **Reset Token** to generate a bot token. Copy it — this is your `APP_TOKEN`.
3. On the **OAuth2** tab, copy the **Client ID** — this is your `APP_CLIENT_ID`.
4. Under **Bot**, enable the **Message Content Intent** if the bot should read message content.

### 2 — Clone the repository
```sh
git clone https://github.com/Jonathan25J/Sinca.git
cd Sinca
```

### 3 — Install Node.js dependencies
```sh
npm install
```

### 4 — Generate KEY_ENCRYPTION_KEY
The `KEY_ENCRYPTION_KEY` is a 64-character hex string (32 bytes) used to encrypt private keys at rest. Generate one with:
```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
Keep this value secret and back it up — losing it makes all stored private keys unrecoverable.

### 5 — Create the secrets directory
Sensitive values are read from individual files in a `secrets/` directory. Create the directory and write one value per file (no trailing newline needed, but one is fine):

```sh
mkdir secrets
echo -n "your-bot-token"          > secrets/app_token
echo -n "your-client-id"          > secrets/app_client_id
echo -n "your-kek-hex-string"    > secrets/key_encryption_key
echo -n "your-db-password"        > secrets/postgres_password
```

On Windows (PowerShell):
```powershell
New-Item -ItemType Directory secrets
"your-bot-token"       | Set-Content secrets/app_token          -NoNewline
"your-client-id"       | Set-Content secrets/app_client_id      -NoNewline
"your-kek-hex-string"  | Set-Content secrets/key_encryption_key -NoNewline
"your-db-password"     | Set-Content secrets/postgres_password  -NoNewline
```

### 6 — Create the .env file
Non-sensitive configuration lives in `.env` at the project root. `SECRETS_DIR` tells the app where to find the secret files locally (Docker Compose mounts them at `/run/secrets` automatically):

```env
# Application
SECRETS_DIR=./secrets

# Database (non-sensitive)
POSTGRES_DB=sinca
POSTGRES_USER=sinca

## Internal
DB_HOST=postgres
DB_PORT=5432
```

### 7 — Start the services
```sh
docker compose up -d
```
This starts PostgreSQL and the bot container. Database migrations run automatically on startup.

### 8 — Register slash commands
Run this once (and again whenever commands are added or changed):
```sh
node deploy-commands.js
```