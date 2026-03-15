# General Rules

## Subagents
- Use subagents liberally to keep main context window clean
- Offload research, exploration, and parallel analysis to subagents
- For complex problems, throw more compute at it via subagents
- One task per subagent for focused execution

## Self-Improvement Loop
- After ANY correction from the user: update `.agents/tasks/lessons.md` with the pattern
- Write rules for yourself that prevent the same mistake
- Ruthlessly iterate on these lessons until mistake rate drops
- Review lessons at session start for the relevant project

## Before Making Changes
- **Understand the full task before writing any code**: Trace through all related code paths — commands, utilities, services, and the data flow between them — to understand the complete scope of the change. Never assume a single file is self-contained.
- Read every file that interacts with the area being changed before touching it
- Consider side effects on callers, downstream consumers, and data contracts (e.g. payload shapes, function signatures)
- If a change touches a shared utility (e.g. `crypto.js`), identify all call sites and verify they are updated consistently

## Preserving Existing Functionality
- **Never remove or change existing functionality without explicit user approval**
- If a new feature requires changing how an existing feature works, **ask first** before implementing
- Implementing a new requirement does not grant permission to simplify, remove, or alter adjacent behaviour
- When in doubt, keep the old behaviour and add the new behaviour alongside it

## Update Old Code
- **When a new pattern or convention is introduced, update all existing code to match it in the same pass**: Do not leave old-style code untouched simply because it wasn't the direct subject of the change. If you fix how constants are imported, fix every file that still imports them the old way. If a method signature is simplified, update every call site.
- This applies to: import style, method signatures, naming conventions, and any shared utility usage.

## Update
Update the following files after making any changes:
- `.agents/context/architecture.md`

When updating any file in `.agents/`:
- **Read first, then update**: Always read the full current content before making any edits
- **Update in place, don't append**: Modify existing sections where the information already lives. Do not add new top-level sections for topics already covered elsewhere in the file
- **Headers must match what exists**: Only add a new section if the topic has no natural home in any existing section
- **Only document what is in the repo**: Never add documentation for features that have not yet been implemented