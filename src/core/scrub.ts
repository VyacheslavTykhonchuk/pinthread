/**
 * PII scrubbing for everything captured from the page (comment context, text snippets, URLs). Runs in the browser
 * before anything is sent. Configurable: add patterns, change the replacement, or swap the whole function.
 */

export interface ScrubberOptions {
  /** Extra patterns to remove. Global flag is added when missing. */
  readonly patterns?: readonly { readonly pattern: RegExp; readonly replacement: string }[];
  /** Turn off the built-in patterns (emails, phone numbers, long digit runs, tokens). Default false. */
  readonly disableDefaults?: boolean;
}

export interface Scrubber {
  /** Scrub free text. */
  text(value: string): string;
  /** Scrub a URL: keeps origin and path, keeps query parameter NAMES, drops values and the hash. */
  url(value: string): string;
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE = /(?<![\w])\+?\d[\d\s().-]{7,}\d(?![\w])/g;
const LONG_DIGITS = /\b\d{9,}\b/g;
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/-]{12,}=*/gi;
const SECRET_LIKE = /\b(?:sk|pk|ghp|gho|xox[abp])[-_][A-Za-z0-9_-]{16,}\b/g;

const DEFAULTS: readonly { pattern: RegExp; replacement: string }[] = [
  { pattern: JWT, replacement: '[token]' },
  { pattern: BEARER, replacement: 'Bearer [token]' },
  { pattern: SECRET_LIKE, replacement: '[token]' },
  { pattern: EMAIL, replacement: '[email]' },
  { pattern: LONG_DIGITS, replacement: '[number]' },
  { pattern: PHONE, replacement: '[phone]' },
];

const withGlobal = (re: RegExp): RegExp => (re.global ? re : new RegExp(re.source, `${re.flags}g`));

export function createScrubber(options: ScrubberOptions = {}): Scrubber {
  const rules = [
    ...(options.disableDefaults ? [] : DEFAULTS),
    ...(options.patterns ?? []).map((r) => ({
      pattern: withGlobal(r.pattern),
      replacement: r.replacement,
    })),
  ];
  const text = (value: string): string =>
    rules.reduce((acc, r) => acc.replace(r.pattern, r.replacement), value);
  const url = (value: string): string => {
    try {
      const parsed = new URL(value, 'http://placeholder.invalid');
      const names = [...new Set([...parsed.searchParams.keys()])];
      const base = value.startsWith('/') ? parsed.pathname : `${parsed.origin}${parsed.pathname}`;
      return text(names.length ? `${base}?${names.map((n) => `${n}=[redacted]`).join('&')}` : base);
    } catch {
      return text(value.split(/[?#]/)[0] ?? '');
    }
  };
  return { text, url };
}

export const defaultScrubber: Scrubber = createScrubber();
