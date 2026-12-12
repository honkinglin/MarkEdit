import { messages } from '../i18n';
import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { DEFAULT_TEXT_SETTINGS } from '../lib/textSettings';
import type { TextSettings } from '../lib/textSettings';

/** Editor font, text size, and line width; changes apply as you choose them. */
export function TextSettingsDialog({
  open,
  settings,
  onChange,
  onClose,
}: {
  open: boolean;
  settings: TextSettings;
  onChange: (settings: TextSettings) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);

  const groups: {
    key: keyof TextSettings;
    label: string;
    options: { value: string; label: string; sample?: string }[];
  }[] = [
    {
      key: 'font',
      label: messages.textSettingsFont,
      options: [
        { value: 'mono', label: messages.textFontMono, sample: 'mono' },
        { value: 'sans', label: messages.textFontSans, sample: 'sans' },
        { value: 'serif', label: messages.textFontSerif, sample: 'serif' },
      ],
    },
    {
      key: 'size',
      label: messages.textSettingsSize,
      options: [
        { value: 'small', label: messages.textSizeSmall },
        { value: 'default', label: messages.textSizeDefault },
        { value: 'large', label: messages.textSizeLarge },
        { value: 'larger', label: messages.textSizeLarger },
      ],
    },
    {
      key: 'width',
      label: messages.textSettingsWidth,
      options: [
        { value: 'narrow', label: messages.textWidthNarrow },
        { value: 'medium', label: messages.textWidthMedium },
        { value: 'wide', label: messages.textWidthWide },
      ],
    },
  ];

  return (
    <dialog
      ref={dialog}
      className="command-dialog text-settings-dialog"
      aria-labelledby={`${id}-title`}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="dialog-heading">
        <h2 id={`${id}-title`}>{messages.textSettings}</h2>
        <button aria-label={messages.closeTextSettings} onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      {groups.map((group) => (
        <fieldset className="text-setting" key={group.key}>
          <legend>{group.label}</legend>
          <div className="segmented">
            {group.options.map((option) => (
              <label
                key={option.value}
                className={option.sample ? `font-${option.sample}` : undefined}
              >
                <input
                  type="radio"
                  name={`${id}-${group.key}`}
                  value={option.value}
                  checked={settings[group.key] === option.value}
                  onChange={() => onChange({ ...settings, [group.key]: option.value })}
                />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <p className="text-setting-note">{messages.textSettingsNote}</p>
      <div className="dialog-actions">
        <button
          className="text-button"
          disabled={
            settings.font === DEFAULT_TEXT_SETTINGS.font &&
            settings.size === DEFAULT_TEXT_SETTINGS.size &&
            settings.width === DEFAULT_TEXT_SETTINGS.width
          }
          onClick={() => onChange(DEFAULT_TEXT_SETTINGS)}
        >
          {messages.textSettingsReset}
        </button>
      </div>
    </dialog>
  );
}
