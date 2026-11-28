import { headers } from "next/headers";
import Link from "next/link";
import { AutoRefresh } from "@/components/AutoRefresh";
import { InlineMd } from "@/components/InlineMd";
import { NewConversation } from "@/components/team/NewConversation";
import { askHomeHref } from "@/lib/ask";
import { agoLabel, dayLabel } from "@/lib/when";
import { panelUser } from "@/server/identity";
import { syncArtifacts } from "@/server/skills/import";
import { library, type LibraryVersion } from "@/server/state/documents";
import { growthHome } from "@/server/state/growth";
import { attention, comingUp, nextPiece, opportunities, type Attention } from "@/server/state/home";
import { latestBrief, latestWeek } from "@/server/state/reports";
import {
  answersCited,
  counted,
  daysAfter,
  longDate,
  scorecard,
  siteWeek,
  stopState,
  stopWords,
  today,
} from "@/server/state/scorecard";
import { social } from "@/server/state/social";
import { areas, words } from "@/server/state/team";
import { listThreads } from "@/server/state/web";

export const dynamic = "force-dynamic";

// Home: where marketing stands today, on one page, read top to bottom. The performance agent's
// daily brief says it in words; under it, what needs the user, the objectives and reach in
// figures, the campaigns and the next two weeks. The side column is the team: a box to ask it
// anything, what each area is on, the latest conversations, documents and market gaps. Every
// block links to the page that holds the detail, and each "Discuss" puts a request in the box
// here for the person to read and send. Everything shown was written by the team in plain words
// or is a figure with its date; nothing is computed from a code name or a path.

const STATUS: Record<string, string> = { live: "Running", planned: "Planned", ended: "Ended" };

const DOC: Record<LibraryVersion["status"], { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "flag-watch" },
  agreed: { label: "Agreed", cls: "flag-ok" },
  published: { label: "Live", cls: "flag-met" },
};

const SHOWN = 6;

