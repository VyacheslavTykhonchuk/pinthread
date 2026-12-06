import type { PinAnchor } from './types';

export interface AnchorOptions {
  /** Attributes that identify an element across deploys, tried in order. Default: data-pinthread-id, data-testid, data-cy, id. */
  readonly anchorAttributes?: readonly string[];
  /** Elements inside this root are never anchored (the pinthread UI itself). */
  readonly ignoreRoot?: Element | null;
  /** Max path segments when no identifying attribute is found. Default 8. */
  readonly maxDepth?: number;
}

export const DEFAULT_ANCHOR_ATTRIBUTES: readonly string[] = [
  'data-pinthread-id',
  'data-testid',
  'data-cy',
  'id',
];

const cssEscape = (value: string): string =>
  typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(value)
    : value.replace(/[^a-zA-Z0-9_-]/g, (c) => `\\${c}`);

function isUnique(doc: Document, selector: string): boolean {
  try {
    return doc.querySelectorAll(selector).length === 1;
  } catch {
    return false;
  }
}

function attributeSelector(el: Element, attributes: readonly string[]): string | null {
  for (const attr of attributes) {
    const value = el.getAttribute(attr);
    if (!value) continue;
    const selector =
      attr === 'id' ? `#${cssEscape(value)}` : `[${attr}="${value.replace(/["\\]/g, '\\$&')}"]`;
    if (isUnique(el.ownerDocument, selector)) return selector;
  }
  return null;
}

function segment(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const parent = el.parentElement;
  if (!parent) return tag;
  const same = Array.from(parent.children).filter((child) => child.tagName === el.tagName);
  return same.length === 1 ? tag : `${tag}:nth-of-type(${same.indexOf(el) + 1})`;
}

/**
 * A selector that survives re-renders: the nearest identifying attribute (unique in the document), then a short
 * tag path below it. Class names are never used (they change with styling and builds).
 */
export function computeSelector(el: Element, options: AnchorOptions = {}): string {
  const attributes = options.anchorAttributes ?? DEFAULT_ANCHOR_ATTRIBUTES;
  const maxDepth = options.maxDepth ?? 8;
  const path: string[] = [];
  let node: Element | null = el;
  while (node && node !== node.ownerDocument.documentElement && path.length < maxDepth) {
    const own = attributeSelector(node, attributes);
    if (own) {
      path.unshift(own);
      return path.join(' > ');
    }
    path.unshift(segment(node));
    node = node.parentElement;
  }
  return `body > ${path.join(' > ')}`.replace(/^body > body > /, 'body > ');
}

export function resolveElement(selector: string, doc: Document): Element | null {
  try {
    return doc.querySelector(selector);
  } catch {
    return null;
  }
}

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

/** Anchor a click: selector of the element plus the click position inside its box (0..1) and in the page. */
export function anchorFromPoint(
  el: Element,
  client: { readonly x: number; readonly y: number },
  options: AnchorOptions = {},
): PinAnchor {
  const rect = el.getBoundingClientRect();
  const win = el.ownerDocument.defaultView;
  const scrollX = win?.scrollX ?? 0;
  const scrollY = win?.scrollY ?? 0;
  return {
    selector: computeSelector(el, options),
    offsetX: rect.width > 0 ? clamp01((client.x - rect.left) / rect.width) : 0,
    offsetY: rect.height > 0 ? clamp01((client.y - rect.top) / rect.height) : 0,
    pageX: Math.round(client.x + scrollX),
    pageY: Math.round(client.y + scrollY),
  };
}

export interface PinPosition {
  /** Document coordinates (px from the page origin). */
  readonly x: number;
  readonly y: number;
  /** True when the element is gone or has no box: the position is the stored page fallback. */
  readonly detached: boolean;
}

/**
 * Document-space origin of the pinthread root (it is absolutely positioned at the body's origin). Measuring against it,
 * not against window scroll, keeps pins right when a modal library freezes the page (body position:fixed + negative top).
 */
export function rootOrigin(doc: Document): { readonly x: number; readonly y: number } {
  const root = doc.querySelector('[data-pinthread-root]');
  const win = doc.defaultView;
  if (root) {
    const rect = root.getBoundingClientRect();
    return { x: -rect.left || 0, y: -rect.top || 0 };
  }
  return { x: win?.scrollX ?? 0, y: win?.scrollY ?? 0 };
}

/** Where to draw a pin now. Follows the element when it exists and is laid out; otherwise detached at the stored point. */
export function pinPosition(anchor: PinAnchor, doc: Document): PinPosition {
  const el = resolveElement(anchor.selector, doc);
  if (el) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 || rect.height > 0) {
      const origin = rootOrigin(doc);
      return {
        x: rect.left + origin.x + anchor.offsetX * rect.width,
        y: rect.top + origin.y + anchor.offsetY * rect.height,
        detached: false,
      };
    }
  }
  return { x: anchor.pageX, y: anchor.pageY, detached: true };
}
