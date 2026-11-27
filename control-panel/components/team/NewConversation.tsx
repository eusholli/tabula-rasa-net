"use client";

import { useRouter } from "next/navigation";
import { Composer, sendMessage } from "./Composer";

/** Starts a conversation with the team and opens it. `initial` only fills the box. */
export function NewConversation({ initial, compact, draftKey }: { initial?: string; compact?: boolean; draftKey?: string }) {
  const router = useRouter();
  return (
    <Composer
      disabled={false}
      placeholder="Ask the team anything, or say status"
      initial={initial}
      compact={compact}
      draftKey={draftKey}
      onSend={async (text, file) => {
        const { thread } = await sendMessage(text, file);
        router.push(`/team/${thread}`);
      }}
    />
  );
}
