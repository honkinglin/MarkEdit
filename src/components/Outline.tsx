import { messages } from '../i18n';
import { useEffect, useId, useRef, useState } from 'react';
import type { DragEvent as ReactDragEvent } from 'react';
import { ChevronDown, ChevronUp, Pencil } from 'lucide-react';
import type { Heading } from '../lib/headings';
import { siblingTarget } from '../lib/sections';

export function Outline({
  headings,
  activeId,
  onJump,
  onMove,
  onRename,
  renamed,
}: {
  headings: Heading[];
  activeId: string | null;
  onJump: (heading: Heading) => void;
  /** Moves section `from` before heading `to` (or to the end); resolves to the moved heading's new index. */
  onMove?: (from: number, to: number) => Promise<number | null>;
  onRename?: (index: number) => void;
  /** The heading just renamed from here; focus returns to it. */
  renamed?: { index: number; text: string } | null;
}) {
  const list = useRef<HTMLDivElement>(null);
  const hintId = useId();
  const [dragging, setDragging] = useState<number | null>(null);
  const [drop, setDrop] = useState<number | null>(null);
  // The drop itself reads this: on a busy page it can arrive before the state above renders.
  const dragged = useRef<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  // After a move, focus follows the section once the outline catches up.
  const refocus = useRef<{ index: number; text: string } | null>(null);
  // Keep the current section visible in long outlines.
  useEffect(() => {
    if (!activeId) return;
    list.current
      ?.querySelector<HTMLElement>('[aria-current="location"]')
      ?.scrollIntoView?.({ block: 'nearest' });
  }, [activeId]);
  useEffect(() => {
    if (renamed) refocus.current = renamed;
  }, [renamed]);
  useEffect(() => {
    const pending = refocus.current;
    if (!pending || headings[pending.index]?.text !== pending.text) return;
    refocus.current = null;
    list.current
      ?.querySelectorAll<HTMLElement>('.outline-jump')
      [pending.index]?.focus({ preventScroll: false });
  }, [headings, renamed]);

  function drag(index: number | null) {
    dragged.current = index;
    setDragging(index);
    if (index === null) setDrop(null);
  }
  /** Where a section dropped at the pointer goes: before `index`, or after it. */
  function dropIndex(event: ReactDragEvent<HTMLElement>, index: number) {
    const box = event.currentTarget.getBoundingClientRect();
    return event.clientY < box.top + box.height / 2 ? index : index + 1;
  }

  async function move(from: number, to: number | null, direction?: 'up' | 'down') {
    if (!onMove || to === null) return;
    const heading = headings[from];
    const index = await onMove(from, to).catch(() => null);
    if (index === null) return;
    refocus.current = { index, text: heading.text };
    setAnnouncement(
      direction === 'up'
        ? messages.sectionMovedUp(heading.text)
        : direction === 'down'
          ? messages.sectionMovedDown(heading.text)
          : messages.sectionMoved(heading.text),
    );
  }

  return (
    <nav className="outline" aria-label={messages.documentOutline}>
      <div className="panel-title">
        <span>{messages.documentOutline}</span>
        <span>{messages.headingCount(headings.length)}</span>
      </div>
      {onMove && headings.length > 1 && (
        <p id={hintId} className="sr-only">
          {messages.moveSectionHint} {onRename && messages.renameHeadingHint}
        </p>
      )}
      <div
        className="outline-list"
        ref={list}
        onDragOver={(event) => {
          if (dragged.current === null || event.target !== event.currentTarget) return;
          // Below the last heading: to the end.
          event.preventDefault();
          setDrop(headings.length);
        }}
        onDrop={(event) => {
          const from = dragged.current;
          if (event.target !== event.currentTarget || from === null) return;
          event.preventDefault();
          void move(from, headings.length);
          drag(null);
        }}
      >
        {headings.map((heading, index) => {
          const up = siblingTarget(headings, index, -1);
          const down = siblingTarget(headings, index, 1);
          return (
            <div
              key={heading.id}
              className={
                'outline-item' +
                (drop === index ? ' drop-before' : '') +
                (drop === headings.length && index === headings.length - 1 ? ' drop-after' : '') +
                (dragging === index ? ' dragging' : '')
              }
              style={{ paddingLeft: (heading.depth - 1) * 12 }}
              onDragOver={(event) => {
                if (dragged.current === null) return;
                event.preventDefault();
                setDrop(dropIndex(event, index));
              }}
              onDrop={(event) => {
                const from = dragged.current;
                if (from === null) return;
                event.preventDefault();
                event.stopPropagation();
                void move(from, dropIndex(event, index));
                drag(null);
              }}
            >
              <button
                className="outline-jump"
                title={heading.text}
                aria-current={heading.id === activeId ? 'location' : undefined}
                aria-describedby={onMove && headings.length > 1 ? hintId : undefined}
                draggable={!!onMove}
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', heading.text);
                  drag(index);
                }}
                onDragEnd={() => drag(null)}
                onClick={() => onJump(heading)}
                onKeyDown={(event) => {
                  if (event.key === 'F2' && onRename) {
                    event.preventDefault();
                    onRename(index);
                    return;
                  }
                  if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown'))
                    return;
                  event.preventDefault();
                  if (event.key === 'ArrowUp') void move(index, up, 'up');
                  else void move(index, down, 'down');
                }}
              >
                {heading.text}
              </button>
              {onMove && (
                <span className="outline-move">
                  {onRename && (
                    <button
                      tabIndex={-1}
                      aria-label={messages.renameHeadingNamed(heading.text)}
                      onClick={() => onRename(index)}
                    >
                      <Pencil size={12} />
                    </button>
                  )}
                  <button
                    tabIndex={-1}
                    aria-label={messages.moveSectionUp(heading.text)}
                    disabled={up === null}
                    onClick={() => void move(index, up, 'up')}
                  >
                    <ChevronUp size={14} />
                  </button>
                  <button
                    tabIndex={-1}
                    aria-label={messages.moveSectionDown(heading.text)}
                    disabled={down === null}
                    onClick={() => void move(index, down, 'down')}
                  >
                    <ChevronDown size={14} />
                  </button>
                </span>
              )}
            </div>
          );
        })}
        {!headings.length && (
          <p className="empty-hint">{messages.addMarkdownHeadingsToSeeTheOutline}</p>
        )}
      </div>
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
    </nav>
  );
}
