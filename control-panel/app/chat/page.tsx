import { Chat } from "./Chat";

export const dynamic = "force-dynamic";

// The strategy conversation. A server shell, so the operator flag is read here and
// the browser never sees an environment variable.
export default function ChatPage() {
  return <Chat operator={Boolean(process.env.CONSOLE_OPERATOR)} />;
}
