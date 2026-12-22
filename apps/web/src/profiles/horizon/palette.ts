import type { HorizonPalette } from "./renderer";

/** The theme's colours as WebGL wants them. A 2D canvas turns any CSS colour, oklch included, into RGB. */
export function readHorizonPalette(element: HTMLElement, dark: boolean): HorizonPalette {
  const style = getComputedStyle(element);
  const probe = document.createElement("canvas");
  probe.width = 1;
  probe.height = 1;
  const context = probe.getContext("2d", { willReadFrequently: true });
  const read = (value: string, fallback: string): readonly [number, number, number] => {
    if (context === null) return dark ? [1, 1, 1] : [0, 0, 0];
    // An unreadable colour leaves fillStyle as it was, so the fallback goes in first.
    context.fillStyle = fallback;
    context.fillStyle = value.trim();
    context.fillRect(0, 0, 1, 1);
    const [r = 0, g = 0, b = 0] = context.getImageData(0, 0, 1, 1).data;
    return [r / 255, g / 255, b / 255];
  };
  return {
    dark,
    ink: read(style.getPropertyValue("--foreground"), dark ? "#f4f4f5" : "#18181b"),
    warning: read(style.getPropertyValue("--warning"), "#f59e0b"),
    failed: read(style.getPropertyValue("--destructive"), "#ef4444"),
  };
}
