# Code Quality Rules

## Mindset

- **Simplicity First**: Make every change as simple as possible. Impact minimal code.
- **Find root causes**: No temporary fixes. If something is broken, understand why — don't paper over it.
- **Minimal Impact**: Changes should only touch what's necessary. Avoid introducing bugs.

## Understanding Before Writing

- **Understand the full task before writing any code**: Trace through all related code paths — commands, utilities, services, and the data flow between them — to understand the complete scope of the change. Never assume a single file is self-contained.
- Read every file that interacts with the area being changed before touching it.
- Consider side effects on callers, downstream consumers, and data contracts (e.g. payload shapes, function signatures).
- If a change touches a shared utility, identify all call sites and verify they are updated consistently.

## Uniformity

- **Look at related code before making changes**: Before implementing anything, read the files that use or are used by the area being changed. Understand how similar things are done and follow the same patterns.
- **When a new pattern or convention is introduced, update all existing code to match it in the same pass**: Do not leave old-style code untouched simply because it wasn't the direct subject of the change.
- This applies to: import style, method signatures, naming conventions, and any shared utility usage.
- If a method signature changes, find every call site before writing any code and update them all in the same pass.
- If you find yourself inventing a new pattern, ask: "Is there already a convention for this in the project?" — if yes, follow it.

## Code Quality

- For non-trivial changes: pause and ask "Is there a more elegant way?"
- If a fix feels hacky: "Knowing everything I know now, implement the elegant solution."
- Skip this for simple, obvious fixes — don't over-engineer.
- Diff behavior between main and your changes when relevant.
- Ask yourself: "Would a staff engineer approve this?" — and challenge your own work before presenting it.

## Bug Handling

- When given a bug report: just fix it. Don't ask for hand-holding.
- Point at logs, errors, failing tests — then resolve them.
- Zero context switching required from the user.

## Method Design

- **Split large methods**: Any `execute` or service method longer than ~25–30 lines must be broken into smaller, focused helper functions.
- Each helper has one clear responsibility — extract, resolve, build, or send — never all of these combined.
- Module-level `async function` helpers (not methods) are the correct pattern for command-file helpers.
- **Helpers go below `module.exports`**: Define `module.exports = { … }` first; place all helper functions after it. Since function declarations are hoisted this works fine and keeps the exported interface prominent at the top of the file.

## Documentation

- **Every method must be documented**: Every method in a class or `module.exports` must have a JSDoc comment (`/** … */`) describing its purpose, parameters (`@param`), and return value (`@returns`) where non-obvious.
- Private helpers (module-level `async function`) must at minimum have a one-line doc comment.

## Preserving Existing Functionality

- **Never remove or change existing functionality without explicit user approval**.
- If a new feature requires changing how an existing feature works, **ask first** before implementing.
- Implementing a new requirement does not grant permission to simplify, remove, or alter adjacent behaviour.
- When in doubt, keep the old behaviour and add the new behaviour alongside it.

## Testing

- **Update tests when changing code**: Every code change that affects behaviour must include corresponding test updates. If you change a function signature, fix a bug, or alter logic, update the test that covers it in the same pass.
- **Write tests for new code**: Every new function, command, or service method introduced must be accompanied by tests covering the happy path and all meaningful error/variant branches.
- **Minimum 90% coverage**: All four Jest coverage metrics — statements, branches, functions, and lines — must remain at or above 90% at all times. Run `npm test -- --coverage` to verify before delivering changes.
- **All tests must pass before delivery**: Never deliver changes that leave the test suite in a broken state. If existing tests fail after a change, fix them in the same pass — do not leave failures unresolved.
- **Follow existing test conventions**: Mirror the patterns used in adjacent test files — jest.mock placement, `beforeEach` setup, `makeInteraction`/`makeEmbed` helpers, and assertion style.
- **Test-related files belong in `tests/`**: All test helpers, mock factories, and `__mocks__` directories must live inside the `tests/` folder. No test infrastructure may be placed in `utils/`, `commands/`, or any other source folder.

