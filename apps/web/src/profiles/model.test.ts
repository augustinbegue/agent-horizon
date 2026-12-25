import { describe, expect, it } from "vite-plus/test";

import { buildSidebarProjectSnapshots } from "../sidebarProjectGrouping";
import type { Project } from "../types";
import {
  createPlacementResolver,
  createProfileMembership,
  parseTitleProducts,
  resolveProfileAttention,
  resolveProfileProjectKeys,
  resolveProfileScopeKeys,
  titleProduct,
  unresolvedProjectEntries,
  type Profile,
  type ProfileProjectGroup,
} from "./model";
import { SEED_PROFILES } from "./seed";
import { resolveInitialProfilesState } from "./store";
import { makeThreadFixture } from "../test-fixtures";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";

const profile = (overrides: Partial<Profile> & Pick<Profile, "id">): Profile => ({
  name: overrides.id,
  color: "blue",
  projects: [],
  titles: [],
  ...overrides,
});

const group = (projectKey: string, displayName: string, projectId = displayName) =>
  ({
    projectKey,
    displayName,
    memberProjectRefs: [{ environmentId: "local", projectId }],
  }) as unknown as ProfileProjectGroup;

const thread = (title: string, projectId: string) => ({
  environmentId: "local" as never,
  projectId: projectId as never,
  title,
});

describe("titleProduct", () => {
  it.each([
    ["◆ shotlex · CTO", "shotlex"],
    ["↳ cafe · embed deploy 2", "cafe"],
    ["⟳ specced · SEO loop", "specced"],
    ["specced · plain", "specced"],
    ["↳ Café · accents", "cafe"],
    ["◆ a · b · c", "a"],
    ["No product here", null],
    ["◆ · nothing before the dot", null],
  ])("reads %s as %s", (title, product) => {
    expect(titleProduct(title)).toBe(product);
  });
});

describe("parseTitleProducts", () => {
  it("splits, trims and drops empties and duplicates", () => {
    expect(parseTitleProducts(" cafe, shotlex ,, cafe ")).toEqual(["cafe", "shotlex"]);
  });
});

describe("profile membership", () => {
  const groups = [group("key-a", "Alpha"), group("key-b", "Beta"), group("key-catch", "Catch-all")];
  const shotlex = profile({ id: "shotlex", titles: ["shotlex"], projects: ["Alpha"] });
  const divers = profile({ id: "divers", projects: ["key-catch"] });
  const profiles = [shotlex, divers];

  it("matches projects by key and, ignoring case, by display name", () => {
    expect(resolveProfileProjectKeys(shotlex, groups)).toEqual(["key-a"]);
    expect(resolveProfileProjectKeys(profile({ id: "x", projects: ["bETA"] }), groups)).toEqual([
      "key-b",
    ]);
    expect(resolveProfileProjectKeys(divers, groups)).toEqual(["key-catch"]);
  });

  it("matches the scratch group by the 'No project' name", () => {
    const scratch = { ...group("\0no-project", "Aucun projet"), isScratch: true };
    expect(
      resolveProfileProjectKeys(profile({ id: "x", projects: ["No project"] }), [scratch]),
    ).toEqual(["\0no-project"]);
  });

  it("lists entries that match no group", () => {
    const missing = profile({ id: "x", projects: ["Alpha", "key-b", "gone"] });
    expect(unresolvedProjectEntries(missing, groups)).toEqual(["gone"]);
  });

  it("claims a thread by its title product wherever it lives", () => {
    const { belongs } = createProfileMembership(shotlex, profiles, groups);
    expect(belongs(thread("↳ shotlex · x", "Catch-all"))).toBe(true);
    expect(belongs(thread("↳ SHOTLEX · x", "Beta"))).toBe(true);
  });

  it("lists a thread of its projects unless another profile claims its title product", () => {
    const { belongs } = createProfileMembership(divers, profiles, groups);
    expect(belongs(thread("plain title", "Catch-all"))).toBe(true);
    expect(belongs(thread("↳ unclaimed · x", "Catch-all"))).toBe(true);
    expect(belongs(thread("↳ shotlex · x", "Catch-all"))).toBe(false);
    expect(belongs(thread("plain title", "Alpha"))).toBe(false);
  });

  it("keeps a profile's own project threads even with a title that another profile claims elsewhere", () => {
    const { belongs } = createProfileMembership(shotlex, profiles, groups);
    expect(belongs(thread("no product", "Alpha"))).toBe(true);
    expect(belongs(thread("no product", "Beta"))).toBe(false);
  });

  it("scopes a profile to its projects plus the projects of threads it claims by title", () => {
    const membership = createProfileMembership(shotlex, profiles, groups);
    expect(
      resolveProfileScopeKeys(membership, [
        thread("↳ shotlex · x", "Catch-all"),
        thread("↳ other · x", "Beta"),
      ]),
    ).toEqual(["key-a", "key-catch"]);
  });
});

