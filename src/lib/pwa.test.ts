// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerServiceWorker } from './pwa';

class FakeWorker extends EventTarget {
  state = 'installing';
  postMessage = vi.fn();
  advance(state: string) {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}
class FakeRegistration extends EventTarget {
  installing: FakeWorker | null = null;
  waiting: FakeWorker | null = null;
  active: FakeWorker | null = null;
  update = vi.fn(() => Promise.resolve());
  startInstall(worker: FakeWorker) {
    this.installing = worker;
    this.dispatchEvent(new Event('updatefound'));
  }
}

function setup(active: FakeWorker | null) {
  const registration = new FakeRegistration();
  registration.active = active;
  const container = Object.assign(new EventTarget(), {
    controller: active as FakeWorker | null,
    register: vi.fn(() => Promise.resolve(registration)),
    ready: new Promise(() => undefined),
  });
  Object.defineProperty(navigator, 'serviceWorker', { value: container, configurable: true });
  const onUpdate = vi.fn();
  registerServiceWorker(onUpdate);
  return { registration, container, onUpdate };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('service worker updates', () => {
  beforeEach(() => vi.stubEnv('PROD', true));
  afterEach(() => vi.unstubAllEnvs());

  it('does not offer an update for the first install, even when it claims the page early', async () => {
    const { registration, container, onUpdate } = setup(null);
    await settle();
    const first = new FakeWorker();
    registration.startInstall(first);
    // Safari may report 'installed' after the new worker already controls the page.
    registration.active = first;
    container.controller = first;
    first.advance('installed');
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('offers a newer version and activates it on request', async () => {
    const old = new FakeWorker();
    old.state = 'activated';
    const { registration, onUpdate } = setup(old);
    await settle();
    const next = new FakeWorker();
    registration.startInstall(next);
    next.advance('installed');
    expect(onUpdate).toHaveBeenCalledTimes(1);
    onUpdate.mock.calls[0][0]();
    expect(next.postMessage).toHaveBeenCalledWith('SKIP_WAITING');
  });
});
