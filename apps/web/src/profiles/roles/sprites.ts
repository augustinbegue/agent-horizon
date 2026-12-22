import type { SunPhase } from "../horizon/model";
import { foldProfileText } from "../model";

/** A bot is drawn on a square grid of this many pixels. */
export const SPRITE_SIZE = 16;

/** `#` is the body, `+` its shade and `*` its light. A row starts at the sprite's left edge. */
type Rows = readonly (readonly [y: number, pixels: string])[];

const BODIES = {
  dome: [
    [5, "....########"],
    [6, "...##########"],
    [7, "..############"],
    [8, "..############"],
    [9, "..############"],
    [10, "..############"],
    [11, "..############"],
    [12, "..############"],
    [13, "..++++++++++++"],
  ],
  block: [
    [5, "..############"],
    [6, "..############"],
    [7, "..############"],
    [8, "..############"],
    [9, ".+############+"],
    [10, ".+############+"],
    [11, ".+############+"],
    [12, "..############"],
    [13, "..++++++++++++"],
  ],
  crab: [
    [5, "...##########"],
    [6, "..############"],
    [7, "..############"],
    [8, "..############"],
    [9, "++############++"],
    [10, "++############++"],
    [11, "..############"],
    [12, "..############"],
    [13, "...++++++++++"],
  ],
  pod: [
    [5, ".....######"],
    [6, "...##########"],
    [7, "...##########"],
    [8, "...##########"],
    [9, "...##########"],
    [10, "..############"],
    [11, "..############"],
    [12, "..############"],
    [13, "...++++++++++"],
  ],
} satisfies Record<string, Rows>;

const HATS = {
  antenna: [
    [0, ".......**"],
    [1, ".......**"],
    [2, ".......++"],
    [3, ".......++"],
    [4, ".....++++++"],
  ],
  bowler: [
    [0, ".....++++++"],
    [1, "....++++++++"],
    [2, "....++++++++"],
    [3, "....********"],
    [4, ".++++++++++++++"],
  ],
  crown: [
    [1, "...+...++...+"],
    [2, "...++.++++.++"],
    [3, "...++++++++++"],
    [4, "...+*++**++*+"],
  ],
  propeller: [
    [0, ".+++++....+++++"],
    [1, ".++++++**++++++"],
    [2, ".......++"],
    [3, ".....++++++"],
    [4, "....++++++++"],
  ],
  hardhat: [
    [1, "......+**+"],
    [2, "....+++**+++"],
    [3, "...++++**++++"],
    [4, ".++++++++++++++"],
  ],
  feelers: [
    [0, ".**..........**"],
    [1, ".**..........**"],
    [2, "..++........++"],
    [3, "...++......++"],
    [4, "....++....++"],
  ],
  beret: [
    [1, "........++"],
    [2, "....+++++++++"],
    [3, "..+++++++++++++"],
    [4, "..+++++++++++"],
  ],
  mortarboard: [
    [1, "......++++"],
    [2, "...++++++++++"],
    [3, ".++++++++++++++"],
    [4, "....++++++++..*"],
    [5, "..............*"],
    [6, "..............*"],
  ],
  headphones: [
    [2, "....++++++++"],
    [3, "..++........++"],
    [4, ".++..........++"],
    [5, ".+............+"],
    [6, ".+............+"],
    [7, "++............++"],
    [8, "++............++"],
    [9, "++............++"],
    [10, "++............++"],
  ],
  ears: [
    [2, "..##........##"],
    [3, "..#+#......#+#"],
    [4, "..#++######++#"],
  ],
  sprout: [
    [0, "....***..***"],
    [1, ".....******"],
    [2, ".......**"],
    [3, ".......++"],
    [4, ".......++"],
  ],
} satisfies Record<string, Rows>;

export interface RoleSprite {
  readonly body: keyof typeof BODIES;
  readonly hat: keyof typeof HATS;
}

