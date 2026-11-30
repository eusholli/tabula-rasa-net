# Agent cards

One card per member of the agent team. The rules every card obeys are
`.cline/shared/references/agent-team.md`; read that first. A card says what one agent may load, what
it alone may write, what it does at each autonomy class, and what it is measured on.

The cards are Claude Code subagent files, so the same file loads in an interactive session (through
the `.claude/agents/` symlinks) and in the team runtime (`control-panel/team/`, which reads the
frontmatter). The frontmatter fields:

| Field | Meaning |
|---|---|
| `name` | the agent's id, used in run branches, the run log, schedule entries and Slack |
| `description` | one line, shown to Claude Code when it picks a subagent |
| `model`, `effort` | for a local Claude Code session that uses the card as a subagent. The team runtime ignores both and picks the model tier from the skill (`control-panel/team/tiers.ts`) |
| `skills` | the only skills the runtime enables for this agent's runs |
| `owns` | repo-relative paths only this agent writes. `{slug}` is the company slug, a trailing `/` covers a directory and `*` stands for one path segment. When two cards match a path, the longer pattern owns it, so brand's `website/src/app/globals.css` sits inside web's `website/`. That is the one nesting `roster.test.ts` allows; any other overlap fails the test. The runtime locks them for a run and denies writes anywhere else, except the two ledgers, which any agent appends to. The `#hq` router reads it too, so a message about an owned file reaches its owner, and a run that gets one anyway passes it on with `hand_off` |
| `channel` | the Slack channel name for direct requests. A card may share `hq` (performance does), and is then reached there by name: "Performance: ..." |
| `parked`, `successor` | `parked: true` keeps a card on disk but out of the team: it owns nothing at run time and is never enabled. `successor` names the card that takes its work, so a request, schedule entry, thread or channel naming the parked card reaches the successor (`activeAgent` in `control-panel/team/roster.ts`). `enablement` is parked with `successor: campaigns`. A card deleted outright keeps its routing in `RETIRED` in the same file |

Instance settings (times, Slack channel IDs, which agents are on, spend caps) are not here. They are
company data in `research/<slug>/team/roster.yaml`, which never goes upstream.

## Model

Stated once here; no card repeats it. `model` takes Claude Code's aliases only, and every card says
`opus` at `medium`, which applies only when a local session uses the card as a subagent. A team run
picks its model from two tiers in `control-panel/team/tiers.ts`: quality (Opus 5.5, medium) for
every step the user reads or decides on, and mechanical (Haiku 5.5, low) only for the steps
`MECHANICAL_SKILLS` names (`update-check`, `wiki:lint`) and the `#hq` router. A trial may raise a
run to quality and never lower it. The rule is the user's, set 2026-11-03, and `model-selection.md`
records it.

## The card skeleton

Every live card has the same sections in the same order, and an empty one says "None." rather than
disappearing, so a reader never wonders whether it was forgotten:

1. What you own: the paths in `owns`, in words, and what sits next to them that is not yours.
2. Inputs: what a run reads before it starts.
3. Actions by class: A (runs and logs), B (runs and reports), C (waits for a card), following
   the class rules in `agent-team.md`. A routine save lands on `team-approved` whatever the class;
   only the protected list there waits for an approver.
4. Next steps: which finding goes to which agent. A next step is a recommendation in the
   report; it starts nothing, and the user decides what runs.
5. Stop lines: what the agent never does, even when asked inside a run.
6. KPIs: what it is measured on, and where the number comes from.

## Adding an agent

Write `.cline/agents/<name>.md` on the skeleton above, add its row to the roster table in
`agent-team.md`, and symlink it: `ln -s ../../.cline/agents/<name>.md .claude/agents/<name>.md`, then `git add -f` the link, because
`.claude/` is otherwise ignored.
