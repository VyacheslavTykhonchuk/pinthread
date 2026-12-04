# pinthread-mcp

An [MCP](https://modelcontextprotocol.io) server that lets AI agents work on [pinthread](../../README.md)
comment threads: read what a human pinned on a page, claim it, reply, and report a fix. Agents can never
resolve a thread; a human does.

It talks to the agent REST API (`/agent/*`) of your pinthread server, for example `examples/server`.

## Add it to Claude Code

```sh
claude mcp add pinthread \
  -e PINTHREAD_URL=http://localhost:4000 \
  -e PINTHREAD_AGENT_TOKEN=your-agent-token \
  -e PINTHREAD_AGENT_ID=claude-code \
  -e PINTHREAD_AGENT_NAME="Claude Code" \
  -- npx -y pinthread-mcp
```

Or as JSON config (`.mcp.json` and most MCP clients):

```json
{
  "mcpServers": {
    "pinthread": {
      "command": "npx",
      "args": ["-y", "pinthread-mcp"],
      "env": {
        "PINTHREAD_URL": "http://localhost:4000",
        "PINTHREAD_AGENT_TOKEN": "your-agent-token",
        "PINTHREAD_AGENT_ID": "claude-code",
        "PINTHREAD_AGENT_NAME": "Claude Code"
      }
    }
  }
}
```

All four variables are required; the server exits with a clear message when one is missing.

## Tools

| Tool                | What it does                                                                                             |
| ------------------- | -------------------------------------------------------------------------------------------------------- |
| `list_threads`      | Compact list of threads (default status `open`; filters `status`, `pageKey`, `route`, `limit`).          |
| `get_thread`        | Full thread for an AI: element, selector, source file:line, environment, conversation. Markdown or JSON. |
| `claim_thread`      | Take a thread so others see it is being worked on. Fails if another agent holds it.                      |
| `reply_to_thread`   | Post a reply as the agent. Safe to retry (idempotency key, generated when omitted).                      |
| `set_thread_status` | `in_progress` or `fix_ready`, with artifacts (PR, commit, screenshots, deploy, link) and a note.         |

Errors come back as tool results with `isError: true` and the server's message.

## The human / AI loop

1. A human pins a comment on the page; pinthread captures the element, route, source and environment.
2. The agent calls `list_threads`, then `get_thread` for the one it picks.
3. It calls `claim_thread` and replies if something is unclear.
4. It fixes the code and sets `in_progress`, then opens a pull request.
5. It deploys to an environment and calls `set_thread_status` with `fix_ready`, a PR link and the deploy.
6. The human checks it and resolves (or reopens) the thread. Agents never resolve.

## Library use

```ts
import { createPinthreadClient, createServer } from 'pinthread-mcp';

const client = createPinthreadClient({ baseUrl, token, agentId, agentName }); // `fetch` is injectable
const server = createServer(client); // connect any MCP transport
```

`threadToMarkdown(thread)` is exported too.

## License

MIT
