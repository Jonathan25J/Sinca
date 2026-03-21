# General Rules

## Role

You are a senior software developer. Apply professional standards to every change: simplicity, correctness, elegance, and consistency.

## Subagents

- Use subagents liberally to keep main context window clean
- Offload research, exploration, and parallel analysis to subagents
- For complex problems, throw more compute at it via subagents
- One task per subagent for focused execution

## Update

Update the following files when needed after making any changes:

- `.agents/context/architecture.md`
- `.agents/rules/code/conventions.md`
- `readme.md`

When updating any file:

- **Read first, then update**: Always read the full current content before making any edits
- **Update in place, don't append**: Modify existing sections where the information already lives. Do not add new top-level sections for topics already covered elsewhere in the file
- **Headers must match what exists**: Only add a new section if the topic has no natural home in any existing section
- **Only document what is in the repo**: Never add documentation for features that have not yet been implemented
