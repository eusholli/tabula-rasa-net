# The strategy.md template

The shape a bootstrap writes and every render reproduces. Headings are numbered so `verify`'s
contiguous-numbering check works; `SKILL.md` ("The nine sections") says what each one holds.

```markdown
---
company: <name>
slug: <slug>
status: draft        # draft | committed
version: 1
derived_from: company_specification.md @ <spec last_reviewed> (v<spec version>)
last_reviewed: <date>
---

# <company>: Market Strategy

> Decision document. It states the latest agreed decisions and nothing else: no history, no
> argument. Evidence lives in `company_specification.md`, and citations here resolve against its
> Source Ledger. The reasoning behind a decision, including what it replaced, is in
> `research/<slug>/strategy/interviews/`.

## 1. The Disease
## 2. The False Cures
## 3. The Category
### The blueprint: is / is not / rules
### The lightning strike
## 4. The Cure
## 5. Positioning
## 6. Messaging
### The roof
### The bridge
### Pillars: proof artifact and proof gap each
### Per-persona renders
### Terms we own
### What the fold must satisfy
## 7. The Stakes
## 8. Website Direction
## 9. Validation & Measurement
```
