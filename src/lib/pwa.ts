/** Service worker registration, update prompts, and the install prompt. */
export interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function registerServiceWorker(onUpdate: (activate: () => void) => void) {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  // Reload only after the user accepted an update. The first install also changes
  // the controller (clients.claim), and that must not reload a page being edited.
  let requested = false;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!requested || reloading) return;
    reloading = true;
    window.location.reload();
  });
  const register = () => {
    void navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .then((registration) => {
        const offer = (worker: ServiceWorker | null) => {
          // A first install has no controller yet: nothing to update.
          if (worker && navigator.serviceWorker.controller)
            onUpdate(() => {
              requested = true;
              worker.postMessage('SKIP_WAITING');
            });
        };
        offer(registration.waiting);
        void navigator.serviceWorker.ready.then((ready) => {
          const urls = performance
            .getEntriesByType('resource')
            .map((entry) => entry.name)
            .filter((url) => url.startsWith(`${window.location.origin}/assets/`));
          ready.active?.postMessage({ type: 'CACHE_URLS', urls });
        });
        registration.addEventListener('updatefound', () => {
          const worker = registration.installing;
          worker?.addEventListener('statechange', () => {
            if (worker.state === 'installed') offer(worker);
          });
        });
        // Long-lived tabs check for a new version when they come back into view.
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible')
            void registration.update().catch(() => undefined);
        });
      })
      .catch(() => undefined);
  };
  // Register after load so the worker's downloads do not compete with the first render.
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

export function onInstallAvailable(callback: (event: InstallPromptEvent | null) => void) {
  const available = (event: Event) => {
    event.preventDefault();
    callback(event as InstallPromptEvent);
  };
  const installed = () => callback(null);
  window.addEventListener('beforeinstallprompt', available);
  window.addEventListener('appinstalled', installed);
  return () => {
    window.removeEventListener('beforeinstallprompt', available);
    window.removeEventListener('appinstalled', installed);
  };
}
