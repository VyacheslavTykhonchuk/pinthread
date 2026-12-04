import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

const valid = {
  PINTHREAD_URL: 'http://localhost:4000/',
  PINTHREAD_AGENT_TOKEN: 'tok',
  PINTHREAD_AGENT_ID: 'bot',
  PINTHREAD_AGENT_NAME: 'Bot',
};

describe('loadConfig', () => {
  it('reads and normalizes the env', () => {
    expect(loadConfig(valid)).toEqual({
      baseUrl: 'http://localhost:4000',
      token: 'tok',
      agentId: 'bot',
      agentName: 'Bot',
    });
  });

  it('names every missing variable', () => {
    expect(() => loadConfig({ PINTHREAD_URL: 'http://x' })).toThrow(
      /PINTHREAD_AGENT_TOKEN, PINTHREAD_AGENT_ID, PINTHREAD_AGENT_NAME/,
    );
  });

  it('treats blank values as missing', () => {
    expect(() => loadConfig({ ...valid, PINTHREAD_AGENT_TOKEN: '  ' })).toThrow(
      /PINTHREAD_AGENT_TOKEN/,
    );
  });

  it('rejects a URL without a scheme', () => {
    expect(() => loadConfig({ ...valid, PINTHREAD_URL: 'localhost:4000' })).toThrow(/http/);
  });
});
