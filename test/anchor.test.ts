import {
  anchorFromPoint,
  computeSelector,
  pinPosition,
  resolveElement,
  rootOrigin,
} from '../src/core/anchor';

function box(el: Element, rect: { left: number; top: number; width: number; height: number }) {
  el.getBoundingClientRect = () =>
    ({
      ...rect,
      right: rect.left + rect.width,
      bottom: rect.top + rect.height,
      x: rect.left,
      y: rect.top,
      toJSON: () => ({}),
    }) as DOMRect;
}

beforeEach(() => {
  document.body.innerHTML = `
    <main>
      <section data-testid="pricing">
        <table><tbody>
          <tr><td>a</td><td>b</td></tr>
          <tr><td>c</td><td id="target" class="css-1x2y3z">d</td></tr>
        </tbody></table>
      </section>
      <button class="a">one</button><button class="a">two</button>
    </main>`;
});

describe('computeSelector', () => {
  it('uses a unique id when there is one', () => {
    expect(computeSelector(document.getElementById('target')!)).toBe('#target');
  });

  it('prefers the nearest identifying attribute and a short path below it', () => {
    document.getElementById('target')!.removeAttribute('id');
    const selector = computeSelector(document.querySelectorAll('td')[3]!);
    expect(selector.startsWith('[data-testid="pricing"]')).toBe(true);
    expect(selector).toContain('tr:nth-of-type(2)');
    expect(selector).toContain('td:nth-of-type(2)');
    expect(resolveElement(selector, document)).toBe(document.querySelectorAll('td')[3]);
  });

  it('never uses class names, and numbers siblings of the same tag', () => {
    const second = document.querySelectorAll('button')[1]!;
    const selector = computeSelector(second);
    expect(selector).not.toContain('.a');
    expect(selector).toContain('button:nth-of-type(2)');
    expect(resolveElement(selector, document)).toBe(second);
  });

  it('honours custom anchor attributes', () => {
    document.querySelector('main')!.setAttribute('data-anchor', 'root');
    expect(
      computeSelector(document.querySelector('button')!, { anchorAttributes: ['data-anchor'] }),
    ).toBe('[data-anchor="root"] > button:nth-of-type(1)');
  });

  it('escapes odd attribute values and survives an invalid selector', () => {
    document.body.innerHTML = "<div data-testid='a\"b\\c'><span></span></div>";
    const selector = computeSelector(document.querySelector('span')!);
    expect(resolveElement(selector, document)).toBe(document.querySelector('span'));
    expect(resolveElement('::: not a selector', document)).toBeNull();
  });
});

describe('anchorFromPoint and pinPosition', () => {
  it('stores the click inside the element box and follows the element after it moves', () => {
    const el = document.getElementById('target')!;
    box(el, { left: 100, top: 200, width: 200, height: 40 });
    const anchor = anchorFromPoint(el, { x: 150, y: 220 });
    expect(anchor.offsetX).toBeCloseTo(0.25);
    expect(anchor.offsetY).toBeCloseTo(0.5);
    expect(anchor.pageX).toBe(150);
    expect(pinPosition(anchor, document)).toEqual({ x: 150, y: 220, detached: false });
    box(el, { left: 400, top: 500, width: 100, height: 100 });
    expect(pinPosition(anchor, document)).toEqual({ x: 425, y: 550, detached: false });
  });

  it('clamps clicks outside the box and handles zero-size boxes', () => {
    const el = document.getElementById('target')!;
    box(el, { left: 10, top: 10, width: 100, height: 20 });
    const anchor = anchorFromPoint(el, { x: 900, y: -50 });
    expect(anchor.offsetX).toBe(1);
    expect(anchor.offsetY).toBe(0);
    box(el, { left: 0, top: 0, width: 0, height: 0 });
    expect(anchorFromPoint(el, { x: 5, y: 5 }).offsetX).toBe(0);
  });

  it('reports detached at the stored page point when the element is gone or not laid out', () => {
    const el = document.getElementById('target')!;
    box(el, { left: 100, top: 200, width: 200, height: 40 });
    const anchor = anchorFromPoint(el, { x: 150, y: 220 });
    box(el, { left: 0, top: 0, width: 0, height: 0 });
    expect(pinPosition(anchor, document)).toEqual({ x: 150, y: 220, detached: true });
    el.remove();
    expect(pinPosition(anchor, document).detached).toBe(true);
  });
});

describe('rootOrigin', () => {
  it('measures against the pinthread root, so a frozen page (body fixed, negative top) still places pins right', () => {
    const root = document.createElement('div');
    root.setAttribute('data-pinthread-root', '');
    document.body.appendChild(root);
    box(root, { left: 0, top: -300, width: 0, height: 0 });
    expect(rootOrigin(document)).toEqual({ x: 0, y: 300 });
    const el = document.getElementById('target')!;
    box(el, { left: 100, top: 200, width: 200, height: 40 });
    const anchor = { selector: '#target', offsetX: 0.5, offsetY: 0.5, pageX: 0, pageY: 0 };
    expect(pinPosition(anchor, document)).toEqual({ x: 200, y: 520, detached: false });
    root.remove();
  });
});
