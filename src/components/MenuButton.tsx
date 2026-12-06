import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export type MenuEntry =
  | {
      label: string;
      run: () => void;
      icon?: LucideIcon;
      /** Accessible name when the visible label is not descriptive enough. */
      ariaLabel?: string;
      disabled?: boolean;
      /** Renders a checkable item when defined. */
      checked?: boolean;
      danger?: boolean;
    }
  | 'separator';

export function MenuButton({
  label,
  icon,
  items,
  className = 'icon-button',
  disabled = false,
}: {
  /** Accessible name of the trigger and the menu. */
  label: string;
  /** Visible trigger content. */
  icon: ReactNode;
  items: MenuEntry[];
  className?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  const enabledItems = () =>
    Array.from(
      root.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)') ?? [],
    );

  useEffect(() => {
    if (!open) return;
    enabledItems()[0]?.focus();
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  function close(restoreFocus = true) {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus();
  }

  return (
    <div
      className="menu-root"
      ref={root}
      onKeyDown={(event) => {
        if (!open) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          close();
          return;
        }
        if (event.key === 'Tab') {
          setOpen(false);
          return;
        }
        const offsets: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
        const list = enabledItems();
        if (event.key in offsets) {
          event.preventDefault();
          const index = list.indexOf(document.activeElement as HTMLButtonElement);
          list[(index + offsets[event.key] + list.length) % list.length]?.focus();
        } else if (event.key === 'Home' || event.key === 'End') {
          event.preventDefault();
          list[event.key === 'Home' ? 0 : list.length - 1]?.focus();
        }
      }}
    >
      <button
        ref={trigger}
        className={className}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
      >
        {icon}
      </button>
      {open && (
        <div className="menu-popover" role="menu" id={menuId} aria-label={label}>
          {items.map((item, index) =>
            item === 'separator' ? (
              <div className="menu-separator" role="separator" key={`separator-${index}`} />
            ) : (
              <button
                key={item.label}
                role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
                aria-checked={item.checked}
                aria-label={item.ariaLabel}
                className={item.danger ? 'menu-item danger' : 'menu-item'}
                disabled={item.disabled}
                tabIndex={-1}
                onClick={() => {
                  close(false);
                  item.run();
                }}
              >
                {item.icon ? <item.icon size={15} /> : <span className="menu-icon-spacer" />}
                <span>{item.label}</span>
                {item.checked && <Check className="menu-check" size={14} />}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
