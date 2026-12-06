// Browser proof that pinthread works inside a modal overlay (Radix Dialog: body pointer-events lock, focus trap, outside-click dismiss).
// Serve examples/demo (python3 -m http.server 4717 -d examples/demo), then: node scripts/e2e-overlay.mjs [url]. Prints JSON.
import { createRequire } from 'node:module';
// Playwright is not a dependency of this repo: set PLAYWRIGHT_DIR to a folder that has it installed (or install it globally).
const require = createRequire(`${process.env.PLAYWRIGHT_DIR ?? process.cwd()}/package.json`);
const { chromium } = require('playwright');
const url = process.argv[2] ?? 'http://localhost:4717/index.html?mode=full';
const out = {};
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(url);
await page.getByTestId('open-sheet').click();
await page.getByTestId('sheet').waitFor();
await page.getByTestId('sheet-title').click(); // focus leaves the autofocused input (chords are ignored while typing)
await page.keyboard.press('ControlOrMeta+Shift+C');
await page.mouse.move(1100, 200);
await page.mouse.move(1180, 160);
await page.waitForTimeout(300);
out.hoverInSheet = (await page.getByTestId('pt-hover').count()) === 1;
await page.getByTestId('sheet-body').click();
out.draftOpens = await page
  .getByTestId('pt-draft')
  .isVisible()
  .catch(() => false);
out.sheetOpenAfterPlace = (await page.getByTestId('sheet').count()) === 1;
if (out.draftOpens) {
  const box = page.getByPlaceholder('Add a comment');
  await box.click();
  await box.fill('Overlay comment ' + Date.now());
  out.textareaFocused = await box.evaluate((el) => document.activeElement === el);
  await page
    .getByTestId('pt-draft')
    .getByRole('button', { name: 'Comment' })
    .click({ timeout: 3000 })
    .catch(() => {});
  await page.waitForTimeout(500);
  out.sheetOpenAfterSend = (await page.getByTestId('sheet').count()) === 1;
  out.pinInSheet = (await page.getByRole('button', { name: /^Open thread \d+$/ }).count()) >= 1;
}
await page.screenshot({ path: process.env.OUT ?? 'overlay.png' });
// Close the sheet: the pin that belongs to it is hidden; reopen: it is back.
const pinsBefore = await page.getByRole('button', { name: /^Open thread \d+$/ }).count();
await page.keyboard.press('Escape'); // closes our popover first, not the host's sheet
out.sheetSurvivesEscape = (await page.getByTestId('sheet').count()) === 1;
await page.getByTestId('sheet-close').click();
await page.waitForTimeout(300);
const pinsClosed = await page.getByRole('button', { name: /^Open thread \d+$/ }).count();
await page.getByTestId('open-sheet').click();
await page.getByTestId('sheet').waitFor();
await page.waitForTimeout(500);
const pinsReopened = await page.getByRole('button', { name: /^Open thread \d+$/ }).count();
out.pins = { withSheet: pinsBefore, sheetClosed: pinsClosed, reopened: pinsReopened };
console.log(JSON.stringify(out));
await browser.close();
