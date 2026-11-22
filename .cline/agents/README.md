# Agent cards

One card per member of the agent team. The rules every card obeys are
`.cline/shared/references/agent-team.md`; read that first. A card says what one agent may load, what
it alone may write, what it does at each autonomy class, and what it is measured on.

The cards are Claude Code subagent files, so the same file loads in an interactive session (through
the `.claude/agents/` symlinks) and in the team runtime (`control-panel/team/`, which reads the
frontmatter). The frontmatter fields:

| Field | Meaning |
|---|---|
| `name` | the agent's id, used in queue rows, run branches and Slack |
| `description` | one line, shown to Claude Code when it picks a subagent |
| `model`, `effort` | for a local Claude Code session that uses the card as a subagent. The team runtime ignores both and picks the model tier from the skill (`control-panel/team/tiers.ts`) |
| `skills` | the only skills the runtime enables for this agent's runs |
| `owns` | repo-relative paths only this agent writes. `{slug}` is the company slug, a trailing `/` covers a directory and `*` stands for one path segment. When two cards match a path, the longer pattern owns it, so intel's `research/content/*/findings.md` sits inside content's `research/content/`. The runtime locks them for a run and denies writes anywhere else, except the two ledgers, which any agent appends to. The `#hq` router reads it too, so a message about an owned file reaches its owner, and a run that gets one anyway passes it on with `hand_off` |
| `channel` | the Slack channel name for direct requests |
| `parked`, `successor` | `parked: true` keeps a card on disk but out of the team: it owns nothing at run time and is never enabled. `successor` names the card that takes its work, so a queue row, request, trusted route, thread or channel naming the parked card reaches the successor (`activeAgent` in `control-panel/team/roster.ts`). `enablement` is parked with `successor: campaigns`. A card deleted outright keeps its routing in `RETIRED` in the same file |

`model` takes Claude Code's aliases only, and every card says `opus` at `medium`. A team run picks
its model from two tiers in `control-panel/team/tiers.ts`: quality (Opus 5.5, medium) for every step
the user reads or decides on, and mechanical (Haiku 5.5, low) only for steps with no judgment in them.
A queue row may raise a run to quality and never lower it. The rule is the user's, set 2026-11-03,
and `model-selection.md` records it.

Instance settings (times, Slack channel IDs, which agents are on, spend caps) are not here. They are
company data in `research/<slug>/team/roster.yaml`, which never goes upstream.

## Adding an agent

Write `.cline/agents/<name>.md`, add its row to the roster table in `agent-team.md`, and symlink it:
`ln -s ../../.cline/agents/<name>.md .claude/agents/<name>.md`, then `git add -f` the link, because
`.claude/` is otherwise ignored.
