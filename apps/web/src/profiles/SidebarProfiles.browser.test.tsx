// oxlint-disable t3code/no-mock-soup-in-tests -- the sidebar reads the app's entity atoms; like Sidebar.browser.test.tsx this feeds it projects and threads through the entity hooks, since scenarios need a dev server
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import Sidebar from "../components/Sidebar";
import { SidebarProvider } from "../components/ui/sidebar";
import { useHandleNewThread } from "../hooks/useHandleNewThread";
import { useScratchProject } from "../hooks/useScratchProject";
import { useNowMinute } from "../hooks/useNowMinute";
import { useThreadRouteTarget } from "../hooks/useThreadRouteTarget";
import { useProjects, useQuietThreadShells } from "../state/entities";
import { makeThreadFixture } from "../test-fixtures";
import type { Project } from "../types";
import { render } from "../../test/render";
import type { Profile } from "./model";
import { SidebarProfilePills } from "./SidebarProfilePills";
import { __setProfilesStateForTests, readProfilesState } from "./store";

vi.mock("../state/entities", { spy: true });
vi.mock("../state/environments", { spy: true });
vi.mock("../hooks/useHandleNewThread", { spy: true });
vi.mock("../hooks/useNowMinute", { spy: true });
vi.mock("../hooks/useScratchProject", { spy: true });
vi.mock("../hooks/useThreadRouteTarget", { spy: true });
vi.mock("../localApi", { spy: true });
vi.mock("../components/sidebar/SidebarChrome", () => ({
  SidebarChromeHeader: () => null,
  SidebarChromeFooter: () => null,
}));

const environmentId = EnvironmentId.make("local");

function project(id: string): Project {
  return {
    id: ProjectId.make(id),
    environmentId,
    title: id,
    workspaceRoot: `/projects/${id}`,
    repositoryIdentity: null,
    defaultModelSelection: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    scripts: [],
  };
}

function thread(id: string, projectId: string, title: string): EnvironmentThreadShell {
  return makeThreadFixture({
    environmentId,
    id: ThreadId.make(id),
    projectId: ProjectId.make(projectId),
    title,
  });
}

const profile = (id: string, name: string, projects: string[], titles: string[]): Profile => ({
  id,
  name,
  color: "blue",
  projects,
  titles,
});

const PROFILES = [
  profile("specced", "Specced", ["specced"], ["specced"]),
  profile("shotlex", "Shotlex", ["shotlex"], ["shotlex"]),
  profile("divers", "Divers", ["projects"], []),
];

