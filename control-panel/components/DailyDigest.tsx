"use client";

import { useState } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/api";
import type { Digest } from "@/server/state/digest";

// The end-of-day digest on Ops (D6): per person, what they spent, what saved and which files it
// changed, and what was granted or refused. The runtime writes one at each midnight reset and posts
// the same to #team-log. It informs; nothing waits on it.

const money = (n: number) => `$${n.toFixed(2)}`;

export function DailyDigest() {
  const { data } = useSWR<{ digests: Digest[] }>("/api/team/digest", fetcher, { refreshInterval: 300_000, revalidateOnFocus: true });
  const [pick, setPick] = useState(0);
  const all = data?.digests ?? [];
  if (!data) return null;
  const d = all[Math.min(pick, all.length - 1)];
  return (
    <section>
      <h2 className="mb-1 text-h3">End-of-day digest</h2>
      <p className="mb-3 max-w-[var(--container-max-prose)] text-small text-neutral-600">
        What each person spent and saved on a closed day, written at midnight and posted to #team-log.
      </p>
      {!d ? (
        <div className="panel-empty p-5 text-small text-neutral-600">No digest yet. The runtime writes the first one at the next midnight reset.</div>
      ) : (
        <>
          <div className="mb-2 flex flex-wrap items-center gap-3 font-mono-data text-micro">
            <label className="flex items-center gap-2">
              day
              <select className="rounded-md border-2 border-neutral-300 bg-panel px-2 py-1" value={pick} onChange={(e) => setPick(Number(e.target.value))}>
                {all.map((x, i) => (
                  <option key={x.day} value={i}>
                    {x.day}
                  </option>
                ))}
              </select>
            </label>
            <span>
              total {money(d.spent)} · {d.timezone}
            </span>
          </div>
          {d.people.length === 0 ? (
            <div className="font-mono-data text-micro text-neutral-600">no runs and no saves that day</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full font-mono-data text-micro">
                <thead className="text-left text-neutral-600">
                  <tr>
                    <th className="py-1 pr-4 font-normal">who</th>
                    <th className="py-1 pr-4 text-right font-normal">spent</th>
                    <th className="py-1 pr-4 text-right font-normal">runs</th>
                    <th className="py-1 pr-4 text-right font-normal">saves</th>
                    <th className="py-1 pr-4 font-normal">files changed</th>
                    <th className="py-1 font-normal">budget</th>
                  </tr>
                </thead>
                <tbody>
                  {d.people.map((p) => (
                    <tr key={p.who} className="border-t border-neutral-300 align-top">
                      <td className="py-1 pr-4 break-all">{p.who === "schedule" ? "scheduled jobs" : p.who}</td>
                      <td className="py-1 pr-4 text-right">{money(p.spent)}</td>
                      <td className="py-1 pr-4 text-right">{p.runs}</td>
                      <td className="py-1 pr-4 text-right">{p.saves}</td>
                      <td className="py-1 pr-4 break-all">
                        {p.files.join(", ")}
                        {p.more ? ` and ${p.more} more` : ""}
                      </td>
                      <td className="py-1">
                        {[p.granted ? `granted ${money(p.granted)}` : "", p.refused ? "refused more" : "", p.expired ? "asked, nobody answered" : ""].filter(Boolean).join("; ")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
