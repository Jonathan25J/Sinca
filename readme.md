<img align="right" src="./assets/images/icons/app-icon.jpg" width=200 height=200>

# Sinca

[![Release](https://img.shields.io/github/release/Jonathan25J/Sinca.svg)](https://github.com/Jonathan25J/Sinca/releases/latest)
[![License](https://img.shields.io/github/license/Jonathan25J/Sinca.svg)](https://github.com/Jonathan25J/Sinca/blob/main/LICENSE)
[![Build](https://github.com/Jonathan25J/Sinca/actions/workflows/docker-compose.yml/badge.svg)](https://github.com/Jonathan25J/Sinca/actions/workflows/docker-compose.yml)
[![Tests](https://github.com/Jonathan25J/Sinca/actions/workflows/test.yml/badge.svg)](https://github.com/Jonathan25J/Sinca/actions/workflows/test.yml)
![!JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=000&)

The Sinca app allows users to encrypt their messages on Discord. Users can create keypairs to encrypt and decrypt messages and also share them with others to create protected groupchats. The user will have by default two keypairs: default and daily. The default keypair is simply the default keypair and the daily keypair will change every day. It's not possible to remove these keypairs.

> **Disclaimer:**
>
> - Use this app at your own risk
> - The raw content of a message is still send to Discord via a slash command, so if Discord stores slash command data then it could retrieve the original message
> - **The app is largely made with AI to experiment with it. All the code is personally reviewed but that doesn't change the fact that it is still generated with AI**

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
  - `/keymapping edit`: Edit the name of a existing keymapping.

- **Channel mapping commands (/channelmapping ...)**:
  - `/channelmapping create`: Create a named channel mapping with sender (and optional receiver) keypairs for a channel. The first mapping per channel is automatically the default, used by `/message encrypt` when no keypair is specified.
  - `/channelmapping list`: List existing channel mappings.
  - `/channelmapping remove`: Remove a channel mapping. If the removed mapping was the default, the oldest remaining channelmapping is promoted.
  - `/channelmapping edit`: Update the sender keypair, receiver keypair, clear the receiver, or set a mapping as the new default.

- **Message commands (/message ...)**:
  - `/message encrypt`: Encrypt a message. Provide content only when a channel mapping is configured; otherwise also supply a sender keypair and optional receiver keypair. Optionally specify a `channelmapping` name to use a non-default channel mapping.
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

### 1. Create a Discord application and bot

1. Go to the [Discord Developer Portal](https://discord.com/developers/applications) and create a new application if you don't have one.
2. Open the **Bot** tab and click **Reset Token** to generate a bot token. Copy it because this the `APP_TOKEN` you are gonna need.
3. On the **OAuth2** tab, copy the **Client ID**, this is in this application your `APP_CLIENT_ID`.
4. Under **Bot**, enable the **Message Content Intent** if the bot should read message content.

### 2. Clone the repository

1. Go to the preferred storing location for this app on your computer.
2. Open the terminal and execute: `git clone https://github.com/Jonathan25J/Sinca.git`.
3. Then use `cd Sinca` to go to the new folder.

### 3. Install Node.js dependencies

1. Open the terminal again and run `npm install`.

### 4. Generate KEY_ENCRYPTION_KEY

1. Every keypair is encrypted with a `KEY_ENCRYPTION_KEY`, you can create one with: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. It's important to keep this value a secret because losing it makes all stored private keys unrecoverable.

### 5. Create the secrets directory

1. Sensitive values are read from individual files in a `secrets/` directory. Create the directory and write one value per file (no trailing newline needed). You can do this manually or use the following code:

Linux:

```sh
mkdir secrets
echo -n "your-bot-token"          > secrets/app_token
echo -n "your-client-id"          > secrets/app_client_id
echo -n "your-kek-hex-string"    > secrets/key_encryption_key
echo -n "your-db-password"        > secrets/postgres_password
```

Windows (PowerShell):

```powershell
New-Item -ItemType Directory secrets
"your-bot-token"       | Set-Content secrets/app_token          -NoNewline
"your-client-id"       | Set-Content secrets/app_client_id      -NoNewline
"your-kek-hex-string"  | Set-Content secrets/key_encryption_key -NoNewline
"your-db-password"     | Set-Content secrets/postgres_password  -NoNewline
```

### 6. Create the .env file

1. Non-sensitive configuration lives in `.env` at the project root. `SECRETS_DIR` tells the app where to find the secret files locally (Docker Compose mounts them at `/run/secrets` automatically). The `.env` file needs to look like this:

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

### 7. Start the services

1. Start the services in the Docker compose in the terminal with: `docker compose up -d`. This starts the Discord app and the PostgreSQL database container. Database migrations run automatically here on startup.

### 8. Register slash commands

1. The app uses slash commands to function, these needs to be registered before hand. You can do this with: `node deploy-commands.js`. It's important to run this command again if you later add your own slash commands too.
2. You can now use the app!
