import { messages } from '../i18n';
import { Fragment, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { FileText, X } from 'lucide-react';
import { buildPattern, countMatches, matchingLines } from '../lib/findReplace';
import type { FindOptions } from '../lib/findReplace';

interface Searchable {
  id: string;
  name: string;
  content: string;
  deletedAt: number | null;
}

/** Lines listed per document; the rest are counted. */
const LINES_PER_DOCUMENT = 5;

/** Finds text in every document and replaces it, keeping a version of each changed one. */
export function FindReplaceDialog({
  open,
  documents,
  onOpenLine,
  onReplace,
  onClose,
}: {
  open: boolean;
  documents: Searchable[];
  onOpenLine: (id: string, line: number) => void;
  onReplace: (
    ids: string[],
    pattern: RegExp,
    replacement: string,
    regexp: boolean,
  ) => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const [options, setOptions] = useState<FindOptions>({
    query: '',
    caseSensitive: false,
    wholeWord: false,
    regexp: false,
  });
  const [replacement, setReplacement] = useState('');
  const [working, setWorking] = useState(false);
  const deferred = useDeferredValue(options);

  useEffect(() => {
    if (!open) {
      dialog.current?.close();
      return;
    }
    dialog.current?.showModal();
    input.current?.select();
  }, [open]);

  const pattern = useMemo(() => buildPattern(deferred), [deferred]);
  const results = useMemo(() => {
    if (!open || !(pattern instanceof RegExp)) return [];
    return documents
      .filter((doc) => doc.deletedAt === null)
      .map((doc) => ({ doc, count: countMatches(doc.content, pattern) }))
      .filter((result) => result.count > 0)
      .map((result) => ({
        ...result,
        lines: matchingLines(result.doc.content, pattern),
      }));
  }, [open, documents, pattern]);
  const total = results.reduce((sum, result) => sum + result.count, 0);
  const option = (key: 'caseSensitive' | 'wholeWord' | 'regexp', label: string, text: string) => (
    <button
      type="button"
      className="find-toggle"
      aria-label={label}
      title={label}
      aria-pressed={options[key]}
      onClick={() => setOptions((current) => ({ ...current, [key]: !current[key] }))}
    >
      {text}
    </button>
  );

  async function replaceAll() {
    if (!(pattern instanceof RegExp) || !total || working) return;
    setWorking(true);
    try {
      await onReplace(
        results.map((result) => result.doc.id),
        pattern,
        replacement,
        deferred.regexp,
      );
    } finally {
      setWorking(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="command-dialog find-dialog"
      aria-labelledby={titleId}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="dialog-heading">
        <h2 id={titleId}>{messages.findInAllDocuments}</h2>
        <button aria-label={messages.close} onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <form
        className="find-form"
        onSubmit={(event) => {
          event.preventDefault();
          void replaceAll();
        }}
      >
        <div className="find-field">
          <input
            ref={input}
            value={options.query}
            aria-label={messages.find}
            placeholder={messages.find}
            spellCheck={false}
            aria-invalid={pattern === 'invalid'}
            onChange={(event) =>
              setOptions((current) => ({ ...current, query: event.target.value }))
            }
          />
          <div className="find-toggles" role="group" aria-label={messages.searchOptions}>
            {option('caseSensitive', messages.matchCase, 'Aa')}
            {option('wholeWord', messages.wholeWord, 'W')}
            {option('regexp', messages.regularExpression, '.*')}
          </div>
        </div>
        <input
          className="find-replacement"
          value={replacement}
          aria-label={messages.replaceWith}
          placeholder={messages.replaceWith}
          spellCheck={false}
          onChange={(event) => setReplacement(event.target.value)}
        />
        <p className="find-summary" role="status">
          {!options.query
            ? messages.findHint
            : pattern === 'invalid'
              ? messages.invalidRegularExpression
              : total === 0
                ? messages.noMatches
                : messages.matchesInDocuments(total, results.length)}
        </p>
        {results.length > 0 && (
          <ul className="find-results" aria-label={messages.searchResults}>
            {results.map(({ doc, count, lines }) => (
              <li key={doc.id}>
                <div className="find-document">
                  <FileText size={14} aria-hidden="true" />
                  <span>{doc.name}</span>
                  <span className="find-count">{count}</span>
                </div>
                <ul>
                  {lines.slice(0, LINES_PER_DOCUMENT).map((line) => (
                    <li key={line.line}>
                      <button
                        type="button"
                        className="find-line"
                        onClick={() => onOpenLine(doc.id, line.line)}
                      >
                        <span className="find-line-number" aria-hidden="true">
                          {line.line}
                        </span>
                        <span className="sr-only">{messages.lineLabel(line.line)}</span>
                        <span className="find-line-text">{highlight(line.text, line.ranges)}</span>
                      </button>
                    </li>
                  ))}
                  {lines.length > LINES_PER_DOCUMENT && (
                    <li className="find-more">
                      {messages.moreLines(lines.length - LINES_PER_DOCUMENT)}
                    </li>
                  )}
                </ul>
              </li>
            ))}
          </ul>
        )}
        <p className="find-note">{messages.replaceKeepsVersions}</p>
        <div className="storage-actions">
          <button type="button" className="text-button" onClick={onClose}>
            {messages.close}
          </button>
          <button type="submit" className="export-button" disabled={!total || working}>
            {total ? messages.replaceAllCount(total) : messages.replaceAll}
          </button>
        </div>
      </form>
    </dialog>
  );
}

/** Long lines are trimmed around the first match so it stays visible. */
function highlight(text: string, ranges: [number, number][]) {
  const lead = Math.max(0, ranges[0][0] - 40);
  const parts: ReactNode[] = [];
  let from = lead;
  if (lead > 0) parts.push('…');
  for (const [start, end] of ranges) {
    if (end <= from) continue;
    parts.push(text.slice(from, Math.max(from, start)));
    parts.push(<mark key={start}>{text.slice(Math.max(from, start), end)}</mark>);
    from = end;
  }
  parts.push(text.slice(from, from + 200));
  return parts.map((part, index) => <Fragment key={index}>{part}</Fragment>);
}
