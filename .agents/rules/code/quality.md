# Code Quality Rules

## Core Principles

- **Simplicity First**: Make every change as simple as possible. Impact minimal code.
- **No Laziness**: Find root causes. No temporary fixes. Senior developer standards.
- **Minimal Impact**: Changes should only touch what's necessary. Avoid introducing bugs.

## Before Making Changes
- **Understand the full task before writing any code**: Trace through all related code paths — commands, utilities, services, and the data flow between them — to understand the complete scope of the change. Never assume a single file is self-contained.
- Read every file that interacts with the area being changed before touching it
- Consider side effects on callers, downstream consumers, and data contracts (e.g. payload shapes, function signatures)
- If a change touches a shared utility (e.g. `crypto.js`), identify all call sites and verify they are updated consistently

## Update Old Code
- **When a new pattern or convention is introduced, update all existing code to match it in the same pass**: Do not leave old-style code untouched simply because it wasn't the direct subject of the change. If you fix how constants are imported, fix every file that still imports them the old way. If a method signature is simplified, update every call site.
- This applies to: import style, method signatures, naming conventions, and any shared utility usage.

## Control

- Diff behavior between main and your changes when relevant.
- Ask yourself: "Would a staff engineer approve this?"

## Elegance

- For non-trivial changes: pause and ask "Is there a more elegant way?"
- If a fix feels hacky: "Knowing everything I know now, implement the elegant solution."
- Skip this for simple, obvious fixes — don't over-engineer.
- Challenge your own work before presenting it.

## Bugs

- When given a bug report: just fix it. Don't ask for hand-holding.
- Point at logs, errors, failing tests — then resolve them.
- Zero context switching required from the user.

## Consistency

- **Look at related code before making changes**: Before implementing anything, read the files that use or are used by the area being changed. Understand how similar things are done in the codebase and follow the same patterns.
- If a method signature changes, find every call site before writing any code and update them all in the same pass.
- If you find yourself inventing a new pattern, ask: "Is there already a convention for this in the project?" — if yes, follow it.

## Method Design

- **Split large methods**: Any `execute` or service method longer than ~25–30 lines must be broken into smaller, focused helper functions.
- Each helper has one clear responsibility — extract, resolve, build, or send — never all of these combined.
- Module-level `async function` helpers (not methods) are the correct pattern for command-file helpers.
- **Helpers go below `module.exports`**: Define `module.exports = { … }` first; place all helper functions after it. Since function declarations are hoisted this works fine and keeps the exported interface prominent at the top of the file.

## Documentation

- **Every method must be documented**: Every method in a class or `module.exports` must have a JSDoc comment (`/** … */`) describing its purpose, parameters (`@param`), and return value (`@returns`) where non-obvious.
- Private helpers (module-level `async function`) must at minimum have a one-line doc comment.

## Preserving Existing Functionality
- **Never remove or change existing functionality without explicit user approval**
- If a new feature requires changing how an existing feature works, **ask first** before implementing
- Implementing a new requirement does not grant permission to simplify, remove, or alter adjacent behaviour
- When in doubt, keep the old behaviour and add the new behaviour alongside it
