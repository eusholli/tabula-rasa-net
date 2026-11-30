# Outside accounts: what each company needs, what it can share

Every outside service the engine, the site, the console and the agent team touch, in one place.
Read it when setting up a new company clone, before adding a second company to an account you
already hold, and before wiring a new service into a skill. `.env.example` stays the source of
truth for what each `.env` key does and what degrades without it; this file adds what that one
cannot hold: services configured outside `.env`, which accounts may be shared between companies,
the permissions each credential needs, and the order to set them up in.

Every service is optional except the first three rows of the setup order. A missing key skips one
channel, never the whole run, and `gtm.py keys-check` says which are missing.

## The sharing rule

An account can serve several companies when it holds no company's audience, data or public
identity: a search API key, a model key, a scraper. It must be one per company when it holds
something a reader or a regulator would attribute to one company: a contact list and its
unsubscribes, a CRM, a Slack workspace, a social profile, a sending domain, an analytics site, a
repository.

Some services sit between the two. One login holds several companies, but a single setting applies
to all of them. Resend is the example that cost time: contacts and unsubscribe status belong to
the team, not to a segment, so two companies in one Resend team share one list. A person who
unsubscribes from one company's email is unsubscribed from the other's. Resend asked for a paid
plan before a second team could be made (checked 2026-11-28), so a company on the free tier shares
the default team until it pays, under the rules in the Resend row below.

Shared keys also share spend. Where a company is billed separately, or a spend cap has to hold
per company, give it its own key even where the table says "shared".

## How they connect

The engine's scripts sit in the middle; every outside service hangs off the script that calls it.
A plain arrow reads, a thick arrow writes or spends, and a dotted arrow is a service calling us.
Only three services ever call in: Clay calls `score-serve`, GitHub deploys to Vercel, and Slack
talks to the team over its socket. Everything else is reached from the engine, so a missing key
stops one arrow and nothing past it.

```mermaid
flowchart LR
  subgraph engine["The engine, in this repo"]
    gtm["gtm.py: research, outbound, social"]
    serve["gtm.py score-serve"]
    life["lifecycle.py"]
    ops["site_ops.py"]
    audit["run_audit.py: geo-audit"]
    team["control panel and agent team"]
    web["website/"]
  end

  subgraph found["Foundation"]
    gh["GitHub"]
    claude["Claude subscription"]
    anth["Anthropic API"]
    orr["OpenRouter"]
    dns["Domain registrar and DNS"]
    box["Server and Caddy"]
  end

  subgraph site["The website"]
    vercel["Vercel"]
    plaus["Plausible"]
    gsc["Google Search Console"]
    bing["Bing Webmaster Tools"]
    inow["IndexNow"]
    dfs["DataForSEO"]
  end

  subgraph research["Research and listening"]
    search["Exa, Brave, Serper"]
    reddit["Reddit"]
    xr["X: read"]
    xw["X: list owner"]
    answer["OpenAI, Google AI Studio, Perplexity"]
    manus["Manus"]
    pangram["Pangram"]
  end

  subgraph out["Email, social, outbound and CRM"]
    resend["Resend"]
    buffer["Buffer"]
    attio["Attio"]
    apollo["Apollo"]
    swarm["The Swarm"]
    clay["Clay"]
  end

  slack["Slack: app and webhook"]

  gtm --> search & reddit & xr & dfs & pangram
  gtm ==>|"x-list --add"| xw
  gtm ==>|"deep-research, enrich, signal-run"| manus
  gtm <==>|"accounts --push, pipeline-pull"| attio
  gtm -->|"warm-paths"| swarm
  gtm ==>|"social-ops drafts"| buffer
  gtm ==>|"pipeline-digest"| slack
  gtm -->|"wiki-judge"| anth
  clay -.->|"scores a row"| serve
  life ==>|"drafts, contacts"| resend
  life -->|"person match"| apollo
  life ==>|"people, counts back"| attio
  life ==>|"rows"| clay
  clay ==>|"writes people"| attio
  ops --> plaus & gsc & bing
  ops ==> inow
  audit --> answer & anth & plaus
  web ==>|"signup form"| resend
  web -->|"page script"| plaus
  gh -.->|"deploys"| vercel
  vercel ==>|"hosts"| web
  dns --> vercel & resend & gsc & bing
  slack -.->|"socket"| team
  team ==> slack
  team -->|"runs"| gtm
  team ==> claude & orr & anth
  team ==>|"publish"| gh
  box ==>|"hosts"| team
```

## The inventory

Where: `.env` is the clone's repo-root `.env`; "host" is the website host's environment
(Vercel); "dashboard" means the setting lives only in that service's web UI.

### Foundation

