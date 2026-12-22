import {
  buildProjectGroups,
  selectProjectGroupingSettings,
} from "@t3tools/client-runtime/state/project-grouping";
import { useMessages } from "gt-react";

import { useClientSettings } from "../hooks/useSettings";
import type { ProjectFaviconProject } from "../components/ProjectFavicon";
import { useProjects } from "../state/entities";
import { usePrimaryEnvironmentId } from "../state/environments";
import type { ProfileProjectGroup } from "./model";

export interface PickableProfileProjectGroup extends ProfileProjectGroup {
  readonly archived: boolean;
  readonly memberProjects: readonly (ProjectFaviconProject & { readonly title: string })[];
}

/** The sidebar's project groups, built from projects alone so they stay put while threads stream. */
export function useProfileProjectGroups(): PickableProfileProjectGroup[] {
  const projects = useProjects();
  const settings = useClientSettings(selectProjectGroupingSettings);
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const resolve = useMessages();
  return buildProjectGroups(
    {
      projects,
      settings,
      preferredEnvironmentId: primaryEnvironmentId,
      groupScratchProjects: true,
    },
    resolve,
  ).map((group) => ({
    projectKey: group.key,
    displayName: group.label,
    isScratch: group.representative.isScratch === true,
    memberProjectRefs: group.memberProjectRefs,
    memberProjects: group.members.map((member) => member.project),
    archived: group.archived,
  }));
}
