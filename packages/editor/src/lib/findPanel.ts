import {
  SearchQuery,
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  replaceAll,
  replaceNext,
  setSearchQuery,
} from '@codemirror/search';
import { runScopeHandlers } from '@codemirror/view';
import type { EditorView, ViewUpdate } from '@codemirror/view';
import type { EditorState } from '@codemirror/state';

/** Counting stops here so very common matches in long documents stay cheap. */
const COUNT_LIMIT = 1000;

/** The 1-based position of the selected match and the match count (capped). */
export function matchPosition(state: EditorState, query: SearchQuery) {
  if (!query.valid || !query.search) return { current: 0, total: 0, capped: false };
  const { from, to } = state.selection.main;
  const cursor = query.getCursor(state);
  let total = 0;
  let current = 0;
  for (let next = cursor.next(); !next.done; next = cursor.next()) {
    total += 1;
    if (next.value.from === from && next.value.to === to) current = total;
    if (total >= COUNT_LIMIT) return { current, total, capped: true };
  }
  return { current, total, capped: false };
}

const icons = {
  previous: 'M12 19V5M5 12l7-7 7 7',
  next: 'M12 5v14M19 12l-7 7-7-7',
  close: 'M18 6 6 18M6 6l12 12',
  expand: 'm9 18 6-6-6-6',
};
function icon(path: string) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const shape = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  shape.setAttribute('d', path);
  svg.append(shape);
  return svg;
}

/** The panel's contents, built into the placeholder `dom` once this module loads. */
export class FindPanel {
  private query: SearchQuery;
  private find: HTMLInputElement;
  private replace: HTMLInputElement;
  private count: HTMLElement;
  private toggles: {
    caseSensitive: HTMLButtonElement;
    regexp: HTMLButtonElement;
    wholeWord: HTMLButtonElement;
  };
  private expand: HTMLButtonElement;
  private replaceRow: HTMLElement;

  constructor(
    private view: EditorView,
    private dom: HTMLElement,
  ) {
    injectStyles(view);
    const phrase = (text: string) => view.state.phrase(text);
    this.query = getSearchQuery(view.state);
    const button = (label: string, run: () => void, content: string | SVGElement) => {
      const element = document.createElement('button');
      element.type = 'button';
      element.setAttribute('aria-label', label);
      element.title = label;
      element.append(content);
      element.addEventListener('click', run);
      return element;
    };
    const toggle = (label: string, text: string, key: 'caseSensitive' | 'regexp' | 'wholeWord') => {
      const element = button(label, () => this.commit({ [key]: !this.query[key] }), text);
      element.className = 'cm-find-toggle';
      return element;
    };
    const input = (label: string, value: string) => {
      const element = document.createElement('input');
      element.className = 'cm-textfield';
      element.value = value;
      element.placeholder = label;
      element.setAttribute('aria-label', label);
      element.spellcheck = false;
      element.addEventListener('input', () => this.commit({}));
      return element;
    };

    this.find = input(phrase('Find'), this.query.search);
    this.find.setAttribute('main-field', 'true');
    this.replace = input(phrase('Replace'), this.query.replace);
    this.count = document.createElement('span');
    this.count.className = 'cm-find-count';
    this.count.setAttribute('aria-live', 'polite');
    this.toggles = {
      caseSensitive: toggle(phrase('Match case'), 'Aa', 'caseSensitive'),
      wholeWord: toggle(phrase('Whole word'), 'W', 'wholeWord'),
      regexp: toggle(phrase('Regular expression'), '.*', 'regexp'),
    };
    this.expand = button(
      phrase('Toggle replace'),
      () => this.showReplace(this.replaceRow.hidden, true),
      icon(icons.expand),
    );
    this.expand.className = 'cm-find-expand';
    const findRow = document.createElement('div');
    findRow.className = 'cm-find-row';
    findRow.append(
      this.expand,
      this.find,
      this.count,
      this.toggles.caseSensitive,
      this.toggles.wholeWord,
      this.toggles.regexp,
      button(phrase('Previous match'), () => findPrevious(view), icon(icons.previous)),
      button(phrase('Next match'), () => findNext(view), icon(icons.next)),
      button(phrase('Close'), () => closeSearchPanel(view), icon(icons.close)),
    );
    this.replaceRow = document.createElement('div');
    this.replaceRow.className = 'cm-find-row cm-replace-row';
    const replaceOne = button(phrase('Replace'), () => replaceNext(view), phrase('Replace'));
    const replaceEvery = button(
      phrase('Replace all'),
      () => replaceAll(view),
      phrase('Replace all'),
    );
    replaceOne.className = replaceEvery.className = 'cm-find-text-button';
    this.replaceRow.append(this.replace, replaceOne, replaceEvery);

    this.dom.append(findRow, this.replaceRow);
    this.dom.addEventListener('keydown', (event) => this.keydown(event));
    this.showReplace(false);
    this.sync();
  }

