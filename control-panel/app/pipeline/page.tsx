import { redirect } from "next/navigation";

// /pipeline became the Pipeline tab of /outbound, which also shows the signal and enrichment
// stages before the CRM. Kept so an old bookmark still lands.
export default function PipelinePage() {
  redirect("/outbound?tab=pipeline");
}
