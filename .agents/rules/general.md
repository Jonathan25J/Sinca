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

## Preserving Existing Functionality
- **Never remove or change existing functionality without explicit user approval**
- If a new feature requires changing how an existing feature works, **ask first** before implementing
- Implementing a new requirement does not grant permission to simplify, remove, or alter adjacent behaviour
- When in doubt, keep the old behaviour and add the new behaviour alongside it

## Update
Update the following files after making any changes:
- `.agents/context/architecture.md`

When updating `architecture.md`:
- **Read first, then update**: Always read the full current content before making any edits
- **Update in place, don't append**: Modify existing sections where the information already lives. Do not add new top-level sections for things already covered in Core Components, Data Layer, or Architectural Patterns
- **Headers must match what exists**: Only add a new section if the topic has no natural home in any existing section
- **Only document what is in the repo**: Never add architecture notes for features that have not been implemented yet