export default async function Home({ searchParams }: PageProps<"/">) {
  try {
    syncArtifacts();
  } catch {
    // The figures fall back to the last import; a failed refresh is the operator's to see.
  }
  const who = panelUser(await headers());
  const sp = await searchParams;
  const ask = (Array.isArray(sp.ask) ? sp.ask[0] : sp.ask)?.slice(0, 2000) ?? "";

  const now = today();
  const card = scorecard();
  const plan = library().find((d) => /operating plan|marketing plan|campaign plan/i.test(d.title));
  const brief = latestBrief();
  const week = latestWeek();
  // The audience: the headline figures for Reach, and the newest review's actions and the missing
  // figures for Needs you. An action counts for eight days after its review, then it is history.
  const aud = growthHome();
  const fresh = aud?.actionsWeek && aud.actionsWeek >= daysAfter(now, -8);
  const needs: Attention[] = [
    ...attention(now),
    ...(fresh ? aud!.actions : []).map((a) => ({
      key: `growth-${a.key}`,
      label: a.kind,
      text: a.text,
      since: `${aud!.actionsWeek}T12:00:00Z`,
      href: "/performance/growth#todo",
      action: "See the figures",
      discuss: a.ask,
    })),
    ...(aud?.health ?? [])
      .filter((h) => h.ask)
      .slice(0, 2)
      .map((h) => ({
        key: `growth-${h.key}`,
        label: "Figures missing",
        text: h.text,
        href: "/performance/growth#health",
        action: "See what is missing",
        discuss: h.ask,
      })),
  ];
  const site = siteWeek();
  const answers = answersCited();
  const posts = social();
  const campaigns = (card?.campaigns ?? []).filter((c) => c.status !== "ended");
  const coming = comingUp(14, now).slice(0, SHOWN);
  const team = areas();
  const threads = listThreads().threads.slice(0, 4);
  const docs = library().slice(0, 4);
  const radar = opportunities();
  const gaps = (radar?.rows ?? []).filter((r) => !r.campaign);
  const sent = (posts?.groups ?? []).reduce((n, g) => n + g.posts.length, 0);
  const age = brief ? daysBetween(brief.date, now) : undefined;

  return (
    <div className="flex flex-col gap-section-sm lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-x-10">
      <AutoRefresh seconds={60} />

      {/* The briefing. On a phone its blocks and the side column's interleave by `order`. */}
      <div className="contents lg:flex lg:flex-col lg:gap-section-sm">
        <div className="order-1 lg:order-none">
          <h1 className="text-h2">Marketing today</h1>
          <p className="mt-1 text-small text-neutral-600">
            {longDate(now)}.{" "}
            {card ? (
              <>
                The plan you agreed on {longDate(card.plan.approved)} runs to {longDate(card.plan.horizon)}
                {card.plan.nextReview ? `, next review ${longDate(card.plan.nextReview)}` : ""}.{" "}
              </>
            ) : (
              "No marketing plan is agreed yet. "
            )}
            {plan && (
              <Link className="underline hover:text-primary" href={`/documents#${encodeURIComponent(plan.id)}`}>
                Read the plan
              </Link>
            )}
          </p>
        </div>

        <section className="order-2 panel space-y-3 p-5 lg:order-none">
          <h2 className="micro-label">Summary</h2>
          {brief ? (
            <>
              <p className="text-h4">{brief.headline}</p>
              {brief.lines.length > 0 && (
                <ul className="list-disc space-y-1 pl-5 text-small">
                  {brief.lines.map((l, i) => (
                    <li key={i}>
                      <InlineMd text={l} />
                    </li>
                  ))}
                </ul>
              )}
              {brief.forYou && (
                <p className="text-small">
                  <span className="font-medium">For you: </span>
                  <InlineMd text={brief.forYou} />
                </p>
              )}
              <p className="font-mono-data text-micro text-neutral-600">
                The performance brief of {longDate(brief.date)}
                {age !== undefined && age > 2 ? `. This summary is ${age} days old.` : ""}
              </p>
            </>
          ) : week ? (
            <>
              <p className="text-h4">{week.title}</p>
              {week.summary && <p className="whitespace-pre-line text-small">{week.summary}</p>}
              <p className="font-mono-data text-micro text-neutral-600">
                The weekly read of {longDate(week.date)}. No daily brief yet.
              </p>
            </>
          ) : (
            <p className="text-small text-neutral-600">
              No summary yet. Ask Performance for today&apos;s brief and it appears here.
            </p>
          )}
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-small">
            {week && (
              <Link className="underline hover:text-primary" href="/performance#week">
                Read the week
              </Link>
            )}
            {(brief || week) && (
              <Link
                className="underline hover:text-primary"
                href={askHomeHref(`Performance: about the summary of ${longDate(brief?.date ?? week!.date)}: `)}
              >
                Discuss
              </Link>
            )}
            <Link className="underline hover:text-primary" href={askHomeHref("Performance: write today's brief.")}>
              {brief?.date === now ? "Write it again" : "Ask for today's"}
            </Link>
          </p>
        </section>

        <section className="order-3 space-y-3 lg:order-none">
          <h2 className="micro-label">Needs you{needs.length ? ` (${needs.length})` : ""}</h2>
          {needs.length === 0 ? (
            <p className="text-small text-neutral-600">
              Nothing right now. When the team needs a decision or a stop rule falls due, it shows here.
            </p>
          ) : (
            <>
              <ul className="space-y-2">
                {needs.slice(0, SHOWN).map((n) => (
                  <NeedRow key={n.key} n={n} />
                ))}
              </ul>
              {needs.length > SHOWN && (
                <details className="space-y-2">
                  <summary className="cursor-pointer text-small text-neutral-600 hover:text-primary">
                    {needs.length - SHOWN} more
                  </summary>
                  <ul className="mt-2 space-y-2">
                    {needs.slice(SHOWN).map((n) => (
                      <NeedRow key={n.key} n={n} />
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}
        </section>

        {card && card.objectives.length > 0 && (
          <section className="order-5 space-y-3 lg:order-none">
            <Heading title="Objectives" more="/performance#objectives" />
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              {card.objectives.map((o) => {
                const late = !o.now && /^\d{4}-\d{2}-\d{2}/.test(o.by) && o.by < now;
                return (
                  <Link
                    key={o.id}
                    href="/performance#objectives"
                    className="panel flex flex-col gap-2 p-3 transition-colors hover:border-primary"
                  >
                    <span className="line-clamp-2 text-small font-medium">{o.name}</span>
                    {o.now ? (
                      <span>
                        <span className="block font-mono-data text-h4 font-medium text-primary">{o.now.value}</span>
                        {o.now.covers && (
                          <span className="font-mono-data text-micro text-neutral-600">{o.now.covers}</span>
                        )}
                      </span>
                    ) : (
                      <span className="text-small text-neutral-600">Not measured yet</span>
                    )}
                    <span className="mt-auto">
                      <span className={`flag whitespace-normal ${late ? "flag-watch" : "flag-none"}`}>
                        {late ? `Was due ${shortDate(o.by)}` : `By ${shortDate(o.by)}`}
                      </span>
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        <section className="order-6 space-y-3 lg:order-none">
          <Heading title={site ? `Reach, the 7 days to ${longDate(site.date)}` : "Reach"} more="/performance#site" />
          {!site && !answers && !posts && !aud ? (
            <p className="text-small text-neutral-600">
              No reach figures yet. They appear once the site counts visits and posts go out through Buffer.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
              <Figure
                label="Followers"
                value={aud?.followers != null ? aud.followers.toLocaleString("en-GB") : undefined}
                note={aud ? `${aud.newFollowers != null ? `${aud.newFollowers >= 0 ? "+" : ""}${aud.newFollowers} new, ` : ""}week to ${longDate(aud.end)}` : undefined}
              />
              <Figure
                label="Newsletter subscribers"
                value={aud?.subscribers != null ? aud.subscribers.toLocaleString("en-GB") : undefined}
                note={aud?.newSubscribers != null ? `+${aud.newSubscribers} new, week to ${longDate(aud.end)}` : undefined}
              />
              <Figure
                label="Visitors"
                value={site ? String(site.visitors) : undefined}
                note={site?.engaged !== undefined ? `${site.engaged} stayed to read` : undefined}
              />
              <Figure
                label="Search"
                value={site?.search ? String(site.search.impressions) : undefined}
                note={site?.search ? `impressions, ${site.search.clicks} clicks` : undefined}
              />
              <Figure
                label="AI answers citing us"
                value={answers ? `${answers.pct}%` : undefined}
                note={answers ? `of ${answers.rows}, measured ${longDate(answers.date)}` : undefined}
              />
              <Figure
                label="Posts out"
                value={posts ? String(sent) : undefined}
                note={posts ? `${posts.waiting} waiting in Buffer, to ${longDate(posts.date)}` : undefined}
              />
            </div>
          )}
        </section>

        <section className="order-7 space-y-3 lg:order-none">
          <Heading title="Campaigns" more="/campaigns" />
          {campaigns.length === 0 ? (
            <p className="text-small text-neutral-600">
              No campaign is running or planned. Ask Campaigns in the box to plan one for an objective.
            </p>
          ) : (
            <ul className="panel divide-y divide-neutral-200 px-4">
              {campaigns.map((c) => {
                const next = nextPiece(c, now);
                const stop = stopWords(stopState(c, now), counted(c));
                const visits = site?.campaigns.get(c.id);
                return (
                  <li key={c.id} className="grid gap-x-4 gap-y-1 py-3 text-small sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto]">
                    <div className="min-w-0">
                      <Link href={`/campaigns/${c.id}`} className="line-clamp-2 font-medium underline hover:text-primary">
                        {c.name}
                      </Link>
                      {stop && <div className="text-micro text-neutral-600">{stop}</div>}
                    </div>
                    <div className="min-w-0 text-neutral-600">
                      {next ? (
                        <>
                          <span className="line-clamp-2">Next: {bare(next.piece)}</span>
                          {/^\d{4}-\d{2}-\d{2}$/.test(next.date) && (
                            <span className="font-mono-data text-micro">
                              {next.date < now ? `Was due ${longDate(next.date)}` : longDate(next.date)}
                            </span>
                          )}
                        </>
                      ) : (
                        "No piece waiting"
                      )}
                    </div>
                    <div className="flex flex-wrap items-baseline gap-2 sm:flex-col sm:items-end">
                      <span className={`flag ${c.status === "live" ? "flag-ok" : "flag-none"}`}>
                        {STATUS[c.status] ?? c.status}
                      </span>
                      {visits !== undefined && (
                        <span className="font-mono-data text-micro text-neutral-600">{visits} visitors, 7 days</span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="order-8 space-y-3 lg:order-none">
          <h2 className="micro-label">Next 14 days</h2>
          {coming.length === 0 ? (
            <p className="text-small text-neutral-600">No dated piece in a running campaign for the next two weeks.</p>
          ) : (
            <ul className="space-y-2">
              {coming.map(({ campaign: c, piece: p }, i) => (
                <li key={i} className="grid gap-x-3 text-small sm:grid-cols-[7rem_minmax(0,1fr)]">
                  <span className="font-mono-data text-micro text-neutral-600">{dayLabel(`${p.date}T12:00:00`)}</span>
                  <span className="min-w-0">
                    {bare(p.piece)}
                    {!/^[\s–-]*$/.test(p.channel) && <span className="text-neutral-600"> · {p.channel}</span>}
                    <Link href={`/campaigns/${c.id}`} className="line-clamp-1 text-neutral-600 underline hover:text-primary">
                      {c.name}
                    </Link>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* The team, beside the briefing. */}
      <div className="contents lg:flex lg:flex-col lg:gap-8">
        <section id="ask" className="order-4 panel scroll-mt-6 space-y-2 p-4 lg:order-none">
          <h2 className="micro-label">Ask the team</h2>
          {who ? (
            <>
              <NewConversation key={ask} initial={ask || undefined} draftKey="new:home" compact />
              <p className="text-micro text-neutral-600">
                Each Discuss link writes a request here. Nothing is sent until you press Send.
              </p>
            </>
          ) : (
            <p className="text-small text-neutral-600">
              The panel does not know who you are, so you can read but not ask.
            </p>
          )}
        </section>

        <section className="order-9 space-y-2 lg:order-none">
          <Heading title="The team" more="/team#areas" />
          {team.length === 0 ? (
            <p className="text-small text-neutral-600">The team has not reported in yet.</p>
          ) : (
            <ul className="space-y-2">
              {team.map((a) => {
                const s = a.status;
                return (
                  <li key={a.slug} className="text-small">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <Link href={`/team/area/${a.slug}`} className="font-medium hover:text-primary">
                        {a.name}
                      </Link>
                      {s?.running ? (
                        <span className="flag flag-met">Working now</span>
                      ) : s?.report ? (
                        <span className="font-mono-data text-micro text-neutral-600">{agoLabel(s.report.at)}</span>
                      ) : null}
                    </div>
                    <p className="line-clamp-2 text-neutral-600">
                      {s?.running ? s.running.what : s?.report ? words(s.report.headline) : "No report yet."}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="order-10 space-y-2 lg:order-none">
          <Heading title="Conversations" more="/team" />
          {threads.length === 0 ? (
            <p className="text-small text-neutral-600">None yet. Ask the team something to start one.</p>
          ) : (
            <ul className="space-y-2">
              {threads.map((t) => (
                <li key={t.id} className="text-small">
                  <Link href={`/team/${t.id}`} className="line-clamp-2 hover:text-primary">
                    {t.title}
                  </Link>
                  <span className="font-mono-data text-micro text-neutral-600">
                    {[
                      t.with,
                      t.working
                        ? `${t.working} working`
                        : t.waiting
                          ? `${t.waiting} waiting`
                          : t.answeredAt
                            ? `answered ${agoLabel(t.answeredAt)}`
                            : `started ${agoLabel(t.startedAt)}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="order-11 space-y-2 lg:order-none">
          <Heading title="New documents" more="/documents" />
          {docs.length === 0 ? (
            <p className="text-small text-neutral-600">No document yet. The team sends each one here as it is written.</p>
          ) : (
            <ul className="space-y-2">
              {docs.map((d) => (
                <li key={d.id} className="text-small">
                  <Link href={`/documents#${encodeURIComponent(d.id)}`} className="line-clamp-2 hover:text-primary">
                    {d.title}
                  </Link>
                  <span className="flex flex-wrap items-baseline gap-2">
                    <span className={`flag ${DOC[d.latest.status].cls}`}>{DOC[d.latest.status].label}</span>
                    <span className="font-mono-data text-micro text-neutral-600">{dayLabel(d.latest.at)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="order-12 space-y-2 lg:order-none">
          <h2 className="micro-label">Market{radar?.date ? `, ${longDate(radar.date)}` : ""}</h2>
          {!radar ? (
            <p className="text-small text-neutral-600">No market radar yet. Ask Intel for one.</p>
          ) : gaps.length === 0 ? (
            <p className="text-small text-neutral-600">Every gap the latest radar found already has a campaign.</p>
          ) : (
            <>
              <ul className="space-y-3">
                {gaps.slice(0, 3).map((g) => (
                  <Gap key={g.rank} gap={g.gap} />
                ))}
              </ul>
              {gaps.length > 3 && (
                <details>
                  <summary className="cursor-pointer text-small text-neutral-600 hover:text-primary">
                    {gaps.length - 3} more
                  </summary>
                  <ul className="mt-2 space-y-3">
                    {gaps.slice(3).map((g) => (
                      <Gap key={g.rank} gap={g.gap} />
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}

/** A piece's name without the file it lives in: "(`comms/list.md`, 21 candidates)" goes. */
function bare(t: string): string {
  const file = String.raw`[\w.*-]*(?:/[\w.*-]+)*\.(?:md|json|ya?ml|docx|pdf|csv)\b`;
  return t
    .replace(/\s*\([^()]*`[^()]*\)/g, "")
    .replace(new RegExp(String.raw`\s*\([^()]*` + file + String.raw`[^()]*\)`, "g"), "")
    .replace(/`[^`]*`/g, "")
    .replace(new RegExp(String.raw`(?:research|website|company)/\S*`, "g"), "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** "20 Nov". */
function shortDate(d: string): string {
  if (!/^\d{4}-\d{2}-\d{2}/.test(d)) return d; // a milestone, such as "Readiness check"
  return new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

function daysBetween(from: string, to: string): number {
  let n = 0;
  while (n < 400 && daysAfter(from, n) < to) n++;
  return n;
}

function Heading({ title, more }: { title: string; more?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="micro-label">{title}</h2>
      {more && (
        <Link href={more} className="text-micro text-neutral-600 underline hover:text-primary">
          More →
        </Link>
      )}
    </div>
  );
}

function Figure({ label, value, note }: { label: string; value?: string; note?: string }) {
  return (
    <div className="panel space-y-1 p-3">
      <div className="text-small text-neutral-600">{label}</div>
      {value !== undefined ? (
        <>
          <div className="font-mono-data text-h4 font-medium text-primary">{value}</div>
          {note && <div className="font-mono-data text-micro text-neutral-600">{note}</div>}
        </>
      ) : (
        <div className="text-small text-neutral-600">Not counted yet</div>
      )}
    </div>
  );
}

function NeedRow({ n }: { n: Attention }) {
  const tone = n.tone === "alert" ? "flag-alert" : n.tone === "watch" ? "flag-watch" : "flag-none";
  return (
    <li className="panel space-y-1 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className={`flag ${tone}`}>{n.label}</span>
        {n.since && <span className="font-mono-data text-micro text-neutral-600">{agoLabel(n.since)}</span>}
      </div>
      <p className="text-small">
        <InlineMd text={n.text} />
      </p>
      {(n.href || n.discuss) && (
        <p className="flex flex-wrap gap-x-4 text-small">
          {n.href &&
            (n.external ? (
              <a href={n.href} target="_blank" rel="noreferrer" className="underline hover:text-primary">
                {n.action ?? "Open"}
              </a>
            ) : (
              <Link href={n.href} className="underline hover:text-primary">
                {n.action ?? "Open"}
              </Link>
            ))}
          {n.discuss && (
            <Link href={askHomeHref(n.discuss)} className="underline hover:text-primary">
              Discuss
            </Link>
          )}
        </p>
      )}
    </li>
  );
}

function Gap({ gap }: { gap: string }) {
  return (
    <li className="space-y-1 text-small">
      <p className="line-clamp-3">{gap}</p>
      <Link
        href={askHomeHref(`Campaigns: plan a campaign for this opportunity from the latest market radar: ${gap}. `)}
        className="underline hover:text-primary"
      >
        Plan a campaign
      </Link>
    </li>
  );
}
