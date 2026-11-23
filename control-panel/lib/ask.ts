// A link to the Team page with a request already in the box. The person reads it and presses
// Send, so the request goes through the same inbox, identity and router as anything they type.
// Nothing is sent by following the link.
export function askHref(text: string): string {
  return `/team?${new URLSearchParams({ ask: text }).toString()}#new`;
}
