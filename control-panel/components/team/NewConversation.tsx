"use client";

import { useRouter } from "next/navigation";
import { Composer, sendMessage } from "./Composer";

/** Starts a conversation with the team and opens it. */
export function NewConversation() {
  const router = useRouter();
  return (
    <Composer
      disabled={false}
      placeholder="Ask the team anything, or say status"
      onSend={async (text, file) => {
        const { thread } = await sendMessage(text, file);
        router.push(`/team/${thread}`);
      }}
    />
  );
}
