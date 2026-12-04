export interface PinthreadMcpConfig {
  readonly baseUrl: string;
  readonly token: string;
  readonly agentId: string;
  readonly agentName: string;
}

const REQUIRED_ENV = [
  'PINTHREAD_URL',
  'PINTHREAD_AGENT_TOKEN',
  'PINTHREAD_AGENT_ID',
  'PINTHREAD_AGENT_NAME',
] as const;

/** Reads the config from environment variables. Throws one error naming every missing or invalid variable. */
export function loadConfig(env: Readonly<Record<string, string | undefined>>): PinthreadMcpConfig {
  const missing = REQUIRED_ENV.filter((key) => !env[key]?.trim());
  if (missing.length > 0) {
    throw new Error(
      `pinthread-mcp: missing environment variable${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}. ` +
        'Set PINTHREAD_URL (base URL of your pinthread server), PINTHREAD_AGENT_TOKEN, PINTHREAD_AGENT_ID and PINTHREAD_AGENT_NAME.',
    );
  }
  const baseUrl = (env['PINTHREAD_URL'] ?? '').trim();
  if (!/^https?:\/\//i.test(baseUrl)) {
    throw new Error(
      `pinthread-mcp: PINTHREAD_URL must start with http:// or https:// (got "${baseUrl}").`,
    );
  }
  return {
    baseUrl: baseUrl.replace(/\/+$/, ''),
    token: (env['PINTHREAD_AGENT_TOKEN'] ?? '').trim(),
    agentId: (env['PINTHREAD_AGENT_ID'] ?? '').trim(),
    agentName: (env['PINTHREAD_AGENT_NAME'] ?? '').trim(),
  };
}
