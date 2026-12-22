import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts";

import { derivePendingThreadRequests } from "./threadRequests.ts";
import { markdownText } from "./subagentDisplay.ts";

export interface ThreadLatestMessage {
  /** `request` waits on the user; `message` is the last thing the agent said. */
  readonly kind: "request" | "message";
  readonly text: string;
}

// A preview shows a few lines, so a long report is cut before its Markdown is read.
const MAX_SOURCE_LENGTH = 2_000;
const MAX_TEXT_LENGTH = 400;

function plainText(markdown: string | undefined): string | null {
  if (markdown === undefined) return null;
  const text = markdownText(markdown.slice(0, MAX_SOURCE_LENGTH)).replace(/\s+/g, " ").trim();
  return text.length === 0 ? null : text.slice(0, MAX_TEXT_LENGTH);
}

/** What the thread asks of the user, else its last finished message, as plain text. */
export function threadLatestMessage(
  projection: Pick<OrchestrationV2ThreadProjection, "runtimeRequests" | "turnItems">,
): ThreadLatestMessage | null {
  const { approvals, userInputs } = derivePendingThreadRequests(projection);
  const request =
    plainText(userInputs.at(-1)?.questions[0]?.question) ??
    plainText(approvals.at(-1)?.reason ?? approvals.at(-1)?.detail);
  if (request !== null) return { kind: "request", text: request };
  for (let index = projection.turnItems.length - 1; index >= 0; index--) {
    const item = projection.turnItems[index]!;
    if (item.type !== "assistant_message" || item.streaming) continue;
    const text = plainText(item.text);
    if (text !== null) return { kind: "message", text };
  }
  return null;
}
