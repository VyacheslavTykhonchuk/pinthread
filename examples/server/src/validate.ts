export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export const MAX_CONTEXT_BYTES = 16 * 1024;
export const MAX_CONTEXT_STRING = 2000;
const MAX_STYLE_ENTRIES = 50;

const ARTIFACT_KINDS = [
  'pull_request',
  'commit',
  'screenshot_before',
  'screenshot_after',
  'deploy',
  'link',
] as const;
const MAX_ARTIFACTS = 10;
const MAX_ARTIFACT_URL = 500;
const MAX_ARTIFACT_LABEL = 120;

export interface Artifact {
  kind: string;
  url?: string;
  label?: string;
}

export function parseArtifacts(value: unknown): Artifact[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new HttpError(400, 'artifacts must be an array');
  if (value.length > MAX_ARTIFACTS)
    throw new HttpError(400, `artifacts must have at most ${MAX_ARTIFACTS} items`);
  return value.map((item, index): Artifact => {
    if (!isRecord(item)) throw new HttpError(400, `artifacts[${index}] must be an object`);
    const { kind, url, label } = item;
    if (typeof kind !== 'string' || !(ARTIFACT_KINDS as readonly string[]).includes(kind))
      throw new HttpError(
        400,
        `artifacts[${index}].kind must be one of ${ARTIFACT_KINDS.join(', ')}`,
      );
    const out: Artifact = { kind };
    if (url !== undefined) {
      if (typeof url !== 'string' || url.length > MAX_ARTIFACT_URL)
        throw new HttpError(
          400,
          `artifacts[${index}].url must be a string of at most ${MAX_ARTIFACT_URL} characters`,
        );
      let protocol = '';
      try {
        protocol = new URL(url).protocol;
      } catch {
        // falls through to the error below
      }
      if (protocol !== 'http:' && protocol !== 'https:')
        throw new HttpError(400, `artifacts[${index}].url must be an http(s) URL`);
      out.url = url;
    }
    if (label !== undefined) {
      if (typeof label !== 'string' || label.length > MAX_ARTIFACT_LABEL)
        throw new HttpError(
          400,
          `artifacts[${index}].label must be a string of at most ${MAX_ARTIFACT_LABEL} characters`,
        );
      out.label = label;
    }
    return out;
  });
}

const REQUIRED_STRINGS = [
  'pageUrl',
  'selector',
  'tag',
  'domPath',
  'userAgent',
  'capturedAt',
] as const;
const OPTIONAL_STRINGS = [
  'route',
  'role',
  'ariaLabel',
  'textSnippet',
  'component',
  'sourceFile',
  'selectedText',
] as const;

function str(value: unknown, path: string): string {
  if (typeof value !== 'string') throw new HttpError(400, `context.${path} must be a string`);
  if (value.length > MAX_CONTEXT_STRING)
    throw new HttpError(400, `context.${path} must be at most ${MAX_CONTEXT_STRING} characters`);
  return value;
}

function finite(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value))
    throw new HttpError(400, `context.${path} must be a finite number`);
  return value;
}

function numberBox<K extends string>(
  value: unknown,
  path: string,
  keys: readonly K[],
): Record<K, number> {
  if (!isRecord(value)) throw new HttpError(400, `context.${path} must be an object`);
  const out = {} as Record<K, number>;
  for (const key of keys) out[key] = finite(value[key], `${path}.${key}`);
  return out;
}

/**
 * Validate a thread context and keep only known keys (allow-list). Throws 400 on anything that is not an
 * object, is bigger than 16 KB serialized, or has a wrong-typed or over-long field.
 */
export function parseContext(value: unknown): Record<string, unknown> | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) throw new HttpError(400, 'context must be an object');
  if (Buffer.byteLength(JSON.stringify(value), 'utf8') > MAX_CONTEXT_BYTES)
    throw new HttpError(400, 'context must be at most 16 KB');
  const out: Record<string, unknown> = {};
  for (const key of REQUIRED_STRINGS) out[key] = str(value[key], key);
  for (const key of OPTIONAL_STRINGS) if (value[key] !== undefined) out[key] = str(value[key], key);
  if (value.sourceLine !== undefined) out.sourceLine = finite(value.sourceLine, 'sourceLine');
  out.boundingBox = numberBox(value.boundingBox, 'boundingBox', ['x', 'y', 'width', 'height']);
  out.viewport = numberBox(value.viewport, 'viewport', ['width', 'height']);
  if (value.computedStyles !== undefined) {
    if (!isRecord(value.computedStyles))
      throw new HttpError(400, 'context.computedStyles must be an object');
    const entries = Object.entries(value.computedStyles);
    if (entries.length > MAX_STYLE_ENTRIES)
      throw new HttpError(
        400,
        `context.computedStyles must have at most ${MAX_STYLE_ENTRIES} entries`,
      );
    out.computedStyles = Object.fromEntries(
      entries.map(([k, v]) => [str(k, 'computedStyles key'), str(v, `computedStyles.${k}`)]),
    );
  }
  if (value.app !== undefined) {
    if (!isRecord(value.app)) throw new HttpError(400, 'context.app must be an object');
    const app: Record<string, string> = {};
    for (const key of ['name', 'env', 'version', 'commit'] as const)
      if (value.app[key] !== undefined) app[key] = str(value.app[key], `app.${key}`);
    out.app = app;
  }
  return out;
}
