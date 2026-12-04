import { useState } from 'react';
import type { PinComment, PinThread, PinUser } from '../core/types';
import { relativeTime } from '../core/time';
import { Avatar } from './Avatar';
import { Composer } from './Composer';

interface Props {
  readonly thread: PinThread;
  readonly user: PinUser | null;
  readonly now: number;
  readonly style: React.CSSProperties;
  readonly onClose: () => void;
  readonly onReply: (body: string) => Promise<void>;
  readonly onToggleStatus: () => Promise<void>;
  readonly onEdit: (comment: PinComment, body: string) => Promise<void>;
  readonly onDelete: (comment: PinComment) => Promise<void>;
}

export function ThreadPopover({
  thread,
  user,
  now,
  style,
  onClose,
  onReply,
  onToggleStatus,
  onEdit,
  onDelete,
}: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const resolved = thread.status === 'resolved';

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
      style={style}
      data-testid="pt-popover"
    >
      <div className="pt-pop-head">
        <span className="pt-pop-title">Thread {thread.number}</span>
        <div className="pt-pop-actions">
          {user && (
            <button
              type="button"
              className="pt-btn"
              data-variant={resolved ? undefined : 'ok'}
              onClick={() => void run(onToggleStatus)}
            >
              {resolved ? 'Reopen' : 'Resolve'}
            </button>
          )}
          <button type="button" className="pt-icon-btn" aria-label="Close thread" onClick={onClose}>
            &#215;
          </button>
        </div>
      </div>
      <div className="pt-comments">
        {thread.comments.map((comment, index) => {
          const own = user?.id === comment.author.id;
          return (
            <div className="pt-comment" key={comment.id}>
              <Avatar user={comment.author} />
              <div className="pt-comment-main">
                <div className="pt-comment-meta">
                  <span className="pt-comment-name">{comment.author.name}</span>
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
                      await onEdit(comment, body);
                      setEditing(null);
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
    </div>
  );
}
