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
| `model`, `effort` | the default for the agent's runs, from `model-selection.md`. A queue row may raise it for one run |
| `skills` | the only skills the runtime enables for this agent's runs |
| `owns` | repo-relative paths only this agent writes. `{slug}` is the company slug, a trailing `/` covers a directory and `*` stands for one path segment. When two cards match a path, the longer pattern owns it, so intel's `research/content/*/findings.md` sits inside content's `research/content/`. The runtime locks them for a run and denies writes anywhere else, except the two ledgers, which any agent appends to |
| `channel` | the Slack channel name for direct requests |

`model` takes Claude Code's aliases only. Where `model-selection.md` names a cheaper vendor for a
skill, the card says so in its body; the runtime runs Claude.

Instance settings (times, Slack channel IDs, which agents are on, spend caps) are not here. They are
company data in `research/<slug>/team/roster.yaml`, which never goes upstream.

## Adding an agent

Write `.cline/agents/<name>.md`, add its row to the roster table in `agent-team.md`, and symlink it:
`ln -s ../../.cline/agents/<name>.md .claude/agents/<name>.md`, then `git add -f` the link, because
`.claude/` is otherwise ignored.
