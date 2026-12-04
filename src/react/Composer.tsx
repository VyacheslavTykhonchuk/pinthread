import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { SendIcon } from './Icons';

interface Props {
  readonly placeholder: string;
  /** Accessible name of the send button (and its tooltip). */
  readonly submitLabel: string;
  readonly initialValue?: string;
  readonly autoFocus?: boolean;
  /** Called immediately; the text is cleared right away and restored if the promise rejects (optimistic). */
  readonly onSubmit: (body: string) => Promise<void>;
  readonly onCancel?: () => void;
}

const isMac = (): boolean =>
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const MAX_HEIGHT = 120;

/**
 * An auto-growing input with the send button inside it. Enter or Cmd/Ctrl+Enter sends, Shift+Enter adds a line, Escape
 * cancels. The text is cleared at once (the thread updates optimistically) and comes back with an error if saving fails.
 */
export function Composer({
  placeholder,
  submitLabel,
  initialValue = '',
  autoFocus,
  onSubmit,
  onCancel,
}: Props) {
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);

  // Grow with the text (one line to start with), up to a cap.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
  }, [value]);

  const send = () => {
    const body = value.trim();
    if (!body) return;
    setValue('');
    setError(null);
    onSubmit(body).catch((e: unknown) => {
      setValue((current) => (current ? current : body));
      setError(e instanceof Error ? e.message : 'Could not save. Try again.');
    });
  };

  return (
    <div className="pt-composer-wrap">
      {error && (
        <div className="pt-error" role="alert">
          {error}
        </div>
      )}
      <div className="pt-composer">
        <textarea
          ref={ref}
          className="pt-textarea"
          rows={1}
          value={value}
          placeholder={placeholder}
          aria-label={placeholder}
          maxLength={4000}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (!e.shiftKey || e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              send();
            } else if (e.key === 'Escape' && onCancel) {
              e.preventDefault();
              e.stopPropagation();
              onCancel();
            }
          }}
        />
        <button
          type="button"
          className="pt-send"
          aria-label={submitLabel}
          title={`${submitLabel} (${isMac() ? '⌘' : 'Ctrl'}+Enter)`}
          disabled={!value.trim()}
          onClick={send}
        >
          <SendIcon />
        </button>
      </div>
    </div>
  );
}
