import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { DockMode, DockStorage } from '../core/dock';
import { DOCK_CSS, DOCK_STYLE_ID } from './dock.css';
import { useDock } from './useDock';

export interface DockProps {
  readonly mode: DockMode;
  readonly onModeChange: (mode: DockMode) => void;
  readonly commenting: boolean;
  readonly onToggleComment: () => void;
  /** Display string such as `⌘⇧C`. */
  readonly commentChord: string;
  /** Display string for the show / minimise / hide cycle. */
  readonly cycleChord: string;
  readonly openCount: number;
  readonly threadsOpen: boolean;
  readonly onToggleThreads: () => void;
  readonly showResolved: boolean;
  readonly onToggleShowResolved: () => void;
  readonly canComment: boolean;
  readonly storageKey?: string | undefined;
  readonly storage?: DockStorage | null | undefined;
  /** Content of the settings popover. Receives a `close` callback. */
  readonly renderSettings?: (close: () => void) => ReactNode;
}

function ensureDockStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(DOCK_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = DOCK_STYLE_ID;
  style.textContent = DOCK_CSS;
  document.head.appendChild(style);
}

const svgProps = {
  width: 16,
  height: 16,
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
} as const;

function CommentIcon() {
  return (
    <svg {...svgProps}>
      <path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z" />
    </svg>
  );
}
function GripIcon() {
  return (
    <svg {...svgProps} fill="currentColor" stroke="none">
      {[5, 8, 11].flatMap((y) =>
        [6, 10].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1" />),
      )}
    </svg>
  );
}
function GearIcon() {
  return (
    <svg {...svgProps}>
      <circle cx="8" cy="8" r="2" />
      <path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M3.6 12.4l1.1-1.1M11.3 4.7l1.1-1.1" />
    </svg>
  );
}
function MinimiseIcon() {
  return (
    <svg {...svgProps}>
      <path d="M3.5 8h9" />
    </svg>
  );
}

export function Dock(props: DockProps) {
  const {
    mode,
    onModeChange,
    commenting,
    onToggleComment,
    commentChord,
    cycleChord,
    openCount,
    threadsOpen,
    onToggleThreads,
    showResolved,
    onToggleShowResolved,
    canComment,
    storageKey,
    storage,
    renderSettings,
  } = props;
  const dock = useDock({ storageKey, storage, mode, onModeChange });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsRef = useRef<HTMLDivElement>(null);
  const popId = useId();

  useEffect(ensureDockStyles, []);

  useEffect(() => {
    if (!settingsOpen) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (!settingsRef.current?.contains(event.target as Node)) setSettingsOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [settingsOpen]);

  if (mode === 'hidden') return null;

  const side = dock.corner.startsWith('top') ? 'below' : 'above';
  const common = {
    ref: dock.ref,
    className: 'pt-fixed pt-dock',
    style: dock.style,
    'data-mode': mode,
    'data-corner': dock.corner,
    'data-side': side,
    'data-dragging': dock.dragging,
    'data-settling': dock.settling,
  } as const;
  const moveHint = 'Arrow keys move it between corners';

  if (mode === 'minimised') {
    return (
      <div {...common} role="group" aria-label="Comments control">
        <button
          type="button"
          className="pt-dock-dot"
          aria-label={`Expand comments control, ${openCount} open ${openCount === 1 ? 'thread' : 'threads'}`}
          title={`Click to expand, drag to move. ${moveHint}. ${cycleChord} cycles.`}
          onClick={() => onModeChange('full')}
          {...dock.handleProps}
        >
          <CommentIcon />
          <span>{openCount}</span>
        </button>
      </div>
    );
  }

  return (
    <div {...common} role="toolbar" aria-label="Comments control">
      <button
        type="button"
        className="pt-dock-grip"
        aria-label="Move comments control"
        title={`Drag to move. ${moveHint}.`}
        {...dock.handleProps}
      >
        <GripIcon />
      </button>
      {canComment && (
        <button
          type="button"
          className="pt-dock-btn"
          aria-pressed={commenting}
          aria-label="Comment"
          title={`Comment (${commentChord})`}
          onClick={onToggleComment}
        >
          Comment
          <span className="pt-dock-kbd" aria-hidden="true">
            {commentChord}
          </span>
        </button>
      )}
      <button
        type="button"
        className="pt-dock-btn"
        aria-pressed={threadsOpen}
        aria-label={`Threads, ${openCount} open`}
        onClick={onToggleThreads}
      >
        Threads
        <span className="pt-dock-badge" aria-hidden="true">
          {openCount}
        </span>
      </button>
      <button
        type="button"
        role="switch"
        className="pt-dock-switch"
        aria-checked={showResolved}
        aria-label="Resolved"
        onClick={onToggleShowResolved}
      >
        Resolved
        <span className="pt-dock-track" aria-hidden="true">
          <span className="pt-dock-knob" />
        </span>
      </button>
      <span className="pt-dock-sep" aria-hidden="true" />
      <div
        className="pt-dock-settings"
        ref={settingsRef}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !settingsOpen) return;
          event.stopPropagation();
          setSettingsOpen(false);
        }}
      >
        <button
          type="button"
          className="pt-dock-btn pt-dock-icon"
          aria-label="Settings"
          aria-haspopup="dialog"
          aria-expanded={settingsOpen}
          aria-controls={settingsOpen ? popId : undefined}
          onClick={() => setSettingsOpen((open) => !open)}
        >
          <GearIcon />
        </button>
        {settingsOpen && (
          <div id={popId} className="pt-dock-pop" role="dialog" aria-label="Comment settings">
            {renderSettings ? (
              renderSettings(() => setSettingsOpen(false))
            ) : (
              <span className="pt-dock-pop-empty">No settings yet.</span>
            )}
          </div>
        )}
      </div>
      <button
        type="button"
        className="pt-dock-btn pt-dock-icon"
        aria-label="Minimise comments control"
        title={`Minimise (${cycleChord} cycles minimise, hide, show)`}
        onClick={() => onModeChange('minimised')}
      >
        <MinimiseIcon />
      </button>
    </div>
  );
}