| Service | Used by | Share or one per company | Credential, where, permission |
|---|---|---|---|
| GitHub | the company repo, upstream merges, the team's publish, the server's deploy key | One repository per company. One personal account can own them all | Your own login for pushes. A server gets one deploy key per repository, write access (`control-panel/docs/deployment.md`). Branch protection on a private repo needs GitHub Pro |
| Claude (subscription) | interactive sessions; the team runtime's runs | Shared: one plan can serve several companies, but they share its usage limit | `CLAUDE_CODE_OAUTH_TOKEN` in `.env`, from `claude setup-token` |
| Anthropic API | geo-audit, `wiki-judge`, the team's paid fallback | Shared is fine for research. One per company on a server, where `add-company.sh` asks for "the company's own" key, so spend stays separable | `ANTHROPIC_API_KEY` in `.env`. Set a workspace spend limit in the Anthropic Console |
| OpenRouter | the team's paid route | One per company (`.env.example` says so): the key's credit limit is the only cap that holds over time | `OPENROUTER_API_KEY` in `.env`, with a credit limit set on the key |
| Domain registrar and DNS | the site's domain, sending-domain records, Search Console and Bing verification | One domain per company. A registrar account can hold many | Dashboard only. Every DNS record the services below ask for goes here |

### The website

| Service | Used by | Share or one per company | Credential, where, permission |
|---|---|---|---|
| Vercel | hosting `website/`, previews per branch | One project per company. One Vercel team can hold several projects; its Hobby plan is for non-commercial use, so check Vercel's terms before a company goes live on it | Dashboard: the project, its production branch, its domains and its environment variables. Commits the team or a server pushes must carry `MKT_AGENTS_GIT_EMAIL` (your GitHub noreply address) or Vercel blocks their deployments |
| Plausible | site analytics; `site_ops.py`; `run_audit.py`'s AI-referral layer; the panel's growth rows | One site per company. One account, and one Stats API key, read every site on it | `NEXT_PUBLIC_PLAUSIBLE_SCRIPT_URL` on the host, Production only. `PLAUSIBLE_API_KEY` in `.env`, a Stats API key (Business plan). Goals `Engaged` and the signup goal set as `signup_goal` in `site.json`, in the dashboard |
| Google Search Console | `site_ops.py` search data | One property per company. One Google Cloud service account can be a user on every property | `GSC_SERVICE_ACCOUNT_FILE` in `.env`, a path to the JSON key kept outside any repo. The service account is a **Full** user on the property. The property ID lives in `site.json` |
| Bing Webmaster Tools | `site_ops.py` search data, sitemap submission | One verified site per company. One API key covers every site the login verified | `BING_WEBMASTER_API_KEY` in `.env`. `bing_site_url` in `site.json` |
| IndexNow | telling Bing and others a URL changed | One key per site, minted by `site_ops.py init` | The key file is served by the site; the key lives in `site.json`. No account |
| DataForSEO | `gtm.py keywords`, paid per call | Shared | `DATAFORSEO_LOGIN`, `DATAFORSEO_PASSWORD` in `.env` |

The launch order for the four measurement rows, and the site-side changes that go with them, is
`.cline/skills/web-measure/references/launch-checklist.md`.

### Email

| Service | Used by | Share or one per company | Credential, where, permission |
|---|---|---|---|
| Resend | a site signup form that writes contacts; `lifecycle` (drafts of broadcasts, templates, automations; `pull` for metrics and audience) | One team per company, once the plan allows it (see the sharing rule). On a shared team: one Topic per company, made before the first real subscriber, every broadcast sent to a named segment and never to all contacts, and every key on the team able to read every company's contacts | `RESEND_API_KEY`, **full access** (creating a contact needs it), in `.env` for `lifecycle` and on the host for the site form. The form's segment ID (for example `RESEND_WAITLIST_SEGMENT_ID`) on the host only. In the dashboard: the segment, any contact properties the form writes (they must exist before the form sets them), and the verified sending domain whose DNS records go at the registrar. A host variable takes effect at the next build |

Collecting contacts needs no sending domain. Sending anything, `lifecycle`'s broadcasts included,
does. Resend bills transactional email (one message per event, by volume) and marketing email
(broadcasts to segments, by contacts stored) as separate plans, each with its own free tier; a
signup list counts against the marketing side.

### Research and listening

| Service | Used by | Share or one per company | Credential, where, permission |
|---|---|---|---|
| Exa, Brave, Serper | `discover`; Serper also `wiki-sweep`'s trade-press channel | Shared | `EXA_API_KEY`, `BRAVE_API_KEY`, `SERPER_API_KEY` in `.env`; any one enables discovery |
| Reddit | `voices`, `wiki-sweep` | Shared: one "script" app | `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET` in `.env` |
| X (read) | `wiki-sweep`'s X channel | Shared app. The lists are per company | `X_API_BEARER_TOKEN` in `.env`; `X_LIST_IDS` per company |
| X (write a list) | `gtm.py x-list --add` | One per list owner: the token acts as the account that owns the list | `X_CLIENT_ID`, `X_CLIENT_SECRET`, `X_OAUTH_REDIRECT` in `.env`; `x-list --auth` fills `X_OAUTH_REFRESH_TOKEN` |
| OpenAI, Google AI Studio, Perplexity | geo-audit's answer engines; OpenAI also the video voiceover | Shared | `OPENAI_API_KEY`, `GOOGLE_API_KEY` (AI Studio, not Vertex), `PERPLEXITY_API_KEY` in `.env`. `GEO_AUDIT_TARGET_DOMAIN` is per company and decides what every run measures |
| Manus | `deep-research`, `gtm.py enrich`, `signal-run` | Shared, but spend is large; one per company where the cost must stay separable | `MANUS_API_KEY` in `.env`, a paid or team plan |
| Pangram | `content` interview mode's AI-text score | Shared | `PANGRAM_API_KEY` in `.env` |

