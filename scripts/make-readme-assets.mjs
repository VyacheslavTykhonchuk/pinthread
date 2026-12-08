// Renders the README images from examples/demo (neutral demo data, in-memory storage).
// Usage: node examples/demo/build.mjs && PLAYWRIGHT_DIR=<dir with playwright installed> node scripts/make-readme-assets.mjs
// Needs the demo served at DEMO_URL (default http://localhost:8765/index.html), e.g. `python3 -m http.server 8765 -d examples/demo`.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
const require = createRequire(`${process.env.PLAYWRIGHT_DIR ?? process.cwd()}/package.json`);
const { chromium } = require('playwright');
const URL_BASE = process.env.DEMO_URL ?? 'http://localhost:8765/index.html';
const OUT = '.github/assets';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
for (const theme of ['light', 'dark']) {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();
  await page.goto(`${URL_BASE}?theme=${theme}&mode=full`);
  await page.getByRole('button', { name: 'Open thread 2' }).click();
  await page.waitForTimeout(900);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${OUT}/hero-${theme}.png` });
  await ctx.close();
}
// Banner: the demo screenshot inside a browser frame, with the wordmark and tagline.
for (const theme of ['light', 'dark']) {
  const dark = theme === 'dark';
  const c = dark
    ? {
        bg: '#0d0d12',
        fg: '#f3f3f8',
        sub: '#9a9aae',
        bar: '#1b1b24',
        line: '#2c2c3a',
        glow: 'rgba(91,115,255,0.20)',
      }
    : {
        bg: '#f4f5fb',
        fg: '#14141c',
        sub: '#5d5d70',
        bar: '#ffffff',
        line: '#e2e3ee',
        glow: 'rgba(91,115,255,0.16)',
      };
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 700 },
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();
  await page.setContent(`<body style="margin:0;width:1280px;height:700px;overflow:hidden;background:radial-gradient(900px 420px at 50% 0%,${c.glow},transparent 70%),${c.bg};font-family:Inter,-apple-system,system-ui,sans-serif;color:${c.fg};text-align:center">
    <div style="padding-top:44px;font-size:52px;font-weight:800;letter-spacing:-1.5px">pin<span style="color:#5b73ff">thread</span></div>
    <div style="margin-top:10px;font-size:20px;color:${c.sub}">Figma-style comment pins and threads for any React page. Self-hosted.</div>
    <div style="margin:34px auto 0;width:1000px;border-radius:14px;overflow:hidden;background:${c.bar};border:1px solid ${c.line};box-shadow:0 30px 70px rgba(10,10,40,${dark ? '0.6' : '0.18'})">
      <div style="height:34px;display:flex;align-items:center;gap:7px;padding:0 14px;border-bottom:1px solid ${c.line}">
        <i style="width:11px;height:11px;border-radius:50%;background:#ff5f57"></i><i style="width:11px;height:11px;border-radius:50%;background:#febc2e"></i><i style="width:11px;height:11px;border-radius:50%;background:#28c840"></i>
      </div>
      <img src="data:image/png;base64,${readFileSync(`${OUT}/hero-${theme}.png`).toString('base64')}" style="display:block;width:1000px;height:562.5px;object-fit:cover;object-position:top" />
    </div></body>`);
  await page.waitForTimeout(500);
  await page.screenshot({
    path: `${OUT}/banner-${theme}.png`,
    clip: { x: 0, y: 0, width: 1280, height: 700 },
  });
  await ctx.close();
}
await browser.close();
console.log('done');
