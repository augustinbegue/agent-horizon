import { observeResize } from "../../lib/observeResize";
import { ACCENT_STOPS } from "../threadKind";
import { HORIZON_APEX, horizonDrop, SUN_PHASES, type HorizonScene, type HorizonSun } from "./model";
import { DOT_SHADER, FIELD_SHADER, MAX_SUNS, VERTEX_SHADER } from "./shaders";

type Rgb = readonly [number, number, number];

export interface HorizonPalette {
  readonly dark: boolean;
  readonly ink: Rgb;
  readonly warning: Rgb;
  readonly failed: Rgb;
}

const CELL = 4;
/** How far apart two neighbouring worlds are, in pane widths. */
const WORLD_SPACING = 1.5;
const TURN_MS = 950;
const SETTLE_MS = 190;
/** Working and calling suns move at this pace; everything else holds still. */
const LIVE_FRAME_MS = 1000 / 15;

interface LiveSun {
  sun: HorizonSun;
  world: number;
  gone: boolean;
  x: number;
  altitude: number;
  energy: number;
  working: number;
  calling: number;
  failed: number;
}

function hexRgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

function clockOffset(key: string): number {
  let hash = 0;
  for (let index = 0; index < key.length; index += 1) {
    hash = (hash * 31 + key.charCodeAt(index)) % 9973;
  }
  return hash / 9973;
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

class Program {
  readonly program: WebGLProgram;
  readonly #locations = new Map<string, WebGLUniformLocation | null>();

  constructor(
    readonly gl: WebGL2RenderingContext,
    fragment: string,
  ) {
    this.program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX_SHADER],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type);
      if (shader === null) continue;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(this.program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(this.program);
  }

  get error(): string | null {
    return this.gl.getProgramParameter(this.program, this.gl.LINK_STATUS)
      ? null
      : (this.gl.getProgramInfoLog(this.program) ?? "link failed");
  }

  at(name: string): WebGLUniformLocation | null {
    let location = this.#locations.get(name);
    if (location === undefined) {
      location = this.gl.getUniformLocation(this.program, name);
      this.#locations.set(name, location);
    }
    return location;
  }
}

/**
 * Draws the horizon in two passes: the scene at one texel per dither cell, then the dots. It asks
 * for frames only while something moves, so a quiet fleet costs nothing after its last frame.
 */
export class HorizonRenderer {
  /** Frames drawn since it was attached; lets a test see that a quiet horizon stops. */
  frames = 0;

  #canvas: HTMLCanvasElement | null = null;
  #view: Window | null = null;
  #gl: WebGL2RenderingContext | null = null;
  #field: Program | null = null;
  #dots: Program | null = null;
  #texture: WebGLTexture | null = null;
  #target: WebGLFramebuffer | null = null;
  #cols = 0;
  #rows = 0;

  #scene: HorizonScene | null = null;
  #signature = "";
  #palette: HorizonPalette | null = null;
  #reducedMotion = false;
  readonly #suns = new Map<string, LiveSun>();

  #turn = 0;
  #radius = 1;
  #from = { turn: 0, radius: 1, at: 0 };
  #lastFrame = 0;
  #frame = 0;
  #timer = 0;

  attach(canvas: HTMLCanvasElement, view: Window): () => void {
    this.#canvas = canvas;
    this.#view = view;
    this.frames = 0;
    this.#createContext();
    const stopResize = observeResize(canvas, () => this.#wake());
    const onVisibility = () => this.#wake();
    const onLost = (event: Event) => {
      event.preventDefault();
      this.#gl = null;
    };
    const onRestored = () => {
      this.#createContext();
      this.#wake();
    };
    view.document.addEventListener("visibilitychange", onVisibility);
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);
    this.#wake();
    return () => {
      stopResize();
      view.document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      this.#sleep();
      this.#gl?.deleteTexture(this.#texture);
      this.#gl?.deleteFramebuffer(this.#target);
      this.#gl?.deleteProgram(this.#field?.program ?? null);
      this.#gl?.deleteProgram(this.#dots?.program ?? null);
      this.#gl = null;
      this.#canvas = null;
      this.#view = null;
    };
  }

  setPalette(palette: HorizonPalette) {
    this.#palette = palette;
    this.#wake();
  }

