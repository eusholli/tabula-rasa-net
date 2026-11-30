import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Thread } from "@/components/team/Thread";
import { panelUser } from "@/server/identity";
import { mayDelete, THREAD_ID } from "@/server/state/web";

export const dynamic = "force-dynamic";

// One conversation with the team. A server shell, so who is asking is read here from the login and
// the browser is never trusted to say.
export default async function TeamThreadPage({ params }: PageProps<"/team/[id]">) {
  const { id } = await params;
  if (!THREAD_ID.test(id)) notFound();
  const who = panelUser(await headers());
  return <Thread id={id} canWrite={!!who} who={who} canDelete={mayDelete(id, who)} />;
}
