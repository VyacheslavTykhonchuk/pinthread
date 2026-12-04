/** Pure keyboard-shortcut helpers: chord parsing, matching, display formatting and the "is the user typing?" guard. */

export type ShortcutPlatform = 'mac' | 'other';

export interface Chord {
  /** Cmd on macOS, Ctrl elsewhere. */
  readonly mod: boolean;
  readonly ctrl: boolean;
  readonly meta: boolean;
  readonly alt: boolean;
  readonly shift: boolean;
  /** Lower-cased key as written, for example `c`, `.`, `enter`. */
  readonly key: string;
  /** Physical key (`KeyC`, `Period`, ...) when the key has a stable one. */
  readonly code?: string | undefined;
  readonly allowBare: boolean;
}

export interface ParseChordOptions {
  /** Accept a chord without Mod / Ctrl / Meta / Alt. Off by default so a plain letter can never steal typing. */
  readonly allowBare?: boolean;
}

export const DEFAULT_COMMENT_CHORD = 'Mod+Shift+C';
export const DEFAULT_CYCLE_CHORD = 'Mod+Shift+.';

const PUNCTUATION_CODES: Readonly<Record<string, string>> = {
  '.': 'Period',
  ',': 'Comma',
  '/': 'Slash',
  ';': 'Semicolon',
  "'": 'Quote',
  '[': 'BracketLeft',
  ']': 'BracketRight',
  '\\': 'Backslash',
  '-': 'Minus',
  '=': 'Equal',
  '`': 'Backquote',
};

const NAMED_KEYS: Readonly<Record<string, { key: string; code: string; label: string }>> = {
  enter: { key: 'enter', code: 'Enter', label: 'Enter' },
  return: { key: 'enter', code: 'Enter', label: 'Enter' },
  escape: { key: 'escape', code: 'Escape', label: 'Esc' },
  esc: { key: 'escape', code: 'Escape', label: 'Esc' },
  space: { key: ' ', code: 'Space', label: 'Space' },
  tab: { key: 'tab', code: 'Tab', label: 'Tab' },
  backspace: { key: 'backspace', code: 'Backspace', label: 'Backspace' },
  delete: { key: 'delete', code: 'Delete', label: 'Del' },
  arrowup: { key: 'arrowup', code: 'ArrowUp', label: '↑' },
  arrowdown: { key: 'arrowdown', code: 'ArrowDown', label: '↓' },
  arrowleft: { key: 'arrowleft', code: 'ArrowLeft', label: '←' },
  arrowright: { key: 'arrowright', code: 'ArrowRight', label: '→' },
  plus: { key: '+', code: 'Equal', label: '+' },
};

const MODIFIER_WORDS = new Set([
  'mod',
  'cmd',
  'command',
  'ctrl',
  'control',
  'meta',
  'alt',
  'option',
  'opt',
  'shift',
]);

function codeForKey(key: string): string | undefined {
  if (/^[a-z]$/.test(key)) return `Key${key.toUpperCase()}`;
  if (/^[0-9]$/.test(key)) return `Digit${key}`;
  if (/^f([1-9]|1[0-2])$/.test(key)) return key.toUpperCase();
  return PUNCTUATION_CODES[key];
}

/** Parse `'Mod+Shift+C'`. Throws a descriptive Error for anything it cannot understand. */
export function parseChord(input: string, options: ParseChordOptions = {}): Chord {
  if (typeof input !== 'string' || input.trim() === '') {
    throw new Error('Invalid chord: expected a non-empty string such as "Mod+Shift+C".');
  }
  const text = input.trim();
  let keyToken: string;
  let modifierTokens: string[];
  if (text === '+') {
    keyToken = '+';
    modifierTokens = [];
  } else if (text.endsWith('++')) {
    keyToken = '+';
    modifierTokens = text.slice(0, -2).split('+');
  } else {
    const parts = text.split('+');
    keyToken = parts[parts.length - 1] ?? '';
    modifierTokens = parts.slice(0, -1);
  }
  if (keyToken.trim() === '' && keyToken !== ' ') {
    throw new Error(`Invalid chord "${input}": missing key after the last "+".`);
  }

  const flags = { mod: false, ctrl: false, meta: false, alt: false, shift: false };
  for (const raw of modifierTokens) {
    const word = raw.trim().toLowerCase();
    if (!MODIFIER_WORDS.has(word)) {
      throw new Error(`Invalid chord "${input}": unknown modifier "${raw}".`);
    }
    if (word === 'mod' || word === 'cmd' || word === 'command') flags.mod = true;
    else if (word === 'ctrl' || word === 'control') flags.ctrl = true;
    else if (word === 'meta') flags.meta = true;
    else if (word === 'alt' || word === 'option' || word === 'opt') flags.alt = true;
    else flags.shift = true;
  }

  const lowered = keyToken.trim().toLowerCase();
  if (MODIFIER_WORDS.has(lowered)) {
    throw new Error(`Invalid chord "${input}": "${keyToken}" is a modifier, not a key.`);
  }
  const named = NAMED_KEYS[lowered];
  let key: string;
  let code: string | undefined;
  if (named) {
    key = named.key;
    code = named.code;
  } else if (lowered.length === 1 || /^f([1-9]|1[0-2])$/.test(lowered)) {
    key = lowered;
    code = codeForKey(lowered);
  } else {
    throw new Error(`Invalid chord "${input}": unknown key "${keyToken}".`);
  }

  const allowBare = options.allowBare === true;
  if (!flags.mod && !flags.ctrl && !flags.meta && !flags.alt && !allowBare) {
    throw new Error(
      `Invalid chord "${input}": needs Mod, Ctrl, Meta or Alt (pass { allowBare: true } to allow a bare key).`,
    );
  }
  return { ...flags, key, code, allowBare };
}

