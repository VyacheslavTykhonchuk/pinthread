import { useEffect, useRef, useState } from 'react';

interface Props {
  readonly placeholder: string;
  readonly submitLabel: string;
  readonly initialValue?: string;
  readonly autoFocus?: boolean;
  readonly onSubmit: (body: string) => Promise<void>;
  readonly onCancel?: () => void;
}

/** A textarea + send button. Enter sends, Shift+Enter adds a line, Escape cancels. Keeps the text when the send fails. */
export function Composer({
  placeholder,
  submitLabel,
  initialValue = '',
  autoFocus,
  onSubmit,
  onCancel,
}: Props) {
  const [value, setValue] = useState(initialValue);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);

  const send = async () => {
    const body = value.trim();
    if (!body || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(body);
      setValue('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save. Try again.');
    } finally {
      setBusy(false);
    }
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
          rows={1}
          value={value}
          placeholder={placeholder}
          aria-label={placeholder}
          maxLength={4000}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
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
          disabled={busy || !value.trim()}
          onClick={() => void send()}
        >
          {submitLabel}
        </button>
      </div>
    </>
  );
}