function setup(threads: EnvironmentThreadShell[]) {
  __setProfilesStateForTests({ profiles: PROFILES, activeId: null });
  vi.mocked(useNowMinute).mockReturnValue("2026-06-01T12:00");
  vi.mocked(useProjects).mockReturnValue([
    project("specced"),
    project("shotlex"),
    project("projects"),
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
}

const THREADS = [
  thread("t-specced", "specced", "Specced plain"),
  thread("t-claimed", "specced", "↳ shotlex · claimed by Shotlex"),
  thread("t-shotlex", "shotlex", "Shotlex plain"),
  thread("t-matched", "projects", "↳ shotlex · matched by title"),
  thread("t-catchall", "projects", "Catch-all plain"),
];

function app() {
  return (
    <SidebarProvider>
      <Sidebar routeReveal={{ observedKey: null, pendingKey: null }} />
      <SidebarProfilePills />
    </SidebarProvider>
  );
}

describe("sidebar profiles", () => {
  it("filters the list to a profile, by project and by title, and restores it with All", async () => {
    using _reset = { [Symbol.dispose]: () => __setProfilesStateForTests(null) };
    setup(THREADS);
    await using screen = await render(app(), { router: "/" });
    const row = (title: string) => screen.getByText(title).first();
    const all = screen.getByRole("button", { name: "All projects", exact: true });
    for (const title of [
      "Specced plain",
      "↳ shotlex · claimed by Shotlex",
      "Shotlex plain",
      "↳ shotlex · matched by title",
      "Catch-all plain",
    ]) {
      await expect.element(row(title)).toBeInTheDocument();
    }

    await userEvent.click(screen.getByRole("button", { name: "Shotlex", exact: true }));
    await expect.element(row("Shotlex plain")).toBeInTheDocument();
    await expect.element(row("↳ shotlex · matched by title")).toBeInTheDocument();
    await expect.element(row("↳ shotlex · claimed by Shotlex")).toBeInTheDocument();
    await expect.element(row("Specced plain")).not.toBeInTheDocument();
    await expect.element(row("Catch-all plain")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Specced", exact: true }));
    await expect.element(row("Specced plain")).toBeInTheDocument();
    await expect.element(row("↳ shotlex · claimed by Shotlex")).not.toBeInTheDocument();
    await expect.element(row("Shotlex plain")).not.toBeInTheDocument();
    await expect.element(row("↳ shotlex · matched by title")).not.toBeInTheDocument();

    await userEvent.click(all);
    expect(readProfilesState().activeId).toBeNull();
    for (const title of [
      "Specced plain",
      "↳ shotlex · claimed by Shotlex",
      "Shotlex plain",
      "↳ shotlex · matched by title",
      "Catch-all plain",
    ]) {
      await expect.element(row(title)).toBeInTheDocument();
    }
  });

  it("ends the profile when the open thread is one its title rule hides", async () => {
    using _reset = { [Symbol.dispose]: () => __setProfilesStateForTests(null) };
    setup(THREADS);
    __setProfilesStateForTests({ profiles: PROFILES, activeId: "specced" });
    const claimed = THREADS[1]!;
    vi.mocked(useThreadRouteTarget).mockReturnValue({
      kind: "server",
      threadRef: scopeThreadRef(claimed.environmentId, claimed.id),
    });
    await using screen = await render(app(), { router: "/" });

    await expect
      .element(screen.getByText("↳ shotlex · claimed by Shotlex").first())
      .toBeInTheDocument();
    expect(readProfilesState().activeId).toBeNull();
  });

  it("opens the new-thread screen without a project from the home button, keeping the profile", async () => {
    using _reset = { [Symbol.dispose]: () => __setProfilesStateForTests(null) };
    setup(THREADS);
    __setProfilesStateForTests({ profiles: PROFILES, activeId: "shotlex" });
    const startScratchThread = vi.fn(async () => {});
    vi.mocked(useScratchProject).mockReturnValue({
      scratchWorkspaceRootFor: () => "/scratch",
      scratchEnvironmentId: () => environmentId,
      openScratchProject: vi.fn(),
      startScratchThread,
    });
    await using screen = await render(app(), { router: "/" });

    await userEvent.click(screen.getByRole("button", { name: "Home, no project" }));
    expect(startScratchThread).toHaveBeenCalledExactlyOnceWith(environmentId);
    expect(readProfilesState().activeId).toBe("shotlex");
  });

  it("moves between the pills with mod+arrow, unless the focused field holds text", async () => {
    using _reset = { [Symbol.dispose]: () => __setProfilesStateForTests(null) };
    setup(THREADS);
    await using screen = await render(
      <>
        {app()}
        {/* Like the composer, it keeps mod+arrow to itself. */}
        <div
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-label="Editor"
          onKeyDown={(event) => event.stopPropagation()}
        />
      </>,
      { router: "/" },
    );
    const search = screen.getByRole("combobox", { name: "Search threads" });
    await expect.element(search).toBeInTheDocument();
    const press = async (key: "ArrowLeft" | "ArrowRight") => {
      await userEvent.keyboard(`{ControlOrMeta>}{${key}}{/ControlOrMeta}`);
      return readProfilesState().activeId;
    };

    expect(await press("ArrowLeft")).toBeNull();
    expect(await press("ArrowRight")).toBe("specced");
    await userEvent.click(search);
    expect(await press("ArrowRight")).toBe("shotlex");
    expect(await press("ArrowRight")).toBe("divers");
    expect(await press("ArrowRight")).toBe("divers");
    await userEvent.fill(search, "plain");
    expect(await press("ArrowLeft")).toBe("divers");
    await userEvent.clear(search);
    expect(await press("ArrowLeft")).toBe("shotlex");

    await userEvent.click(screen.getByRole("textbox", { name: "Editor" }));
    expect(await press("ArrowLeft")).toBe("specced");
    await userEvent.keyboard("text");
    expect(await press("ArrowLeft")).toBe("specced");
  });
});
