# Code Quality Rules

## Consistency
- **Look at related code before making changes**: Before implementing anything, read the files that use or are used by the area being changed. Understand how similar things are done in the codebase and follow the same patterns.
- If a method signature changes, find every call site before writing any code and update them all in the same pass
- If you find yourself inventing a new pattern, ask: "Is there already a convention for this in the project?" — if yes, follow it

## Core Principles

- **Simplicity First**: Make every change as simple as possible. Impact minimal code.
- **No Laziness**: Find root causes. No temporary fixes. Senior developer standards.
- **Minimal Impact**: Changes should only touch what's necessary. Avoid introducing bugs.

## Control
- Diff behavior between main and your changes when relevant
- Ask yourself: "Would a staff engineer approve this?"

### Elegance
- For non-trivial changes: pause and ask "Is there a more elegant way?"
- If a fix feels hacky: "Knowing everything I know now, implement the elegant solution"
- Skip this for simple, obvious fixes — don't over-engineer
- Challenge your own work before presenting it

### Bugs
- When given a bug report: just fix it. Don't ask for hand-holding
- Point at logs, errors, failing tests — then resolve them
- Zero context switching required from the user

## Method Design

- **Split large methods**: Any `execute` or service method longer than ~25–30 lines must be broken into smaller, focused helper functions
- Each helper has one clear responsibility — extract, resolve, build, or send — never all of these combined
- Module-level `async function` helpers (not methods) are the correct pattern for command-file helpers
- **Helpers go below `module.exports`**: Define `module.exports = { … }` first; place all helper functions after it. Since function declarations are hoisted this works fine and keeps the exported interface prominent at the top of the file
- **Every method must be documented**: Every method in a class or module.exports must have a JSDoc comment (`/** … */`) describing its purpose, parameters (`@param`), and return value (`@returns`) where non-obvious. Private helpers (module-level `async function`) must at minimum have a one-line doc comment.

## Discord Embed Content

- **Avoid backtick code notation in embed field values for listings**: In list or create success embeds (e.g. `keypair list`, `keypair create`), show names and IDs as plain text — do not wrap them in backticks or code fences. Backtick formatting clutters the output unnecessarily when the field label already provides context.
- **Use backticks only for inline parameter references and error context**: In error or validation messages it is appropriate to use `` `name` `` or `` `id` `` backtick notation when referencing the exact user-supplied value or option name that caused the error (e.g. `You don't have a keypair named \`${name}\`.` or `Provide either a \`name\` or an \`id\`.`).

## Module / Class Exports

- Every service class and utility class **must export a class instance** (singleton), never bare functions
  - ✅ `const myService = new MyService(); module.exports = myService;`
  - ❌ `module.exports = { myMethod() {} }`
- Define a class, instantiate it at the bottom, export the instance
- Reference patterns: `keypairService.js`, `userService.js`, `embedBuilder.js`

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

- Always `deferReply` at the top of every `execute` for commands that do async work
- Ephemeral replies for private/sensitive output (key listings, decrypted content)
- Non-ephemeral for public output (encrypted messages meant to be shared by others)

## Database Migrations

- Forward migrations go in `database/migrations/up/` as `NNN_<description>.sql`
- Rollback migrations go in `database/migrations/down/` as `NNN_<description>.down.sql`
- Number sequentially; never rename or renumber existing migration files
