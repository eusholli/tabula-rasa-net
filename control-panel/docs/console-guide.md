# Panel user guide

The panel is the CEO's view of the marketing team: its status, its documents, and the Team page,
where you talk to the team the way you would in Slack `#hq`. This guide covers day-to-day use. For
running it on a server, see `deployment.md` in this folder; for the team itself, `team-guide.md`.

## The pages

Since 2026-11-03 the panel is built for a reader who never sees the system behind it, and since
2026-11-22 each fact has one home. Home is where marketing stands today, read top to bottom. It
opens with Performance's daily brief: one sentence, up to five lines and the one decision it puts
to you, falling back to the weekly read when there is no brief. Under it, Needs you lists what
waits on your decision, the campaign stop rules due or past (an ended campaign's unread one
included), the targets that are off and the decisions each area's recent report asks of you.
Then the objectives and the site's reach in figures, each campaign with its next piece and stop
rule, and the pieces due in the next two weeks. The side column, which on a phone follows Needs
you, holds a box to ask the team, what each area is on, the latest conversations and documents,
and the gaps the latest market radar found that no campaign carries yet. Each block's More link
opens the page with the detail; each Discuss link, and "Ask for today's" under the summary, writes
a request into Home's own box, sent only when you press Send, which opens the conversation.
Performance is the week's read, the objectives, the site's week, AI answers that cite the site,
one row per campaign and the posts outside any campaign. Campaigns lists each campaign in the
plan's words, and each one opens its own page: what it is, when it stops, its pieces, its posts
and the visitors they sent, and its results. The outbound view is one click down. The buttons on
these pages (Propose a new campaign, Plan a campaign for this, and on a campaign's own page Change this
campaign, Draft the next piece and Review against its stop rule) open the Team page with the request already written; nothing goes until you press Send,
and the change is made by the agent that owns the file, as any other request is. Documents is the library: every document the
team sent, by version, as Word or PDF, and an upload box for an edited copy, which goes back to the
agent that owns it. Team is the conversation below, with one tile per area of the team; each
area has a page with its latest report, what it recommends next, its documents and what is coming
up.

The team runtime writes everything these pages show, already in plain words, so the pages work
only on a machine where the team runs. Admin, last in the navigation, holds spend, the daily
budgets, the agent harness switch and Sync now.

## The Team page

The Team page lists every conversation anyone with panel access has started, newest first, with
who started it, which area has it and whether it waits on a decision. Write in the box at the top
to start a new one; open one to read it and reply.

It works like `#hq`. You say what you want in your own words, and the team's router passes it to
the agent that owns the work. That agent answers in the conversation, asks with buttons when it
needs a choice, offers a document with a button per format (Word, PDF or both, sent only when you
tap one), and shares files. While it works, a line under the conversation names it. You can attach
one file to a message, up to 20 MB, the same as in Slack.

Web conversations stay on the web and Slack conversations stay in Slack. A conversation you start
here never appears in `#hq`, and a thread from `#hq` never appears here. The team's scheduled posts
still go to Slack.

Notifications off, in the header on every page, asks the browser to notify you when the team
finishes work in a conversation you started, and then reads Notifications on. The notification names the area and the
conversation, and says so when the work waits for an approver; click it to open the conversation.
It comes while any panel tab is open, in front or behind other tabs, and not once every panel tab
is closed, and while you look at that conversation in a window you are using. Phones do not show
it. If you refused the browser's question, the header reads Notifications blocked: allow
notifications for the panel in the browser's site settings. On a Mac, System Settings >
Notifications must allow the browser too, and a Focus mode hides them. Sending a
message and staying on that conversation shows the answer there and notifies nothing, so to try it,
switch to another tab or app while the team works. Clicking Notifications on stops them.

You can install the panel as an app: in Chrome, click Install at the right of the address bar (or
the Chrome menu, Cast, save and share, Install page as app). It then opens in its own window with its
own Dock icon, and that icon shows a red number: how many conversations you started have an answer
you have not opened yet. An answer that arrives while you are in another app counts, even when its
conversation is open in the panel's window. Opening the conversation clears it. The number counts from the day you
install, and it works with notifications on or off.

One command works here: `status`, for what the team is doing.
`restart` and `run <job>` work only in Slack `#hq`, and only for an approver.

## Where a conversation stands

Each conversation carries one label, in the Team page's list and beside its title:

- Working: the team is working on it now.
- Waiting for a decision: a change it made waits for an approver.
- Unsaved changes: something made here is not saved yet, either changes the team holds or a
  draft document in the library. Say "save it" to save them, or "drop" to throw them away.
- Done: nothing here is open. Anything it made is saved or was turned down.

When the last open thing ends, the team says so in one closing line, and says whether anything was
saved. A draft document whose work ends unsaved leaves the Documents page; a draft whose words were
saved becomes agreed.

## Archiving a conversation

New conversation, at the top of every conversation, takes you back to the box that starts one.
Archive puts a conversation away: the list leaves it out, and Archived, beside the list's heading,
shows what was put away and by whom. Anyone can archive any conversation, and anyone can reopen
one, with Reopen or simply by replying in it.

