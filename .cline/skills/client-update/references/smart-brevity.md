# Smart Brevity — the format for client-update reports

Loaded on demand in Phase 3. Axios built this format on one premise: the reader gives you the
first fifteen words and then decides. Everything below serves that.

## The shape

In order. Sections with nothing in them are dropped, never padded.

1. **Headline** — six words or fewer. The news, not the topic. "Three assumptions still unproven"
   beats "Update on our assumptions".
2. **Lede** — one sentence, the single most important thing that happened since the last report.
   If nothing happened, that is the sentence.
3. **Why it matters:** — one or two sentences on the consequence for the client's decisions. Not a
   restatement of the lede.
4. **What changed since `<date>`:** — three to five bullets, one idea each. Assumption Ledger status
   changes and the spec's Decision Log resolutions first; renewals after; unchanged counts as a single closing line.
   A market shift from the signal report earns a bullet here only when it moves one of these
   rows, and the bullet leads with the row, not with the market. "Buyers now expect X, which
   contradicts what we assumed about Y" is a bullet; "the category is talking about X" is a
   newsletter, and this is not one.
5. **What shipped:** — the visitor-visible website work, named by page. Any claim on those pages
   with no proof artifact behind it is stated plainly here, not buried. Drop this section entirely
   when nothing shipped, and let the lede say the period was research-only rather than implying
   otherwise.
6. **What we still don't know:** — the open and overdue assumptions that would most change the
   plan. Two or three, not the whole ledger.
7. **What's next:** — the validation path for each, with a named owner. No owner means no line.
8. **Bottom line:** — one sentence. What the client should take away. Never a summary of the above.

Hard cap around 350 words, headline to bottom line. The appendix does not count.

## The appendix

Below a divider line reading exactly:

```
--- Optional. Trim before sending. ---
```

Then `strategy.md`'s untracked assumptions, one per line, each marked `[new]` when it first
appears in this window. This is raw material for the user to keep, cut or highlight before
sending, not part of the report. It carries no word cap and no narrative.

## Axios discipline

- Strongest word first in every sentence. The verb does the work.
- One idea per bullet. Two ideas means two bullets or one cut.
- Numbers over adjectives. "Eight of ten still open" beats "most remain open".
- Cut any sentence that does not change what the reader does next. Most first drafts lose a third.
- Short words, short sentences, short paragraphs. A paragraph is one to two sentences here.
- No throat-clearing. The first sentence is the news, not the context for the news.

## The style carve-out

`.clinerules/03-writing.md` rule 8 bans bolded-lead bullet walls and "Key takeaways" sections.
**This skill is the one exception**, and only for the signpost lead-ins the format above names
(`Why it matters:`, `What changed since <date>:`, `What shipped:`, `What we still don't know:`,
`What's next:`, `Bottom line:`). They are the format's navigation, and stripping them leaves a
report the reader cannot skim.

Nothing else is exempt. Still banned, here as everywhere:

- Rule 7: em dashes joining clauses. `verify` fails the file on one.
- Rule 8's vocabulary and constructions: delve, unlock, harness, elevate, robust, comprehensive,
  seamless, leverage as a verb, "not just X but Y", "whether you're", rhetorical-question openers,
  rule-of-three padding, lazy extremes ("every", "always", "nobody" — name the actual scope).
- Rule 9's slop patterns: faux-insight setups, colon reveals, trailing "-ing" analysis clauses,
  importance puffery, weasel attribution ("experts agree"), fake-profound kickers, summary-recap
  endings. The bottom line is a judgment, not a recap.
- Rule 10: name the actor. "The data suggests" becomes "we read the geo-audit and concluded".

Decorative bold mid-sentence stays banned too. The signposts are structural; bolding a phrase for
emphasis inside a sentence is not.

## Tags must not carry grammar

The `.md` keeps its evidence tags; `render_email.py` strips them. So a tag that does
grammatical work leaves a broken sentence in the copy the client reads:

- Bad: `closing both [A3] and [A4].` renders as `closing both and.`
- Good: `closing the buyer and champion questions [A3] [A4].`

Put tags at the end of a clause, never inside one, and never as the noun a sentence
depends on. `render_email.py` fails the render on the obvious cases (a dangling
conjunction, orphaned punctuation, empty brackets), but it cannot catch every shape.
Read the rendered `.txt` before sending, which is what Phase 4 asks for.

## Editing pass

Before presenting the draft, read it once against these three questions:

1. Could the client stop after the lede and still know the most important thing? If not, the lede
   is wrong.
2. Does any bullet report activity rather than a result? Activity belongs in the `cmo` briefing.
3. Does the report claim progress where the ledger only shows a renewed date? That is the specific
   dishonesty this format makes easy. Fix it.

Then name up to three remaining tells and revise once. Over-editing is the same failure as slop:
keep the odd specific detail and the varied sentence length.