/** One product per profile, one for the servers and a catch-all. */
const LAYOUT: readonly Profile[] = [
  profile({ id: "specced", projects: ["specced"], titles: ["specced"] }),
  profile({ id: "shotlex", projects: ["shotlex"], titles: ["shotlex", "shots"] }),
  profile({ id: "infra", projects: ["servers", "agents", "inbox"], titles: ["servers", "agents"] }),
  profile({
    id: "divers",
    projects: ["projects", "No project", "streams", "homes", "phone-ops"],
  }),
];

describe("profiles against repository-grouped projects", () => {
  const project = (id: string, title: string, workspaceRoot: string): Project => ({
    id: ProjectId.make(id),
    environmentId: EnvironmentId.make("local"),
    title,
    workspaceRoot,
    repositoryIdentity: {
      canonicalKey: "github.com/owner/agents",
      rootPath: "/work/agents",
      locator: {
        source: "git-remote",
        remoteName: "origin",
        remoteUrl: "git@github.com:owner/agents.git",
      },
      name: "agents",
      displayName: "owner/agents",
    },
    defaultModelSelection: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    scripts: [],
  });
  const projects = [
    project("p-agents", "agents", "/work/agents"),
    project("p-inbox", "inbox", "/work/agents/mac/inbox"),
  ];
  const infra = LAYOUT.find((entry) => entry.id === "infra")!;

  it.each([
    { mode: "repository", labels: ["github.com/owner/agents => owner/agents"] },
    {
      mode: "repository_path",
      labels: ["github.com/owner/agents => agents", "github.com/owner/agents::mac/inbox => inbox"],
    },
    {
      mode: "separate",
      labels: ["local:/work/agents => agents", "local:/work/agents/mac/inbox => inbox"],
    },
  ] as const)("resolves infra's agents and inbox in $mode grouping", ({ mode, labels }) => {
    const groups = buildSidebarProjectSnapshots({
      projects,
      settings: { sidebarProjectGroupingMode: mode, sidebarProjectGroupingOverrides: {} },
      primaryEnvironmentId: null,
      resolveEnvironmentLabel: () => null,
    });
    expect(groups.map((entry) => `${entry.projectKey} => ${entry.displayName}`)).toEqual(labels);
    expect(resolveProfileProjectKeys(infra, groups)).toEqual(
      groups.map((entry) => entry.projectKey),
    );
    const { belongs } = createProfileMembership(infra, LAYOUT, groups);
    expect(belongs(thread("anything", "p-agents"))).toBe(true);
    expect(belongs(thread("anything", "p-inbox"))).toBe(true);
  });
});

