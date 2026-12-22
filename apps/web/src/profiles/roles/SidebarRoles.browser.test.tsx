// oxlint-disable t3code/no-mock-soup-in-tests -- the sidebar reads the app's entity atoms; like SidebarProfiles.browser.test.tsx this feeds it projects and threads through the entity hooks
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import Sidebar from "../../components/Sidebar";
import { SidebarProvider } from "../../components/ui/sidebar";
import { useHandleNewThread } from "../../hooks/useHandleNewThread";
import { useThreadRouteTarget } from "../../hooks/useThreadRouteTarget";
import { useProjects, useQuietThreadShells } from "../../state/entities";
import { makeThreadFixture } from "../../test-fixtures";
import { render } from "../../../test/render";
import { __setProfilesStateForTests, readProfilesState } from "../store";

vi.mock("../../state/entities", { spy: true });
vi.mock("../../state/environments", { spy: true });
vi.mock("../../hooks/useHandleNewThread", { spy: true });
vi.mock("../../hooks/useThreadRouteTarget", { spy: true });
vi.mock(import("../../state/orchestration"), async (original) => {
  const { AsyncResult, Atom } = await import("effect/reactivity");
  const actual = await original();
  return {
    ...actual,
    orchestrationEnvironment: {
      ...actual.orchestrationEnvironment,
      threadLatestMessage: Atom.family(({ input }: { input: { threadId: string } }) =>
        Atom.make(
          AsyncResult.success(
            input.threadId === "silent"
              ? null
              : { kind: "message" as const, text: `Said by ${input.threadId}` },
          ),
        ),
      ) as never,
    },
  };
});
vi.mock(import("../../state/server"), async (original) => {
  const { Atom } = await import("effect/reactivity");
  const { compileResolvedKeybindingsConfig } = await import("@t3tools/shared/keybindings");
  const keybindings = compileResolvedKeybindingsConfig([
    { key: "mod+1", command: "thread.jump.1" },
    { key: "mod+3", command: "thread.jump.3" },
  ]);
  return { ...(await original()), primaryServerKeybindingsAtom: Atom.make(keybindings) };
});
vi.mock("../../components/sidebar/SidebarChrome", () => ({
  SidebarChromeHeader: () => null,
  SidebarChromeFooter: () => null,
}));

const environmentId = EnvironmentId.make("local");
const thread = (
  id: string,
  title: string,
  extra: Partial<EnvironmentThreadShell> = {},
): EnvironmentThreadShell => ({
  ...makeThreadFixture({
    environmentId,
    id: ThreadId.make(id),
    projectId: ProjectId.make("specced"),
    title,
  }),
  ...extra,
});
const pinned = (key: string) => ({ pinnedAt: "2026-01-01T00:00:00.000Z", pinOrderKey: key });

const THREADS = [
  thread("plain", "Plain thread"),
  thread("cto", "◆ specced · CTO", pinned("a0")),
  thread("silent", "◆ shotlex · Head of Product", pinned("a1")),
  thread("lead", "◆ tooling · Lead"),
];

function setup(threads: EnvironmentThreadShell[]) {
  __setProfilesStateForTests({ profiles: [], activeId: null });
  vi.mocked(useProjects).mockReturnValue([
    {
      id: ProjectId.make("specced"),
      environmentId,
      title: "specced",
      workspaceRoot: "/projects/specced",
      repositoryIdentity: null,
      defaultModelSelection: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      scripts: [],
    },
  ]);
  vi.mocked(useQuietThreadShells).mockReturnValue(threads);
  vi.mocked(useHandleNewThread).mockReturnValue({
    activeDraftThread: null,
    activeThread: null,
    defaultProjectRef: null,
    defaultProjectFallbackReady: true,
    handleNewThread: vi.fn(),
    routeDraftId: null,
    routeThreadRef: null,
  });
  return { [Symbol.dispose]: () => __setProfilesStateForTests(null) };
}

const app = () => (
  <SidebarProvider>
    <Sidebar routeReveal={{ observedKey: null, pendingKey: null }} />
  </SidebarProvider>
);

describe("sidebar roles", () => {
  it("shows pinned roles as faces and the others with what they last said, once each", async () => {
    using _reset = setup(THREADS);
    await using screen = await render(app(), { router: "/" });

    const face = screen.getByTestId("sidebar-role-face");
    await expect.element(face.first()).toHaveTextContent("CTOspecced");
    await expect.element(face.nth(1)).toHaveTextContent("Head of Productshotlex");
    const row = screen.getByTestId("sidebar-role-row");
    for (const text of ["Lead", "tooling", "Said by lead"]) {
      await expect.element(row.getByText(text, { exact: true })).toBeVisible();
    }
    // Neither kind keeps its ordinary card further down.
    expect(screen.getByTestId("sidebar-row-card").elements()).toHaveLength(1);
  });

  it("gives each bot its own message on the hover card they share", async () => {
    using _reset = setup(THREADS);
    await using screen = await render(app(), { router: "/" });

    await userEvent.hover(screen.getByRole("button", { name: /specced · CTO/ }));
    await expect.element(screen.getByText("Said by cto")).toBeVisible();
    await userEvent.hover(screen.getByRole("button", { name: /shotlex · Head of Product/ }));
    await expect.element(screen.getByText("◆ shotlex · Head of Product")).toBeVisible();
    await expect.element(screen.getByText("Said by cto")).not.toBeInTheDocument();
  });

  it("comes first for the arrow keys and the numbered jumps", async () => {
    using _reset = setup(THREADS);
    using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux x86_64");
    await using screen = await render(app(), { router: "/" });
    const cto = screen.getByRole("button", { name: /specced · CTO/ });
    const product = screen.getByRole("button", { name: /shotlex · Head of Product/ });
    await expect.element(cto).toBeInTheDocument();

    (cto.element() as HTMLElement).focus();
    await userEvent.keyboard("{ArrowRight}");
    await expect.element(product).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}");
    await expect.element(cto).toHaveFocus();

    await userEvent.keyboard("{Control>}");
    await expect.element(cto.getByText("Ctrl+1")).toBeVisible();
    await userEvent.keyboard("3{/Control}");
    await vi.waitFor(() =>
      expect(screen.router!.state.location.pathname).toBe(`/${environmentId}/lead`),
    );
  });

  it("keeps the profile when its role is the open thread", async () => {
    using _reset = setup(THREADS);
    __setProfilesStateForTests({
      profiles: [
        { id: "specced", name: "Specced", color: "amber", projects: [], titles: ["specced"] },
      ],
      activeId: "specced",
    });
    vi.mocked(useThreadRouteTarget).mockReturnValue({
      kind: "server",
      threadRef: scopeThreadRef(environmentId, ThreadId.make("cto")),
    });
    await using screen = await render(app(), { router: "/" });

    await expect
      .element(screen.getByRole("button", { name: /specced · CTO/ }))
      .toHaveAttribute("aria-current", "page");
    expect(readProfilesState().activeId).toBe("specced");
    expect(screen.getByTestId("sidebar-role-row").elements()).toHaveLength(0);
  });
});
