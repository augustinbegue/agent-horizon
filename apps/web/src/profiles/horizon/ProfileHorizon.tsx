import { useNavigate } from "@tanstack/react-router";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { useEffect, useState } from "react";

import { resolveThreadLastVisitedAt } from "../../components/Sidebar.logic";
import { SharedTooltipTrigger } from "../../components/ui/shared-tooltip";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useNowMinute } from "../../hooks/useNowMinute";
import { useTheme } from "../../hooks/useTheme";
import { useOwnerWindow } from "../../lib/ownerWindow";
import { cn } from "../../lib/utils";
import { useProjects, useQuietThreadShells } from "../../state/entities";
import { buildThreadRouteParams } from "../../threadRoutes";
import { useUiStateStore } from "../../uiStateStore";
import { useProfilesState } from "../store";
import { buildProductAccents } from "../threadKind";
import { useProfileProjectGroups } from "../useProfileProjectGroups";
import {
  buildHorizonScene,
  HORIZON_APEX,
  horizonDrop,
  placeSunLabels,
  SUN_PHASES,
  type HorizonScene,
  type HorizonWorld,
} from "./model";
import { readHorizonPalette } from "./palette";
import { HorizonRenderer } from "./renderer";
import { usePhaseLabel } from "./usePhaseLabel";

function useHorizonScene(): HorizonScene {
  const { profiles, activeId } = useProfilesState();
  const groups = useProfileProjectGroups();
  const projects = useProjects();
  const shells = useQuietThreadShells();
  const localVisits = useUiStateStore((state) => state.threadLastVisitedAtById);
  const nowMinute = useNowMinute();
  return buildHorizonScene({
    profiles,
    activeId,
    groups,
    threads: shells.map((thread) => ({
      ...thread,
      lastVisitedAt: resolveThreadLastVisitedAt(
        thread.lastVisitedAt,
        localVisits[scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))],
      ),
    })),
    accents: buildProductAccents(projects, profiles),
    now: `${nowMinute}:00.000Z`,
  });
}

/**
 * The new-thread screen's backdrop: a dithered planet with one sun per role thread. A sun's height
 * is how much its role needs the user, and each profile is another side of the planet.
 */
export function ProfileHorizon() {
  const scene = useHorizonScene();
  const view = useOwnerWindow();
  const { theme, resolvedTheme } = useTheme();
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [renderer] = useState(() => new HorizonRenderer());
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- owns the canvas's WebGL context and frame loop
  useEffect(
    () => (canvas === null ? undefined : renderer.attach(canvas, view)),
    [canvas, renderer, view],
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands the scene to the WebGL renderer
  useEffect(() => renderer.setScene(scene), [renderer, scene]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands the motion preference to the WebGL renderer
  useEffect(() => renderer.setReducedMotion(reducedMotion), [renderer, reducedMotion]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the applied theme's colours from the DOM for WebGL
  useEffect(() => {
    if (canvas !== null) renderer.setPalette(readHorizonPalette(canvas, resolvedTheme === "dark"));
  }, [canvas, renderer, resolvedTheme]);

  const world = scene.worlds[scene.activeIndex];
  return (
    <div
      data-profile-horizon={world?.id ?? "all"}
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden [container-type:size]"
    >
      {/* A theme's colours are read once per canvas, so another theme gets another canvas. */}
      <canvas
        key={theme}
        ref={setCanvas}
        aria-hidden="true"
        className="absolute inset-0 size-full"
      />
      {world ? <HorizonSuns key={world.id ?? "all"} world={world} /> : null}
    </div>
  );
}

/** The suns as links. Laid out in container units, so they follow the canvas without measuring. */
function HorizonSuns({ world }: { readonly world: HorizonWorld }) {
  const gt = useGT();
  const navigate = useNavigate();
  const open = (threadRef: ScopedThreadRef) =>
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(threadRef),
    });
  const describe = usePhaseLabel();
  const labels = placeSunLabels(world.suns);
  if (world.suns.length === 0) return null;
  return (
    <ul
      aria-label={gt`Roles`}
      className="transition-opacity delay-700 duration-300 motion-reduce:transition-none starting:opacity-0"
    >
      {world.suns.map((sun) => {
        const state = describe(sun);
        const label = labels.get(sun.key);
        const drop = horizonDrop(sun.x, world.radius) * 100;
        const top = (HORIZON_APEX - SUN_PHASES[sun.phase].altitude) * 100;
        return (
          <li
            key={sun.key}
            className="absolute flex -translate-x-1/2 -translate-y-1/2 justify-center transition-[top] duration-500 motion-reduce:transition-none"
            style={{ left: `${sun.x * 100}%`, top: `calc(${top}cqh + ${drop}cqw)` }}
          >
            <SharedTooltipTrigger
              label={`${sun.label} · ${state}`}
              render={
                <button
                  type="button"
                  aria-label={`${sun.label}, ${state}`}
                  data-horizon-sun={sun.phase}
                  className="pointer-events-auto size-11 cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  onClick={() => open(sun.threadRef)}
                />
              }
            />
            {label ? (
              <span
                aria-hidden="true"
                // Beside the sun, so its beam stays whole.
                className={cn(
                  "absolute top-1/2 flex -translate-y-1/2 flex-col rounded-md bg-background/75 px-1.5 py-0.5 text-2xs leading-tight max-sm:hidden",
                  label.left ? "right-full items-end" : "left-full",
                )}
                style={{
                  // Clear of both suns' buttons, or of its own and half the middle.
                  maxWidth: `calc(${label.room * 100}cqw - ${label.shared ? 1.75 : 3.25}rem)`,
                }}
              >
                <span className="max-w-full truncate font-medium text-foreground">{sun.label}</span>
                <span
                  className={cn(
                    "max-w-full truncate",
                    sun.phase === "failed"
                      ? "text-destructive-foreground"
                      : "text-warning-foreground",
                  )}
                >
                  {state}
                </span>
              </span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
