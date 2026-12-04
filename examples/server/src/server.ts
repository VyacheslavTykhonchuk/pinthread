import { createServer } from 'node:http';
import { openDb } from './db.ts';
import { createHandler } from './handler.ts';

const port = Number(process.env.PORT ?? 8787);
const dbPath = process.env.PINTHREAD_DB ?? './data/pinthread.db';
const origin = process.env.PINTHREAD_ORIGIN ?? '*';
const prefix = process.env.PINTHREAD_PREFIX ?? '';

const db = openDb(dbPath);
const server = createServer(createHandler(db, { origin, prefix }));
server.listen(port, () => {
  console.log(
    `pinthread example server on http://localhost:${port}${prefix} (db: ${dbPath}, origin: ${origin})`,
  );
  console.log(
    'WARNING: demo identity via request headers. Do not expose publicly without real auth.',
  );
});

function shutdown(): void {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
