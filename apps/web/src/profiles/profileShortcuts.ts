import { isMacPlatform } from "@t3tools/shared/keybindingMatching";

import { isCommandPaletteOpen } from "../commandPaletteBus";
import { isEditableFocused } from "../lib/editableFocus";
import { isPreviewFocused } from "../lib/previewFocus";
import { isTerminalFocused } from "../lib/terminalFocus";
import { registerCommands } from "../shortcuts/dispatcher";
import { activateProfile, showAllProfiles } from "./actions";
import { readProfilesState } from "./store";

/** With text in the field, mod+arrow keeps moving the caret; with none it has nowhere to go. */
function caretCanMove(): boolean {
  const field = document.activeElement;
  if (!isEditableFocused(field)) return false;
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
    return field.value !== "";
  }
  return (
    !(field instanceof HTMLElement && field.isContentEditable) ||
    field.textContent !== "" ||
    field.querySelector("img, [contenteditable=false]") !== null
  );
}

/** Selects the pill beside the active one, as they are laid out: All, then each profile. */
function stepProfile(step: -1 | 1): number {
  const { profiles, activeId } = readProfilesState();
  const from = profiles.findIndex((profile) => profile.id === activeId);
  const to = Math.min(Math.max(from + step, -1), profiles.length - 1);
  if (to !== from) {
    const profile = profiles[to];
    if (profile === undefined) showAllProfiles();
    else activateProfile(profile.id);
  }
  return to + 1;
}

/**
 * Mod+Left and Mod+Right move between the profile pills. They are not keybinding commands: the
 * server validates those, and the installed one does not know this fork's.
 */
export function registerProfileShortcuts(onStep: (pillIndex: number) => void): () => void {
  const available = () => !isCommandPaletteOpen() && !isTerminalFocused() && !isPreviewFocused();
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return false;
    const isMac = isMacPlatform(navigator.platform);
    const mod = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    if (!mod || event.altKey || event.shiftKey || event.isComposing) return false;
    if (caretCanMove()) return false;
    if (document.activeElement?.closest('[role="dialog"], [role="alertdialog"], [role="menu"]')) {
      return false;
    }
    // Also at either end, where a browser would go back a page.
    event.preventDefault();
    if (!event.repeat) onStep(stepProfile(event.key === "ArrowLeft" ? -1 : 1));
  };
  const disposers = [
    registerCommands({}, { when: available, onKeyDown }),
    // The composer moves its caret itself and stops the key, even with nothing to move over.
    registerCommands(
      {},
      {
        capture: true,
        when: () =>
          available() &&
          document.activeElement instanceof HTMLElement &&
          document.activeElement.isContentEditable,
        onKeyDown,
      },
    ),
  ];
  return () => {
    for (const dispose of disposers) dispose();
  };
}
