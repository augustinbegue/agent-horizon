import { useAtomValue } from "@effect/atom-react";
import { useGT } from "gt-react";
import { HouseIcon } from "lucide-react";

import { SidebarHeaderIconButton } from "../components/sidebar/SidebarThreadHeader";
import { useSidebarMobile } from "../components/ui/sidebar";
import { useScratchProject } from "../hooks/useScratchProject";
import { useThreadRouteTarget } from "../hooks/useThreadRouteTarget";
import { shortcutLabelForCommand } from "../keybindings";
import { primaryServerKeybindingsAtom } from "../state/server";

/** Opens the new-thread screen without a project, where the horizon shows; the button for `chat.newWithoutProject`. */
export function SidebarHomeButton() {
  const gt = useGT();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const { scratchEnvironmentId, startScratchThread } = useScratchProject();
  const routeTarget = useThreadRouteTarget();
  const shortcut = shortcutLabelForCommand(
    useAtomValue(primaryServerKeybindingsAtom),
    "chat.newWithoutProject",
  );
  const environmentId = scratchEnvironmentId(
    routeTarget?.kind === "server" ? routeTarget.threadRef.environmentId : null,
  );
  if (environmentId === null) return null;
  return (
    <SidebarHeaderIconButton
      label={gt`Home, no project`}
      tooltip={shortcut ? gt`Home, no project (${{ shortcut }})` : gt`Home, no project`}
      onClick={() => {
        if (isMobile) setOpenMobile(false);
        void startScratchThread(environmentId);
      }}
    >
      <HouseIcon />
    </SidebarHeaderIconButton>
  );
}
