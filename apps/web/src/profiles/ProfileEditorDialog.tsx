import { useGT, useMessages } from "gt-react";
import { useState } from "react";

import { DialogWindow } from "../components/DialogWindow";
import { Button } from "../components/ui/button";
import { Checkbox } from "../components/ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import { cn } from "../lib/utils";
import { PROJECT_ICON_COLORS } from "../projectIconColors";
import { activateProfile, confirmDeleteProfile } from "./actions";
import {
  parseTitleProducts,
  resolveProfileProjectKeys,
  unresolvedProjectEntries,
  type Profile,
} from "./model";
import { newProfileId, profilesBuildLabel, saveProfile } from "./store";
import { useProfileProjectGroups } from "./useProfileProjectGroups";

export function ProfileEditorDialog({
  profile,
  onClose,
}: {
  /** The profile to edit, or null to create one. */
  profile: Profile | null;
  onClose: () => void;
}) {
  return (
    <DialogWindow onWindowClosed={onClose}>
      <ProfileEditor profile={profile} onClose={onClose} />
    </DialogWindow>
  );
}

function ProfileEditor({ profile, onClose }: { profile: Profile | null; onClose: () => void }) {
  const gt = useGT();
  const m = useMessages();
  const groups = useProfileProjectGroups().filter((group) => !group.archived);
  const [name, setName] = useState(profile?.name ?? "");
  const [color, setColor] = useState(profile?.color ?? "blue");
  const [projectKeys, setProjectKeys] = useState<ReadonlySet<string>>(
    () => new Set(profile ? resolveProfileProjectKeys(profile, groups) : []),
  );
  const [titles, setTitles] = useState(profile?.titles.join(", ") ?? "");
  const trimmedName = name.trim();

  const toggleProject = (key: string, checked: boolean) =>
    setProjectKeys((current) => {
      const next = new Set(current);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });

  const save = () => {
    if (trimmedName.length === 0) return;
    const saved: Profile = {
      id: profile?.id ?? newProfileId(),
      name: trimmedName,
      color,
      projects: [...(profile ? unresolvedProjectEntries(profile, groups) : []), ...projectKeys],
      titles: parseTitleProducts(titles),
    };
    saveProfile(saved);
    if (profile === null) activateProfile(saved.id);
    onClose();
  };

  const remove = async () => {
    if (profile === null) return;
    if (await confirmDeleteProfile(profile.id, gt`Delete profile "${{ name: profile.name }}"?`)) {
      onClose();
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup className="sm:max-w-md">
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <DialogHeader>
            <DialogTitle>{profile ? gt`Edit profile` : gt`New profile`}</DialogTitle>
            <DialogDescription>
              {gt`A profile filters the sidebar to some projects and thread titles.`}
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="flex flex-col gap-4">
              <Input
                aria-label={gt`Profile name`}
                autoFocus={profile === null}
                maxLength={40}
                placeholder={gt`Profile name`}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
              <div className="flex flex-wrap gap-1" role="group" aria-label={gt`Colour`}>
                {PROJECT_ICON_COLORS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-label={m(option.label)}
                    aria-pressed={color === option.value}
                    className="flex size-8 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    onClick={() => setColor(option.value)}
                  >
                    <span
                      className={cn(
                        "size-5 rounded-full",
                        option.swatchClassName,
                        color === option.value &&
                          "ring-2 ring-foreground ring-offset-2 ring-offset-popover",
                      )}
                    />
                  </button>
                ))}
              </div>
              <fieldset className="flex min-w-0 flex-col gap-0.5">
                <legend className="mb-1 text-xs font-medium text-muted-foreground">
                  {gt`Projects`}
                </legend>
                {groups.map((group) => (
                  <label
                    key={group.projectKey}
                    className="flex min-h-8 cursor-pointer items-center gap-2.5 rounded-md px-1 text-sm hover:bg-accent"
                  >
                    <Checkbox
                      checked={projectKeys.has(group.projectKey)}
                      onCheckedChange={(checked) => toggleProject(group.projectKey, checked)}
                    />
                    <span className="truncate">{group.displayName}</span>
                  </label>
                ))}
              </fieldset>
              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-muted-foreground">
                  {gt`Thread title prefixes`}
                </span>
                <Input
                  aria-label={gt`Thread title prefixes`}
                  placeholder={gt`cafe, shotlex`}
                  value={titles}
                  onChange={(event) => setTitles(event.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  {gt`Comma-separated. A thread titled ↳ cafe · embed deploy joins the profile that lists cafe.`}
                </p>
              </div>
              <p className="text-2xs text-muted-foreground/70">
                {gt`Profiles build ${{ build: profilesBuildLabel }}`}
              </p>
            </div>
          </DialogPanel>
          <DialogFooter>
            {profile ? (
              <Button
                type="button"
                variant="destructive-outline"
                className="sm:mr-auto"
                onClick={() => void remove()}
              >
                {gt`Delete`}
              </Button>
            ) : null}
            <Button type="button" variant="outline" onClick={onClose}>
              {gt`Cancel`}
            </Button>
            <Button type="submit" disabled={trimmedName.length === 0}>
              {gt`Save`}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
