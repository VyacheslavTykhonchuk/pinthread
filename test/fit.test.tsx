import { render, screen } from '@testing-library/react';
import { useFit } from '../src/react/useFit';

function Box({ top, height }: { top: number; height: number }) {
  const fit = useFit<HTMLDivElement>([]);
  return (
    <div
      ref={(el) => {
        (fit.ref as { current: HTMLDivElement | null }).current = el;
        if (el) {
          const shift = fit.shift;
          el.getBoundingClientRect = () =>
            ({
              top: top - shift,
              bottom: top + height - shift,
              left: 0,
              right: 10,
              width: 10,
              height,
              x: 0,
              y: top - shift,
              toJSON: () => ({}),
            }) as DOMRect;
        }
      }}
      data-testid="box"
      style={fit.shift ? { transform: `translateY(-${fit.shift}px)` } : {}}
    />
  );
}

describe('useFit', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'innerHeight', { value: 600, configurable: true });
  });

  it('lifts a popover that would fall below the window by the overflow', () => {
    render(<Box top={450} height={300} />);
    expect(screen.getByTestId('box').style.transform).toBe('translateY(-158px)'); // bottom 750 -> 592
  });

  it('leaves a popover that fits alone', () => {
    render(<Box top={100} height={200} />);
    expect(screen.getByTestId('box').style.transform).toBe('');
  });

  it('never lifts it above the top edge', () => {
    render(<Box top={20} height={900} />);
    expect(screen.getByTestId('box').style.transform).toBe('translateY(-12px)'); // top 20 -> 8
  });
});
