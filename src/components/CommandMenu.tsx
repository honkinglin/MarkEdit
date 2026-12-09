import { messages } from '../i18n';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { FileText, Search, X } from 'lucide-react';
import { searchDocuments } from '../lib/search';
import type { SearchableDocument } from '../lib/search';

export interface Command {
  label: string;
  shortcut?: string;
  run: () => void;
  disabled?: boolean;
}

interface Option {
  key: string;
  label: string;
  detail?: string;
  shortcut?: string;
  current?: boolean;
  disabled?: boolean;
  document?: boolean;
  run: () => void;
}

const RECENT_LIMIT = 5;

/**
 * One search box for actions and the document library. Commands come first so a
 * typed command name followed by Enter still runs that command.
 */
export function CommandMenu({
  open,
  onClose,
  commands,
  documents,
  activeId,
  onOpenDocument,
}: {
  open: boolean;
  onClose: () => void;
  commands: Command[];
  documents: SearchableDocument[];
  activeId: string | null;
  onOpenDocument: (id: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const prefix = useId();

  useEffect(() => {
    if (open) {
      dialog.current?.showModal();
      search.current?.focus();
    } else {
      dialog.current?.close();
      // Cleared on close, not on open: clearing after the box appears could
      // erase what was typed straight away.
      setQuery('');
      setCursor(0);
    }
  }, [open]);

  const { commandOptions, documentOptions } = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    const commandOptions: Option[] = commands
      .filter((command) => command.label.toLocaleLowerCase().includes(needle))
      .map((command) => ({
        key: `command:${command.label}`,
        label: command.label,
        shortcut: command.shortcut,
        disabled: command.disabled,
        run: command.run,
      }));
    const documentOptions: Option[] = searchDocuments(
      documents,
      query,
      needle ? 8 : RECENT_LIMIT,
    ).map(({ document, snippet }) => ({
      key: `document:${document.id}`,
      label: document.name || messages.untitledMd,
      detail: snippet,
      current: document.id === activeId,
      document: true,
      run: () => onOpenDocument(document.id),
    }));
    return { commandOptions, documentOptions };
  }, [commands, documents, activeId, onOpenDocument, query]);
  const options = useMemo(
    () => [...commandOptions, ...documentOptions],
    [commandOptions, documentOptions],
  );
  const enabled = options.flatMap((option, index) => (option.disabled ? [] : [index]));
  // Keep the highlight on an enabled option as the results change.
  const active = enabled.includes(cursor) ? cursor : (enabled[0] ?? -1);
  const optionId = (index: number) => `${prefix}-option-${index}`;

  useEffect(() => {
    if (active < 0) return;
    list.current
      ?.querySelector(`[id="${CSS.escape(optionId(active))}"]`)
      ?.scrollIntoView({ block: 'nearest' });
    // optionId depends only on the stable prefix.
  }, [active]);

  const choose = (option: Option | undefined) => {
    if (!option || option.disabled) return;
    onClose();
    option.run();
  };
  const move = (step: number | 'first' | 'last') => {
    if (enabled.length === 0) return;
    if (step === 'first') return setCursor(enabled[0]);
    if (step === 'last') return setCursor(enabled[enabled.length - 1]);
    const position = Math.max(0, enabled.indexOf(active));
    setCursor(enabled[(position + step + enabled.length) % enabled.length]);
  };

  const renderOption = (option: Option, index: number) => (
    <div
      key={option.key}
      id={optionId(index)}
      role="option"
      aria-selected={index === active}
      aria-disabled={option.disabled || undefined}
      className={`command-option${option.document ? ' is-document' : ''}`}
      // Keep focus in the search box while clicking.
      onMouseDown={(event) => event.preventDefault()}
      onMouseMove={() => {
        if (!option.disabled && index !== active) setCursor(index);
      }}
      onClick={() => choose(option)}
    >
      {option.document && <FileText size={15} aria-hidden="true" />}
      <span className="command-option-text">
        <span className="command-option-label">{option.label}</span>
        {option.detail && <span className="command-option-detail">{option.detail}</span>}
      </span>
      {option.current && <span className="command-option-badge">{messages.currentDocument}</span>}
      {option.shortcut && <kbd>{option.shortcut}</kbd>}
    </div>
  );

  return (
    <dialog
      ref={dialog}
      className="command-dialog"
      aria-labelledby="command-title"
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="dialog-heading">
        <h2 id="command-title">{messages.commandsAndShortcuts}</h2>
        <button aria-label={messages.closeCommandMenu} onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <label className="command-search">
        <Search size={17} />
        <input
          ref={search}
          autoFocus
          role="combobox"
          aria-label={messages.searchCommands}
          aria-expanded="true"
          aria-controls={`${prefix}-list`}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? optionId(active) : undefined}
          placeholder={messages.whatWouldYouLikeToDo}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setCursor(0);
          }}
          onKeyDown={(event) => {
            const keys: Record<string, () => void> = {
              ArrowDown: () => move(1),
              ArrowUp: () => move(-1),
              Home: () => move('first'),
              End: () => move('last'),
              Enter: () => choose(options[active]),
            };
            // Home/End move the caret unless the query is empty.
            if ((event.key === 'Home' || event.key === 'End') && query) return;
            const action = keys[event.key];
            if (!action || event.nativeEvent.isComposing) return;
            event.preventDefault();
            action();
          }}
        />
      </label>
      <div
        ref={list}
        id={`${prefix}-list`}
        role="listbox"
        aria-label={messages.searchResults}
        className="command-list"
      >
        {commandOptions.length > 0 && (
          <div role="group" aria-labelledby={`${prefix}-commands`}>
            <div id={`${prefix}-commands`} className="command-group-label" role="presentation">
              {messages.commands}
            </div>
            {commandOptions.map(renderOption)}
          </div>
        )}
        {documentOptions.length > 0 && (
          <div role="group" aria-labelledby={`${prefix}-documents`}>
            <div id={`${prefix}-documents`} className="command-group-label" role="presentation">
              {query.trim() ? messages.documents : messages.recentDocuments}
            </div>
            {documentOptions.map((option, index) =>
              renderOption(option, commandOptions.length + index),
            )}
          </div>
        )}
        {options.length === 0 && <p className="empty-hint">{messages.noMatchingCommands}</p>}
      </div>
      <p className="shortcut-help">
        {messages.editorShortcuts} <br />
        {messages.workspaceShortcuts}
      </p>
    </dialog>
  );
}
