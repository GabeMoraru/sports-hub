# Sports Hub

A private, no-money sportsbook for one club of friends. It is an iPhone-first web app opened from the Home Screen.

## Design work uses Impeccable

The Impeccable skill is in `.claude/skills/impeccable/`. Use it whenever it is relevant, not only when asked: new screens, layout, type, color, motion, 3D moments, interface copy, onboarding, empty and error states, accessibility, and performance.

- **Load it before editing UI.** Invoke the `impeccable` skill, then follow the playbook it names for the task.
- **Subagents use it too.** A prompt for any subagent that touches UI must tell it to invoke the `impeccable` skill first and name the command that fits. Subagents do not see the conversation.
- **Common picks:** `init` and `shape` before building; `layout`, `typeset`, `clarify` while building screens; `animate`, `overdrive`, `delight` for signature moments; `onboard` for first run; `critique`, `audit`, `polish` before a UI pull request is called done.
- **Not for** the rules engine, server code, or odds adapters.

## Updating Impeccable

Copied from https://github.com/pbakaus/impeccable (Apache 2.0). The version is at the top of its `SKILL.md`. Do not edit the copied files; replace the folder and `.claude/agents/impeccable-*.md` with a newer release instead. The optional design hook is not installed.
