import Link from "next/link";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Columns, Heatmap, Line, RatioBar, n0, short } from "@/components/growth/charts";
import { askHref } from "@/lib/ask";
import { syncArtifacts } from "@/server/skills/import";
import { growth, type ChannelView, type Flag, type PostRow } from "@/server/state/growth";
import { longDate } from "@/server/state/scorecard";

export const dynamic = "force-dynamic";

// Growth: who follows us and who subscribes, week by week, what each post did against its
// channel's normal, and what to do next. It reads the weekly audience rows the performance agent
// derives from the daily pulls (server/state/growth.ts), so it shows even before a plan is agreed.
// Every button puts a request in the Team box and sends nothing: the person reads it and presses
// Send. The page answers in order: what is happening, why, and what to do.

const RANGES = [4, 12, 26] as const;
const FLAG: Record<string, [string, string]> = {
  target_met: ["Target met", "flag-met"],
  on_track: ["On track", "flag-ok"],
  watch: ["Watch", "flag-watch"],
  alert: ["Off target", "flag-alert"],
  no_target: ["No target", "flag-none"],
};
const flagWords = (f: string) => FLAG[f]?.[0] ?? "No target";
const flagClass = (f: string) => FLAG[f]?.[1] ?? "flag-none";

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

function href(sp: SP, change: Record<string, string | null>, hash = ""): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && v) q.set(k, v);
  for (const [k, v] of Object.entries(change)) {
    if (v === null) q.delete(k);
    else q.set(k, v);
  }
  const s = q.toString();
  return `/performance/growth${s ? `?${s}` : ""}${hash}`;
}

function pct(v: number | null): string | null {
  if (v === null) return null;
  return `${v > 0 ? "+" : ""}${v.toFixed(1)}% on last week`;
}

function share(v: number | null): string {
  return v === null ? "–" : `${Math.round(v * 100)}%`;
}