describe("profiles against a mixed project layout", () => {
  const repo = (owner: string, name: string, rootPath: string) => ({
    canonicalKey: `github.com/${owner}/${name}`,
    rootPath,
    locator: {
      source: "git-remote" as const,
      remoteName: "origin",
      remoteUrl: `git@github.com:${owner}/${name}.git`,
    },
    name,
    displayName: `${owner}/${name}`,
  });
  const project = (
    title: string,
    workspaceRoot: string,
    repositoryIdentity: Project["repositoryIdentity"],
    extra: Partial<Project> = {},
  ): Project => ({
    id: ProjectId.make(`p-${title}`),
    environmentId: EnvironmentId.make("local"),
    title,
    workspaceRoot,
    repositoryIdentity,
    defaultModelSelection: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    scripts: [],
    ...extra,
  });
  // Titles differ from repository names, two projects share a repository, one has none.
  const projects = [
    project("specced", "/work/viewer", repo("owner", "viewer", "/work/viewer")),
    project("shotlex", "/work/shots", repo("owner", "shotlex", "/work/shots")),
    project("servers", "/work/servers", repo("owner", "servers", "/work/servers")),
    project("agents", "/work/agents", repo("owner", "agents", "/work/agents")),
    project("inbox", "/work/agents/inbox", repo("owner", "agents", "/work/agents")),
    project("phone-ops", "/work/phone-ops", repo("owner", "phone-server", "/work/phone-ops")),
    project("streams", "/work/streams", repo("owner", "streams", "/work/streams")),
    project("homes", "/work/homes", repo("owner", "homes", "/work/homes")),
    project("projects", "/work", null),
    project("No project", "/home/.t3/scratch", null, { isScratch: true }),
  ];

  it.each(["repository", "repository_path", "separate"] as const)(
    "resolves every entry, with no group in two profiles, in %s grouping",
    (mode) => {
      const groups = buildSidebarProjectSnapshots({
        projects,
        settings: { sidebarProjectGroupingMode: mode, sidebarProjectGroupingOverrides: {} },
        primaryEnvironmentId: null,
        resolveEnvironmentLabel: () => null,
      });
      const keysByProfile = LAYOUT.map((entry) => {
        expect(unresolvedProjectEntries(entry, groups), entry.name).toEqual([]);
        return resolveProfileProjectKeys(entry, groups);
      });
      const allKeys = keysByProfile.flat();
      expect(new Set(allKeys).size).toBe(allKeys.length);
      expect(allKeys.toSorted()).toEqual(groups.map((entry) => entry.projectKey).toSorted());
    },
  );
});

describe("createPlacementResolver", () => {
  it("places a subagent with the worker it descends from, not by its own title and project", () => {
    const environmentId = EnvironmentId.make("local");
    const worker = makeThreadFixture({
      environmentId,
      id: ThreadId.make("worker"),
      projectId: ProjectId.make("catchall"),
      title: "↳ shotlex · derush",
    });
    const child = makeThreadFixture({
      environmentId,
      id: ThreadId.make("child"),
      projectId: ProjectId.make("catchall"),
      title: "Explore the codebase",
      lineage: {
        rootThreadId: worker.id,
        parentThreadId: worker.id,
        relationshipToParent: "subagent",
      },
    });
    const orphan = makeThreadFixture({
      environmentId,
      id: ThreadId.make("orphan"),
      projectId: ProjectId.make("catchall"),
      title: "Explore the codebase",
      lineage: {
        rootThreadId: ThreadId.make("not-loaded"),
        parentThreadId: ThreadId.make("not-loaded"),
        relationshipToParent: "subagent",
      },
    });
    const placeOf = createPlacementResolver([worker, child, orphan], LAYOUT);
    expect(placeOf(child)).toBe(worker);
    expect(placeOf(worker)).toBe(worker);
    expect(placeOf(orphan)).toBe(orphan);
  });

  it("keeps a role forked from another product's thread in the profile its title names", () => {
    const environmentId = EnvironmentId.make("local");
    const origin = makeThreadFixture({
      environmentId,
      id: ThreadId.make("origin"),
      projectId: ProjectId.make("catchall"),
      title: "shots · Origin",
    });
    const fork = (id: string, title: string) =>
      makeThreadFixture({
        environmentId,
        id: ThreadId.make(id),
        projectId: ProjectId.make("catchall"),
        title,
        lineage: {
          rootThreadId: origin.id,
          parentThreadId: origin.id,
          relationshipToParent: "fork",
        },
      });
    const cto = fork("cto", "◆ shotlex · CTO");
    const unclaimed = fork("unclaimed", "↳ factory-v0-5-9 · fix tests A");
    const profiles = [
      profile({ id: "shotlex", titles: ["Shotlex"] }),
      profile({ id: "divers", projects: ["projects"] }),
    ];
    const placeOf = createPlacementResolver([origin, cto, unclaimed], profiles);
    expect(placeOf(cto)).toBe(cto);
    expect(placeOf(unclaimed)).toBe(origin);

    const groups = [group("key-projects", "projects", "catchall")];
    const [shotlex, divers] = profiles.map((entry) =>
      createProfileMembership(entry, profiles, groups),
    );
    expect(shotlex!.belongs(placeOf(cto))).toBe(true);
    expect(divers!.belongs(placeOf(cto))).toBe(false);
    expect(divers!.belongs(placeOf(unclaimed))).toBe(true);
  });
});