  setReducedMotion(reduced: boolean) {
    this.#reducedMotion = reduced;
    this.#wake();
  }

  setScene(scene: HorizonScene) {
    // Thread shells change far more often than what the horizon shows of them.
    const signature = JSON.stringify([
      scene.activeIndex,
      scene.worlds.map((world) => [
        world.id,
        world.color,
        world.suns.map((sun) => [sun.key, sun.phase, sun.x, sun.color]),
      ]),
    ]);
    if (signature === this.#signature) return;
    this.#signature = signature;
    const first = this.#scene === null;
    const turned = first || this.#scene?.activeIndex !== scene.activeIndex;
    this.#scene = scene;
    const radius = scene.worlds[scene.activeIndex]?.radius ?? 1;
    if (first) {
      this.#turn = scene.activeIndex - 0.12;
      this.#radius = radius;
    }
    if (turned) this.#from = { turn: this.#turn, radius: this.#radius, at: performance.now() };

    for (const live of this.#suns.values()) live.gone = true;
    scene.worlds.forEach((world, index) => {
      for (const sun of world.suns) {
        const id = `${world.id ?? ""}/${sun.key}`;
        const live = this.#suns.get(id);
        if (live) Object.assign(live, { sun, world: index, gone: false });
        else {
          this.#suns.set(id, {
            sun,
            world: index,
            gone: false,
            x: sun.x,
            altitude: -0.05,
            energy: 0,
            working: 0,
            calling: 0,
            failed: 0,
          });
        }
      }
    });
    this.#wake();
  }

