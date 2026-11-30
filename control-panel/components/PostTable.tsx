import { longDate } from "@/server/state/scorecard";
import type { PostView } from "@/server/state/social";

// The posts table: each post's channel and date, linked, and what it earned. Used on Performance
// for posts outside a campaign and on each campaign's page for its own.

const fmt = (n?: number) => (n === undefined ? "–" : String(n));

export function PostTable({ posts }: { posts: PostView[] }) {
  if (posts.length === 0) return null;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-small">
        <thead className="text-left text-neutral-600">
          <tr>
            <th className="py-1 pr-3 font-normal">Post</th>
            <th className="py-1 pr-3 text-right font-normal">Seen</th>
            <th className="py-1 pr-3 text-right font-normal">Reactions</th>
            <th className="py-1 pr-3 text-right font-normal">Comments</th>
            <th className="py-1 pr-3 text-right font-normal">Shares</th>
            <th className="py-1 text-right font-normal">Clicks</th>
          </tr>
        </thead>
        <tbody>
          {posts.map((p, i) => {
            const label = `${p.channel}, ${p.sentAt ? longDate(p.sentAt) : "date unknown"}`;
            return (
              <tr key={i} className="border-t border-neutral-200">
                <td className="py-1 pr-3">
                  {p.link ? (
                    <a
                      className="underline hover:text-primary"
                      href={p.link}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {label}
                    </a>
                  ) : (
                    label
                  )}
                </td>
                <td className="py-1 pr-3 text-right font-mono-data">{fmt(p.impressions)}</td>
                <td className="py-1 pr-3 text-right font-mono-data">{fmt(p.reactions)}</td>
                <td className="py-1 pr-3 text-right font-mono-data">{fmt(p.comments)}</td>
                <td className="py-1 pr-3 text-right font-mono-data">{fmt(p.reposts)}</td>
                <td className="py-1 text-right font-mono-data">{fmt(p.clicks)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
