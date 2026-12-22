import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";

import type { SunPhase } from "../horizon/model";
import { threadKind } from "../threadKind";

const MARKER = /^\s*◆\s*/u;
const SEPARATOR = "·";

/** `◆ specced · Head of Product` is the role `Head of Product` of the product `specced`. */
export function roleIdentity(title: string): {
  readonly role: string;
  readonly product: string | null;
} {
  const text = title.replace(MARKER, "").trim();
  const separator = text.indexOf(SEPARATOR);
  const product = text.slice(0, Math.max(separator, 0)).trim();
  const role = text.slice(separator + 1).trim();
  if (product.length === 0 || role.length === 0) {
    return { role: role || product || text, product: null };
  }
  return { role, product };
}

type Threads = readonly EnvironmentThreadShell[];
interface SidebarLists {
  readonly pinnedThreads: Threads;
  readonly activeThreads: Threads;
  readonly workingThreads: Threads;
}

/** The roles the sidebar draws as bots, above its list. */
export interface SidebarRoleThreads {
  /** Pinned roles show as a grid of faces, in the pinned order. */
  readonly faces: Threads;
  /** The others show as rows with their latest message. */
  readonly rows: Threads;
}

/**
 * Moves the roles out of the lists they sit in. Snoozed and settled roles stay in their shelves,
 * and a role in a thread group stays under the group's heading.
 */
export function takeSidebarRoles<L extends SidebarLists>(
  lists: L,
): { readonly roles: SidebarRoleThreads; readonly lists: L } {
  const isRole = (thread: EnvironmentThreadShell) =>
    threadKind(thread.title) === "role" && thread.group == null;
  const others = (threads: Threads) => threads.filter((thread) => !isRole(thread));
  return {
    roles: {
      faces: lists.pinnedThreads.filter(isRole),
      // Age never changes, so a role keeps its place when it starts or finishes a run.
      rows: [...lists.activeThreads, ...lists.workingThreads]
        .filter(isRole)
        .toSorted((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0)),
    },
    lists: {
      ...lists,
      pinnedThreads: others(lists.pinnedThreads),
      activeThreads: others(lists.activeThreads),
      workingThreads: others(lists.workingThreads),
    },
  };
}

/** Two and four faces fill whole lines of two; three across leaves one of them alone. */
export function faceColumns(count: number): 2 | 3 {
  return count === 2 || count === 4 ? 2 : 3;
}

/** The role waits on the user or stopped, so its state replaces what it would show at rest. */
export function phaseNeedsUser(phase: SunPhase): boolean {
  return phase === "calling" || phase === "failed";
}

/**
 * Changes when the role has something new to say: a run ended or it asked something. While it
 * works its last message stays.
 */
export function messageRevision(
  thread: Pick<EnvironmentThreadShell, "latestRun" | "source">,
): string {
  return `${thread.latestRun?.completedAt ?? ""}|${thread.source.pendingRuntimeRequest?.id ?? ""}`;
}
