import { describe, expect, it } from "vite-plus/test";

import {
  buildProductAccents,
  productAccentCss,
  threadKind,
  threadRowDataAttributes,
  threadRowStatus,
} from "./threadKind";

describe("threadKind", () => {
  it("reads the marker that starts the title", () => {
    expect(threadKind("◆ shotlex · CTO")).toBe("role");
    expect(threadKind("⟳ SEO/GEO loop — Specced")).toBe("loop");
    expect(threadKind("↳ shotlex · embed deploy 2")).toBe("worker");
    expect(threadKind("  ↳ indented")).toBe("worker");
  });

  it("leaves ordinary titles alone", () => {
    expect(threadKind("Fix the sidebar")).toBeNull();
    expect(threadKind("Why ↳ matters")).toBeNull();
    expect(threadKind("◆glued")).toBeNull();
    expect(threadKind("")).toBeNull();
  });
});

describe("threadRowStatus", () => {
  it("derives done and woke from a ready row only", () => {
    expect(threadRowStatus({ status: "ready", isUnread: true, isWoke: false })).toBe("done");
    expect(threadRowStatus({ status: "ready", isUnread: true, isWoke: true })).toBe("woke");
    expect(threadRowStatus({ status: "ready", isUnread: false, isWoke: false })).toBe("ready");
    expect(threadRowStatus({ status: "working", isUnread: true, isWoke: true })).toBe("working");
  });
});

describe("threadRowDataAttributes", () => {
  it("omits kind and product for an ordinary thread", () => {
    expect(
      threadRowDataAttributes({ title: "Fix it", status: "ready", isUnread: false, isWoke: false }),
    ).toEqual({
      "data-thread-kind": undefined,
      "data-thread-product": undefined,
      "data-thread-status": "ready",
    });
  });

  it("carries kind, folded product and status", () => {
    expect(
      threadRowDataAttributes({
        title: "◆ Café · CTO",
        status: "failed",
        isUnread: false,
        isWoke: false,
      }),
    ).toEqual({
      "data-thread-kind": "role",
      "data-thread-product": "cafe",
      "data-thread-status": "failed",
    });
  });
});

describe("buildProductAccents", () => {
  const profiles = [
    { color: "orange", projects: ["shotlex"], titles: ["shotlex"] },
    { color: "sky", projects: ["servers"], titles: ["Agents", "café"] },
  ] as const;

  it("prefers the project's icon colour, then the profile's colour", () => {
    const accents = buildProductAccents(
      [
        { title: "Shotlex", projectIcon: { kind: "monogram", color: "teal" } },
        { title: "agents", projectIcon: { kind: "emoji" } },
        { title: "specced", projectIcon: null },
      ],
      profiles,
    );
    expect(accents.get("shotlex")).toBe("teal");
    expect(accents.get("agents")).toBe("sky");
    expect(accents.get("servers")).toBe("sky");
    expect(accents.get("cafe")).toBe("sky");
    expect(accents.has("specced")).toBe(false);
  });

  it("gives a profile's products the colour its pill shows", () => {
    const accents = buildProductAccents(
      [{ title: "servers", projectIcon: { kind: "lucide", color: "emerald" } }],
      [{ color: "sky", projects: ["agents", "servers"], titles: ["global"] }],
    );
    expect(accents.get("global")).toBe("emerald");
    expect(accents.get("agents")).toBe("emerald");
  });

  it("makes shared work purple when no profile lists it", () => {
    expect(buildProductAccents([], []).get("global")).toBe("purple");
  });

  it("takes the first profile that lists a product", () => {
    const accents = buildProductAccents(
      [],
      [
        { color: "red", projects: [], titles: ["x"] },
        { color: "blue", projects: ["x"], titles: [] },
      ],
    );
    expect(accents.get("x")).toBe("red");
  });
});

describe("productAccentCss", () => {
  it("writes one escaped rule per product", () => {
    const css = productAccentCss(
      new Map([
        ["shotlex", "orange"],
        ['a"b', "sky"],
      ]),
      (value) => value.replace(/"/g, '\\"'),
    );
    expect(css).toBe(
      [
        '[data-thread-product="shotlex"]{--thread-accent:light-dark(#ea580c,#fb923c)}',
        '[data-thread-product="a\\"b"]{--thread-accent:light-dark(#0284c7,#38bdf8)}',
      ].join("\n"),
    );
  });
});