  /** Shows or hides the replace row; a read-only editor never shows it. */
  showReplace(show: boolean, focus = false) {
    const visible = show && !this.view.state.readOnly;
    this.replaceRow.hidden = !visible;
    this.expand.setAttribute('aria-expanded', String(visible));
    this.expand.hidden = this.view.state.readOnly;
    if (focus) (visible ? this.replace : this.find).focus();
  }

  private commit(change: Partial<{ caseSensitive: boolean; regexp: boolean; wholeWord: boolean }>) {
    const query = new SearchQuery({
      search: this.find.value,
      replace: this.replace.value,
      caseSensitive: change.caseSensitive ?? this.query.caseSensitive,
      regexp: change.regexp ?? this.query.regexp,
      wholeWord: change.wholeWord ?? this.query.wholeWord,
      literal: this.query.literal,
    });
    if (!query.eq(this.query)) this.view.dispatch({ effects: setSearchQuery.of(query) });
  }

  private keydown(event: KeyboardEvent) {
    if (runScopeHandlers(this.view, event, 'search-panel')) {
      event.preventDefault();
    } else if (event.key === 'Enter' && event.target === this.find) {
      event.preventDefault();
      (event.shiftKey ? findPrevious : findNext)(this.view);
    } else if (event.key === 'Enter' && event.target === this.replace) {
      event.preventDefault();
      (event.metaKey || event.ctrlKey ? replaceAll : replaceNext)(this.view);
    }
  }

  private sync() {
    const { current, total, capped } = matchPosition(this.view.state, this.query);
    const phrase = (text: string, ...values: unknown[]) => this.view.state.phrase(text, ...values);
    const shown = capped ? `${total}+` : String(total);
    this.count.textContent = !this.query.search
      ? ''
      : !this.query.valid
        ? phrase('Invalid pattern')
        : total === 0
          ? phrase('No results')
          : current
            ? phrase('$1 of $2', current, shown)
            : phrase('$1 matches', shown);
    this.dom.classList.toggle(
      'cm-find-empty',
      !!this.query.search && (total === 0 || !this.query.valid),
    );
    for (const key of ['caseSensitive', 'regexp', 'wholeWord'] as const)
      this.toggles[key].setAttribute('aria-pressed', String(this.query[key]));
  }

  update(update: ViewUpdate) {
    for (const transaction of update.transactions)
      for (const effect of transaction.effects)
        if (effect.is(setSearchQuery) && !effect.value.eq(this.query)) {
          this.query = effect.value;
          this.find.value = this.query.search;
          this.replace.value = this.query.replace;
        }
    if (
      update.docChanged ||
      update.selectionSet ||
      update.transactions.some((t) => t.effects.length)
    )
      this.sync();
  }

  mount() {
    this.find.select();
  }
}

/** Panel styles; colors come from the host's --line/--bg/--accent variables. */
const styles = `
.cm-find{display:grid;gap:6px;padding:6px 8px;font:13px/1.4 system-ui,-apple-system,sans-serif}
.cm-find-row{display:flex;align-items:center;gap:4px;min-width:0}
.cm-replace-row{padding-left:28px}
.cm-replace-row[hidden],.cm-find button[hidden]{display:none}
.cm-find .cm-textfield{flex:1 1 160px;min-width:0;max-width:320px;margin:0;padding:4px 8px;border:1px solid var(--line,#d9ddd6);border-radius:6px;background:var(--bg,#fff);color:inherit;font:inherit}
.cm-find-empty .cm-find-row:first-child .cm-textfield{border-color:#c2410c}
.cm-find-count{min-width:64px;padding:0 4px;font-size:12px;color:var(--muted,#626964);white-space:nowrap}
.cm-find button{display:inline-grid;place-items:center;min-width:26px;height:26px;margin:0;padding:0 5px;border:0;border-radius:6px;background:transparent;color:inherit;font:inherit;cursor:pointer}
.cm-find button:hover{background:var(--hover,#e9eee7)}
.cm-find svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.cm-find-expand svg{transition:transform 120ms}
.cm-find-expand[aria-expanded=true] svg{transform:rotate(90deg)}
.cm-find .cm-find-toggle{font:12px ui-monospace,SFMono-Regular,Menlo,monospace}
.cm-find .cm-find-toggle[aria-pressed=true]{background:var(--accent,#326c52);color:var(--bg,#fff)}
.cm-find .cm-find-text-button{padding:0 10px;border:1px solid var(--line,#d9ddd6);font-size:12px}
`;
function injectStyles(view: EditorView) {
  const root = view.root;
  const target = root instanceof ShadowRoot ? root : document.head;
  if (target.querySelector('style[data-markedit-find]')) return;
  const style = document.createElement('style');
  style.dataset.markeditFind = '';
  style.textContent = styles;
  target.append(style);
}
