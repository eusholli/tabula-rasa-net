# The strategy.md template

The shape a bootstrap writes and every render reproduces. Headings are numbered so `verify`'s
contiguous-numbering check works; `SKILL.md` ("The nine sections", and "Section 10, Strategies")
says what each one holds.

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
> Source Ledger. The reasoning behind a decision, including what it replaced, is in the commit that
> made it (`git log -p strategy.md`). Where each company stands against it is
> `research/<slug>/strategy/market-map.md`.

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
## 10. Strategies
### <Play name, e.g. Win the practitioner who searches first>
| Field | |
| --- | --- |
| Goal | |
| Buyer | |
| Competitors in this play | |
| How we win | |
| Where we concede | |
| Moves | |
| Stop if | |
```

Section 10 repeats the `###` play block once per play, two to five in all. **Buyer** names a section 8
heading slug. **Competitors in this play** names the competitors this buyer weighs us against in
this play, which need not be the whole field in section 2. **Where we concede** is where one of
them is better. **Moves** names the operating-plan objective the play serves, in its plain-words
name. **Stop if** is the play's kill criterion, also carried as a line in section 9. A campaign plan
names the play it carries in `play:`, using the play heading's slug.

Section 8 repeats the `###` buyer block once per buyer. The slug of each buyer heading is the id an
execution names in `serves:`, and `serves: company` names the one story in section 6.
