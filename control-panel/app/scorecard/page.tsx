import { redirect } from "next/navigation";

// The Scorecard became the Performance page (2026-11-22), which adds the site's sources and
// pages and each campaign's posts. Kept so an old bookmark still lands.
export default function ScorecardPage() {
  redirect("/performance");
}
