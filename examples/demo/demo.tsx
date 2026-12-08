// A neutral demo of pinthread with an in-memory storage (nothing leaves the browser). Query: ?theme=dark|light, ?mode=full|minimised, ?open=<n>.
import * as Dialog from '@radix-ui/react-dialog';
import { createRoot } from 'react-dom/client';
import { PinThreadLayer } from '../../src';
import type { CreateThreadInput, PinComment, PinThread, PinUser, StorageAdapter } from '../../src';

const params = new URLSearchParams(location.search);
const theme = params.get('theme') === 'dark' ? 'dark' : 'light';
if (theme === 'dark') document.body.classList.add('dark');
if (params.get('mode')) {
  localStorage.setItem(
    'pinthread:dock',
    JSON.stringify({
      mode: params.get('mode'),
      corner: 'bottom-center',
      minimisedCorner: 'bottom-right',
    }),
  );
}

const ada: PinUser = { id: 'ada@example.com', name: 'ada' };
const bob: PinUser = { id: 'bob@example.com', name: 'bob' };
const claude: PinUser = { id: 'bot', name: 'Claude', kind: 'agent' };
const ago = (minutes: number): string => new Date(Date.now() - minutes * 60_000).toISOString();

const seed: PinThread[] = [
  {
    id: 't1',
    pageKey: location.pathname,
    number: 1,
    anchor: { selector: '[data-testid="title"]', offsetX: 0.3, offsetY: 0.5, pageX: 0, pageY: 0 },
    status: 'open',
    createdAt: ago(120),
    comments: [
      {
        id: 'c1',
        author: bob,
        body: 'Keep the subtitle shorter and move it under the table.',
        createdAt: ago(120),
      },
    ],
  },
  {
    id: 't2',
    pageKey: location.pathname,
    number: 2,
    anchor: {
      selector: '[data-testid="cost-cell"]',
      offsetX: 0.5,
      offsetY: 0.5,
      pageX: 0,
      pageY: 0,
    },
    status: 'open',
    createdAt: ago(75),
    externalLinks: [
      {
        label: 'TICKET-128',
        url: 'https://tracker.example.com/browse/TICKET-128?focusedCommentId=9',
      },
    ],
    context: {
      pageUrl: `${location.origin}${location.pathname}`,
      route: '/usage/:id/projects',
      selector: '[data-testid="cost-cell"]',
      tag: 'td',
      domPath: 'body > div > main > div > table > tbody > tr > td',
      textSnippet: '$3,910',
      component: 'ProjectRow',
      sourceFile: 'src/projects/ProjectRow.tsx',
      sourceLine: 48,
      boundingBox: { x: 812, y: 288, width: 112, height: 40 },
      viewport: { width: innerWidth, height: innerHeight },
      app: { name: 'demo-app', env: 'staging', commit: 'a1b2c3d' },
      userAgent: navigator.userAgent,
      capturedAt: ago(75),
    },
    comments: [
      {
        id: 'c2',
        author: ada,
        body: 'This cost jumped by 12% after I added the second deployment. Is that the extra build minutes?',
        createdAt: ago(75),
      },
      {
        id: 'c3',
        author: bob,
        body: 'Yes, the new run crosses the 4,000 minute tier. I will confirm with the pricing sheet.',
        createdAt: ago(40),
      },
    ],
  },
  {
    id: 't3',
    pageKey: location.pathname,
    number: 3,
    anchor: { selector: '[data-testid="map"]', offsetX: 0.7, offsetY: 0.5, pageX: 0, pageY: 0 },
    status: 'resolved',
    createdAt: ago(300),
    comments: [
      {
        id: 'c4',
        author: claude,
        body: 'The purple series overlaps Delta on the chart.',
        createdAt: ago(300),
      },
    ],
  },
];

class MemoryStorage implements StorageAdapter {
  private threads = [...seed];
  async list() {
    return [...this.threads];
  }
  async createThread(input: CreateThreadInput) {
    const thread: PinThread = {
      id: `t${Date.now()}`,
      pageKey: input.pageKey,
      number: this.threads.reduce((m, t) => Math.max(m, t.number), 0) + 1,
      anchor: input.anchor,
      status: 'open',
      createdAt: new Date().toISOString(),
      ...(input.context ? { context: input.context } : {}),
      comments: [
        {
          id: `c${Date.now()}`,
          author: ada,
          body: input.body,
          createdAt: new Date().toISOString(),
        },
      ],
    };
    this.threads.push(thread);
    return thread;
  }
  async reply(threadId: string, body: string) {
    const comment: PinComment = {
      id: `c${Date.now()}`,
      author: ada,
      body,
      createdAt: new Date().toISOString(),
    };
    this.threads = this.threads.map((t) =>
      t.id === threadId ? { ...t, comments: [...t.comments, comment] } : t,
    );
    return comment;
  }
  async setStatus(threadId: string, status: PinThread['status']) {
    this.threads = this.threads.map((t) => (t.id === threadId ? { ...t, status } : t));
    return this.threads.find((t) => t.id === threadId)!;
  }
  async editComment(threadId: string, commentId: string, body: string) {
    let updated!: PinComment;
    this.threads = this.threads.map((t) =>
      t.id === threadId
        ? {
            ...t,
            comments: t.comments.map((c) =>
              c.id === commentId
                ? (updated = { ...c, body, editedAt: new Date().toISOString() })
                : c,
            ),
          }
        : t,
    );
    return updated;
  }
  async deleteComment(threadId: string, commentId: string) {
    this.threads = this.threads
      .map((t) =>
        t.id === threadId ? { ...t, comments: t.comments.filter((c) => c.id !== commentId) } : t,
      )
      .filter((t) => t.comments.length > 0);
  }
}

// A modal side sheet (Radix Dialog: body pointer-events lock, focus trap, outside-click dismiss) to prove pins work inside overlays.
function DetailsSheet() {
  return (
    <Dialog.Root>
      <Dialog.Trigger
        data-testid="open-sheet"
        style={{ position: 'fixed', right: 24, top: 24, padding: '8px 14px', borderRadius: 8 }}
      >
        Review details
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.4)', zIndex: 50 }}
        />
        <Dialog.Content
          data-testid="sheet"
          style={{
            position: 'fixed',
            top: 0,
            right: 0,
            bottom: 0,
            width: 420,
            padding: 24,
            zIndex: 51,
            background: '#fff',
            color: '#15151c',
            boxShadow: '-8px 0 24px rgba(0,0,0,.2)',
          }}
        >
          <Dialog.Title data-testid="sheet-title">City review</Dialog.Title>
          <Dialog.Description data-testid="sheet-body">
            12 deployments across 4 regions.
          </Dialog.Description>
          <input data-testid="sheet-input" placeholder="Name" />
          <Dialog.Close data-testid="sheet-close">Close</Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
createRoot(document.body.appendChild(document.createElement('div'))).render(<DetailsSheet />);

const storage = new MemoryStorage();
createRoot(document.getElementById('pinthread-demo')!).render(
  <PinThreadLayer
    pageKey={location.pathname}
    storage={storage}
    identity={{ getUser: () => ada }}
    theme={theme}
    route="/usage/:id/projects"
    app={{ name: 'demo-app', env: 'staging', commit: 'a1b2c3d' }}
    aiLoop={params.get('ai') === '1'}
    pollInterval={0}
  />,
);
