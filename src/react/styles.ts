/**
 * All CSS of the UI, injected once as a <style> tag. Every class is prefixed `pt-`. Theme it with the CSS variables
 * on `.pt-root` (light by default, dark when `data-theme="dark"` or when `theme="auto"` and the OS prefers dark).
 */
export const STYLE_ID = 'pinthread-styles';

const LIGHT = `--pt-accent:#3b5fe0;--pt-accent-fg:#fff;--pt-bg:#fff;--pt-bg-soft:#fafafc;--pt-fg:#16161d;--pt-muted:#6b6b78;--pt-border:#e3e3ea;
--pt-ok:#14683f;--pt-ok-bg:#e7f4ec;--pt-shadow:0 24px 64px rgba(21,21,28,.24);--pt-pin-ring:#fff;--pt-code-bg:#16161d;--pt-code-fg:#d6d6e2;--pt-input-border:#d3d3dc;`;
const DARK = `--pt-accent:#6f8cff;--pt-accent-fg:#0d0d14;--pt-bg:#1b1b23;--pt-bg-soft:#22222c;--pt-fg:#ececf3;--pt-muted:#9a9aac;--pt-border:#31313e;
--pt-ok:#6fd7a1;--pt-ok-bg:#16301f;--pt-shadow:0 24px 64px rgba(0,0,0,.6);--pt-pin-ring:#1b1b23;--pt-code-bg:#0f0f15;--pt-code-fg:#d6d6e2;--pt-input-border:#3a3a49;`;

