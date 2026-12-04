/** CSS for the floating control. Same `pt-` prefix and CSS-variable approach as styles.ts (accent: `--pt-accent`). */
export const DOCK_STYLE_ID = 'pinthread-dock-styles';

export const DOCK_CSS = `
.pt-dock{--pt-dock-bg:#16161d;--pt-dock-fg:#fff;--pt-dock-muted:rgba(255,255,255,.62);--pt-dock-hover:rgba(255,255,255,.12);
  --pt-dock-pop-bg:#fff;--pt-dock-pop-fg:#16161d;--pt-dock-pop-border:#e3e3ea;
  z-index:2147483001;display:flex;align-items:center;gap:4px;height:44px;padding:0 6px;border-radius:22px;
  background:var(--pt-dock-bg);color:var(--pt-dock-fg);font:12px/1.2 Inter,system-ui,-apple-system,sans-serif;
  box-shadow:0 10px 30px rgba(0,0,0,.28),0 2px 6px rgba(0,0,0,.18);user-select:none;-webkit-user-select:none}
.pt-dock *{box-sizing:border-box}
.pt-dock[data-dragging="true"]{cursor:grabbing;box-shadow:0 16px 40px rgba(0,0,0,.34),0 2px 8px rgba(0,0,0,.2)}
.pt-dock[data-settling="true"]{transition:left .2s ease,top .2s ease}
.pt-dock button{font:inherit;color:inherit;cursor:pointer;border:0;background:transparent;margin:0}
.pt-dock button:focus-visible{outline:2px solid #fff;outline-offset:1px;box-shadow:0 0 0 4px var(--pt-accent,#e5484d)}
.pt-dock-grip{display:flex;align-items:center;justify-content:center;width:22px;height:32px;border-radius:11px;color:var(--pt-dock-muted);cursor:grab;touch-action:none;padding:0}
.pt-dock-grip:hover{background:var(--pt-dock-hover)}
.pt-dock-btn{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:16px;font-weight:600;white-space:nowrap}
.pt-dock-btn:hover{background:var(--pt-dock-hover)}
.pt-dock-btn[aria-pressed="true"]{background:var(--pt-accent,#e5484d);color:#fff}
.pt-dock-btn:disabled{opacity:.45;cursor:default}
.pt-dock-icon{width:32px;padding:0;justify-content:center;color:var(--pt-dock-muted)}
.pt-dock-kbd{font-size:11px;font-weight:700;background:rgba(255,255,255,.2);border-radius:4px;padding:1px 5px}
.pt-dock-badge{font-size:11px;font-weight:700;background:var(--pt-accent,#e5484d);color:#fff;border-radius:999px;padding:0 6px;min-width:18px;text-align:center;line-height:18px}
.pt-dock-sep{width:1px;height:20px;background:rgba(255,255,255,.16);margin:0 2px}
.pt-dock-switch{display:inline-flex;align-items:center;gap:8px;height:32px;padding:0 10px;border-radius:16px;font-weight:600}
.pt-dock-switch:hover{background:var(--pt-dock-hover)}
.pt-dock-track{position:relative;width:28px;height:16px;border-radius:8px;background:rgba(255,255,255,.28)}
.pt-dock-knob{position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:6px;background:#fff;transition:left .15s ease}
.pt-dock-switch[aria-checked="true"] .pt-dock-track{background:var(--pt-accent,#e5484d)}
.pt-dock-switch[aria-checked="true"] .pt-dock-knob{left:14px}
.pt-dock[data-mode="minimised"]{padding:0;gap:0;height:40px;border-radius:20px}
.pt-dock-dot{display:inline-flex;align-items:center;gap:8px;height:40px;padding:0 14px 0 12px;border-radius:20px;font-weight:700;cursor:grab;touch-action:none}
.pt-dock-dot:hover{background:var(--pt-dock-hover)}
.pt-dock-settings{position:relative;display:inline-flex}
.pt-dock-pop{position:absolute;right:0;bottom:calc(100% + 12px);min-width:200px;padding:12px;border-radius:12px;
  background:var(--pt-dock-pop-bg);color:var(--pt-dock-pop-fg);border:1px solid var(--pt-dock-pop-border);box-shadow:0 18px 48px rgba(0,0,0,.22)}
.pt-dock[data-side="below"] .pt-dock-pop{bottom:auto;top:calc(100% + 12px)}
.pt-dock-pop-empty{color:#6b6b78}
@media (prefers-color-scheme:dark){
  .pt-dock{--pt-dock-bg:#1d1d27;--pt-dock-pop-bg:#23232d;--pt-dock-pop-fg:#f3f3f7;--pt-dock-pop-border:#383846}
  .pt-dock-pop-empty{color:#a3a3b2}
}
@media (prefers-reduced-motion:reduce){
  .pt-dock,.pt-dock[data-settling="true"],.pt-dock-knob{transition:none}
}
`;
