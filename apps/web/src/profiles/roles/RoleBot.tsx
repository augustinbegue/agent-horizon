import { observeVisibleAnimation } from "../../lib/visibleAnimation";
import { cn } from "../../lib/utils";
import type { SunPhase } from "../horizon/model";
import { EYE_PATHS, FEET_PATHS, roleSprite, roleSpritePaths, SPRITE_SIZE } from "./sprites";
import "./roles.css";

const DOT_COLORS: Readonly<Partial<Record<SunPhase, string>>> = {
  calling: "bg-(--thread-dot-wait)",
  failed: "bg-(--thread-dot-fail)",
  done: "bg-(--thread-dot-done)",
};

/** A role as a pixel bot: its product gives the colour, its role the shape, its state the eyes. */
export function RoleBot(props: {
  readonly role: string;
  readonly phase: SunPhase;
  /** A multiple of 16 keeps the pixels square. */
  readonly size: number;
}) {
  const { role, phase, size } = props;
  const paths = roleSpritePaths(roleSprite(role));
  const dot = DOT_COLORS[phase];
  return (
    <span
      aria-hidden="true"
      data-role-bot=""
      ref={phase === "working" ? observeVisibleAnimation : undefined}
      className="relative inline-block shrink-0"
    >
      <svg
        data-bot-part="sprite"
        data-phase={phase}
        width={size}
        height={size}
        viewBox={`0 0 ${SPRITE_SIZE} ${SPRITE_SIZE}`}
      >
        <path data-bot-part="stand" fill="var(--bot-shade)" d={FEET_PATHS[0]} />
        <path data-bot-part="stride" fill="var(--bot-shade)" d={FEET_PATHS[1]} />
        <g data-bot-part="head">
          <path fill="var(--bot)" d={paths.body} />
          <path fill="var(--bot-shade)" d={paths.shade} />
          <path fill="var(--bot-light)" d={paths.light} />
          <path fill="var(--bot-eye)" d={EYE_PATHS[phase]} />
        </g>
      </svg>
      {phase === "working" ? (
        <span
          data-bot-part="dots"
          className="absolute -right-1.5 -bottom-0.5 flex gap-0.5 rounded-full bg-(--thread-dot-run) px-1 py-0.75 ring-2 ring-sidebar"
        >
          <i className="size-0.75 rounded-full bg-white" />
          <i className="size-0.75 rounded-full bg-white" />
          <i className="size-0.75 rounded-full bg-white" />
        </span>
      ) : dot ? (
        <span
          className={cn("absolute -top-0.5 -right-1 size-2 rounded-full ring-2 ring-sidebar", dot)}
        />
      ) : null}
    </span>
  );
}
