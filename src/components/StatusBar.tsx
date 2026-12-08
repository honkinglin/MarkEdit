import { messages } from '../i18n';
import { useEffect, useMemo, useRef } from 'react';
import { Link2, Target } from 'lucide-react';
import { MenuButton } from './MenuButton';
import { textStats, type TextCounts } from '../lib/writingStats';

/** Word, character, and reading-time counts, the selection's counts, and a word goal. */
export function StatusBar({
  content,
  selection,
  goal,
  onGoal,
  editing,
  onEditing,
  backlinks,
  onOpen,
}: {
  content: string;
  selection: TextCounts | null;
  goal: number | null;
  onGoal: (goal: number | null) => void;
  editing: boolean;
  onEditing: (editing: boolean) => void;
  /** Documents that link to this one. */
  backlinks: { id: string; name: string }[];
  onOpen: (id: string) => void;
}) {
  const counts = useMemo(() => textStats(content), [content]);
  const minutes = counts.minutes;
  const lines = useMemo(() => content.split('\n').length, [content]);
  const popover = useRef<HTMLFormElement>(null);
  const reached = goal !== null && counts.words >= goal;

  const setEditing = onEditing;
  useEffect(() => {
    if (!editing) return;
    const close = (event: PointerEvent) => {
      if (!popover.current?.contains(event.target as Node)) setEditing(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [editing]);

  return (
    <footer className="statusbar">
      <span className="writing-stats">
        {selection ? (
          <span className="selection-stats">
            {messages.selectionCount(selection.words, selection.characters)}
          </span>
        ) : (
          <>
            {messages.wordCount(counts.words)}
            <span className="stat-extra">
              <span className="meta-separator">·</span>
              {messages.characterCount(counts.characters)}
              <span className="meta-separator">·</span>
              {messages.lineCount(lines)}
            </span>
            {minutes > 0 && (
              <>
                <span className="meta-separator">·</span>
                {messages.readingTime(minutes)}
              </>
            )}
          </>
        )}
        <span className="goal-anchor">
          <button
            className={`goal-button${reached ? ' is-reached' : ''}`}
            aria-label={goal ? messages.wordGoalProgress(counts.words, goal) : messages.setWordGoal}
            title={goal ? messages.wordGoalProgress(counts.words, goal) : messages.setWordGoal}
            aria-expanded={editing}
            onClick={() => setEditing(!editing)}
          >
            <Target size={12} />
            {goal !== null && (
              <>
                <span className="goal-meter" aria-hidden="true">
                  <span style={{ width: `${Math.min(100, (counts.words / goal) * 100)}%` }} />
                </span>
                {Math.min(100, Math.floor((counts.words / goal) * 100))}%
              </>
            )}
          </button>
          {editing && (
            <form
              ref={popover}
              className="goal-popover"
              onSubmit={(event) => {
                event.preventDefault();
                const value = Math.round(Number(new FormData(event.currentTarget).get('goal')));
                onGoal(Number.isFinite(value) && value > 0 ? value : null);
                setEditing(false);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.stopPropagation();
                  setEditing(false);
                }
              }}
            >
              <label htmlFor="word-goal">{messages.wordGoalForDocument}</label>
              <input
                id="word-goal"
                type="number"
                min={1}
                inputMode="numeric"
                autoFocus
                onFocus={(event) => event.currentTarget.select()}
                placeholder="1000"
                name="goal"
                defaultValue={goal ?? ''}
              />
              <div className="goal-actions">
                {goal !== null && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      onGoal(null);
                      setEditing(false);
                    }}
                  >
                    {messages.clearGoal}
                  </button>
                )}
                <button type="submit" className="export-button">
                  {messages.setGoal}
                </button>
              </div>
            </form>
          )}
        </span>
      </span>
      <span className="statusbar-end">
        {backlinks.length > 0 && (
          <MenuButton
            label={messages.backlinks(backlinks.length)}
            icon={
              <>
                <Link2 size={12} aria-hidden="true" />
                {messages.backlinks(backlinks.length)}
              </>
            }
            className="goal-button backlinks-button"
            floating
            items={backlinks.map((doc) => ({
              label: doc.name || messages.untitledMd,
              run: () => onOpen(doc.id),
            }))}
          />
        )}
        <span className="keyboard-hint">{messages.ctrlKCommands}</span>
      </span>
    </footer>
  );
}
