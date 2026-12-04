const PALETTE = [
  '#3b7ddd',
  '#1b7a4b',
  '#8458c9',
  '#d9534f',
  '#c27c0e',
  '#0f8b8d',
  '#b5446e',
  '#5a6acf',
];

/** Up to two letters from a display name. */
export function initials(name: string): string {
  const parts = name
    .trim()
    .split(/[\s.@_-]+/)
    .filter(Boolean);
  const first = parts[0]?.[0] ?? '?';
  const second = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + second).toUpperCase();
}

/** A stable colour per user id. */
export function colorFor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return PALETTE[hash % PALETTE.length] ?? '#3b7ddd';
}
