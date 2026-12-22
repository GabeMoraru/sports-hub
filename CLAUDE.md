# Notes for agents

@CLAUDE-KIT.md

The base's conventions are above (CLAUDE-KIT.md, shared by every app made from the base). This file is the app's own:
what it is, its rules and its exceptions. Product and look: PRODUCT.md, DESIGN.md. Commands and layout: README.md.

## This app

Sports Hub is a private, no-money sportsbook for friends and family (about 10 to 50 people): real prices, a fresh
1,000-chip bankroll each week, a seven-week season and playoffs. iPhone first, opened from the Home Screen.

- Contract between the parts (types, data paths, server calls, who owns which folder): docs/architecture.md. Read it
  before changing anything that crosses a folder.
- Rules: `src/model/`, pure and shared with the server. `src/model/types.ts` is the shared vocabulary.
- Server: `functions/` (Firebase). It alone writes chips, bets and lines; the phone only asks.
- Screens reach data only through the hub store in `src/app/`, which runs on sample data when Firebase is not set up.
- Use real sportsbook words in the interface: bankroll, bet slip, to win, push, void, suspended, odds changed.
- No groups: anyone who signs up picks a username and competes against everyone. The interface never says "club".
- Never: anything sold, sportsbook links or logos, notifications that push someone to bet after losing.
- The repository is public: no keys, no real people's names or emails, no recorded personal data.

## Design work uses Impeccable

The Impeccable skill is in `.claude/skills/impeccable/`. Use it whenever it is relevant, not only when asked: new screens, layout, type, color, motion, 3D moments, interface copy, onboarding, empty and error states, accessibility, and performance.

- **Load it before editing UI.** Invoke the `impeccable` skill, then follow the playbook it names for the task.
- **Subagents use it too.** A prompt for any subagent that touches UI must tell it to invoke the `impeccable` skill first and name the command that fits. Subagents do not see the conversation.
- **Common picks:** `init` and `shape` before building; `layout`, `typeset`, `clarify` while building screens; `animate`, `overdrive`, `delight` for signature moments; `onboard` for first run; `critique`, `audit`, `polish` before a UI pull request is called done.
- **Not for** the rules engine, server code, or odds adapters.

## Updating Impeccable

Copied from https://github.com/pbakaus/impeccable (Apache 2.0). The version is at the top of its `SKILL.md`. Do not edit the copied files; replace the folder and `.claude/agents/impeccable-*.md` with a newer release instead. The design hook is on (`.claude/settings.json`): act on what it reports, or record a narrow exception with a reason.
