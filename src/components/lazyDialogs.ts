import { lazy, useState } from 'react';

/**
 * Dialogs that only open on request load on first use. Once opened they stay
 * mounted, so closing them keeps the usual focus return to their trigger.
 */
export const ShareDialog = lazy(() =>
  import('./ShareDialog').then((module) => ({ default: module.ShareDialog })),
);
export const StorageDialog = lazy(() =>
  import('./StorageDialog').then((module) => ({ default: module.StorageDialog })),
);
export const CompareDialog = lazy(() =>
  import('./CompareDialog').then((module) => ({ default: module.CompareDialog })),
);
export const TextSettingsDialog = lazy(() =>
  import('./TextSettingsDialog').then((module) => ({ default: module.TextSettingsDialog })),
);
const loadCommandMenu = () => import('./CommandMenu');
export const CommandMenu = lazy(() =>
  loadCommandMenu().then((module) => ({ default: module.CommandMenu })),
);
/** Fetches the command menu ahead of its first use, so typing right after ⌘K is not lost. */
export function preloadCommandMenu() {
  const run = () => void loadCommandMenu().catch(() => undefined);
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 5_000 });
  else setTimeout(run, 1_500);
}
export const FolderDialog = lazy(() =>
  import('./FolderDialog').then((module) => ({ default: module.FolderDialog })),
);
export const RenameHeadingDialog = lazy(() =>
  import('./RenameHeadingDialog').then((module) => ({ default: module.RenameHeadingDialog })),
);
export const GraphDialog = lazy(() =>
  import('./GraphDialog').then((module) => ({ default: module.GraphDialog })),
);
export const TemplateDialog = lazy(() =>
  import('./TemplateDialog').then((module) => ({ default: module.TemplateDialog })),
);
export const ImportDialog = lazy(() =>
  import('./ImportDialog').then((module) => ({ default: module.ImportDialog })),
);
export const FindReplaceDialog = lazy(() =>
  import('./FindReplaceDialog').then((module) => ({ default: module.FindReplaceDialog })),
);
export const PresentationView = lazy(() =>
  import('./PresentationView').then((module) => ({ default: module.PresentationView })),
);
/** The outline panel starts closed, so it loads when first opened. */
export const Outline = lazy(() =>
  import('./Outline').then((module) => ({ default: module.Outline })),
);
/** Only for visitors arriving through a shared link. */
export const SharedView = lazy(() =>
  import('./SharedView').then((module) => ({ default: module.SharedView })),
);
export const TagDialog = lazy(() =>
  import('./TagDialog').then((module) => ({ default: module.TagDialog })),
);

/** True from the first time `open` is true. */
export function useOpened(open: boolean) {
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  return opened || open;
}