/** The roles with a look of their own, by a word of their name. The first match wins. */
const KNOWN_ROLES: readonly (readonly [RegExp, RoleSprite])[] = [
  [/\b(cto|tech|engineering|engineer|dev)\b/, { body: "block", hat: "antenna" }],
  [/\b(product|pm|cpo)\b/, { body: "dome", hat: "bowler" }],
  [/\b(devops|infra|ops|sre|platform)\b/, { body: "block", hat: "hardhat" }],
  [/\b(pacing|token|tokens|budget|cost|finance|cfo)\b/, { body: "pod", hat: "propeller" }],
  [/\b(seo|geo|growth|marketing|sales|partnerships?)\b/, { body: "crab", hat: "feelers" }],
  [/\b(design|designer|brand|art)\b/, { body: "dome", hat: "beret" }],
  [/\b(research|docs|legal|data)\b/, { body: "pod", hat: "mortarboard" }],
  [/\b(support|qa|review|reviewer|community)\b/, { body: "dome", hat: "headphones" }],
  [/\b(lead|ceo|founder|chief|boss)\b/, { body: "crab", hat: "crown" }],
];
// Left for the roles nobody named above, so none of them passes for a known one.
const OTHER_HATS = ["ears", "sprout"] as const;
const OTHER_BODIES = ["dome", "pod", "crab", "block"] as const;

function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    value = Math.imul(value ^ text.charCodeAt(index), 0x01000193) >>> 0;
  }
  return value;
}

/** A role keeps its look in every product and after its thread is replaced: only its name counts. */
export function roleSprite(role: string): RoleSprite {
  const name = foldProfileText(role);
  const known = KNOWN_ROLES.find(([pattern]) => pattern.test(name));
  if (known) return known[1];
  const seed = hash(name);
  return {
    body: OTHER_BODIES[(seed >>> 3) % OTHER_BODIES.length]!,
    hat: OTHER_HATS[seed % OTHER_HATS.length]!,
  };
}

/** The eyes tell the state, so it reads without the colour of a badge. */
const EYES: Readonly<Record<SunPhase, Rows>> = {
  asleep: [[10, ".....##..##"]],
  watching: [
    [9, ".....##..##"],
    [10, ".....##..##"],
  ],
  working: [
    [9, ".....##..##"],
    [10, ".....##..##"],
  ],
  done: [
    [8, ".....#....#"],
    [9, "....#.#..#.#"],
  ],
  failed: [
    [8, "....#.#..#.#"],
    [9, ".....#....#"],
    [10, "....#.#..#.#"],
  ],
  calling: [
    [7, ".....##..##"],
    [8, ".....##..##"],
    [9, ".....##..##"],
    [10, ".....##..##"],
  ],
};

/** Two poses of the feet; a working bot walks from one to the other. */
const FEET: readonly [Rows, Rows] = [
  [
    [14, "...++......++"],
    [15, "...++......++"],
  ],
  [
    // The body is a pixel higher in this pose, so the legs reach up to it.
    [13, "....++....++"],
    [14, "....++....++"],
    [15, "....++....++"],
  ],
];

/** One rectangle per run of `tone`, so neighbouring pixels leave no seam. */
function pathOf(layers: readonly Rows[], tone: string): string {
  let path = "";
  for (const rows of layers) {
    for (const [y, pixels] of rows) {
      for (let x = pixels.indexOf(tone); x !== -1; x = pixels.indexOf(tone, x)) {
        let end = x;
        while (pixels[end] === tone) end++;
        path += `M${x} ${y}h${end - x}v1h${x - end}z`;
        x = end;
      }
    }
  }
  return path;
}

export interface SpritePaths {
  readonly body: string;
  readonly shade: string;
  readonly light: string;
}

const spritePaths = new Map<string, SpritePaths>();
export function roleSpritePaths({ body, hat }: RoleSprite): SpritePaths {
  const key = `${body}:${hat}`;
  let paths = spritePaths.get(key);
  if (paths === undefined) {
    const layers = [BODIES[body], HATS[hat]];
    paths = {
      body: pathOf(layers, "#"),
      shade: pathOf(layers, "+"),
      light: pathOf(layers, "*"),
    };
    spritePaths.set(key, paths);
  }
  return paths;
}

export const EYE_PATHS = Object.fromEntries(
  Object.entries(EYES).map(([phase, rows]) => [phase, pathOf([rows], "#")]),
) as Readonly<Record<SunPhase, string>>;

export const FEET_PATHS: readonly [string, string] = [
  pathOf([FEET[0]], "+"),
  pathOf([FEET[1]], "+"),
];
