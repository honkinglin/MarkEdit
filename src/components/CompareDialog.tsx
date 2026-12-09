import { messages } from '../i18n';
import { Fragment, useEffect, useMemo, useRef } from 'react';
import { Undo2, X } from 'lucide-react';
import { diffLines, diffRows, revertChange } from '../lib/lineDiff';

export interface CompareAction {
  label: string;
  run: () => void;
  danger?: boolean;
}

/**
 * Shows how the open document differs from another text (an earlier version, or
 * another copy of it). Each change can be taken back individually; the result
 * is a normal edit of the open document.
 */
export function CompareDialog({
  open,
  title,
  otherLabel,
  other,
  current,
  busy,
  actions = [],
  onApply,
  onClose,
}: {
  open: boolean;
  title: string;
  /** Names the other text in the legend, e.g. "Version of Dec 8, 2:30 PM". */
  otherLabel: string;
  other: string;
  current: string;
  busy: boolean;
  actions?: CompareAction[];
  onApply: (content: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const diff = useMemo(() => (open ? diffLines(other, current) : null), [open, other, current]);
  const rows = useMemo(() => (diff ? diffRows(diff) : []), [diff]);

  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      className="command-dialog compare-dialog"
      aria-labelledby="compare-title"
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="dialog-heading">
        <h2 id="compare-title">{title}</h2>
        <button aria-label={messages.closeCompareDialog} onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      {diff && (
        <>
          <p className="compare-legend">
            <span className="is-removed">{messages.compareOnlyIn(otherLabel)}</span>
            <span className="is-added">{messages.compareOnlyInCurrent}</span>
            <span role="status">
              {diff.changes.length
                ? messages.compareSummary(diff.added, diff.removed)
                : messages.compareIdentical}
            </span>
          </p>
          {diff.changes.length > 0 && (
            <div className="compare-rows" role="list" aria-label={messages.compareChanges}>
              {rows.map((row, index) => {
                if (row.kind === 'skipped')
                  return (
                    <div className="compare-row is-skipped" role="listitem" key={index}>
                      {messages.compareUnchangedLines(row.count)}
                    </div>
                  );
                const firstOfChange =
                  row.kind !== 'same' &&
                  (index === 0 ||
                    !('change' in rows[index - 1]) ||
                    (rows[index - 1] as { change: number }).change !== row.change);
                return (
                  <Fragment key={index}>
                    {firstOfChange && (
                      <div className="compare-change-bar" role="listitem">
                        <button
                          className="compare-revert"
                          disabled={busy}
                          onClick={() => onApply(revertChange(diff, row.change))}
                        >
                          <Undo2 size={13} />
                          {messages.compareRevertChange}
                        </button>
                      </div>
                    )}
                    <div className={`compare-row is-${row.kind}`} role="listitem">
                      <span className="compare-line" aria-hidden="true">
                        {row.kind === 'added' ? row.after + 1 : row.before + 1}
                      </span>
                      <span className="compare-sign" aria-hidden="true">
                        {row.kind === 'removed' ? '−' : row.kind === 'added' ? '+' : ' '}
                      </span>
                      <code>
                        {row.kind !== 'same' && (
                          <span className="sr-only">
                            {row.kind === 'removed'
                              ? messages.compareRemovedLine
                              : messages.compareAddedLine}
                          </span>
                        )}
                        {row.text || '\u00a0'}
                      </code>
                    </div>
                  </Fragment>
                );
              })}
            </div>
          )}
        </>
      )}
      {actions.length > 0 && (
        <div className="dialog-actions">
          {actions.map((action) => (
            <button
              key={action.label}
              className={action.danger ? 'text-button is-danger' : 'export-button'}
              disabled={busy}
              onClick={action.run}
            >
              {action.label}
            </button>
          ))}
        </div>
      )}
    </dialog>
  );
}
