import { settlePromise } from "@t3tools/client-runtime/state/runtime";

import { ensureLocalApi } from "../localApi";
import { useThreadSelectionStore } from "../threadSelectionStore";
import { useUiStateStore } from "../uiStateStore";
import { deleteProfile, setActiveProfile } from "./store";

/** Filters the sidebar to a profile; a selection made under the old list could hold threads the new one hides. */
export function activateProfile(id: string) {
  useThreadSelectionStore.getState().clearSelection();
  setActiveProfile(id);
}

/** Back to every project: no profile, and no native scope left over. */
export function showAllProfiles() {
  useThreadSelectionStore.getState().clearSelection();
  setActiveProfile(null);
  useUiStateStore.getState().setSidebarProjectScopeKeys([]);
}

export async function confirmDeleteProfile(id: string, message: string): Promise<boolean> {
  const confirmed = await settlePromise(() =>
    ensureLocalApi().dialogs.confirm(message, { variant: "destructive" }),
  );
  if (confirmed._tag === "Failure" || !confirmed.value) return false;
  useThreadSelectionStore.getState().clearSelection();
  deleteProfile(id);
  return true;
}