/** `'mac'` on Apple platforms, otherwise `'other'`. */
export function detectPlatform(
  nav: { platform?: string; userAgent?: string } | undefined = typeof navigator === 'undefined'
    ? undefined
    : navigator,
): ShortcutPlatform {
  const hint = `${nav?.platform ?? ''} ${nav?.userAgent ?? ''}`;
  return /Mac|iPhone|iPad|iPod/i.test(hint) ? 'mac' : 'other';
}

export interface ChordEventLike {
  readonly key: string;
  readonly code?: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
}

/**
 * True when the event is exactly this chord (modifiers must match exactly). The key matches by `event.code` when the
 * browser provides it (Shift turns `.` into `>`), or by `event.key` as a fallback / for other keyboard layouts.
 */
export function matchesChord(
  event: ChordEventLike,
  chord: Chord,
  platform: ShortcutPlatform,
): boolean {
  const wantMeta = chord.meta || (chord.mod && platform === 'mac');
  const wantCtrl = chord.ctrl || (chord.mod && platform !== 'mac');
  if (event.metaKey !== wantMeta) return false;
  if (event.ctrlKey !== wantCtrl) return false;
  if (event.altKey !== chord.alt) return false;
  if (event.shiftKey !== chord.shift) return false;
  if (chord.code && event.code && event.code === chord.code) return true;
  return event.key.toLowerCase() === chord.key;
}

function keyLabel(chord: Chord): string {
  const named = Object.values(NAMED_KEYS).find(
    (entry) => entry.key === chord.key && chord.key !== '+',
  );
  if (named) return named.label;
  return chord.key.toUpperCase();
}

/** Display string: `⌃⌥⇧⌘C` style on macOS, `Ctrl+Alt+Shift+C` elsewhere. */
export function formatChord(chord: Chord, platform: ShortcutPlatform): string {
  const key = keyLabel(chord);
  if (platform === 'mac') {
    const symbols = [
      chord.ctrl ? '⌃' : '',
      chord.alt ? '⌥' : '',
      chord.shift ? '⇧' : '',
      chord.mod || chord.meta ? '⌘' : '',
    ].join('');
    return `${symbols}${key}`;
  }
  const parts = [
    chord.ctrl || chord.mod ? 'Ctrl' : '',
    chord.meta ? 'Meta' : '',
    chord.alt ? 'Alt' : '',
    chord.shift ? 'Shift' : '',
    key,
  ].filter(Boolean);
  return parts.join('+');
}

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'radio',
  'submit',
  'reset',
  'range',
  'color',
  'image',
  'file',
]);
const TEXT_ROLES = new Set(['textbox', 'searchbox', 'combobox']);

/** True when keystrokes on this target are text entry. Shortcuts must not fire there, even with modifiers. */
export function isTypingTarget(target: EventTarget | null): boolean {
  const node = target as { nodeType?: number; parentElement?: Element | null } | null;
  if (!node || typeof node.nodeType !== 'number') return false;
  let element: Element | null =
    node.nodeType === 1 ? (target as Element) : (node.parentElement ?? null);
  while (element) {
    const tag = element.tagName.toLowerCase();
    if (tag === 'textarea' || tag === 'select') return true;
    if (tag === 'input') {
      const type = (element.getAttribute('type') ?? 'text').toLowerCase();
      if (!NON_TEXT_INPUT_TYPES.has(type)) return true;
    }
    const editable = element.getAttribute('contenteditable');
    if (editable !== null && editable.toLowerCase() !== 'false') return true;
    const role = element.getAttribute('role');
    if (role && TEXT_ROLES.has(role.toLowerCase())) return true;
    element = element.parentElement;
  }
  return false;
}

/** Convenience for a keydown handler: chord matches and the user is not typing. */
export function shouldHandleShortcut(
  event: ChordEventLike & { readonly target: EventTarget | null },
  chord: Chord,
  platform: ShortcutPlatform,
): boolean {
  return !isTypingTarget(event.target) && matchesChord(event, chord, platform);
}
