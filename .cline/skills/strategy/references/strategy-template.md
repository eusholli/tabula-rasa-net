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
### The spine
### Pillars: proof artifact and proof gap each
### Terms we own
## 7. The Stakes
## 8. Buyers
### <Buyer, e.g. CTO / Head of Engineering>
| Field | |
| --- | --- |
| Who | |
| The moment | |
| Forces | |
| What they must believe | |
| How we work with them | |
### The queries we must win
| Query, as the buyer types it | Serves | Argument that answers it |
| --- | --- | --- |
## 9. Validation & Measurement
```

Section 8 repeats the `###` buyer block once per buyer. The slug of each buyer heading is the id an
execution names in `serves:`, and `serves: company` names the one story in section 6.