export const CSS = `
.pt-root{${LIGHT}pointer-events:auto;position:absolute;left:0;top:0;width:0;height:0;z-index:2147483000;font:14px/1.45 Inter,system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--pt-fg);-webkit-font-smoothing:antialiased}
.pt-root[data-theme="dark"]{${DARK}}
@media (prefers-color-scheme:dark){.pt-root[data-theme="auto"]{${DARK}}}
.pt-root *{box-sizing:border-box}
.pt-root button{font:inherit;cursor:pointer}
.pt-root button:focus-visible,.pt-root textarea:focus-visible{outline:2px solid var(--pt-accent);outline-offset:2px}
html.pt-commenting,html.pt-commenting *{cursor:crosshair !important}
.pt-fixed{position:fixed;z-index:2147483001}

.pt-hover{position:absolute;pointer-events:none;border:2px solid var(--pt-accent);border-radius:4px;background:color-mix(in srgb,var(--pt-accent) 10%,transparent);z-index:2147483000}
.pt-hover-label{position:absolute;left:-2px;bottom:100%;margin-bottom:2px;max-width:320px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:var(--pt-accent);color:var(--pt-accent-fg);font:600 11px/1 ui-monospace,SFMono-Regular,Menlo,monospace;padding:3px 6px;border-radius:4px}
.pt-pin{position:absolute;width:34px;height:34px;margin:-34px 0 0 -17px;padding:0;border:0;background:transparent;filter:drop-shadow(0 4px 8px rgba(0,0,0,.28));transform-origin:50% 100%}
.pt-pin-face{display:flex;width:34px;height:34px;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:700;border-radius:17px 17px 17px 3px;border:2px solid var(--pt-pin-ring);overflow:hidden}
.pt-pin-face img{width:100%;height:100%;object-fit:cover}
.pt-pin-badge{position:absolute;right:-6px;top:-6px;min-width:17px;height:17px;padding:0 4px;border-radius:9px;background:var(--pt-fg);color:var(--pt-bg);font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center}
.pt-pin[data-selected="true"] .pt-pin-face{border-color:var(--pt-fg)}
.pt-pin[data-resolved="true"]{opacity:.5}
.pt-pin[data-draft="true"] .pt-pin-face{background:var(--pt-accent);color:var(--pt-accent-fg)}
.pt-pin[data-status="fix_ready"] .pt-pin-badge{background:var(--pt-ok);color:var(--pt-bg)}

.pt-pop{position:absolute;width:400px;background:var(--pt-bg);border:1px solid var(--pt-border);border-radius:16px;box-shadow:var(--pt-shadow);z-index:2147483002}
.pt-pop-head{display:flex;align-items:center;padding:12px 14px;border-bottom:1px solid var(--pt-border)}
.pt-pop-title{display:flex;align-items:center;gap:8px;font-weight:700;flex:none}
.pt-nav{display:flex;gap:2px;margin-right:2px}
.pt-nav .pt-icon-btn{font-size:20px}
.pt-nav .pt-icon-btn:disabled{opacity:.35;cursor:default}
.pt-links{display:flex;gap:6px;margin-left:auto;margin-right:8px;min-width:0}
.pt-extlink{font-size:12px;font-weight:600;color:var(--pt-accent);text-decoration:none;border:1px solid var(--pt-border);border-radius:999px;padding:1px 8px;white-space:nowrap}
.pt-extlink:hover{background:var(--pt-bg-soft)}
.pt-pos{font-size:12px;font-weight:500;color:var(--pt-muted)}
.pt-pop-actions{display:flex;gap:6px;align-items:center;margin-left:auto}
.pt-links+.pt-pop-actions{margin-left:0}
.pt-btn{height:28px;padding:0 12px;border-radius:14px;border:1px solid var(--pt-border);background:var(--pt-bg);color:var(--pt-fg);font-size:13px;font-weight:600}
.pt-btn[data-variant="ok"]{border-color:var(--pt-ok);background:var(--pt-ok-bg);color:var(--pt-ok)}
.pt-btn[data-variant="primary"]{border-color:var(--pt-accent);background:var(--pt-accent);color:var(--pt-accent-fg)}
.pt-btn:disabled{opacity:.5;cursor:default}
.pt-icon-btn{width:28px;height:28px;border:0;background:transparent;border-radius:6px;color:var(--pt-muted);font-size:16px;line-height:1}
.pt-icon-btn:hover{background:var(--pt-bg-soft)}

.pt-chip{display:inline-block;border-radius:999px;padding:1px 8px;font-size:11px;font-weight:700;background:#fff1d6;color:#8a5a00}
.pt-chip[data-status="claimed"]{background:#e4eeff;color:#2b47b8}
.pt-chip[data-status="in_progress"]{background:#efe8fd;color:#5b34c9}
.pt-chip[data-status="fix_ready"]{background:var(--pt-ok-bg);color:var(--pt-ok)}
.pt-chip[data-status="resolved"]{background:var(--pt-bg-soft);color:var(--pt-muted);border:1px solid var(--pt-border)}
.pt-root[data-theme="dark"] .pt-chip{background:#3a2f12;color:#f3c76b}
.pt-root[data-theme="dark"] .pt-chip[data-status="claimed"]{background:#1c2a4f;color:#9db8ff}
.pt-root[data-theme="dark"] .pt-chip[data-status="in_progress"]{background:#2b2150;color:#bfa4ff}
.pt-root[data-theme="dark"] .pt-chip[data-status="fix_ready"]{background:var(--pt-ok-bg);color:var(--pt-ok)}
.pt-root[data-theme="dark"] .pt-chip[data-status="resolved"]{background:var(--pt-bg-soft);color:var(--pt-muted)}

.pt-fix{margin:12px 14px 0;border:1px solid var(--pt-ok);background:var(--pt-ok-bg);border-radius:12px;padding:12px 14px}
.pt-fix-title{display:flex;align-items:center;gap:8px;font-weight:700;color:var(--pt-ok)}
.pt-fix-sub{margin-top:4px;font-size:13px}
.pt-artifacts{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;font-size:12px}
.pt-artifact{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--pt-bg);border:1px solid var(--pt-border);border-radius:6px;padding:2px 7px;color:var(--pt-fg);text-decoration:none}
.pt-fix-actions{display:flex;gap:8px;margin-top:12px}
.pt-pill{height:32px;border-radius:16px;padding:0 14px;font-weight:600;border:1px solid var(--pt-border);background:var(--pt-bg);color:var(--pt-fg)}
.pt-pill[data-variant="ok"]{border-color:var(--pt-ok);background:var(--pt-ok);color:var(--pt-bg)}

.pt-comments{max-height:340px;overflow:auto;padding:4px 14px}
.pt-comment{display:flex;gap:10px;padding:10px 0}
.pt-event{padding:5px 0 5px 38px;font-size:12px;color:var(--pt-muted)}
.pt-avatar{display:flex;flex:none;width:28px;height:28px;border-radius:999px;color:#fff;font-size:11px;font-weight:700;align-items:center;justify-content:center;overflow:hidden}
.pt-avatar img{width:100%;height:100%;object-fit:cover}
.pt-comment-main{min-width:0;flex:1}
.pt-comment-meta{display:flex;align-items:center;gap:6px}
.pt-comment-name{font-weight:600}
.pt-comment-time{font-size:12px;color:var(--pt-muted)}
.pt-ai{font-size:10px;font-weight:700;letter-spacing:.04em;color:#5b34c9;background:#efe8fd;border-radius:5px;padding:1px 6px}
.pt-root[data-theme="dark"] .pt-ai{color:#bfa4ff;background:#2b2150}
.pt-comment-body{margin-top:2px;white-space:pre-wrap;overflow-wrap:anywhere}
.pt-comment-tools{display:flex;gap:10px;margin-top:4px;font-size:12px}
.pt-link{border:0;background:transparent;padding:0;color:var(--pt-muted);text-decoration:underline}

.pt-context{padding:0 14px 10px}
.pt-context-toggle{display:flex;align-items:center;gap:8px;width:100%;text-align:left;border:1px solid var(--pt-border);background:var(--pt-bg-soft);border-radius:10px;padding:6px 10px;color:var(--pt-fg);font-size:12px;font-weight:600}
.pt-context-toggle span:last-child{margin-left:auto;color:var(--pt-muted);font-weight:500}
.pt-braces{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#8a63e8}
.pt-context-body{margin-top:6px;border-radius:10px;padding:10px 12px;background:var(--pt-code-bg);color:var(--pt-code-fg);font:11px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;overflow:auto;max-height:200px}
.pt-context-body b{color:#8e8ea6;font-weight:400}
.pt-context-actions{display:flex;gap:6px;margin-top:8px}
.pt-context-actions button{border:0;border-radius:6px;padding:3px 8px;background:#2a2a38;color:#fff;font:600 11px Inter,system-ui,sans-serif}

.pt-composer{display:flex;gap:8px;align-items:flex-end;padding:10px 14px;border-top:1px solid var(--pt-border)}
.pt-textarea{flex:1;min-height:44px;max-height:120px;resize:none;border:1px solid var(--pt-input-border);border-radius:18px;padding:8px 14px;font:inherit;color:var(--pt-fg);background:var(--pt-bg)}
.pt-hint{font-size:11px;color:var(--pt-muted);padding:0 14px 8px}
.pt-error{padding:6px 14px;color:#d33a31;font-size:12px}
.pt-empty{padding:16px;color:var(--pt-muted)}
.pt-foot{padding:8px 14px;background:var(--pt-bg-soft);border-top:1px solid var(--pt-border);border-radius:0 0 16px 16px;font-size:12px;color:var(--pt-muted)}

.pt-sidebar{top:0;right:0;width:340px;height:100vh;background:var(--pt-bg);border-left:1px solid var(--pt-border);display:flex;flex-direction:column;box-shadow:var(--pt-shadow)}
.pt-side-head{padding:16px 18px 12px;border-bottom:1px solid var(--pt-border)}
.pt-side-title{display:flex;justify-content:space-between;align-items:center;font-size:16px;font-weight:700}
.pt-side-sub{font-size:12px;font-weight:400;color:var(--pt-muted)}
.pt-filters{display:flex;gap:6px;margin-top:12px;flex-wrap:wrap}
.pt-filter{border:0;border-radius:999px;padding:3px 10px;font-size:12px;font-weight:600;background:var(--pt-bg-soft);color:var(--pt-fg)}
.pt-filter[aria-pressed="true"]{background:var(--pt-fg);color:var(--pt-bg)}
.pt-switch{display:flex;align-items:center;gap:8px;margin-top:10px;border:0;background:transparent;padding:0;color:var(--pt-fg);font-size:13px}
.pt-switch-track{position:relative;width:32px;height:18px;border-radius:9px;background:#c9c9d4}
.pt-switch[aria-checked="true"] .pt-switch-track{background:var(--pt-accent)}
.pt-switch-knob{position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:7px;background:#fff;transition:left .12s}
.pt-switch[aria-checked="true"] .pt-switch-knob{left:16px}
.pt-list{flex:1;overflow:auto;padding:8px 10px}
.pt-row{display:flex;gap:12px;align-items:flex-start;width:100%;text-align:left;border:1px solid transparent;background:transparent;border-radius:12px;padding:10px;margin-bottom:4px;color:var(--pt-fg)}
.pt-row:hover{background:var(--pt-bg-soft)}
.pt-row[data-selected="true"]{border-color:var(--pt-accent);background:var(--pt-bg-soft)}
.pt-row[data-resolved="true"]{opacity:.7}
.pt-row-pin{display:flex;flex:none;width:26px;height:26px;border-radius:13px 13px 13px 3px;color:#fff;font-size:12px;font-weight:700;align-items:center;justify-content:center}
.pt-row-main{min-width:0;flex:1}
.pt-row-first{display:block;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pt-row-foot{display:flex;gap:8px;align-items:center;margin-top:4px;font-size:12px;color:var(--pt-muted)}
.pt-detached{border-top:1px solid var(--pt-border);background:var(--pt-bg-soft);padding:10px 14px}
.pt-detached-title{font-size:13px;font-weight:600}


/* ---- thread popover v2: two-row header, meta strip, hover actions, inline composer (8px grid) ---- */
.pt-pop{width:400px;min-width:360px;max-width:calc(100vw - 16px)}
.pt-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 8px 4px}
.pt-nav,.pt-bar-actions{display:flex;align-items:center;gap:2px;flex:none}
.pt-nav{margin-right:0}
.pt-pos{margin-left:4px;font-size:12px;font-weight:500;color:var(--pt-muted);font-variant-numeric:tabular-nums}
.pt-icon-btn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border:0;background:transparent;border-radius:8px;color:var(--pt-muted);line-height:1;padding:0}
.pt-icon-btn:hover:not(:disabled){background:var(--pt-bg-soft);color:var(--pt-fg)}
.pt-icon-btn:disabled{opacity:.35;cursor:default}
.pt-icon-btn.pt-small{width:24px;height:24px;border-radius:6px}
.pt-resolve[data-resolved="false"]:hover{background:var(--pt-ok-bg);color:var(--pt-ok)}
.pt-resolve[data-resolved="true"]{color:var(--pt-ok)}
.pt-meta{display:flex;align-items:center;gap:6px;min-width:0;padding:0 12px 8px;font-size:12px;border-bottom:1px solid var(--pt-border)}
.pt-num{flex:none;font-weight:700;color:var(--pt-fg)}
.pt-meta .pt-chip{flex:none}
.pt-ellipsis{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pt-links{display:flex;min-width:0;flex:0 1 auto;gap:4px}
.pt-extlink{display:inline-flex;align-items:center;gap:4px;min-width:0;max-width:150px;height:20px;padding:0 6px;border:1px solid var(--pt-border);border-radius:6px;color:var(--pt-accent);font-size:12px;font-weight:600;text-decoration:none}
.pt-extlink svg{flex:none;width:12px;height:12px}
.pt-extlink:hover{background:var(--pt-bg-soft)}
.pt-tag{display:inline-flex;min-width:0;flex:0 1 auto;height:20px;align-items:center;max-width:120px;padding:0 6px;border:1px solid var(--pt-border);border-radius:6px;color:var(--pt-muted);font-size:11px}
.pt-tag-el{flex:1 1 0;max-width:none;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.pt-copied{flex:none;margin-left:auto;font-size:11px;color:var(--pt-ok)}
.pt-menu-wrap{position:relative}
.pt-menu{position:absolute;right:0;top:32px;z-index:3;min-width:208px;padding:4px;background:var(--pt-bg);border:1px solid var(--pt-border);border-radius:10px;box-shadow:var(--pt-shadow)}
.pt-menu-item{display:flex;align-items:center;gap:8px;width:100%;padding:6px 8px;border:0;border-radius:6px;background:transparent;color:var(--pt-fg);font-size:13px;text-align:left}
.pt-menu-item:hover{background:var(--pt-bg-soft)}
.pt-menu-item[data-danger="true"]{color:#d33a31}
.pt-menu-item svg{flex:none;color:var(--pt-muted)}
.pt-comment{position:relative;padding:8px 0}
.pt-comments{padding:4px 12px}
.pt-comment-actions{position:absolute;top:6px;right:0;display:flex;gap:2px;opacity:0;transition:opacity .12s}
.pt-comment:hover .pt-comment-actions,.pt-comment:focus-within .pt-comment-actions{opacity:1}
.pt-comment-main{padding-right:52px}
.pt-composer-wrap{padding:8px 12px 12px;border-top:1px solid var(--pt-border)}
.pt-composer-wrap .pt-error{padding:0 0 6px}
.pt-composer{position:relative;display:block;padding:0;border:0}
.pt-textarea{display:block;width:100%;min-height:36px;max-height:120px;padding:8px 40px 8px 12px;border-radius:12px;line-height:20px;overflow-y:auto}
.pt-send{position:absolute;right:5px;bottom:5px;display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border:0;border-radius:8px;background:var(--pt-accent);color:var(--pt-accent-fg)}
.pt-send:disabled{background:var(--pt-bg-soft);color:var(--pt-muted);cursor:default}
.pt-foot{padding:8px 12px}

@media (prefers-reduced-motion:no-preference){
  .pt-pop{animation:pt-pop-in .14s cubic-bezier(.2,.8,.2,1)}
  .pt-pin{animation:pt-drop .32s cubic-bezier(.34,1.56,.64,1)}
  @keyframes pt-pop-in{from{opacity:0;transform:translateY(6px) scale(.98)}to{opacity:1;transform:none}}
  @keyframes pt-drop{from{opacity:0;transform:translateY(-14px) scale(.6)}to{opacity:1;transform:none}}
}
`;

export function injectStyles(doc: Document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  doc.head.appendChild(style);
}
