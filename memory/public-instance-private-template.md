---
name: public-instance-private-template
description: The site may point readers at this public instance repo, never at the private upstream template.
metadata:
  type: project
---

This instance repository is public and is the "running in public" proof the site cites; the
upstream template it merges from is private. Site copy, links and `llms.txt` point at
`github.com/eusholli/tabula-rasa-net` and never at the template, which a reader cannot open.

**Why:** the user chose to sell the engine by showing it run in public (2026-11-30), while the
template stays private. A dead link to a private repo reads as a broken promise.

**How to apply:** before linking the source from any page or document, check the link targets the
instance, and do not quote template-only paths a reader cannot reach. Anything published from the
repo is readable by anyone, so keep keys, emails and Slack IDs out of committed files and
screenshots.

Related: [[user-founder-and-engine-author]].
