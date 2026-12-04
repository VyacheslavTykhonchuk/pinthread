import { useEffect, useRef, useState } from 'react';

interface Props {
  readonly placeholder: string;
  readonly submitLabel: string;
  readonly initialValue?: string;
  readonly autoFocus?: boolean;
  /** Called immediately; the text is cleared right away and restored if the promise rejects (optimistic). */
  readonly onSubmit: (body: string) => Promise<void>;
  readonly onCancel?: () => void;
}

const isMac = (): boolean =>
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/**
 * A textarea + send button. Enter or Cmd/Ctrl+Enter sends, Shift+Enter adds a line, Escape cancels. The text is cleared
 * at once (the thread updates optimistically) and comes back with an error if saving fails.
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
    <>
      {error && (
        <div className="pt-error" role="alert">
          {error}
        </div>
      )}
      <div className="pt-composer">
        <textarea
          ref={ref}
          className="pt-textarea"
          rows={2}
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
          className="pt-btn"
          data-variant="primary"
          disabled={!value.trim()}
          onClick={send}
          title={`${isMac() ? '⌘' : 'Ctrl'}+Enter`}
        >
          {submitLabel}
        </button>
      </div>
    </>
  );
}
