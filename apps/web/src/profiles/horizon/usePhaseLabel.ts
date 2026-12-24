import { useGT } from "gt-react";

import type { HorizonSun } from "./model";

/** Words for a role's state, the same on the horizon and on its bot. */
export function usePhaseLabel(): (role: Pick<HorizonSun, "phase" | "status">) => string {
  const gt = useGT();
  return ({ phase, status }) => {
    switch (phase) {
      case "calling":
        if (status === "approval") return gt`Needs approval`;
        return status === "action" ? gt`Needs you` : gt`Needs your answer`;
      case "failed":
        return status === "limited" ? gt`Usage limit reached` : gt`Failed`;
      case "working":
        return gt`Working`;
      case "watching":
        return gt`Waiting on background work`;
      case "done":
        return gt`Done`;
      case "asleep":
        return gt`Quiet`;
    }
  };
}
