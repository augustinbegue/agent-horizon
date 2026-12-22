import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { threadLatestMessage } from "./threadLatestMessage.ts";

type Projection = Pick<OrchestrationV2ThreadProjection, "runtimeRequests" | "turnItems">;
const projection = (turnItems: readonly object[]) =>
  ({ runtimeRequests: [], turnItems }) as unknown as Projection;
const said = (text: string, streaming = false) => ({ type: "assistant_message", text, streaming });

describe("threadLatestMessage", () => {
  it("reads the last finished message as one plain line", () => {
    expect(
      threadLatestMessage(
        projection([
          said("Older"),
          said("**Shipped** the [export](https://example.com).\n\nNext: tests."),
          { type: "command_execution", input: "ls" },
          said("Half a sen", true),
        ]),
      ),
    ).toEqual({ kind: "message", text: "Shipped the export. Next: tests." });
  });

  it("skips empty messages and bounds long ones", () => {
    expect(threadLatestMessage(projection([said("Real"), said("  ")]))?.text).toBe("Real");
    expect(threadLatestMessage(projection([said("a".repeat(9_000))]))?.text).toHaveLength(400);
    expect(threadLatestMessage(projection([]))).toBeNull();
  });
});
