import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { resolveThreadActivityTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import {
  AuthOrchestrationOperateScope,
  type ContextMenuSource,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { useGT } from "gt-react";
import {
  useState,
  type ComponentProps,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";

import { resolveThreadLastVisitedAt } from "../../components/Sidebar.logic";
import {
  JumpHintBadge,
  RelativeTimeLabel,
  ThreadRenameInput,
} from "../../components/sidebar/SidebarThreadRow";
import { useThreadIntentPrefetch } from "../../components/sidebar/useThreadIntentPrefetch";
import { ThreadHoverCard, ThreadHoverCardTrigger } from "../../components/ThreadHoverCard";
import { contextMenuSourceOf } from "../../contextMenuSource";
import { useNowMinute } from "../../hooks/useNowMinute";
import { cn } from "../../lib/utils";
import { readEnvironmentScope } from "../../state/session";
import { orchestrationEnvironment } from "../../state/orchestration";
import { useEnvironmentQuery } from "../../state/query";
import { useThreadSelectionStore } from "../../threadSelectionStore";
import { useUiStateStore } from "../../uiStateStore";
import { sunPhase, type SunPhase } from "../horizon/model";
import { usePhaseLabel } from "../horizon/usePhaseLabel";
import { titleProduct } from "../model";
import {
  faceColumns,
  messageRevision,
  phaseNeedsUser,
  roleIdentity,
  type SidebarRoleThreads,
} from "./model";
import { RoleBot } from "./RoleBot";

/** The sidebar's own thread handlers, so a bot opens, renames and offers the same menu as a row. */
interface RoleActions {
  readonly routeThreadKey: string | null;
  readonly revealActiveRow: (row: HTMLElement | null, key: string) => (() => void) | undefined;
  readonly renamingThreadKey: string | null;
  readonly renamingTitle: string;
  readonly onThreadClick: (event: ReactMouseEvent, threadRef: ScopedThreadRef) => void;
  readonly onThreadActivate: (threadRef: ScopedThreadRef) => void;
  readonly onStartRename: (threadRef: ScopedThreadRef, title: string) => void;
  readonly onRenameTitleChange: (title: string) => void;
  readonly onCommitRename: (threadRef: ScopedThreadRef, title: string) => void;
  readonly onCancelRename: () => void;
  readonly onContextMenu: (
    threadRef: ScopedThreadRef,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
}

/**
 * The role threads as bots, first in the sidebar's list so its arrow keys and jump hints reach
 * them. Pinned roles are faces; the others are rows that carry what the role last said.
 */
export function SidebarRoles(
  props: RoleActions & {
    readonly roles: SidebarRoleThreads;
    readonly jumpLabelByKey: ReadonlyMap<string, string> | null;
  },
) {
  const { roles, jumpLabelByKey, ...actions } = props;
  const gt = useGT();
  const threads = [...roles.faces, ...roles.rows];
  if (threads.length === 0) return null;
  const showProduct = new Set(threads.map((thread) => titleProduct(thread.title))).size > 1;
  const itemOf = (thread: EnvironmentThreadShell, form: "face" | "row") => {
    const key = threadKeyOf(thread);
    const previous = roles.faces[roles.faces.indexOf(thread) - 1];
    return (
      <RoleItem
        key={key}
        {...actions}
        thread={thread}
        form={form}
        showProduct={showProduct}
        jumpLabel={jumpLabelByKey?.get(key) ?? null}
        // Left and Right go to a row's parent and first child: chained, they walk the grid.
        navigationParent={form === "face" && previous ? threadKeyOf(previous) : undefined}
      />
    );
  };
  return (
    <li data-sidebar-roles="" className="list-none pb-2">
      <div className="flex h-8 items-center px-2 text-xs font-medium text-sidebar-muted-foreground">
        {gt`Roles`}
      </div>
      {roles.faces.length > 0 ? (
        <div
          className={cn(
            "grid gap-1",
            faceColumns(roles.faces.length) === 2 ? "grid-cols-2" : "grid-cols-3",
          )}
        >
          {roles.faces.map((thread) => itemOf(thread, "face"))}
        </div>
      ) : null}
      {roles.rows.length > 0 ? (
        <div className={cn("flex flex-col gap-px", roles.faces.length > 0 && "mt-1")}>
          {roles.rows.map((thread) => itemOf(thread, "row"))}
        </div>
      ) : null}
    </li>
  );
}

function threadKeyOf(thread: EnvironmentThreadShell): string {
  return scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
}

function RoleItem(
  props: RoleActions & {
    readonly thread: EnvironmentThreadShell;
    readonly form: "face" | "row";
    readonly showProduct: boolean;
    readonly jumpLabel: string | null;
    readonly navigationParent: string | undefined;
  },
) {
  const { thread, form, showProduct, jumpLabel } = props;
  const threadRef = scopeThreadRef(thread.environmentId, thread.id);
  const threadKey = scopedThreadKey(threadRef);
  const nowMinute = useNowMinute();
  const localVisit = useUiStateStore((state) => state.threadLastVisitedAtById[threadKey]);
  const isSelected = useThreadSelectionStore((state) => state.selectedThreadKeys.has(threadKey));
  const prefetch = useThreadIntentPrefetch(threadRef);
  const { phase, status } = sunPhase(
    { ...thread, lastVisitedAt: resolveThreadLastVisitedAt(thread.lastVisitedAt, localVisit) },
    `${nowMinute}:00.000Z`,
  );
  const state = usePhaseLabel()({ phase, status });
  const { role, product } = roleIdentity(thread.title);
  const isActive = props.routeThreadKey === threadKey;
  const isRenaming = props.renamingThreadKey === threadKey;
  const { revealActiveRow } = props;
  const needsUser = phaseNeedsUser(phase);
  const stateColor = phase === "failed" ? "text-error-foreground" : "text-warning-foreground";

  const canRename = () =>
    !isRenaming && readEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope);
  const handleKeyDown = (event: ReactKeyboardEvent) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "F2" && canRename()) {
      event.preventDefault();
      props.onStartRename(threadRef, thread.title);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      props.onThreadActivate(threadRef);
    }
  };
  const handleDoubleClick = (event: ReactMouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !canRename()) return;
    event.preventDefault();
    props.onStartRename(threadRef, thread.title);
  };
  const surface: ComponentProps<"div"> = {
    ref: isActive ? (node) => revealActiveRow(node, threadKey) : undefined,
    role: "button",
    tabIndex: 0,
    "aria-label": `${thread.title}, ${state}`,
    "aria-current": isActive ? "page" : undefined,
    onClick: (event) => props.onThreadClick(event, threadRef),
    onDoubleClick: handleDoubleClick,
    onKeyDown: handleKeyDown,
    onContextMenu: (event) => {
      event.preventDefault();
      props.onContextMenu(
        threadRef,
        { x: event.clientX, y: event.clientY },
        contextMenuSourceOf(event),
      );
    },
    onPointerEnter: prefetch.onPointerEnter,
    onPointerLeave: prefetch.onPointerLeave,
    onPointerDown: prefetch.onPointerDown,
    className: cn(
      "relative min-w-0 cursor-pointer rounded-md outline-none select-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
      isActive
        ? "forced-colors:outline-2 forced-colors:outline-solid forced-colors:-outline-offset-2"
        : isSelected
          ? "bg-sidebar-row-selected"
          : "hover:bg-sidebar-row-hover",
      form === "row" || isRenaming
        ? "flex items-start gap-2.5 px-2 py-1.5 text-start"
        : "flex flex-col items-center gap-1 px-1 pt-2.5 pb-2 text-center",
      isRenaming && form === "face" && "col-span-full items-center",
    ),
  };
  const card = (
    <ThreadHoverCard title={thread.title}>
      <span className={cn(needsUser && stateColor)}>{state}</span>
      {/* Every bot shares one hover card, so without a key it would keep the last bot's message. */}
      <RoleMessage
        key={threadKey}
        thread={thread}
        phase={phase}
        className="line-clamp-6 text-foreground/80"
      />
    </ThreadHoverCard>
  );
  const name = <span className="min-w-0 truncate text-sm font-medium">{role}</span>;

  return (
    <ThreadHoverCardTrigger
      card={card}
      disabled={isRenaming}
      render={
        <div
          {...surface}
          data-sidebar-row={threadKey}
          data-sidebar-parent={props.navigationParent}
          data-thread-product={titleProduct(thread.title) ?? undefined}
          data-role-phase={phase}
          data-testid={`sidebar-role-${form}`}
        />
      }
    >
      <RoleBot role={role} phase={phase} size={form === "face" && !isRenaming ? 48 : 32} />
      {isRenaming ? (
        <ThreadRenameInput
          title={props.renamingTitle}
          onTitleChange={props.onRenameTitleChange}
          onCommit={() => props.onCommitRename(threadRef, props.renamingTitle)}
          onCancel={props.onCancelRename}
        />
      ) : form === "face" ? (
        <>
          <span className="flex w-full min-w-0 flex-col items-center leading-tight">
            <span className="max-w-full truncate text-xs font-medium">{role}</span>
            <span
              className={cn(
                "max-w-full truncate text-2xs",
                needsUser ? stateColor : "text-sidebar-muted-foreground",
              )}
            >
              {needsUser || !showProduct ? state : product}
            </span>
          </span>
          {jumpLabel ? (
            <span className="absolute top-1 right-1">
              <JumpHintBadge label={jumpLabel} />
            </span>
          ) : null}
        </>
      ) : (
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex h-5 min-w-0 items-center gap-1.5">
            {name}
            {showProduct && product !== null ? (
              // The colour already tells the product, so it gives way before the role's name.
              <span className="min-w-0 shrink-99 truncate text-xs text-sidebar-muted-foreground">
                {product}
              </span>
            ) : null}
            <span className="ml-auto shrink-0 text-xs tabular-nums text-secondary-label">
              {jumpLabel ? (
                <JumpHintBadge label={jumpLabel} />
              ) : (
                <RelativeTimeLabel timestamp={resolveThreadActivityTimestamp(thread)} />
              )}
            </span>
          </span>
          <RoleMessage
            thread={thread}
            phase={phase}
            fallback={state}
            className={cn(
              "line-clamp-2 text-xs",
              needsUser ? stateColor : "text-sidebar-muted-foreground",
            )}
          />
        </span>
      )}
    </ThreadHoverCardTrigger>
  );
}

/** What the role asks, or the last thing it said; the fallback until that is known. */
function RoleMessage(props: {
  readonly thread: EnvironmentThreadShell;
  readonly phase: SunPhase;
  readonly fallback?: string;
  readonly className: string;
}) {
  const { thread, phase, fallback = null } = props;
  const { data } = useEnvironmentQuery(
    orchestrationEnvironment.threadLatestMessage({
      environmentId: thread.environmentId,
      input: { threadId: thread.id, revision: messageRevision(thread) },
    }),
  );
  // The next revision loads behind the message on screen.
  const [shown, setShown] = useState(data);
  if (data !== null && data !== shown) setShown(data);
  const message = data ?? shown;
  // An old message under a role that waits or failed would pass for the reason.
  const text =
    phase === "failed" || (phase === "calling" && message?.kind !== "request")
      ? fallback
      : (message?.text ?? fallback);
  return text === null ? null : (
    <span dir="auto" className={props.className}>
      {text}
    </span>
  );
}
