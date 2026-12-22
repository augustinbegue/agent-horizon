import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { makeThreadFixture } from "../../test-fixtures";
import { roleIdentity, takeSidebarRoles } from "./model";
import { roleSprite, roleSpritePaths, SPRITE_SIZE } from "./sprites";

const thread = (id: string, title: string, createdAt: string): EnvironmentThreadShell => ({
  ...makeThreadFixture({ id: ThreadId.make(id), title }),
  createdAt,
});
const ids = (threads: readonly EnvironmentThreadShell[]) => threads.map((entry) => entry.id);

describe("roleIdentity", () => {
  it("splits the role from its product", () => {
    expect(roleIdentity("◆ specced · Head of Product")).toEqual({
      role: "Head of Product",
      product: "specced",
    });
    expect(roleIdentity("◆ global · Pacing · Token").role).toBe("Pacing · Token");
  });

  it("names a role that has no product by its whole title", () => {
    expect(roleIdentity("◆ Secretary")).toEqual({ role: "Secretary", product: null });
    expect(roleIdentity("◆ specced ·")).toEqual({ role: "specced", product: null });
  });
});

describe("takeSidebarRoles", () => {
  it("lifts pinned roles as faces and the others as rows that keep their place", () => {
    const pinned = thread("pinned", "◆ specced · CTO", "2026-01-03");
    const older = thread("older", "◆ tooling · Lead", "2026-01-01");
    const newer = thread("newer", "◆ global · Pacing", "2026-01-02");
    const plain = thread("plain", "Plain", "2026-01-01");
    const worker = thread("worker", "↳ specced · copy", "2026-01-01");
    const idle = takeSidebarRoles({
      pinnedThreads: [plain, pinned],
      activeThreads: [newer, older],
      workingThreads: [worker],
    });
    expect(ids(idle.roles.faces)).toEqual(["pinned"]);
    expect(ids(idle.roles.rows)).toEqual(["older", "newer"]);
    expect(ids(idle.lists.pinnedThreads)).toEqual(["plain"]);
    expect(ids(idle.lists.activeThreads)).toEqual([]);
    expect(ids(idle.lists.workingThreads)).toEqual(["worker"]);

    const working = takeSidebarRoles({
      pinnedThreads: [],
      activeThreads: [newer],
      workingThreads: [older],
    });
    expect(ids(working.roles.rows)).toEqual(["older", "newer"]);
  });

  it("leaves a grouped role under its group", () => {
    const grouped = {
      ...thread("grouped", "◆ specced · CTO", "2026-01-01"),
      group: { id: "g", title: "Launch" },
    } as unknown as EnvironmentThreadShell;
    const { roles, lists } = takeSidebarRoles({
      pinnedThreads: [grouped],
      activeThreads: [],
      workingThreads: [],
    });
    expect(roles.faces).toEqual([]);
    expect(ids(lists.pinnedThreads)).toEqual(["grouped"]);
  });
});

describe("roleSprite", () => {
  it("gives a role the same look whatever its case, and roles of one product different ones", () => {
    expect(roleSprite("cto")).toEqual(roleSprite("CTO"));
    expect(roleSprite("CTO")).not.toEqual(roleSprite("Head of Product"));
    expect(roleSprite("Gardener")).toEqual(roleSprite("gardener"));
  });

  it("keeps every pixel inside the grid", () => {
    for (const role of [
      "CTO",
      "Head of Product",
      "DevOps",
      "Pacing",
      "SEO",
      "Design",
      "Research",
      "QA",
      "Lead",
      "Gardener",
      "Butler",
    ]) {
      const paths = roleSpritePaths(roleSprite(role));
      const runs = [...`${paths.body}${paths.shade}${paths.light}`.matchAll(/M(\d+) (\d+)h(\d+)/g)];
      expect(runs.length).toBeGreaterThan(0);
      for (const [, x, y, width] of runs) {
        expect(Number(x) + Number(width)).toBeLessThanOrEqual(SPRITE_SIZE);
        expect(Number(y)).toBeLessThan(SPRITE_SIZE);
      }
    }
  });
});
