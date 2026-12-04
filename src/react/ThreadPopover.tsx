import { useState } from 'react';
import { copyText } from '../core/clipboard';
import { threadsToJson, threadToMarkdown } from '../core/export';
import { relativeTime } from '../core/time';
import { STATUS_LABEL } from '../core/status';
import type { PinArtifact, PinComment, PinThread, PinUser } from '../core/types';
import { Avatar } from './Avatar';
import { Composer } from './Composer';
import { useFit } from './useFit';

interface Props {
  readonly thread: PinThread;
  readonly user: PinUser | null;
  readonly now: number;
  readonly style: React.CSSProperties;
  readonly aiLoop: boolean;
  /** Position among the page's navigable threads, for the prev / next arrows. */
  readonly position?: { readonly index: number; readonly total: number };
  readonly onPrev?: () => void;
  readonly onNext?: () => void;
  readonly footer?: React.ReactNode;
  readonly onClose: () => void;
  readonly onReply: (body: string) => Promise<void>;
  readonly onSetStatus: (status: 'open' | 'resolved') => Promise<void>;
  readonly onEdit: (comment: PinComment, body: string) => Promise<void>;
  readonly onDelete: (comment: PinComment) => Promise<void>;
}

const artifactLabel = (a: PinArtifact): string => a.label ?? a.kind.replace('_', ' ');

