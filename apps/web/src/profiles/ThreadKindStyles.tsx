import { useProjects } from "../state/entities";
import { useProfilesState } from "./store";
import { buildProductAccents, productAccentCss } from "./threadKind";
import "./threadKinds.css";

/** One rule per product, computed here once so no row computes its own colour. */
export function ThreadKindStyles() {
  const projects = useProjects();
  const { profiles } = useProfilesState();
  const css = productAccentCss(buildProductAccents(projects, profiles), (value) =>
    CSS.escape(value),
  );
  return css.length === 0 ? null : <style data-thread-kind-styles="">{css}</style>;
}
