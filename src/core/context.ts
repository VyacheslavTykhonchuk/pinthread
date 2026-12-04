import { computeSelector, type AnchorOptions } from './anchor';
import { defaultScrubber, type Scrubber } from './scrub';
import type { AppInfo, ThreadContext } from './types';

export interface CaptureOptions extends AnchorOptions {
  /** Route template of the current page when the host app knows it, for example `/projects/:id`. */
  readonly route?: string;
  readonly app?: AppInfo;
  readonly scrubber?: Scrubber;
  /** Computed style properties to record. */
  readonly styleProperties?: readonly string[];
  readonly now?: () => Date;
}

const DEFAULT_STYLES: readonly string[] = [
  'display',
  'position',
  'color',
  'background-color',
  'font-size',
  'font-weight',
  'width',
  'height',
];

const IMPLICIT_ROLES: Record<string, string> = {
  button: 'button',
  a: 'link',
  nav: 'navigation',
  main: 'main',
  header: 'banner',
  footer: 'contentinfo',
  table: 'table',
  td: 'cell',
  th: 'columnheader',
  h1: 'heading',
  h2: 'heading',
  h3: 'heading',
  img: 'img',
};

interface FiberLike {
  readonly type?: unknown;
  readonly return?: FiberLike | null;
  readonly _debugSource?: { readonly fileName?: string; readonly lineNumber?: number } | null;
}

/** React component name and source location, when the page runs a dev build or carries data attributes. Never throws. */
export function readReactInfo(el: Element): {
  component?: string;
  sourceFile?: string;
  sourceLine?: number;
} {
  const attrComponent = el.closest('[data-component]')?.getAttribute('data-component');
  const attrSource = el.closest('[data-source]')?.getAttribute('data-source');
  const result: { component?: string; sourceFile?: string; sourceLine?: number } = {};
  if (attrComponent) result.component = attrComponent.slice(0, 120);
  if (attrSource) {
    const match = /^(.*?)(?::(\d+))?(?::\d+)?$/.exec(attrSource);
    if (match?.[1]) result.sourceFile = match[1].slice(0, 300);
    if (match?.[2]) result.sourceLine = Number(match[2]);
  }
  try {
    const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$'));
    let fiber = key ? ((el as unknown as Record<string, FiberLike>)[key] ?? null) : null;
    let hops = 0;
    while (fiber && hops < 40) {
      const type = fiber.type;
      if (typeof type === 'function' || (typeof type === 'object' && type !== null)) {
        const named = type as { displayName?: string; name?: string };
        const name = named.displayName ?? named.name;
        // Production builds minify names to one or two letters: not useful for an agent or a person, skip them.
        if (name && name.length > 2 && !result.component) result.component = name;
        const source = fiber._debugSource;
        if (name && name.length > 2 && source?.fileName && !result.sourceFile) {
          result.sourceFile = source.fileName.slice(0, 300);
          if (typeof source.lineNumber === 'number') result.sourceLine = source.lineNumber;
        }
        if (result.component && (result.sourceFile || hops > 8)) break;
      }
      fiber = fiber.return ?? null;
      hops += 1;
    }
  } catch {
    // production builds and unknown React versions simply give no component info
  }
  return result;
}

function domPath(el: Element, depth = 8): string {
  const parts: string[] = [];
  let node: Element | null = el;
  while (node && parts.length < depth && node !== node.ownerDocument.documentElement) {
    parts.unshift(node.tagName.toLowerCase());
    node = node.parentElement;
  }
  return parts.join(' > ');
}

const SKIP_TEXT =
  'textarea, select, input, option, script, style, noscript, [contenteditable=""], [contenteditable="true"], [role="textbox"]';

/** Visible text of an element WITHOUT anything typed or editable inside it (field values, textarea content, editable text). */
function safeText(el: Element, limit: number): string {
  const doc = el.ownerDocument;
  const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let out = '';
  for (let node = walker.nextNode(); node && out.length < limit * 2; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (parent?.closest(SKIP_TEXT)) continue;
    out += `${node.textContent ?? ''} `;
  }
  return out.replace(/\s+/g, ' ').trim();
}

function snippet(el: Element, scrubber: Scrubber): string | undefined {
  if (el.closest(SKIP_TEXT)) return undefined;
  const text = safeText(el, 120);
  return text ? scrubber.text(text.slice(0, 120)) : undefined;
}

/**
 * Everything an AI agent needs about the element a comment is pinned to, scrubbed. Input values, textarea content and
 * contenteditable text are never read.
 */
export function captureContext(el: Element, options: CaptureOptions = {}): ThreadContext {
  const scrubber = options.scrubber ?? defaultScrubber;
  const doc = el.ownerDocument;
  const win = doc.defaultView;
  const rect = el.getBoundingClientRect();
  const tag = el.tagName.toLowerCase();
  const styles = win ? win.getComputedStyle(el) : null;
  const computed: Record<string, string> = {};
  if (styles) {
    for (const prop of options.styleProperties ?? DEFAULT_STYLES) {
      const value = styles.getPropertyValue(prop);
      if (value) computed[prop] = scrubber.text(value).slice(0, 80);
    }
  }
  const selection = win?.getSelection();
  const selected =
    selection && !selection.isCollapsed && el.contains(selection.anchorNode)
      ? scrubber.text(selection.toString().trim().slice(0, 300))
      : undefined;
  const react = readReactInfo(el);
  const ariaLabel = el.getAttribute('aria-label');
  const role = el.getAttribute('role') ?? IMPLICIT_ROLES[tag];
  const text = snippet(el, scrubber);
  const app = options.app;
  return {
    pageUrl: scrubber.url(win?.location.href ?? ''),
    ...(options.route ? { route: options.route } : {}),
    selector: computeSelector(el, options),
    tag,
    ...(role ? { role } : {}),
    ...(ariaLabel ? { ariaLabel: scrubber.text(ariaLabel).slice(0, 120) } : {}),
    ...(text ? { textSnippet: text } : {}),
    domPath: domPath(el),
    ...(react.component ? { component: react.component } : {}),
    ...(react.sourceFile ? { sourceFile: react.sourceFile } : {}),
    ...(react.sourceLine !== undefined ? { sourceLine: react.sourceLine } : {}),
    boundingBox: {
      x: Math.round(rect.left + (win?.scrollX ?? 0)),
      y: Math.round(rect.top + (win?.scrollY ?? 0)),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    },
    viewport: { width: win?.innerWidth ?? 0, height: win?.innerHeight ?? 0 },
    ...(Object.keys(computed).length ? { computedStyles: computed } : {}),
    ...(app && Object.keys(app).length ? { app } : {}),
    userAgent: (win?.navigator.userAgent ?? '').slice(0, 300),
    capturedAt: (options.now?.() ?? new Date()).toISOString(),
    ...(selected ? { selectedText: selected } : {}),
  };
}
