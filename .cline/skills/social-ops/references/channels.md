# Channels: Buffer setup, limits and the UTM convention

Loaded by `social-ops` in launch mode and whenever a post is held for its length or its channel.

## Setup

1. Create a Buffer account on a plan that covers the number of channels the sites need. Check
   Buffer's pricing page for the current channel and queue limits.
2. Connect each account in Buffer: a LinkedIn company page needs its admin to connect it, a
   personal LinkedIn profile or an X account needs its owner. Name each one so `init` can find it.
3. Buffer, Settings, API: create a personal key and put it in the repo-root `.env` as
   `BUFFER_API_KEY`. The key is the token itself, not the URL of the settings page.
4. `social_ops.py init` lists every channel in the organization and maps the ones named with
   `--channel key=<name>`.

The API is GraphQL at `https://api.buffer.com` with `Authorization: Bearer <key>`
([Buffer API guide](https://developers.buffer.com/guides/introduction.md)). `createPost` takes
`saveToDraft: true`, which is the only way this skill calls it, and `deletePost` removes a post by
id. Post metrics refresh about once a day on Buffer's side.

## Limits each network applies

| Network | Limit `push` holds a post to | How it counts |
|---|---|---|
| X | 280 characters | Every link counts as 23, whatever its length |
| LinkedIn | 3,000 characters | Plain characters. The first two or three lines show before "see more", so the point goes there |
| Bluesky | 300 characters | Plain characters |
| Threads, Mastodon | 500 characters | Plain characters |

A post over the limit is held and logged, never cut. A cut post says something nobody approved.

## Company page and personal profile

A company page speaks for the site or the company, and its posts may be written from a feed
template. A personal profile speaks for its owner. Its posts are written or approved by that
person, in the first person, and a company post is never copied onto it. Buffer can schedule an
original post on either. Nothing in this skill likes, reshares, comments or follows from either
kind of account: those are the person's own acts, and LinkedIn's terms forbid automating them.

Tagging a person or a page needs Buffer's editor, which resolves the name to the account. Write the
name in plain text in the post file and add the tag in Buffer before approving.

## The UTM convention

`push` rewrites every link whose host is the site's domain, or a subdomain of it:

| Parameter | Value |
|---|---|
| `utm_source` | the channel's network: `linkedin`, `x`, `bluesky` and so on, set per channel in `site.json` |
| `utm_medium` | `social`, always |
| `utm_campaign` | the post file's `campaign:`, or its file name without the date |

Existing `utm_` parameters on a link are replaced; other query parameters stay. Links to any
other domain are left exactly as written. `web-measure` pulls Plausible visitors by `utm_source` and
`utm_campaign`, and `report` here shows the newest week beside each post's Buffer results.
