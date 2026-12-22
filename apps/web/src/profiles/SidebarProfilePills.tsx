import { contextMenuSourceOf } from "../contextMenuSource";
import { useGT } from "gt-react";
import { LayersIcon, PlusIcon } from "lucide-react";
import { memo, useEffect, useRef, useState, type MouseEvent } from "react";

import { ProjectFavicon, type ProjectFaviconProject } from "../components/ProjectFavicon";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { useNowMinute } from "../hooks/useNowMinute";
import { cn } from "../lib/utils";
import { readLocalApi } from "../localApi";
import { projectIconColorClassName } from "../projectIconColors";
import { useQuietThreadShells } from "../state/entities";
import { activateProfile, confirmDeleteProfile, showAllProfiles } from "./actions";
import { resolveProfileAttention, resolveProfileProjectKeys, type Profile } from "./model";
import { ProfileEditorDialog } from "./ProfileEditorDialog";
import { registerProfileShortcuts } from "./profileShortcuts";
import { useProfilesState } from "./store";
import {
  useProfileProjectGroups,
  type PickableProfileProjectGroup,
} from "./useProfileProjectGroups";

const PILL_CLASS =
  "relative flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-sm font-semibold outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

function AttentionDot() {
  return (
    <span
      aria-hidden="true"
      data-profile-attention=""
      className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-warning ring-2 ring-sidebar"
    />
  );
}

function profileInitial(name: string): string {
  return ([...name.trim()][0] ?? "?").toUpperCase();
}

// Two profiles sharing an initial show two letters, so colour is not the only difference.
function profilePillLabel(profile: Profile, profiles: readonly Profile[]): string {
  const initial = profileInitial(profile.name);
  const shared = profiles.some(
    (other) => other.id !== profile.id && profileInitial(other.name) === initial,
  );
  return shared ? initial + ([...profile.name.trim()][1] ?? "").toLowerCase() : initial;
}

/**
 * The first project the profile lists that has an icon of its own. A project without one would
 * only give a monogram of the profile's name, which the pill's letters already are.
 */
function profileIconProject(
  profile: Profile,
  groups: readonly PickableProfileProjectGroup[],
): ProjectFaviconProject | undefined {
  for (const entry of profile.projects) {
    const keys = new Set(resolveProfileProjectKeys({ ...profile, projects: [entry] }, groups));
    for (const group of groups) {
      if (!keys.has(group.projectKey)) continue;
      const project = group.memberProjects.find(
        (member) => member.projectIcon != null || member.faviconPath != null,
      );
      if (project !== undefined) return project;
    }
  }
  return undefined;
}

const scrollListToTop = (pill: HTMLElement) =>
  pill
    .closest('[data-sidebar="sidebar"]')
    ?.querySelector("[data-slot=scroll-area-viewport]")
    ?.scrollTo({ top: 0 });

export const SidebarProfilePills = memo(function SidebarProfilePills() {
  const gt = useGT();
  const { profiles, activeId } = useProfilesState();
  const groups = useProfileProjectGroups();
  const threads = useQuietThreadShells();
  const nowMinute = useNowMinute();
  const [editor, setEditor] = useState<{ profile: Profile | null } | null>(null);
  const pillsRef = useRef<HTMLDivElement>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to the profile shortcuts while the pills are on the page
  useEffect(
    () =>
      registerProfileShortcuts((pillIndex) => {
        const pill = pillsRef.current?.querySelectorAll<HTMLElement>("button")[pillIndex];
        if (pill === undefined) return;
        scrollListToTop(pill);
        pill.scrollIntoView({ block: "nearest", inline: "nearest" });
      }),
    [],
  );
  const attention = resolveProfileAttention({
    profiles,
    groups,
    threads,
    now: `${nowMinute}:00.000Z`,
  });

  const handleProfileContextMenu = (event: MouseEvent<HTMLElement>, profile: Profile) => {
    const api = readLocalApi();
    if (!api) return;
    event.preventDefault();
    const position = { x: event.clientX, y: event.clientY };
    const source = contextMenuSourceOf(event);
    void (async () => {
      const clicked = await api.contextMenu.show(
        [
          { id: "edit", label: gt`Edit profile` },
          { id: "delete", label: gt`Delete profile`, destructive: true },
        ],
        position,
        source,
      );
      if (clicked === "edit") setEditor({ profile });
      if (clicked === "delete") {
        void confirmDeleteProfile(profile.id, gt`Delete profile "${{ name: profile.name }}"?`);
      }
    })();
  };

  return (
    <>
      <div
        ref={pillsRef}
        role="group"
        aria-label={gt`Profiles`}
        data-testid="sidebar-profile-pills"
        className="-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <SharedTooltipTrigger
          label={gt`All projects`}
          render={
            <button
              type="button"
              aria-label={gt`All projects`}
              aria-pressed={activeId === null}
              className={cn(
                PILL_CLASS,
                "bg-accent text-muted-foreground hover:text-foreground",
                activeId === null && "text-foreground ring-2 ring-foreground/60",
              )}
              onClick={(event) => {
                showAllProfiles();
                scrollListToTop(event.currentTarget);
              }}
            />
          }
        >
          <LayersIcon className="size-4" />
          {attention.any ? <AttentionDot /> : null}
        </SharedTooltipTrigger>
        {profiles.map((profile) => {
          const active = profile.id === activeId;
          const iconProject = profileIconProject(profile, groups);
          // The pill takes the colour its icon has everywhere else in the app.
          const iconColor =
            iconProject?.projectIcon && "color" in iconProject.projectIcon
              ? iconProject.projectIcon.color
              : undefined;
          return (
            <SharedTooltipTrigger
              key={profile.id}
              label={profile.name}
              render={
                <button
                  type="button"
                  aria-label={profile.name}
                  aria-pressed={active}
                  className={cn(
                    PILL_CLASS,
                    projectIconColorClassName(iconColor ?? profile.color),
                    "bg-current/15 hover:bg-current/25",
                    active && "ring-2 ring-current",
                  )}
                  onClick={(event) => {
                    if (active) {
                      setEditor({ profile });
                      return;
                    }
                    activateProfile(profile.id);
                    scrollListToTop(event.currentTarget);
                  }}
                  onContextMenu={(event) => handleProfileContextMenu(event, profile)}
                />
              }
            >
              {iconProject ? (
                <ProjectFavicon
                  project={iconProject}
                  monogramTitle={profile.name}
                  className="size-4"
                />
              ) : (
                profilePillLabel(profile, profiles)
              )}
              {attention.profileIds.has(profile.id) ? <AttentionDot /> : null}
            </SharedTooltipTrigger>
          );
        })}
        <SharedTooltipTrigger
          label={gt`New profile`}
          render={
            <button
              type="button"
              aria-label={gt`New profile`}
              className={cn(
                PILL_CLASS,
                "border border-dashed border-border text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
              onClick={() => setEditor({ profile: null })}
            />
          }
        >
          <PlusIcon className="size-4" />
        </SharedTooltipTrigger>
      </div>
      {editor ? (
        <ProfileEditorDialog profile={editor.profile} onClose={() => setEditor(null)} />
      ) : null}
    </>
  );
});