Archive is not offered while the team works in the conversation or while a decision on it waits in
Slack. When the conversation holds changes nobody has saved, Archive asks what to do with them
first. Save, then archive saves them, and the conversation is archived once they land; if you are
not an approver and the changes touch a protected file (the company document, the website, the
brand contract, the campaign plan or the KPI targets; the full list is in
the save gate in `.cline/shared/references/agent-team.md`, "Conversations: the user approves in the
thread"), that part waits for an approver's decision, and a rejection leaves the conversation
open with the changes held. Drop them and archive throws them away. Keep them held and archive puts
the conversation away with the changes untouched, so reopening it later picks them up again.

A conversation nobody has touched for 14 days is archived by the team, unless the team is working
in it, a decision on it waits, or it holds unsaved changes. The conversation says when that
happened. The Archived list shows 50 at a time, with Show more below it, and a search box that finds
a conversation by its title, who started it, its area or who archived it.

Delete is offered to the person who started a conversation, or an approver, whether the
conversation is archived or still in use, and at any time except while the team works in it. It asks first,
then removes what was said, the files people sent (a document sent back from the library included)
and the files the team shared, and any changes it still held. Draft documents offered in it and
never saved leave the Documents page with it, and the question before Delete names them. A decision still waiting on it in
Slack is withdrawn, and the card says so. It cannot be undone. Anyone with the conversation open in
another tab sees that it was deleted. Work the conversation already saved stays saved, the commit
still names who asked and who approved, and the team's audit log keeps a line saying who deleted
it. Nothing is ever deleted automatically.

You need not open a conversation to archive or delete it. Each row of the Team page's list has
Archive (Reopen in the Archived list) and Delete beside it. Tick several rows, or Select all, and
the same buttons act on every one ticked. A button is greyed out on a row it cannot act on now,
and hovering over it says why. A selection leaves those rows alone and names them. When any of the ticked rows hold unsaved
changes, Archive asks once what to do with them, and the answer applies to all of them. Delete
always asks first, says how many hold unsaved changes, and names the rows you may not delete. The
rows leave the list at once. The team carries the request out within about fifteen seconds, and a
row it refused comes back, marked, with the reason in the conversation.

## Who you are

The panel knows you by the email you log in with, and every message you send carries it. On a
server that is your panel login, which the operator sets to the same address as your Slack account.
On the operator's Mac it is `PANEL_USER_EMAIL` in `control-panel/.env.local`. If the panel cannot
tell who you are, the Team page is read-only and says so.

Every request and every decision is written to the team's audit log, and every change the team
lands in the repository names who asked for it and who approved it. That holds whether the request
came from here or from Slack.

## Decisions

When work needs a decision (a change to a protected file, or anything that sends, publishes or
spends), the team raises a card in Slack `#approvals`. The card says
it came from the panel, names you and quotes what you asked. The conversation here shows that it
waits for an approver, with no link, and shows the decision when one is made: approved, rejected or
expired.

An approver who opens the conversation here sees the same decision beside it, with Approve, Reject
and Reject with reason, and can decide without going to Slack. Whoever decides first, here or in
Slack, decides it, and both places then say who did.

Saying "save it" saves at once whatever is not a protected file. The part that is waits, unchanged, for
an approver. If the team's work on that part moved on before the approval, the save is refused
rather than landing something nobody approved.

## Sending a document back

Upload an edited document on the Documents page and the panel opens a new Team conversation with
the agent that owns it. You land on that conversation, and the agent's reply comes there.

## Running it locally

```bash
# terminal 1: the team runtime (setup in team-guide.md)
cd control-panel/team
npm start

# terminal 2: the panel
cd control-panel
npm run dev                # http://127.0.0.1:3100
```

`control-panel/.env.local` (gitignored) names you:

```bash
PANEL_USER_EMAIL=you@example.com   # the same address as your Slack account
```

The panel binds `127.0.0.1`, so nobody else on the network reaches it. A Mac panel is for one person
who is also an approver. A team run on the same Mac can reach that port, so do not give colleagues
access to a Mac panel; give them a login on the server.

## Troubleshooting

- **The Team page is read-only.** The panel cannot tell who you are. On the Mac, set
  `PANEL_USER_EMAIL` in `control-panel/.env.local` and restart `npm run dev`. On a server, ask the
  operator: your login has to be an email, and the site has to pass it on (`box.sh logins`).
- **A message sits at "Waiting for the team to take your message".** The team runtime is not
  running, or it is restarting. Messages wait in its inbox and it takes them when it starts.
- **"save it" always raises a card, even for an approver.** The panel email has to match the
  approver's email in the roster (or, for a member id entry, their Slack email, which needs the
  Slack app's `users:read.email` scope).
  `npm run slack-setup` in `control-panel/team` prints each approver's email.
- **A document or file link fails.** The team keeps a shared file for 30 days; ask the agent
  to send it again.
