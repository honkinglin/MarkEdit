import { messages } from '../i18n';
import { useEffect, useRef } from 'react';
import type { Heading } from '../lib/headings';
export function Outline({
  headings,
  activeId,
  onJump,
}: {
  headings: Heading[];
  activeId: string | null;
  onJump: (heading: Heading) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  // Keep the current section visible in long outlines.
  useEffect(() => {
    if (!activeId) return;
    list.current
      ?.querySelector<HTMLElement>('[aria-current="location"]')
      ?.scrollIntoView?.({ block: 'nearest' });
  }, [activeId]);
  return (
    <nav className="outline" aria-label={messages.documentOutline}>
      <div className="panel-title">
        <span>{messages.documentOutline}</span>
        <span>{messages.headingCount(headings.length)}</span>
      </div>
      <div className="outline-list" ref={list}>
        {headings.map((heading) => (
          <button
            key={heading.id}
            title={heading.text}
            aria-current={heading.id === activeId ? 'location' : undefined}
            style={{ paddingLeft: 12 + (heading.depth - 1) * 12 }}
            onClick={() => onJump(heading)}
          >
            {heading.text}
          </button>
        ))}
        {!headings.length && (
          <p className="empty-hint">{messages.addMarkdownHeadingsToSeeTheOutline}</p>
        )}
      </div>
    </nav>
  );
}
