---
# A feed template. `draft` copies the body below into one post file per new feed entry,
# replacing {title}, {link}, {summary} and {date}. No model call is made, so the words a
# person approves in Buffer are the words written here plus the feed's own.
#
# match: a regular expression on the entry title; entries that miss it are skipped.
# summary_max: characters of the entry summary to keep, cut at a word boundary.
match: ""
summary_max: 400
---

## linkedin

{title}

{summary}

{link}

## twitter

{title}

{link}
