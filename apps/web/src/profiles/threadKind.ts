import type { ProjectIconColor } from "@t3tools/contracts";

import { foldProfileText, titleProduct, type Profile } from "./model";

export type ThreadKind = "role" | "loop" | "worker";

const KIND_MARKERS = /^\s*([◆⟳↳])(?=\s|$)/u;
const KIND_BY_MARKER: Readonly<Record<string, ThreadKind>> = {
  "◆": "role",
  "⟳": "loop",
  "↳": "worker",
};

/** `◆ …` is a role, `⟳ …` a loop, `↳ …` a worker; any other title is an ordinary thread. */
export function threadKind(title: string): ThreadKind | null {
  const marker = KIND_MARKERS.exec(title)?.[1];
  return marker === undefined ? null : (KIND_BY_MARKER[marker] ?? null);
}

/** The list status a row shows, with the two states the row derives from it: done and woke. */
export function threadRowStatus(input: {
  readonly status: string;
  readonly isUnread: boolean;
  readonly isWoke: boolean;
}): string {
  if (input.status !== "ready") return input.status;
  if (input.isWoke) return "woke";
  return input.isUnread ? "done" : "ready";
}

/** The `data-*` attributes the sidebar row carries for `threadKinds.css`. */
export function threadRowDataAttributes(input: {
  readonly title: string;
  readonly status: string;
  readonly isUnread: boolean;
  readonly isWoke: boolean;
}) {
  return {
    "data-thread-kind": threadKind(input.title) ?? undefined,
    "data-thread-product": titleProduct(input.title) ?? undefined,
    "data-thread-status": threadRowStatus(input),
  };
}

interface AccentProject {
  readonly title: string;
  readonly projectIcon?:
    | { readonly kind: string; readonly color?: ProjectIconColor }
    | null
    | undefined;
}

/** What titles call the work that serves every product. */
const SHARED_PRODUCTS = ["global", "tooling"];

/**
 * The colour of each product a title can name: its project's icon colour, else the colour the pill
 * of the first profile that lists it shows. Work shared by every product is purple when no profile
 * lists it; any other product without a colour has no entry.
 */
export function buildProductAccents(
  projects: readonly AccentProject[],
  profiles: readonly Pick<Profile, "color" | "projects" | "titles">[],
): ReadonlyMap<string, ProjectIconColor> {
  const accents = new Map<string, ProjectIconColor>();
  for (const project of projects) {
    const color = project.projectIcon?.color;
    const product = foldProfileText(project.title);
    if (color !== undefined && product.length > 0 && !accents.has(product)) {
      accents.set(product, color);
    }
  }
  const ownColors = new Map(accents);
  for (const profile of profiles) {
    const color =
      profile.projects
        .map((project) => ownColors.get(foldProfileText(project)))
        .find((own) => own !== undefined) ?? profile.color;
    for (const entry of [...profile.titles, ...profile.projects]) {
      const product = foldProfileText(entry);
      if (product.length > 0 && !accents.has(product)) accents.set(product, color);
    }
  }
  for (const product of SHARED_PRODUCTS) {
    if (!accents.has(product)) accents.set(product, "purple");
  }
  return accents;
}

// Tailwind's 600 and 400 stops, as the project icon picker draws them in light and dark.
export const ACCENT_STOPS: Readonly<
  Record<ProjectIconColor, readonly [light: string, dark: string]>
> = {
  gray: ["#4b5563", "#9ca3af"],
  red: ["#dc2626", "#f87171"],
  orange: ["#ea580c", "#fb923c"],
  amber: ["#d97706", "#fbbf24"],
  yellow: ["#ca8a04", "#facc15"],
  lime: ["#65a30d", "#a3e635"],
  green: ["#16a34a", "#4ade80"],
  emerald: ["#059669", "#34d399"],
  teal: ["#0d9488", "#2dd4bf"],
  cyan: ["#0891b2", "#22d3ee"],
  sky: ["#0284c7", "#38bdf8"],
  blue: ["#2563eb", "#60a5fa"],
  indigo: ["#4f46e5", "#818cf8"],
  violet: ["#7c3aed", "#a78bfa"],
  purple: ["#9333ea", "#c084fc"],
  fuchsia: ["#c026d3", "#e879f9"],
  pink: ["#db2777", "#f472b6"],
  rose: ["#e11d48", "#fb7185"],
};

/** One `--thread-accent` rule per product; `escape` is `CSS.escape` in the app. */
export function productAccentCss(
  accents: ReadonlyMap<string, ProjectIconColor>,
  escape: (value: string) => string,
): string {
  return [...accents]
    .map(([product, color]) => {
      const [light, dark] = ACCENT_STOPS[color];
      return `[data-thread-product="${escape(product)}"]{--thread-accent:light-dark(${light},${dark})}`;
    })
    .join("\n");
}
