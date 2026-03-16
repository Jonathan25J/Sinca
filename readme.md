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
	- `/keymapping remove`: Remove a keymapping.

- **Message commands (/message ...)**:
	- `/message encrypt`: Encrypt a message using a selected keypair of your own and with a keypair from the receiver side.
	- `/message decrypt`: Decrypt a message using a selected keypair.
	- `/message decrypt-context`: Decrypt message using the app menu.

## Invite app
It's not possible to invite this app.

## Hosting
- Have [Node](https://nodejs.org/en) and [Docker Engine](https://docs.docker.com/engine/) installed
- Create a `.env` file in the root folder with the following content:
```env
# APP
APP_TOKEN=
APP_CLIENT_ID=

KEY_ENCRYPTION_KEY=

# Database
POSTGRES_DB=
POSTGRES_USER=
POSTGRES_PASSWORD=

## Internal
DB_HOST=
DB_PORT=
```
- Fill the fields with the required information, the encryption key needs to be 64-character hex string
- Run `docker compose up -d`
- Run `node deploy-commands`