  #createContext() {
    const gl = this.#canvas?.getContext("webgl2", {
      alpha: true,
      antialias: false,
      depth: false,
      powerPreference: "low-power",
    });
    if (!gl) return;
    const field = new Program(gl, FIELD_SHADER);
    const dots = new Program(gl, DOT_SHADER);
    const error = field.error ?? dots.error;
    if (error !== null) {
      if (!gl.isContextLost()) console.warn("[horizon] shader failed", error);
      return;
    }
    this.#gl = gl;
    this.#field = field;
    this.#dots = dots;
    this.#texture = gl.createTexture();
    this.#target = gl.createFramebuffer();
    this.#cols = 0;
    this.#rows = 0;
  }

  #sleep() {
    this.#view?.cancelAnimationFrame(this.#frame);
    this.#view?.clearTimeout(this.#timer);
    this.#frame = 0;
    this.#timer = 0;
  }

  #wake() {
    if (this.#view === null || this.#frame !== 0) return;
    this.#sleep();
    if (this.#view.document.hidden) return;
    this.#frame = this.#view.requestAnimationFrame((now) => {
      this.#frame = 0;
      this.#draw(now);
    });
  }

  /** Moves everything towards the scene; true while something is still on its way. */
  #advance(now: number, scene: HorizonScene): boolean {
    const target = scene.worlds[scene.activeIndex];
    const progress = this.#reducedMotion ? 1 : Math.min((now - this.#from.at) / TURN_MS, 1);
    const eased = easeInOut(Math.max(progress, 0));
    this.#turn = this.#from.turn + (scene.activeIndex - this.#from.turn) * eased;
    this.#radius = this.#from.radius + ((target?.radius ?? 1) - this.#from.radius) * eased;
    let moving = progress < 1;

    const elapsed = Math.min(now - this.#lastFrame, 100);
    const step = this.#reducedMotion ? 1 : 1 - Math.exp(-elapsed / SETTLE_MS);
    for (const [id, live] of this.#suns) {
      const { phase } = live.sun;
      const goal = live.gone
        ? { x: live.x, altitude: -0.05, energy: 0, working: 0, calling: 0, failed: 0 }
        : {
            x: live.sun.x,
            ...SUN_PHASES[phase],
            working: phase === "working" ? 1 : 0,
            calling: phase === "calling" ? 1 : 0,
            failed: phase === "failed" ? 1 : 0,
          };
      for (const key of ["x", "altitude", "energy", "working", "calling", "failed"] as const) {
        const rest = goal[key] - live[key];
        if (Math.abs(rest) < 0.002) live[key] = goal[key];
        else {
          live[key] += rest * step;
          if (step < 1) moving = true;
        }
      }
      if (live.gone && live.energy === 0) this.#suns.delete(id);
    }
    return moving;
  }

  #draw(now: number) {
    const gl = this.#gl;
    const canvas = this.#canvas;
    const view = this.#view;
    const scene = this.#scene;
    const palette = this.#palette;
    const field = this.#field;
    const dots = this.#dots;
    if (!gl || !canvas || !view || !scene || !palette || !field || !dots) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;

    const moving = this.#advance(now, scene);
    this.#lastFrame = now;
    this.frames += 1;

    // Whole device pixels per cell, or the dots shimmer.
    const cellPx = Math.max(Math.round(CELL * Math.min(view.devicePixelRatio, 2)), 2);
    const pixelWidth = Math.round(width * view.devicePixelRatio);
    const pixelHeight = Math.round(height * view.devicePixelRatio);
    const cell = (cellPx * width) / pixelWidth;
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    const cols = Math.ceil(pixelWidth / cellPx);
    const rows = Math.ceil(pixelHeight / cellPx);
    gl.bindTexture(gl.TEXTURE_2D, this.#texture);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#target);
    if (cols !== this.#cols || rows !== this.#rows) {
      this.#cols = cols;
      this.#rows = rows;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        this.#texture,
        0,
      );
    }

    const shade = palette.dark ? 1 : 0;
    const position: number[] = [];
    const color: number[] = [];
    const mood: number[] = [];
    let live = false;
    for (const sun of this.#suns.values()) {
      const x = sun.x + (sun.world - this.#turn) * WORLD_SPACING;
      if (x < -0.4 || x > 1.4 || position.length >= MAX_SUNS * 4) continue;
      const y = (HORIZON_APEX - sun.altitude) * height + horizonDrop(x, this.#radius) * width;
      position.push(x * width, y, sun.energy, clockOffset(sun.sun.key));
      color.push(...hexRgb(ACCENT_STOPS[sun.sun.color][shade]));
      mood.push(sun.working, sun.calling, sun.failed);
      if (sun.sun.phase === "working" || sun.sun.phase === "calling") live = true;
    }
    const face = Math.floor(this.#turn);
    const ground = [face, face + 1].flatMap((index) => {
      const world = scene.worlds[Math.min(Math.max(index, 0), scene.worlds.length - 1)];
      if (!world?.color) return palette.ink;
      const accent = hexRgb(ACCENT_STOPS[world.color][shade]);
      return palette.ink.map((ink, channel) => ink + ((accent[channel] ?? ink) - ink) * 0.55);
    });

    gl.disable(gl.BLEND);
    gl.viewport(0, 0, cols, rows);
    gl.useProgram(field.program);
    gl.uniform2f(field.at("uSize"), width, rows * cell);
    gl.uniform1f(field.at("uCell"), cell);
    gl.uniform1f(field.at("uApex"), HORIZON_APEX);
    gl.uniform1f(field.at("uRadius"), this.#radius);
    gl.uniform1f(field.at("uTurn"), this.#turn * WORLD_SPACING);
    gl.uniform1f(field.at("uTime"), this.#reducedMotion ? 1.6 : now / 1000);
    gl.uniform1f(field.at("uDark"), shade);
    gl.uniform3f(field.at("uInk"), ...palette.ink);
    gl.uniform3f(field.at("uWarn"), ...palette.warning);
    gl.uniform3f(field.at("uFail"), ...palette.failed);
    gl.uniform3fv(field.at("uFace"), ground);
    gl.uniform1f(field.at("uSeam"), (face + 0.5) * WORLD_SPACING);
    gl.uniform1i(field.at("uCount"), position.length / 4);
    if (position.length > 0) {
      gl.uniform4fv(field.at("uSun"), position);
      gl.uniform3fv(field.at("uColor"), color);
      gl.uniform3fv(field.at("uMood"), mood);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, pixelWidth, pixelHeight);
    gl.useProgram(dots.program);
    gl.uniform1i(dots.at("uField"), 0);
    gl.uniform1f(dots.at("uCellPx"), cellPx);
    gl.uniform1f(dots.at("uStrength"), palette.dark ? 0.95 : 0.8);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    if (moving) this.#wake();
    else if (live && !this.#reducedMotion && !view.document.hidden) {
      this.#timer = view.setTimeout(() => {
        this.#timer = 0;
        this.#wake();
      }, LIVE_FRAME_MS);
    }
  }
}
