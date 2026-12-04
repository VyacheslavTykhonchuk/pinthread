import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { PinthreadApiError, type PinthreadClient } from './client.js';
import { threadToMarkdown } from './markdown.js';
import { ARTIFACT_KINDS, type PinThread } from './types.js';

const STATUS_VALUES = ['open', 'claimed', 'in_progress', 'fix_ready', 'resolved'] as const;
const MAX_LIST_LIMIT = 100;

const artifactSchema = z.object({
  kind: z.enum(ARTIFACT_KINDS),
  url: z
    .string()
    .url()
    .refine((value) => /^https?:\/\//i.test(value), 'url must be http(s)')
    .optional(),
  label: z.string().max(200).optional(),
});

function text(value: string): CallToolResult {
  return { content: [{ type: 'text', text: value }] };
}

function json(value: unknown): CallToolResult {
  return text(JSON.stringify(value, null, 2));
}

function failure(error: unknown): CallToolResult {
  const message =
    error instanceof PinthreadApiError
      ? error.status > 0
        ? `pinthread server error ${error.status}: ${error.message}`
        : error.message
      : `Unexpected error: ${error instanceof Error ? error.message : String(error)}`;
  return { isError: true, content: [{ type: 'text', text: message }] };
}

async function guard(run: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await run();
  } catch (error) {
    return failure(error);
  }
}

function summarize(thread: PinThread): Record<string, unknown> {
  const first = thread.comments.find((comment) => !comment.event);
  return {
    id: thread.id,
    number: thread.number,
    pageKey: thread.pageKey,
    status: thread.status,
    firstComment: first?.body.slice(0, 280) ?? '',
    selector: thread.context?.selector ?? thread.anchor.selector,
    route: thread.context?.route ?? null,
  };
}

export function createServer(client: PinthreadClient, version = '0.1.0'): McpServer {
  const server = new McpServer({ name: 'pinthread', version });

  server.registerTool(
    'list_threads',
    {
      description:
        'List pinthread comment threads that humans pinned on a web page. Returns a compact list; call get_thread for the full context of one. Defaults to open threads.',
      inputSchema: {
        status: z.array(z.enum(STATUS_VALUES)).optional().describe("Default ['open']"),
        pageKey: z.string().optional().describe('Only threads of this page'),
        route: z.string().optional().describe('Only threads on this route template'),
        limit: z.number().int().min(1).max(MAX_LIST_LIMIT).optional(),
      },
    },
    (args) =>
      guard(async () => {
        const threads = await client.listThreads({
          status: args.status ?? ['open'],
          ...(args.pageKey ? { pageKey: args.pageKey } : {}),
          ...(args.route ? { route: args.route } : {}),
          ...(args.limit !== undefined ? { limit: args.limit } : {}),
        });
        return json({
          count: threads.length,
          threads: threads.map(summarize),
          hint: 'Call get_thread with a thread id for the full context (element, source file, conversation).',
        });
      }),
  );

  server.registerTool(
    'get_thread',
    {
      description:
        'Get one thread in full: page URL/route, selector, element text, component and source file:line, bounding box, environment/version/commit, the whole conversation, status and artifacts.',
      inputSchema: {
        threadId: z.string().min(1),
        format: z.enum(['markdown', 'json']).optional().describe("Default 'markdown'"),
      },
    },
    (args) =>
      guard(async () => {
        const thread = await client.getThread(args.threadId);
        return args.format === 'json' ? json(thread) : text(threadToMarkdown(thread));
      }),
  );

  server.registerTool(
    'claim_thread',
    {
      description:
        'Claim a thread so people and other agents see you are working on it. Idempotent for you; fails if another agent already holds it.',
      inputSchema: { threadId: z.string().min(1) },
    },
    (args) =>
      guard(async () => {
        const thread = await client.claimThread(args.threadId);
        return text(
          `Claimed thread ${thread.number} on ${thread.pageKey} (status: ${thread.status}).`,
        );
      }),
  );

  server.registerTool(
    'reply_to_thread',
    {
      description:
        'Post a reply in a thread as this agent (shown with an AI badge). Retries are safe: the same idempotencyKey never posts twice; one is generated when omitted.',
      inputSchema: {
        threadId: z.string().min(1),
        body: z.string().min(1),
        idempotencyKey: z.string().min(1).optional(),
      },
    },
    (args) =>
      guard(async () => {
        const key = args.idempotencyKey ?? randomUUID();
        const comment = await client.reply(args.threadId, args.body, key);
        return text(`Reply posted (comment ${comment.id}, idempotency key ${key}).`);
      }),
  );

  server.registerTool(
    'set_thread_status',
    {
      description:
        'Report progress on a claimed thread: in_progress while working, fix_ready when done. Agents never resolve or reopen a thread, a human does. Use fix_ready with a pull_request artifact (PR link) and a deploy artifact once the fix is deployed to an environment where the human can check it.',
      inputSchema: {
        threadId: z.string().min(1),
        status: z.enum(['in_progress', 'fix_ready']),
        artifacts: z.array(artifactSchema).optional(),
        note: z.string().optional().describe('Short note shown with the status change'),
      },
    },
    (args) =>
      guard(async () => {
        const thread = await client.setStatus(args.threadId, {
          status: args.status,
          ...(args.artifacts
            ? {
                artifacts: args.artifacts.map((artifact) => ({
                  kind: artifact.kind,
                  ...(artifact.url ? { url: artifact.url } : {}),
                  ...(artifact.label ? { label: artifact.label } : {}),
                })),
              }
            : {}),
          ...(args.note ? { note: args.note } : {}),
        });
        return text(`Thread ${thread.number} on ${thread.pageKey} is now ${thread.status}.`);
      }),
  );

  return server;
}