export default async function GrowthPage({ searchParams }: PageProps<"/performance/growth">) {
  try {
    syncArtifacts();
  } catch {
    // The figures below read the file directly; only the flags wait for the next import.
  }
  const sp = (await searchParams) as SP;
  const weeks = RANGES.find((r) => String(r) === one(sp.weeks)) ?? 12;
  const filters = {
    channel: one(sp.channel) || undefined,
    format: one(sp.format) || undefined,
    topic: one(sp.topic) || undefined,
    campaign: one(sp.campaign) || undefined,
  };
  const g = growth({ weeks, ...filters });

  if (!g || !g.week) {
    return (
      <div className="space-y-section-sm">
        <Back />
        <h1 className="text-h2">Growth</h1>
        <div className="panel-empty space-y-2 p-6 text-small text-neutral-600">
          <p>No weekly audience figures yet. They appear once Performance has worked out a first week of figures.</p>
          <p>
            <Link href={askHref("Performance: work out this week's audience figures.")} className="underline hover:text-primary">
              Ask Performance to work them out
            </Link>
          </p>
        </div>
      </div>
    );
  }

  const week = g.week;
  const all = growth({ weeks })!; // the unfiltered posts, for the filter choices and the pinned lists
  const campaigns = [...new Set(all.posts.map((p) => p.campaign).filter((c): c is string => Boolean(c)))].sort();
  const scored = g.posts.filter((p) => p.ratio !== null).sort((a, b) => (b.ratio as number) - (a.ratio as number));
  const top = scored.slice(0, 3);
  const bottom = scored.length > 3 ? scored.slice(-3).reverse() : [];
  const sort = one(sp.sort) === "ratio" ? "ratio" : "newest";
  const table = sort === "ratio" ? [...scored, ...g.posts.filter((p) => p.ratio === null)] : g.posts;
  const shown = table.slice(0, 40);
  const picked = one(sp.post) ? all.posts.find((p) => p.ref === one(sp.post)) : undefined;
  const filtered = Object.values(filters).some(Boolean);

  return (
    <div className="space-y-section-sm">
      <AutoRefresh seconds={300} />
      <Back />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-h2">Growth</h1>
          <p className="mt-1 text-small text-neutral-600">
            The week to {longDate(week.end)}, against the week before. Followers, reach and subscribers by week; each post against its
            channel&apos;s normal.
          </p>
        </div>
        <nav className="flex gap-1 text-small" aria-label="Weeks shown">
          {RANGES.map((r) => (
            <Link
              key={r}
              href={href(sp, { weeks: String(r) })}
              className={`rounded-sm border-2 px-2 py-0.5 ${r === weeks ? "border-primary text-primary" : "border-neutral-300 text-neutral-600 hover:text-primary"}`}
            >
              {r} weeks
            </Link>
          ))}
        </nav>
      </div>

      {/* 1. What is happening */}
      <section className="space-y-3" aria-labelledby="now">
        <h2 id="now" className="micro-label">
          This week
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {g.channels.map((c) => (
            <Tile
              key={c.anchor}
              label={`${c.label} followers`}
              value={c.now.followers}
              note={c.now.followers === null ? (c.lastCounted ? `Not counted since ${short(c.lastCounted)}` : "Not counted yet") : [c.now.newFollowers !== null ? `${c.now.newFollowers >= 0 ? "+" : ""}${n0(c.now.newFollowers)} new` : null, pct(c.now.pct)].filter(Boolean).join(", ") || "No count last week to compare"}
              flag={c.flag}
              target={`Performance: set a target for ${c.label} followers: <number> by <date>.`}
              anchor={c.anchor}
            />
          ))}
          {g.newsletter && (
            <Tile
              label="Newsletter subscribers"
              value={g.newsletter.now.subscribers}
              note={[g.newsletter.now.newThisWeek !== null ? `+${n0(g.newsletter.now.newThisWeek)} new` : null, pct(g.newsletter.now.pct)].filter(Boolean).join(", ") || "Not counted this week"}
              flag={g.newsletter.flag}
              target="Performance: set a target for newsletter subscribers: <number> by <date>."
              anchor="newsletter"
            />
          )}
          {g.site && (
            <Tile
              label="Website visitors"
              value={g.site.visitors}
              note={g.site.signups !== null ? `${n0(g.site.signups)} signups over 30 days` : "Signups not counted"}
              anchor="site"
            />
          )}
        </div>
      </section>

      {/* 3. What to do (placed second: it is why the page is opened) */}
      <section id="todo" className="space-y-3" aria-labelledby="todo-h">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="todo-h" className="micro-label">
            What to do this week
          </h2>
          <Link href={askHref("Performance: run this week's review now.")} className="text-micro text-neutral-600 underline hover:text-primary">
            Ask for this week&apos;s review again
          </Link>
        </div>
        {g.actions.length === 0 ? (
          <div className="panel-empty p-4 text-small text-neutral-600">
            No actions from a weekly review yet.{" "}
            <Link href={askHref("Performance: run this week's review now.")} className="underline hover:text-primary">
              Ask Performance for this week&apos;s review
            </Link>
            .
          </div>
        ) : (
          <>
            {g.actionsWeek && <p className="text-small text-neutral-600">From the review of {longDate(g.actionsWeek)}.</p>}
            <ul className="grid grid-cols-1 gap-3 lg:grid-cols-3">
              {g.actions.map((a) => (
                <li key={a.key} className="panel flex flex-col gap-2 p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="micro-label">{a.kind}</span>
                    <span className="text-micro text-neutral-600">{a.area}</span>
                  </div>
                  <p className="text-small">{a.text}</p>
                  {a.hint && <p className="text-micro text-neutral-600">{a.hint}</p>}
                  <p className="mt-auto flex flex-wrap gap-x-4 text-small">
                    <Link href={askHref(a.ask)} className="font-medium text-primary underline">
                      Do this
                    </Link>
                    {a.evidence && (
                      <Link href={a.evidence.post ? href(sp, { post: a.evidence.post }, "#post") : a.evidence.href} className="underline hover:text-primary">
                        {a.evidence.label}
                      </Link>
                    )}
                    <Link href={askHref(`Performance: why do you suggest this? "${a.text}"`)} className="underline hover:text-primary">
                      Ask why
                    </Link>
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}
        {g.health.length > 0 && (
          <div id="health" className="panel-quiet space-y-2 p-4">
            <h3 className="text-h4">Figures we are missing</h3>
            <ul className="space-y-2 text-small">
              {g.health.map((h) => (
                <li key={h.key} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <span>
                    {h.text}
                    {h.hint && <span className="block text-micro text-neutral-600">{h.hint}</span>}
                  </span>
                  {h.ask && (
                    <Link href={askHref(h.ask)} className="text-primary underline">
                      Ask the team to fix it
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* 2. Why: each channel on its own scale */}
      <section id="channels" className="space-y-3" aria-labelledby="ch-h">
        <h2 id="ch-h" className="micro-label">
          Followers and reach, by channel
        </h2>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {g.channels.map((c) => (
            <ChannelPanel key={c.anchor} c={c} end={week.end} />
          ))}
          {g.channels.length > 1 && g.totals.impressions.some((p) => p.value !== null) && (
            <article className="panel space-y-2 p-4">
              <h3 className="text-h4">Seen, every channel together</h3>
              <p className="text-micro text-neutral-600">Impressions summed over the channels that report them. A channel without the figure is left out, never counted as nought.</p>
              <Columns points={g.totals.impressions} unit="impressions" label="Impressions by week, all channels" />
            </article>
          )}
        </div>
      </section>

      {g.newsletter && (
        <section id="newsletter" className="space-y-3" aria-labelledby="nl-h">
          <h2 id="nl-h" className="micro-label">
            Who subscribes
          </h2>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <article className="panel space-y-2 p-4">
              <h3 className="text-h4">Subscribers</h3>
              <Line points={g.newsletter.subscribers} unit="subscribers" label="Newsletter subscribers by week" />
              {g.newsletter.now.unsubscribed !== null && (
                <p className="text-micro text-neutral-600">{n0(g.newsletter.now.unsubscribed)} unsubscribed in all.</p>
              )}
            </article>
            <article className="panel space-y-2 p-4">
              <h3 className="text-h4">New each week, by buyer</h3>
              {g.newsletter.split ? (
                <Columns
                  points={g.newsletter.split.map((s) => ({ end: s.end, value: s.target }))}
                  rest={g.newsletter.split.map((s) => s.rest)}
                  unit="new subscribers"
                  parts={["buyers we sell to", "everyone else"]}
                  label="New subscribers each week, buyers we sell to and everyone else"
                />
              ) : (
                <Columns points={g.newsletter.subscribers.map((p, i, a) => ({ end: p.end, value: p.value !== null && a[i - 1]?.value != null ? p.value - (a[i - 1].value as number) : null }))} unit="new subscribers" label="New subscribers each week" />
              )}
              <p className="text-small">
                Share of all subscribers who are buyers we sell to: <span className="font-mono-data text-primary">{share(g.newsletter.now.targetShare)}</span>
                {g.newsletter.flagShare && <FlagChip f={g.newsletter.flagShare} pct />}
              </p>
            </article>
          </div>
          {g.newsletter.personas.length > 0 && (
            <article className="panel space-y-2 p-4">
              <h3 className="text-h4">This week against the four before</h3>
              <PersonaTable rows={g.newsletter.personas} />
              <p className="text-micro text-neutral-600">
                Sorted by buyer. A subscriber whose title matches no buyer counts under Other roles; one with no title found is counted as such, never guessed.
              </p>
            </article>
          )}
        </section>
      )}

      {g.site && g.site.sources.length > 0 && (
        <section id="site" className="space-y-3" aria-labelledby="site-h">
          <h2 id="site-h" className="micro-label">
            Where signups come from
          </h2>
          <article className="panel space-y-2 p-4">
            <SourceTable rows={g.site.sources} conversion={g.site.conversion} />
            <p className="text-micro text-neutral-600">
              {g.site.conversion
                ? "Over the last 30 days. A source with visitors and no signup reads 0%; one with no visitor figure gets no rate."
                : "Visitors this week by source. Signups are not counted on the site yet, so no source has a conversion rate."}
            </p>
          </article>
        </section>
      )}

      <section id="content" className="space-y-3" aria-labelledby="ct-h">
        <h2 id="ct-h" className="micro-label">
          What&apos;s working
        </h2>
        <p className="text-small text-neutral-600">
          Each post against its channel&apos;s normal (1.00× is the channel&apos;s median engagement rate over 90 days).{" "}
          {g.medians.map((m) => `${m.channel}: ${m.rate === null ? "no rate" : `${m.rate.toFixed(1)}%`} over ${m.n} post${m.n === 1 ? "" : "s"}${m.norm ? "" : ", too few to call a normal"}`).join(". ")}
          {g.medians.length ? "." : ""}
        </p>
        <Filters sp={sp} channels={g.channels} formats={all.formats} topics={all.topics} campaigns={campaigns} filtered={filtered} />
        {scored.length > 0 && !g.medians.some((m) => m.norm) && (
          <p className="text-small text-neutral-600">
            No channel has five scored posts yet, so no post is called best or weakest. The table below gives each post&apos;s reading.
          </p>
        )}
        {scored.length > 0 && g.medians.some((m) => m.norm) && (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <Pinned title="Best three" rows={top} sp={sp} />
            {bottom.length > 0 && <Pinned title="Weakest three" rows={bottom} sp={sp} />}
          </div>
        )}
        {picked && <PostDetail p={picked} sp={sp} />}
        <article className="panel space-y-2 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-h4">
              Posts{filtered ? ", filtered" : ""} ({g.posts.length})
            </h3>
            <span className="text-micro text-neutral-600">
              Sort:{" "}
              <Link href={href(sp, { sort: null }, "#content")} className={sort === "newest" ? "text-primary" : "underline hover:text-primary"}>
                newest
              </Link>{" "}
              ·{" "}
              <Link href={href(sp, { sort: "ratio" }, "#content")} className={sort === "ratio" ? "text-primary" : "underline hover:text-primary"}>
                against normal
              </Link>
            </span>
          </div>
          {g.posts.length === 0 ? (
            <p className="text-small text-neutral-600">{filtered ? "No post matches these filters." : "No posts sent yet."}</p>
          ) : (
            <PostRows rows={shown} sp={sp} />
          )}
          {table.length > shown.length && <p className="text-micro text-neutral-600">The newest 40 of {table.length}. Filter to see the rest.</p>}
        </article>
        {all.formats.length > 0 && all.topics.length > 0 && (
          <article className="panel space-y-2 p-4">
            <h3 className="text-h4">Format and topic</h3>
            <Heatmap rows={all.formats} cols={all.topics} grid={g.grid} />
            <p className="text-micro text-neutral-600">
              The median post in each pair, against its channel&apos;s normal. Blue is ahead, orange behind. A grey cell has fewer than three posts behind it, too few to call.
            </p>
          </article>
        )}
      </section>

      <p className="text-micro text-neutral-600">Worked out on {longDate(g.generated)} from the daily pulls.</p>
    </div>
  );
}

function Back() {
  return (
    <Link href="/performance" className="text-small text-neutral-600 underline hover:text-primary">
      ← Performance
    </Link>
  );
}

function FlagChip({ f, pct: isPct }: { f: Flag; pct?: boolean }) {
  const cls = flagClass(f.flag);
  const t = isPct ? share(f.target) : n0(f.target);
  return (
    <span className={`flag ${cls} ml-2`} title={`Target ${f.direction === "gte" ? "at least" : "at most"} ${t}`}>
      {flagWords(f.flag)} · {t}
    </span>
  );
}

function Tile({ label, value, note, flag, target, anchor }: { label: string; value: number | null; note: string; flag?: Flag; target?: string; anchor: string }) {
  return (
    <div className="panel flex flex-col gap-1 p-4">
      <div className="text-small text-neutral-600">{label}</div>
      {value === null ? <div className="text-h4 text-neutral-600">–</div> : <div className="stat">{n0(value)}</div>}
      <div className="font-mono-data text-micro text-neutral-600">{note}</div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-micro">
        {flag ? (
          <span className={`flag ${flagClass(flag.flag)}`}>
            {flagWords(flag.flag)} · target {n0(flag.target)}
          </span>
        ) : null}
        <Link href={`#${anchor}`} className="text-neutral-600 underline hover:text-primary">
          Over time
        </Link>
        {target && (
          <Link href={askHref(target)} className="text-neutral-600 underline hover:text-primary">
            {flag ? "Change target" : "Set a target"}
          </Link>
        )}
      </div>
    </div>
  );
}

function ChannelPanel({ c, end }: { c: ChannelView; end: string }) {
  const f = c.followers.filter((p) => p.value !== null);
  const why =
    f.length >= 2
      ? `Performance: why did ${c.label} followers go from ${n0(f[f.length - 2].value)} to ${n0(f[f.length - 1].value)} in the week to ${short(end)}?`
      : `Performance: what is ${c.label} doing for our audience so far?`;
  return (
    <article id={c.anchor} className="panel scroll-mt-4 space-y-3 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-h4">{c.label}</h3>
        <Link href={askHref(why)} className="text-micro text-neutral-600 underline hover:text-primary">
          Ask why
        </Link>
      </div>
      <div>
        <div className="micro-label mb-1">Followers</div>
        <Line points={c.followers} unit="followers" label={`${c.label} followers by week`} />
      </div>
      <div>
        <div className="micro-label mb-1">Seen</div>
        <Columns points={c.impressions} unit="impressions" label={`${c.label} impressions by week`} />
      </div>
      <p className="text-micro text-neutral-600">
        This week: {c.now.posts} post{c.now.posts === 1 ? "" : "s"}, {n0(c.now.impressions)} impressions, {n0(c.now.engagements)} engagements.
      </p>
    </article>
  );
}

function PersonaTable({ rows }: { rows: { name: string; target: boolean; thisWeek: number; before: number | null; total: number | null }[] }) {
  const hi = Math.max(1, ...rows.map((r) => Math.max(r.thisWeek, r.before ?? 0)));
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-small">
        <thead className="text-left text-neutral-600">
          <tr>
            <th className="py-1 pr-3 font-normal">Buyer</th>
            <th className="hidden py-1 pr-3 font-normal sm:table-cell">New this week, and the weekly average of the four before</th>
            <th className="py-1 pr-3 text-right font-normal">This week</th>
            <th className="py-1 pr-3 text-right font-normal">Average before</th>
            <th className="py-1 text-right font-normal">All subscribers</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className="border-t-2 border-neutral-100">
              <td className="py-1 pr-3">
                {r.name}
                {r.target && <span className="ml-2 text-micro text-primary">we sell to</span>}
              </td>
              <td className="hidden w-1/3 min-w-28 py-1 pr-3 sm:table-cell">
                <div className="space-y-0.5" title={`${r.name}: ${r.thisWeek} this week, ${r.before ?? "no"} a week before`}>
                  <div className={`h-2 rounded-sm ${r.target ? "bg-primary" : ""}`} style={{ width: `${(100 * r.thisWeek) / hi}%`, background: r.target ? undefined : "var(--color-neutral-400)" }} />
                  <div className="h-1 rounded-sm bg-neutral-300" style={{ width: `${(100 * (r.before ?? 0)) / hi}%` }} />
                </div>
              </td>
              <td className="py-1 pr-3 text-right font-mono-data">{r.thisWeek}</td>
              <td className="py-1 pr-3 text-right font-mono-data">{r.before === null ? "–" : r.before}</td>
              <td className="py-1 text-right font-mono-data">{n0(r.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SourceTable({ rows, conversion }: { rows: { source: string; visitors: number | null; signups: number | null; rate: number | null }[]; conversion: boolean }) {
  const sorted = [...rows].sort((a, b) => (b.signups ?? 0) - (a.signups ?? 0) || (b.visitors ?? 0) - (a.visitors ?? 0));
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-small">
        <thead className="text-left text-neutral-600">
          <tr>
            <th className="py-1 pr-3 font-normal">Source</th>
            <th className="py-1 pr-3 text-right font-normal">Visitors</th>
            {conversion && <th className="py-1 pr-3 text-right font-normal">Signups</th>}
            {conversion && <th className="py-1 text-right font-normal">Conversion</th>}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.source} className="border-t-2 border-neutral-100">
              <td className="py-1 pr-3">{r.source}</td>
              <td className="py-1 pr-3 text-right font-mono-data">{r.visitors === null ? "no figure" : n0(r.visitors)}</td>
              {conversion && <td className="py-1 pr-3 text-right font-mono-data">{n0(r.signups)}</td>}
              {conversion && <td className="py-1 text-right font-mono-data">{r.rate === null ? "–" : `${(100 * r.rate).toFixed(1)}%`}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Filters({ sp, channels, formats, topics, campaigns, filtered }: { sp: SP; channels: ChannelView[]; formats: string[]; topics: string[]; campaigns: string[]; filtered: boolean }) {
  const row = (key: string, label: string, opts: { v: string; l: string }[]) =>
    opts.length > 1 && (
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="w-20 text-micro text-neutral-600">{label}</span>
        {opts.map((o) => {
          const on = one(sp[key]) === o.v;
          return (
            <Link
              key={o.v}
              href={href(sp, { [key]: on ? null : o.v, post: null }, "#content")}
              className={`rounded-sm border-2 px-2 py-0.5 text-micro ${on ? "border-primary text-primary" : "border-neutral-300 text-neutral-600 hover:text-primary"}`}
            >
              {o.l}
            </Link>
          );
        })}
      </div>
    );
  return (
    <div className="space-y-1">
      {row("channel", "Channel", channels.map((c) => ({ v: c.anchor, l: c.label })))}
      {row("format", "Format", formats.map((f) => ({ v: f, l: f })))}
      {row("topic", "Topic", topics.map((t) => ({ v: t, l: t })))}
      {row("campaign", "Campaign", campaigns.map((c) => ({ v: c, l: c })))}
      {filtered && (
        <Link href={href(sp, { channel: null, format: null, topic: null, campaign: null, post: null }, "#content")} className="text-micro text-neutral-600 underline hover:text-primary">
          Clear filters
        </Link>
      )}
    </div>
  );
}

function what(p: PostRow): string {
  return [p.format, p.topic].filter(Boolean).join(" on ") || "post";
}

function Pinned({ title, rows, sp }: { title: string; rows: PostRow[]; sp: SP }) {
  return (
    <article className="panel space-y-2 p-4">
      <h3 className="text-h4">{title}</h3>
      <ol className="space-y-2 text-small">
        {rows.map((p) => (
          <li key={p.ref} className="flex flex-wrap items-baseline justify-between gap-x-3">
            <Link href={href(sp, { post: p.ref }, "#post")} className="underline hover:text-primary">
              {p.channel}, {what(p)}, {p.sent ? short(p.sent) : "not sent"}
            </Link>
            <RatioBar ratio={p.ratio} />
          </li>
        ))}
      </ol>
    </article>
  );
}

function PostRows({ rows, sp }: { rows: PostRow[]; sp: SP }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-small">
        <thead className="text-left text-neutral-600">
          <tr>
            <th className="py-1 pr-3 font-normal">Sent</th>
            <th className="py-1 pr-3 font-normal">Channel</th>
            <th className="hidden py-1 pr-3 font-normal sm:table-cell">Format and topic</th>
            <th className="py-1 pr-3 text-right font-normal">Seen</th>
            <th className="hidden py-1 pr-3 text-right font-normal sm:table-cell">Engaged</th>
            <th className="hidden py-1 pr-3 text-right font-normal sm:table-cell">Rate</th>
            <th className="py-1 font-normal">Against normal</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.ref} className="border-t-2 border-neutral-100">
              <td className="py-1 pr-3 whitespace-nowrap">
                <Link href={href(sp, { post: p.ref }, "#post")} className="underline hover:text-primary">
                  {p.sent ? short(p.sent) : "not sent"}
                </Link>
              </td>
              <td className="py-1 pr-3">{p.channel}</td>
              <td className="hidden py-1 pr-3 sm:table-cell">
                {what(p)}
                {p.campaign && <span className="block text-micro text-neutral-600">{p.campaign}</span>}
              </td>
              <td className="py-1 pr-3 text-right font-mono-data">{n0(p.impressions)}</td>
              <td className="hidden py-1 pr-3 text-right font-mono-data sm:table-cell">{n0(p.engagements)}</td>
              <td className="hidden py-1 pr-3 text-right font-mono-data sm:table-cell">{p.rate === null ? "–" : `${p.rate.toFixed(1)}%`}</td>
              <td className="py-1">{p.notScored ? <span className="text-micro text-neutral-600">{p.notScored}</span> : <RatioBar ratio={p.ratio} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PostDetail({ p, sp }: { p: PostRow; sp: SP }) {
  return (
    <article id="post" className="panel scroll-mt-4 space-y-3 border-primary p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-h4">
          {p.channel}, {what(p)}
          {p.sent ? `, sent ${short(p.sent)}` : ""}
        </h3>
        <Link href={href(sp, { post: null }, "#content")} className="text-micro text-neutral-600 underline hover:text-primary">
          Close
        </Link>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-small sm:grid-cols-4">
        <Fig k="Seen" v={n0(p.impressions)} />
        <Fig k="Engaged" v={n0(p.engagements)} />
        <Fig k="Visitors it sent" v={p.visitors === null ? "not tracked" : n0(p.visitors)} />
        <Fig k="Signups after it" v={p.signups === null ? "not tracked" : n0(p.signups)} />
      </dl>
      <p className="text-small">
        {p.notScored ? `Not scored: ${p.notScored.toLowerCase()}.` : <>Against the channel&apos;s normal: <RatioBar ratio={p.ratio} /></>}
        {p.campaign ? ` Part of ${p.campaign}.` : ""}
      </p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div>
          <div className="micro-label mb-1">Seen, by day</div>
          <Line points={p.series.map((s) => ({ end: s.date, value: s.impressions }))} unit="impressions" from0 label="Impressions by pull day" />
        </div>
        <div>
          <div className="micro-label mb-1">Engaged, by day</div>
          <Line points={p.series.map((s) => ({ end: s.date, value: s.engagements }))} unit="engagements" from0 label="Engagements by pull day" />
        </div>
      </div>
      <p className="flex flex-wrap gap-x-4 text-small">
        {p.link && (
          <a href={p.link} target="_blank" rel="noreferrer" className="underline hover:text-primary">
            Open the post
          </a>
        )}
        <Link
          href={askHref(`Content: draft another ${what(p)} for ${p.channel}, like the one sent ${p.sent ? short(p.sent) : ""}, which ran at ${p.ratio === null ? "an unscored rate" : `${p.ratio.toFixed(2)} times the channel's normal`}.`)}
          className="text-primary underline"
        >
          Write another like it
        </Link>
        <Link href={askHref(`Performance: why did the ${what(p)} on ${p.channel} sent ${p.sent ? short(p.sent) : ""} do ${p.ratio !== null && p.ratio >= 1 ? "well" : "poorly"}?`)} className="underline hover:text-primary">
          Ask why
        </Link>
      </p>
    </article>
  );
}

function Fig({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-micro text-neutral-600">{k}</dt>
      <dd className="font-mono-data text-h4 text-primary">{v}</dd>
    </div>
  );
}
