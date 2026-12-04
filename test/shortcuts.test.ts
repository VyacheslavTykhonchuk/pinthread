import {
  DEFAULT_COMMENT_CHORD,
  DEFAULT_CYCLE_CHORD,
  formatChord,
  isTypingTarget,
  matchesChord,
  parseChord,
  shouldHandleShortcut,
} from '../src/core/shortcuts';

function key(init: Partial<KeyboardEventInit> & { key: string }) {
  return { code: '', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...init };
}

describe('parseChord', () => {
  it('parses modifiers and key case-insensitively', () => {
    const chord = parseChord('mod+SHIFT+c');
    expect(chord).toMatchObject({ mod: true, shift: true, alt: false, key: 'c', code: 'KeyC' });
  });

  it('parses punctuation and the plus key', () => {
    expect(parseChord('Mod+Shift+.').code).toBe('Period');
    expect(parseChord('Mod++').key).toBe('+');
  });

  it('exports usable defaults', () => {
    expect(() => parseChord(DEFAULT_COMMENT_CHORD)).not.toThrow();
    expect(() => parseChord(DEFAULT_CYCLE_CHORD)).not.toThrow();
  });

  it.each(['', '   ', 'Mod+', 'Mod+Banana', 'Foo+C', 'Mod+Shift', 'C', 'Shift+C'])(
    'rejects %j',
    (bad) => {
      expect(() => parseChord(bad)).toThrow(/Invalid chord/);
    },
  );

  it('allows a bare key only when marked', () => {
    expect(parseChord('?', { allowBare: true }).allowBare).toBe(true);
    expect(() => parseChord('?')).toThrow(/allowBare/);
  });
});

describe('matchesChord', () => {
  const comment = parseChord('Mod+Shift+C');
  const cycle = parseChord('Mod+Shift+.');

  it('uses Cmd on mac and Ctrl elsewhere', () => {
    expect(
      matchesChord(key({ key: 'C', code: 'KeyC', metaKey: true, shiftKey: true }), comment, 'mac'),
    ).toBe(true);
    expect(
      matchesChord(key({ key: 'C', code: 'KeyC', ctrlKey: true, shiftKey: true }), comment, 'mac'),
    ).toBe(false);
    expect(
      matchesChord(
        key({ key: 'C', code: 'KeyC', ctrlKey: true, shiftKey: true }),
        comment,
        'other',
      ),
    ).toBe(true);
    expect(
      matchesChord(
        key({ key: 'C', code: 'KeyC', metaKey: true, shiftKey: true }),
        comment,
        'other',
      ),
    ).toBe(false);
  });

  it('matches shifted punctuation by code', () => {
    const event = key({ key: '>', code: 'Period', metaKey: true, shiftKey: true });
    expect(matchesChord(event, cycle, 'mac')).toBe(true);
  });

  it('falls back to key when code is missing', () => {
    expect(matchesChord(key({ key: 'c', ctrlKey: true, shiftKey: true }), comment, 'other')).toBe(
      true,
    );
  });

  it('requires exact modifiers', () => {
    expect(matchesChord(key({ key: 'C', code: 'KeyC', metaKey: true }), comment, 'mac')).toBe(
      false,
    );
    expect(
      matchesChord(
        key({ key: 'C', code: 'KeyC', metaKey: true, shiftKey: true, altKey: true }),
        comment,
        'mac',
      ),
    ).toBe(false);
  });

  it('rejects a different key', () => {
    expect(
      matchesChord(key({ key: 'D', code: 'KeyD', metaKey: true, shiftKey: true }), comment, 'mac'),
    ).toBe(false);
  });
});

describe('formatChord', () => {
  it('formats for mac and other', () => {
    expect(formatChord(parseChord('Mod+Shift+C'), 'mac')).toBe('⇧⌘C');
    expect(formatChord(parseChord('Mod+Shift+C'), 'other')).toBe('Ctrl+Shift+C');
    expect(formatChord(parseChord('Mod+Shift+.'), 'other')).toBe('Ctrl+Shift+.');
    expect(formatChord(parseChord('Alt+Escape'), 'mac')).toBe('⌥Esc');
  });
});

describe('isTypingTarget', () => {
  function el(html: string): Element {
    const host = document.createElement('div');
    host.innerHTML = html;
    document.body.appendChild(host);
    return host.firstElementChild as Element;
  }

  it('detects text entry targets', () => {
    expect(isTypingTarget(el('<input type="text">'))).toBe(true);
    expect(isTypingTarget(el('<input>'))).toBe(true);
    expect(isTypingTarget(el('<textarea></textarea>'))).toBe(true);
    expect(isTypingTarget(el('<select></select>'))).toBe(true);
    expect(
      isTypingTarget(el('<div contenteditable="true"><b id="x">hi</b></div>').querySelector('#x')),
    ).toBe(true);
    expect(isTypingTarget(el('<div contenteditable>x</div>'))).toBe(true);
    expect(isTypingTarget(el('<div role="textbox">x</div>'))).toBe(true);
  });

  it('ignores non-typing targets', () => {
    expect(isTypingTarget(el('<button>x</button>'))).toBe(false);
    expect(isTypingTarget(el('<input type="checkbox">'))).toBe(false);
    expect(isTypingTarget(el('<div contenteditable="false">x</div>'))).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
    expect(isTypingTarget(document)).toBe(false);
  });

  it('never fires a matching chord while typing', () => {
    const chord = parseChord('Mod+Shift+C');
    const base = key({ key: 'C', code: 'KeyC', metaKey: true, shiftKey: true });
    expect(
      shouldHandleShortcut({ ...base, target: el('<textarea></textarea>') }, chord, 'mac'),
    ).toBe(false);
    expect(shouldHandleShortcut({ ...base, target: el('<button></button>') }, chord, 'mac')).toBe(
      true,
    );
  });
});
