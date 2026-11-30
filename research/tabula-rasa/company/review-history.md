<!-- Review History, split out of company.md.
     Append-only: it grows forever, so it sits beside the document instead of
     inside it, where every session reading the spec whole paid for it.
     `gtm.py verify` resolves citations against this file. Keep it tracked in git.
     Print it: uv run .cline/shared/scripts/gtm.py spec --sections "Review History" -->

## Review History
| Date | Investigated | Sections Touched | Notes |
|---|---|---|---|
| 2026-08-10 | Bootstrap: founder interview (identity, narrative, name origin), agent-proposed ICP hypotheses and seed list, first research pass (browser-run discovery, harvest of 8 competitors, voices on HN and Reddit) | All sections | Instance setup done (origin renamed upstream, instance .gitignore); verify passes with one expected warning (own domain unresolvable); community signal empty, recorded as a finding; Gartner and G2 category pages quarantined |
| 2026-08-11 | Doc-sync audit against the now-built website and skill instructions (no new research pass) | §1 Overview | §1 updated to record that `website/` was built same-day as the instance cutover commit (6 pages live-in-progress); the domain-unresolved finding from 2026-08-10 is now historical, not current state |
| 2026-08-17 | Day-1000 retention migration after the upstream merge (retention gate, client-update skill); `gtm.py migrate --apply` plus hand edits | Assumption Ledger, Decision Log, evidence key, §1-§9 tags, Open Questions, Quarantine | policy_version 2 stamped; research/tabula-rasa/kpi-targets.json scaffolded; 15 Assumption Ledger rows A1-A15 created from the 20 bare-[Assumption] candidates (5 folded into A6); Decision Log created, no rows yet |
| 2026-11-30 | Engine merge (2026-11 areas refactor): company_specification.md and strategy.md folded into company.md's nine sections; positioning moved to the eight-agent Slack team with approval cards | All sections; ledgers split to research/tabula-rasa/company/; landscape to intel/competitors.md | version 2; D1 to D12 carried into the decision log, D13 and D14 added; A5 retired (the channel ICP is now a rival shape, not a segment); open questions moved to open-questions.md |
