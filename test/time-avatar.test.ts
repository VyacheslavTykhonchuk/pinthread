import { colorFor, initials } from '../src/core/avatar';
import { relativeTime } from '../src/core/time';

describe('relativeTime', () => {
  const now = Date.parse('2026-12-04T12:00:00Z');
  it.each([
    ['2026-12-04T11:59:40Z', 'just now'],
    ['2026-12-04T11:55:00Z', '5m ago'],
    ['2026-12-04T09:00:00Z', '3h ago'],
    ['2026-12-02T12:00:00Z', '2d ago'],
  ])('%s -> %s', (iso, expected) => expect(relativeTime(iso, now)).toBe(expected));

  it('falls back to a short date after a week and tolerates garbage', () => {
    expect(relativeTime('2026-11-01T00:00:00Z', now)).toMatch(/\d/);
    expect(relativeTime('nope', now)).toBe('');
    expect(relativeTime('2026-12-04T13:00:00Z', now)).toBe('just now');
  });
});

describe('avatar helpers', () => {
  it('builds initials from names, emails and single words', () => {
    expect(initials('Ada Lovelace')).toBe('AL');
    expect(initials('grace')).toBe('G');
    expect(initials('first.last@example.com')).toBe('FC');
    expect(initials('   ')).toBe('?');
  });
  it('gives a stable colour per id', () => {
    expect(colorFor('user-1')).toBe(colorFor('user-1'));
    expect(colorFor('user-1')).toMatch(/^#[0-9a-f]{6}$/);
  });
});
