import { useEffect, useRef, useState } from 'react';
import { copyText } from '../core/clipboard';
import { threadsToJson, threadToAgentPrompt, threadToMarkdown } from '../core/export';
import { relativeTime } from '../core/time';
import { STATUS_LABEL } from '../core/status';
import type { PinArtifact, PinComment, PinThread, PinUser } from '../core/types';
import { Avatar } from './Avatar';
import { Composer } from './Composer';
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  CopyIcon,
  ExternalIcon,
  MoreIcon,
  PencilIcon,
  TicketIcon,
  TrashIcon,
  UndoIcon,
} from './Icons';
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
const isHttp = (url: string): boolean => /^https?:\/\//.test(url);

/** A short, human name of the element a thread is pinned to: the last identifying attribute value, else the tag. */
function elementName(thread: PinThread): { label: string; full: string } | null {
  const c = thread.context;
  if (!c) return null;
  const values = [...c.selector.matchAll(/\[data-[a-z-]+="((?:[^"\\]|\\.)*)"\]/g)].map(
    (m) => m[1] ?? '',
  );
  const id = /#([A-Za-z0-9_-]+)$/.exec(c.selector)?.[1];
  const name = values.at(-1) ?? id ?? '';
  return { label: name ? `${c.tag} · ${name}` : c.tag, full: c.selector };
}

function ContextBlock({ thread, aiLoop }: { thread: PinThread; aiLoop: boolean }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const c = thread.context;
  if (!c) return null;
  const copy = async (what: 'agent' | 'markdown' | 'json') => {
    const ok = await copyText(
      what === 'agent'
        ? threadToAgentPrompt(thread)
        : what === 'markdown'
          ? threadToMarkdown(thread)
          : threadsToJson([thread]),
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
              <button type="button" onClick={() => void copy('agent')}>
                {copied === 'agent' ? 'Copied' : 'Copy for agent'}
              </button>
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
  const [menu, setMenu] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const resolved = thread.status === 'resolved';
  const fit = useFit<HTMLDivElement>([thread.comments.length, thread.status, editing, error, menu]);
  const links = (thread.externalLinks ?? []).filter((l) => isHttp(l.url));
  const element = elementName(thread);
  const env = thread.context?.app?.env;
  const root = thread.comments[0];
  const ownsRoot = !!user && !!root && root.author.id === user.id;

  const run = async (action: () => Promise<void>) => {
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    }
  };

  // The overflow menu closes on an outside click or Escape (Escape closes the menu before the thread).
  useEffect(() => {
    if (!menu) return undefined;
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setMenu(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [menu]);

  const copy = async (what: string, text: string) => {
    setMenu(false);
    const ok = await copyText(text);
    setCopied(ok ? what : 'failed');
    setTimeout(() => setCopied(null), 1800);
  };
  const hasMenu = ownsRoot || links.length > 0 || (aiLoop && !!thread.context);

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
      <div className="pt-bar">
        <div className="pt-nav" role="group" aria-label="Move between threads">
          <button
            type="button"
            className="pt-icon-btn"
            aria-label="Previous thread"
            title="Previous ( [ )"
            disabled={!onPrev}
            onClick={onPrev}
          >
            <ChevronLeftIcon />
          </button>
          <button
            type="button"
            className="pt-icon-btn"
            aria-label="Next thread"
            title="Next ( ] )"
            disabled={!onNext}
            onClick={onNext}
          >
            <ChevronRightIcon />
          </button>
          {position && position.total > 1 && (
            <span className="pt-pos">
              {position.index + 1} of {position.total}
            </span>
          )}
        </div>
        <div className="pt-bar-actions">
          {user && (
            <button
              type="button"
              className="pt-icon-btn pt-resolve"
              data-resolved={resolved}
              aria-label={resolved ? 'Reopen' : 'Resolve'}
              title={resolved ? 'Reopen (R)' : 'Resolve (R)'}
              onClick={() => void run(() => onSetStatus(resolved ? 'open' : 'resolved'))}
            >
              {resolved ? <UndoIcon /> : <CheckIcon />}
            </button>
          )}
          {hasMenu && (
            <div className="pt-menu-wrap" ref={menuRef}>
              <button
                type="button"
                className="pt-icon-btn"
                aria-label="More actions"
                aria-haspopup="menu"
                aria-expanded={menu}
                onClick={() => setMenu((v) => !v)}
              >
                <MoreIcon />
              </button>
              {menu && (
                <div className="pt-menu" role="menu">
                  {links[0] && (
                    <button
                      type="button"
                      role="menuitem"
                      className="pt-menu-item"
                      onClick={() => void copy('link', links[0]?.url ?? '')}
                    >
                      <CopyIcon /> Copy {links[0].label} link
                    </button>
                  )}
                  {aiLoop && thread.context && (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        className="pt-menu-item"
                        onClick={() => void copy('agent', threadToAgentPrompt(thread))}
                      >
                        <CopyIcon /> Copy for agent
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="pt-menu-item"
                        onClick={() => void copy('markdown', threadToMarkdown(thread))}
                      >
                        <CopyIcon /> Copy for AI (Markdown)
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="pt-menu-item"
                        onClick={() => void copy('json', threadsToJson([thread]))}
                      >
                        <CopyIcon /> Copy JSON
                      </button>
                    </>
                  )}
                  {ownsRoot && root && (
                    <button
                      type="button"
                      role="menuitem"
                      className="pt-menu-item"
                      data-danger="true"
                      onClick={() => {
                        setMenu(false);
                        void run(() => onDelete(root));
                      }}
                    >
                      <TrashIcon /> Delete thread
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
          <button
            type="button"
            className="pt-icon-btn"
            aria-label="Close thread"
            title="Close (Esc)"
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>
      </div>

      <div className="pt-meta" data-testid="pt-meta">
        <span className="pt-num">#{thread.number}</span>
        <span className="pt-chip" data-status={thread.status}>
          {STATUS_LABEL[thread.status]}
        </span>
        {links.length > 0 && (
          <span className="pt-links" data-testid="pt-links">
            {links.map((l) => (
              <a
                key={l.url}
                className="pt-extlink"
                href={l.url}
                target="_blank"
                rel="noreferrer noopener"
                title={`Open ${l.label}`}
              >
                <TicketIcon />
                <span className="pt-ellipsis">{l.label}</span>
                <ExternalIcon />
              </a>
            ))}
          </span>
        )}
        {env && <span className="pt-tag">{env}</span>}
        {element && (
          <span className="pt-tag pt-tag-el" title={element.full}>
            <span className="pt-ellipsis">{element.label}</span>
          </span>
        )}
        {copied && (
          <span className="pt-copied">{copied === 'failed' ? 'Copy blocked' : 'Copied'}</span>
        )}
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
                a.url && isHttp(a.url) ? (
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
                    {comment.editedAt ? ' · edited' : ''}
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
              </div>
              {own && editing !== comment.id && (
                <div className="pt-comment-actions">
                  <button
                    type="button"
                    className="pt-icon-btn pt-small"
                    aria-label="Edit comment"
                    title="Edit"
                    onClick={() => setEditing(comment.id)}
                  >
                    <PencilIcon />
                  </button>
                  <button
                    type="button"
                    className="pt-icon-btn pt-small"
                    aria-label={index === 0 ? 'Delete thread' : 'Delete comment'}
                    title={index === 0 ? 'Delete thread' : 'Delete'}
                    onClick={() => void run(() => onDelete(comment))}
                  >
                    <TrashIcon />
                  </button>
                </div>
              )}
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
