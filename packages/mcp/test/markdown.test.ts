import { describe, expect, it } from 'vitest';
import { threadToMarkdown } from '../src/markdown.js';
import type { PinThread } from '../src/types.js';
import { thread } from './helpers.js';

describe('threadToMarkdown', () => {
  const md = threadToMarkdown(thread);

  it('has the stable headings', () => {
    expect(md).toContain('# Thread 3 on /checkout\n');
    expect(md).toContain('\n## Context\n');
    expect(md).toContain('\n## Conversation\n');
  });

  it('lists the context as bullets', () => {
    expect(md).toContain('- Page URL: https://app.example.test/checkout');
    expect(md).toContain('- Selector: `#pay`');
    expect(md).toContain('- Source: src/PayButton.tsx:12');
    expect(md).toContain('- Component: PayButton');
    expect(md).toContain('- Bounding box: x=1 y=2 120x40px, viewport 1280x800');
    expect(md).toContain('- Environment: staging');
    expect(md).toContain('- Commit: abc123');
  });

  it('marks agents with an AI badge and shows time', () => {
    expect(md).toContain('### Ada - 2026-01-01T10:00:00.000Z');
    expect(md).toContain('### Fixer [AI] - 2026-01-01T10:05:00.000Z');
    expect(md).toContain('The pay button is cut off');
  });

  it('shows status events and artifacts', () => {
    const out = threadToMarkdown({
      ...thread,
      status: 'fix_ready',
      artifacts: [{ kind: 'pull_request', url: 'https://git.example.test/pr/1', label: '#1' }],
      comments: [
        ...thread.comments,
        {
          id: 'c3',
          author: { id: 'a1', name: 'Fixer', kind: 'agent' },
          body: 'Fix ready',
          createdAt: '2026-01-01T11:00:00.000Z',
          event: { status: 'fix_ready' },
        },
      ],
    });
    expect(out).toContain('Status: fix_ready');
    expect(out).toContain('- pull_request: #1 https://git.example.test/pr/1');
    expect(out).toContain('_Status changed to fix_ready._');
  });

  it('works without context', () => {
    const bare = { ...thread, context: undefined } as unknown as PinThread;
    expect(threadToMarkdown(bare)).toContain('- Selector: #pay');
  });
});
