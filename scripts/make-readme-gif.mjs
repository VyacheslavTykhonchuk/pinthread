// Records the "place a comment" GIF for the README from examples/demo (neutral data). Needs ffmpeg.
// Usage: PLAYWRIGHT_DIR=<dir with playwright> node scripts/make-readme-gif.mjs   (demo served at DEMO_URL, see make-readme-assets.mjs)
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const require = createRequire(`${process.env.PLAYWRIGHT_DIR ?? process.cwd()}/package.json`);
const { chromium } = require('playwright');
const URL_BASE = process.env.DEMO_URL ?? 'http://localhost:8765/index.html';
const tmp = mkdtempSync(join(tmpdir(), 'pinthread-gif-'));
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 1100, height: 620 },
  recordVideo: { dir: tmp, size: { width: 1100, height: 620 } },
});
const page = await ctx.newPage();
await page.goto(`${URL_BASE}?theme=light&mode=full`);
await page.getByRole('button', { name: 'Open thread 2' }).waitFor();
await page.waitForTimeout(900);
await page.getByTestId('title').click(); // focus the page so the chord is not ignored
await page.keyboard.press('ControlOrMeta+Shift+C');
await page.waitForTimeout(500);
const target = page.locator('td.warn');
const box = await target.boundingBox();
await page.mouse.move(box.x - 300, box.y + 120, { steps: 12 });
await page.waitForTimeout(800);
await page.mouse.move(box.x + 30, box.y + 12, { steps: 14 });
await page.waitForTimeout(700);
await page.mouse.click(box.x + 30, box.y + 12);
await page.waitForTimeout(500);
await page
  .getByPlaceholder('Add a comment')
  .pressSequentially('Should this be flagged as At risk?', { delay: 45 });
await page.waitForTimeout(500);
await page.getByTestId('pt-draft').getByRole('button', { name: 'Comment' }).click();
await page.waitForTimeout(700);
await page
  .getByRole('button', { name: /^Open thread \d+$/ })
  .last()
  .click();
await page.waitForTimeout(1800);
await ctx.close();
await browser.close();
const video = readdirSync(tmp).find((f) => f.endsWith('.webm'));
execFileSync('ffmpeg', [
  '-y',
  '-loglevel',
  'error',
  '-i',
  join(tmp, video),
  '-vf',
  'fps=8,scale=680:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=48:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
  '.github/assets/place-a-comment.gif',
]);
rmSync(tmp, { recursive: true, force: true });
console.log('gif done');
