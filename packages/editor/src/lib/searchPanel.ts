import { openSearchPanel, search } from '@codemirror/search';
import { EditorView, keymap } from '@codemirror/view';
import type { Panel, ViewUpdate } from '@codemirror/view';

type FindModule = typeof import('./findPanel');
let loading: Promise<FindModule> | null = null;
const loadPanel = () => (loading ??= import('./findPanel'));

/**
 * Stands in for the find panel until its code arrives (usually preloaded while
 * idle), then hosts it. Keeps the panel's code out of the initial bundle.
 */
class LazyPanel implements Panel {
  dom = document.createElement('div');
  top = true;
  private inner: InstanceType<FindModule['FindPanel']> | null = null;
  private mounted = false;
  private destroyed = false;
  private replace = false;

  constructor(private view: EditorView) {
    this.dom.className = 'cm-find';
    this.dom.setAttribute('role', 'search');
    this.dom.setAttribute('aria-label', view.state.phrase('Find and replace'));
    panels.set(view, this);
    void loadPanel().then(({ FindPanel }) => {
      if (this.destroyed) return;
      this.inner = new FindPanel(this.view, this.dom);
      if (this.replace) this.inner.showReplace(true);
      if (this.mounted) this.inner.mount();
    });
  }

  showReplace(show: boolean) {
    if (this.inner) this.inner.showReplace(show);
    else this.replace = show;
  }

  update(update: ViewUpdate) {
    this.inner?.update(update);
  }

  mount() {
    this.mounted = true;
    this.inner?.mount();
  }

  destroy() {
    this.destroyed = true;
    panels.delete(this.view);
  }
}

const panels = new WeakMap<EditorView, LazyPanel>();

/** Opens the find panel (focusing the search field), optionally with the replace row. */
export function openFindPanel(view: EditorView, replace = false) {
  openSearchPanel(view);
  if (replace) panels.get(view)?.showReplace(true);
  return true;
}

const theme = EditorView.baseTheme({
  '.cm-panels.cm-panels-top': {
    borderBottom: '1px solid var(--line, #e6e9e3)',
    backgroundColor: 'var(--canvas, #fbfbf9)',
    color: 'inherit',
  },
  '&dark .cm-panels.cm-panels-top': {
    borderBottomColor: 'var(--line, #334139)',
    backgroundColor: 'var(--canvas, #19201d)',
  },
  '.cm-searchMatch': { backgroundColor: '#f5d76e66', outline: '1px solid #d4a72c99' },
  '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: '#f59e0b99' },
  '&dark .cm-searchMatch': { backgroundColor: '#a1620766' },
  '&dark .cm-searchMatch.cm-searchMatch-selected': { backgroundColor: '#d9770699' },
});

/** CodeMirror's search, with a compact panel at the top that counts matches. */
export function findAndReplace() {
  if (typeof window !== 'undefined') {
    const preload = () => void loadPanel().catch(() => undefined);
    if (typeof requestIdleCallback === 'function') requestIdleCallback(preload, { timeout: 5_000 });
    else setTimeout(preload, 2_000);
  }
  return [
    search({ top: true, createPanel: (view) => new LazyPanel(view) }),
    keymap.of([
      { key: 'Mod-Alt-f', run: (view) => openFindPanel(view, true), scope: 'editor search-panel' },
    ]),
    theme,
  ];
}
