/** All CSS of the UI, injected once as a <style> tag. Every class is prefixed `pt-`; theme with the CSS variables on `.pt-root`. */
export const STYLE_ID = 'pinthread-styles';

export const CSS = `
.pt-root{--pt-accent:#e5484d;--pt-bg:#fff;--pt-fg:#16161d;--pt-muted:#6b6b78;--pt-border:#e3e3ea;--pt-ok:#1b7a4b;--pt-radius:14px;
  position:absolute;left:0;top:0;width:0;height:0;z-index:2147483000;font:14px/1.4 Inter,system-ui,-apple-system,sans-serif;color:var(--pt-fg)}
.pt-root *{box-sizing:border-box}
.pt-root button{font:inherit;cursor:pointer}
html.pt-commenting,html.pt-commenting *{cursor:crosshair !important}
.pt-fixed{position:fixed;z-index:2147483001}
.pt-pin{position:absolute;width:30px;height:30px;margin:-30px 0 0 -15px;padding:0;border:0;background:transparent;filter:drop-shadow(0 3px 6px rgba(0,0,0,.28))}
.pt-pin-face{display:flex;width:30px;height:30px;align-items:center;justify-content:center;color:#fff;font-size:12px;font-weight:700;border-radius:15px 15px 15px 2px;border:2px solid #fff}
.pt-pin[data-selected="true"] .pt-pin-face{border-color:var(--pt-fg)}
.pt-pin[data-resolved="true"]{opacity:.55}
.pt-pin[data-draft="true"] .pt-pin-face{background:var(--pt-accent)}
.pt-pop{position:absolute;width:340px;background:var(--pt-bg);border:1px solid var(--pt-border);border-radius:var(--pt-radius);box-shadow:0 18px 48px rgba(0,0,0,.22);z-index:2147483002}
.pt-pop-head{display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border-bottom:1px solid var(--pt-border)}
.pt-pop-title{font-weight:700}
.pt-pop-actions{display:flex;gap:6px;align-items:center}
.pt-btn{height:28px;padding:0 12px;border-radius:14px;border:1px solid var(--pt-border);background:var(--pt-bg);color:var(--pt-fg);font-size:13px;font-weight:600}
.pt-btn[data-variant="ok"]{border-color:var(--pt-ok);background:#e7f4ec;color:var(--pt-ok)}
.pt-btn[data-variant="primary"]{border-color:var(--pt-accent);background:var(--pt-accent);color:#fff}
.pt-btn:disabled{opacity:.5;cursor:default}
.pt-icon-btn{width:28px;height:28px;border:0;background:transparent;border-radius:6px;color:var(--pt-muted);font-size:16px;line-height:1}
.pt-comments{max-height:300px;overflow:auto;padding:4px 12px}
.pt-comment{display:flex;gap:10px;padding:10px 0}
.pt-avatar{display:flex;flex:none;width:28px;height:28px;border-radius:999px;color:#fff;font-size:11px;font-weight:700;align-items:center;justify-content:center;overflow:hidden}
.pt-avatar img{width:100%;height:100%;object-fit:cover}
.pt-comment-main{min-width:0;flex:1}
.pt-comment-meta{display:flex;align-items:baseline;gap:8px}
.pt-comment-name{font-weight:600}
.pt-comment-time{font-size:12px;color:var(--pt-muted)}
.pt-comment-body{margin-top:2px;white-space:pre-wrap;overflow-wrap:anywhere}
.pt-comment-tools{display:flex;gap:10px;margin-top:4px;font-size:12px}
.pt-link{border:0;background:transparent;padding:0;color:var(--pt-muted);text-decoration:underline}
.pt-composer{display:flex;gap:8px;align-items:flex-end;padding:10px 12px;border-top:1px solid var(--pt-border)}
.pt-textarea{flex:1;min-height:36px;max-height:120px;resize:none;border:1px solid #d3d3dc;border-radius:18px;padding:8px 14px;font:inherit;color:var(--pt-fg);background:var(--pt-bg)}
.pt-error{padding:6px 12px;color:#b3261e;font-size:12px}
.pt-toolbar{left:50%;bottom:24px;transform:translateX(-50%);display:flex;align-items:center;gap:6px;height:48px;padding:0 8px;border-radius:24px;background:#16161d;box-shadow:0 10px 30px rgba(0,0,0,.28)}
.pt-tool{display:flex;align-items:center;gap:8px;height:34px;padding:0 14px;border:0;border-radius:17px;background:transparent;color:#fff;font-weight:600}
.pt-tool[aria-pressed="true"]{background:var(--pt-accent)}
.pt-kbd{font-size:11px;font-weight:700;background:rgba(255,255,255,.25);border-radius:4px;padding:1px 6px}
.pt-badge{font-size:11px;font-weight:700;background:var(--pt-accent);color:#fff;border-radius:999px;padding:0 6px;min-width:18px;text-align:center}
.pt-sidebar{top:0;right:0;width:340px;height:100vh;background:var(--pt-bg);border-left:1px solid var(--pt-border);display:flex;flex-direction:column}
.pt-side-head{padding:16px 18px 12px;border-bottom:1px solid var(--pt-border)}
.pt-side-title{display:flex;justify-content:space-between;align-items:center;font-size:16px;font-weight:700}
.pt-side-sub{font-size:12px;font-weight:400;color:var(--pt-muted)}
.pt-switch{display:flex;align-items:center;gap:8px;margin-top:10px;border:0;background:transparent;padding:0;color:var(--pt-fg);font-size:13px}
.pt-switch-track{position:relative;width:32px;height:18px;border-radius:9px;background:#c9c9d4}
.pt-switch[aria-checked="true"] .pt-switch-track{background:var(--pt-accent)}
.pt-switch-knob{position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:7px;background:#fff}
.pt-switch[aria-checked="true"] .pt-switch-knob{left:16px}
.pt-list{flex:1;overflow:auto;padding:8px 10px}
.pt-row{display:flex;gap:12px;align-items:flex-start;width:100%;text-align:left;border:1px solid transparent;background:transparent;border-radius:12px;padding:10px;margin-bottom:4px;color:var(--pt-fg)}
.pt-row[data-selected="true"]{border-color:var(--pt-accent);background:#fff6f7}
.pt-row[data-resolved="true"]{opacity:.7}
.pt-row-pin{display:flex;flex:none;width:26px;height:26px;border-radius:13px 13px 13px 2px;color:#fff;font-size:12px;font-weight:700;align-items:center;justify-content:center}
.pt-row-main{min-width:0;flex:1}
.pt-row-first{margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pt-row-foot{display:flex;gap:8px;margin-top:4px;font-size:12px;color:var(--pt-muted)}
.pt-chip{border-radius:999px;padding:0 8px;font-weight:600;background:#fff1d6;color:#8a5a00}
.pt-chip[data-status="resolved"]{background:#e7f4ec;color:var(--pt-ok)}
.pt-detached{border-top:1px solid var(--pt-border);background:#fafafc;padding:10px 14px}
.pt-detached-title{font-size:13px;font-weight:600}
.pt-empty{padding:16px;color:var(--pt-muted)}
@media (prefers-reduced-motion:no-preference){.pt-pop{animation:pt-in .12s ease-out}@keyframes pt-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}}
`;

export function injectStyles(doc: Document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  doc.head.appendChild(style);
}
