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
export const TagDialog = lazy(() =>
  import('./TagDialog').then((module) => ({ default: module.TagDialog })),
);

/** True from the first time `open` is true. */
export function useOpened(open: boolean) {
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  return opened || open;
}