### Social, outbound and CRM

| Service | Used by | Share or one per company | Credential, where, permission |
|---|---|---|---|
| Buffer | `social-ops` drafts | One account can hold several companies' channels; each company's channel IDs live in its `site.json`. The key reaches every channel on the account | `BUFFER_API_KEY` in `.env`, a personal key. It creates drafts only |
| Attio | `pipeline-pull`, `lifecycle audience` | One workspace per company: it holds people | `ATTIO_API_KEY` in `.env`, read and write attributes |
| Apollo | `lifecycle audience` enrichment | Shared credits | `APOLLO_API_KEY` in `.env`; set `PERSON_ENRICH_PROVIDER=apollo` |
| The Swarm | `warm-paths --backend swarm` | One team per company: it holds people and their connections | `SWARM_API_KEY` in `.env`, Team Settings, API, by an Owner or Admin. A paid plan; read only. Set up after Attio, once connectors have joined |
| Clay | enrichment, the scorer's caller | One table per company | `CLAY_WEBHOOK_URL` in `.env` (the table's webhook). `SCORE_API_TOKEN`, a secret you generate, per company; Clay sends it to `score-serve` |

### The agent team and the console

| Service | Used by | Share or one per company | Credential, where, permission |
|---|---|---|---|
| Slack | the team runtime; `pipeline-digest --slack` | One workspace and one app per company (`QUICKSTART.md`) | App from `control-panel/team/slack-manifest.yaml`. `SLACK_BOT_TOKEN` (`xoxb-`) and `SLACK_APP_TOKEN` (`xapp-`, scope `connections:write`) in `.env`. `SLACK_WEBHOOK_URL` per company. An app made from an older manifest lacks scopes: add them from the current manifest and reinstall (`control-panel/docs/team-guide.md`) |
| A server (any Ubuntu 24.04 VPS) and Caddy | the console and team off the Mac | One box can hold several companies, each with its own checkout, keys, processes and Caddy file (`control-panel/docs/deployment.md`) | `remote.sh env` copies the clone's `.env` to the box; `CONSOLE_HOST` per company |

## Setup order for a new company

Each step needs the ones before it. Stop at any step: the engine runs on what is there.

1. **Repository.** Create the company repo and clone per `README.md`. Set `MKT_AGENTS_GIT_EMAIL`
   if anything other than you will push.
2. **Claude.** A session in the repo; `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY` for anything
   that runs without you.
3. **`company.md`.** `/company`. Every later step reads it.
4. **Domain and host.** Buy the domain; create the Vercel project with `website/` as its root; add
   the domain in Vercel and its records at the registrar. Until the domain resolves, the site's
   own address is the project's `vercel.app` one.
5. **Email**, if the site collects signups or the plan admits email. Decide the Resend team (own,
   or the shared default under the rules above); create the segment and any contact properties
   the form writes; set the key and segment ID on the host; push a commit so production rebuilds.
   Before anything is sent: add the sending domain in Resend, enter its records at the registrar,
   and run `lifecycle init`.
6. **Measurement**, at launch, not before: `web-measure` Launch mode and its checklist (Plausible,
   Search Console, Bing, IndexNow).
7. **Research keys.** Any search key, Reddit, X, the answer engines. These can be copied from
   another company's `.env` where the table says shared.
8. **The team.** Slack workspace and app, then `QUICKSTART.md`.
9. **Outbound and CRM**, when the campaign plan admits them: Attio, Clay or Apollo, Buffer, then
   The Swarm once the connectors are named.
10. **A server**, when the team should run without the Mac: `control-panel/docs/deployment.md`,
    then `remote.sh env` to send the keys.

## Proving it works

- `uv run .cline/shared/scripts/gtm.py keys-check` reports every `.env` credential as ok,
  missing, invalid or set, with free calls only. Run it after each step that adds a key; on a
  server, `remote.sh keys HOST <slug>` runs it there.
- `keys-check` cannot see the host or the dashboards. For those: `site_ops.py check --site
  <domain>` covers the measurement services; a sign-up on the production site, then the contact
  in the Resend dashboard, covers the email form; the team's start line in `#team-log` names any
  credential it lacks.

## Keeping this file current

A change that adds an outside service, a key, a host variable or a dashboard setting a feature
depends on adds its row here in the same commit, its node and arrows to the diagram under "How
they connect", and its key to `.env.example` and `keys-check` where it has one.
