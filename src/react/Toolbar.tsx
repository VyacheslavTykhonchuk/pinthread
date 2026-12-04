interface Props {
  readonly commenting: boolean;
  readonly shortcut: string | false;
  readonly canComment: boolean;
  readonly sidebarOpen: boolean;
  readonly openCount: number;
  readonly onToggleComment: () => void;
  readonly onToggleSidebar: () => void;
}

export function Toolbar({
  commenting,
  shortcut,
  canComment,
  sidebarOpen,
  openCount,
  onToggleComment,
  onToggleSidebar,
}: Props) {
  return (
    <div className="pt-fixed pt-toolbar" role="toolbar" aria-label="Comments toolbar">
      {canComment && (
        <button
          type="button"
          className="pt-tool"
          aria-pressed={commenting}
          onClick={onToggleComment}
        >
          Comment
          {shortcut && <span className="pt-kbd">{shortcut.toUpperCase()}</span>}
        </button>
      )}
      <button
        type="button"
        className="pt-tool"
        aria-pressed={sidebarOpen}
        onClick={onToggleSidebar}
        aria-label="Show comments list"
      >
        Comments
        <span className="pt-badge">{openCount}</span>
      </button>
    </div>
  );
}