function ContextBlock({ thread, aiLoop }: { thread: PinThread; aiLoop: boolean }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const c = thread.context;
  if (!c) return null;
  const copy = async (what: 'markdown' | 'json') => {
    const ok = await copyText(
      what === 'markdown' ? threadToMarkdown(thread) : threadsToJson([thread]),
    );
    setCopied(ok ? what : 'failed');
    setTimeout(() => setCopied(null), 1800);
  };
  return (
    <div className="pt-context">
      <button
        type="button"
        className="pt-context-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="pt-braces">{'{ }'}</span>
        <span>{aiLoop ? 'Context for AI' : 'Context'}</span>
        <span>{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && (
        <div>
          <div className="pt-context-body" data-testid="pt-context-body">
            <div>
              <b>page </b>
              {c.pageUrl}
              {c.route ? `  (${c.route})` : ''}
            </div>
            <div>
              <b>element </b>
              {c.selector} &lt;{c.tag}&gt;{c.textSnippet ? ` "${c.textSnippet}"` : ''}
            </div>
            {c.component && (
              <div>
                <b>component </b>
                {c.component}
                {c.sourceFile
                  ? `  ${c.sourceFile}${c.sourceLine !== undefined ? `:${c.sourceLine}` : ''}`
                  : ''}
              </div>
            )}
            <div>
              <b>box </b>
              {c.boundingBox.width}x{c.boundingBox.height} at ({c.boundingBox.x},{c.boundingBox.y}){' '}
              <b>viewport </b>
              {c.viewport.width}x{c.viewport.height}
            </div>
            {c.app && (
              <div>
                <b>app </b>
                {[c.app.name, c.app.env, c.app.version && `v${c.app.version}`, c.app.commit]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            )}
          </div>
          {aiLoop && (
            <div className="pt-context-actions">
              <button type="button" onClick={() => void copy('markdown')}>
                {copied === 'markdown' ? 'Copied' : 'Copy for AI (Markdown)'}
              </button>
              <button type="button" onClick={() => void copy('json')}>
                {copied === 'json' ? 'Copied' : 'Copy JSON'}
              </button>
              {copied === 'failed' && (
                <span className="pt-error">Copy was blocked by the browser.</span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ThreadPopover({
  thread,
  user,
  now,
  style,
  aiLoop,
  position,
  onPrev,
  onNext,
  footer,
  onClose,
  onReply,
  onSetStatus,
  onEdit,
  onDelete,
}: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const resolved = thread.status === 'resolved';
  const fit = useFit<HTMLDivElement>([thread.comments.length, thread.status, editing, error]);

  const run = async (action: () => Promise<void>) => {
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    }
  };

  return (
    <div
      className="pt-pop"
      role="dialog"
      aria-label={`Thread ${thread.number}`}
      ref={fit.ref}
      style={{ ...style, ...(fit.shift ? { transform: `translateY(-${fit.shift}px)` } : {}) }}
      onKeyDown={(e) => {
        if (e.altKey && e.key === 'ArrowLeft' && onPrev) {
          e.preventDefault();
          onPrev();
        } else if (e.altKey && e.key === 'ArrowRight' && onNext) {
          e.preventDefault();
          onNext();
        }
      }}
      data-testid="pt-popover"
    >
      <div className="pt-pop-head">
        <span className="pt-pop-title">
          {(onPrev || onNext) && (
            <span className="pt-nav" role="group" aria-label="Move between threads">
              <button
                type="button"
                className="pt-icon-btn"
                aria-label="Previous thread"
                disabled={!onPrev}
                onClick={onPrev}
              >
                &#8249;
              </button>
              <button
                type="button"
                className="pt-icon-btn"
                aria-label="Next thread"
                disabled={!onNext}
                onClick={onNext}
              >
                &#8250;
              </button>
            </span>
          )}
          Thread {thread.number}
          {position && position.total > 1 && (
            <span className="pt-pos">
              {position.index + 1} of {position.total}
            </span>
          )}
          <span className="pt-chip" data-status={thread.status}>
            {STATUS_LABEL[thread.status]}
          </span>
        </span>
        {thread.externalLinks && thread.externalLinks.some((l) => /^https?:\/\//.test(l.url)) && (
          <span className="pt-links" data-testid="pt-links">
            {thread.externalLinks
              .filter((l) => /^https?:\/\//.test(l.url))
              .map((l) => (
                <a
                  key={l.url}
                  className="pt-extlink"
                  href={l.url}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  {l.label}
                </a>
              ))}
          </span>
        )}
        <div className="pt-pop-actions">
          {user && (
            <button
              type="button"
              className="pt-btn"
              data-variant={resolved ? undefined : 'ok'}
              onClick={() => void run(() => onSetStatus(resolved ? 'open' : 'resolved'))}
            >
              {resolved ? 'Reopen' : 'Resolve'}
            </button>
          )}
          <button type="button" className="pt-icon-btn" aria-label="Close thread" onClick={onClose}>
            &#215;
          </button>
        </div>
      </div>

      {aiLoop && thread.status === 'fix_ready' && (
        <div className="pt-fix" data-testid="pt-fix-ready">
          <div className="pt-fix-title">Fix ready, check it</div>
          {thread.claimedBy && (
            <div className="pt-fix-sub">{thread.claimedBy.name} reports a fix.</div>
          )}
          {thread.artifacts && thread.artifacts.length > 0 && (
            <div className="pt-artifacts">
              {thread.artifacts.map((a, i) =>
                a.url && /^https?:\/\//.test(a.url) ? (
                  <a
                    key={i}
                    className="pt-artifact"
                    href={a.url}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    {artifactLabel(a)}
                  </a>
                ) : (
                  <span key={i} className="pt-artifact">
                    {artifactLabel(a)}
                  </span>
                ),
              )}
            </div>
          )}
          {user && (
            <div className="pt-fix-actions">
              <button
                type="button"
                className="pt-pill"
                data-variant="ok"
                onClick={() => void run(() => onSetStatus('resolved'))}
              >
                Looks good, resolve
              </button>
              <button
                type="button"
                className="pt-pill"
                onClick={() => void run(() => onSetStatus('open'))}
              >
                Reopen
              </button>
            </div>
          )}
        </div>
      )}

      <div className="pt-comments">
        {thread.comments.map((comment, index) => {
          const own = user?.id === comment.author.id;
          if (comment.event) {
            return (
              <div className="pt-event" key={comment.id}>
                {comment.author.name}: {comment.body} · {relativeTime(comment.createdAt, now)}
              </div>
            );
          }
          return (
            <div className="pt-comment" key={comment.id}>
              <Avatar user={comment.author} />
              <div className="pt-comment-main">
                <div className="pt-comment-meta">
                  <span className="pt-comment-name">{comment.author.name}</span>
                  {comment.author.kind === 'agent' && <span className="pt-ai">AI</span>}
                  <span className="pt-comment-time">
                    {relativeTime(comment.createdAt, now)}
                    {comment.editedAt ? ' (edited)' : ''}
                  </span>
                </div>
                {editing === comment.id ? (
                  <Composer
                    placeholder="Edit comment"
                    submitLabel="Save"
                    initialValue={comment.body}
                    autoFocus
                    onCancel={() => setEditing(null)}
                    onSubmit={async (body) => {
                      setEditing(null);
                      await onEdit(comment, body);
                    }}
                  />
                ) : (
                  <div className="pt-comment-body">{comment.body}</div>
                )}
                {own && editing !== comment.id && (
                  <div className="pt-comment-tools">
                    <button
                      type="button"
                      className="pt-link"
                      onClick={() => setEditing(comment.id)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="pt-link"
                      onClick={() => void run(() => onDelete(comment))}
                    >
                      {index === 0 ? 'Delete thread' : 'Delete'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <ContextBlock thread={thread} aiLoop={aiLoop} />
      {error && (
        <div className="pt-error" role="alert">
          {error}
        </div>
      )}
      {user ? (
        <Composer placeholder="Reply" submitLabel="Reply" onSubmit={onReply} />
      ) : (
        <div className="pt-empty">Sign in to reply.</div>
      )}
      {footer && <div className="pt-foot">{footer}</div>}
    </div>
  );
}