describe("resolveProfileAttention", () => {
  const groups = [group("key-a", "Alpha"), group("key-b", "Beta")];
  const profiles = [
    profile({ id: "alpha", projects: ["key-a"] }),
    profile({ id: "beta", projects: ["key-b"] }),
  ];
  const waiting = (id: string, projectId: string, overrides = {}) =>
    makeThreadFixture({
      environmentId: EnvironmentId.make("local"),
      id: ThreadId.make(id),
      projectId: ProjectId.make(projectId),
      title: id,
      hasPendingUserInput: true,
      ...overrides,
    });
  const now = "2026-06-01T12:00:00.000Z";

  it("flags the profile of a thread waiting on the user, and the all pill", () => {
    const result = resolveProfileAttention({
      profiles,
      groups,
      threads: [waiting("t1", "Alpha"), makeThreadFixture({ projectId: ProjectId.make("Beta") })],
      now,
    });
    expect([...result.profileIds]).toEqual(["alpha"]);
    expect(result.any).toBe(true);
  });

  it.each([
    ["settled", { settledOverride: "settled" }],
    [
      "snoozed",
      {
        snoozedUntil: "2026-06-02T00:00:00.000Z",
        snoozedAt: "2026-06-01T00:00:00.000Z",
        pendingUserInputAt: "2026-05-31T00:00:00.000Z",
      },
    ],
    ["archived", { archivedAt: "2026-05-01T00:00:00.000Z" }],
  ])("ignores a %s thread", (_label, overrides) => {
    const result = resolveProfileAttention({
      profiles,
      groups,
      threads: [waiting("t1", "Alpha", overrides)],
      now,
    });
    expect(result.profileIds.size).toBe(0);
    expect(result.any).toBe(false);
  });
});

describe("resolveInitialProfilesState", () => {
  const stored = {
    build: "abc",
    activeId: "mine",
    profiles: [{ id: "mine", name: "Mine", color: "teal", projects: ["x"], titles: [] }],
  };

  it("starts from the seed when nothing is stored", () => {
    const result = resolveInitialProfilesState({ stored: null, build: "abc", preview: false });
    expect(result.state.profiles).toBe(SEED_PROFILES);
    expect(result.state.activeId).toBeNull();
  });

  it("keeps stored profiles outside the preview, whatever the build", () => {
    const result = resolveInitialProfilesState({ stored, build: "def", preview: false });
    expect(result.state.profiles.map((entry) => entry.id)).toEqual(["mine"]);
    expect(result.state.activeId).toBe("mine");
  });

  it("resets to the seed on a preview with a new build, and stores the build", () => {
    const result = resolveInitialProfilesState({ stored, build: "def", preview: true });
    expect(result.state).toEqual({ profiles: SEED_PROFILES, activeId: null });
    expect(result.persist).toBe(true);
  });

  it("keeps stored profiles on a preview with the same build", () => {
    const result = resolveInitialProfilesState({ stored, build: "abc", preview: true });
    expect(result.state.activeId).toBe("mine");
  });

  describe("with a profile added to the seed in version 2", () => {
    const old = { id: "old", name: "Old", color: "sky", projects: [], titles: [] } as const;
    const added = { ...old, id: "new", name: "New", since: 2 } as const;
    const load = (over: object) =>
      resolveInitialProfilesState({
        stored: { ...stored, ...over },
        build: "def",
        preview: false,
        seed: [old, added],
      });
    const ids = (result: ReturnType<typeof load>) => result.state.profiles.map(({ id }) => id);

    it("appends only the new profile to an older stored state, and stores it", () => {
      const result = load({});
      expect(ids(result)).toEqual(["mine", "new"]);
      expect(result.state.activeId).toBe("mine");
      expect(result.persist).toBe(true);
    });

    it("does not bring it back once received and deleted", () => {
      const result = load({ seedVersion: 2 });
      expect(ids(result)).toEqual(["mine"]);
      expect(result.persist).toBe(false);
    });

    it("leaves a profile the user already made under that name", () => {
      const result = load({ profiles: [{ ...stored.profiles[0]!, name: "new" }] });
      expect(ids(result)).toEqual(["mine"]);
    });
  });

  it("drops an active id that no profile has, and unknown colours", () => {
    const result = resolveInitialProfilesState({
      stored: {
        ...stored,
        activeId: "gone",
        profiles: [{ ...stored.profiles[0]!, color: "nope" }],
      },
      build: "abc",
      preview: false,
    });
    expect(result.state.activeId).toBeNull();
    expect(result.state.profiles[0]!.color).toBe("gray");
  });
});
