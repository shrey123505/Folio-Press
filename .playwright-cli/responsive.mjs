import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const failures = [];
try {
  for (const width of [360, 390, 768, 1024, 1366, 1920]) {
    const page = await browser.newPage({
      viewport: { width, height: width < 768 ? 800 : 960 },
      hasTouch: width <= 1024,
    });
    page.setDefaultTimeout(12000);
    page.on('pageerror', (error) => failures.push([width, error.message]));
    page.on('console', (msg) => {
      if (msg.type() === 'error') failures.push([width, msg.text()]);
    });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const test = (id) => page.getByTestId(id);
    const fits = async (locator) => {
      await locator.waitFor({ state: 'visible' });
      const rect = await locator.boundingBox();
      assert(
        rect && rect.x >= -1 && rect.x + rect.width <= width + 1,
        width + 'px ' + locator.toString(),
      );
    };
    await page.goto(process.env.FOLIO_URL || 'http://localhost:3000');
    await page.waitForSelector('.ProseMirror');
    await page.evaluate(() => document.fonts.ready);
    await fits(test('paper-sheet'));
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    for (const el of ['.mast', '.ribbon-nav', '.studio-status']) {
      assert(
        await page.locator(el).evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
        width + ' ' + el,
      );
    }
    await button('Insert').click();
    await fits(test('ribbon-insert-dropdown'));
    await page.keyboard.press('Escape');
    await button('Text color').click();
    await fits(test('color-popover-text'));
    await page.keyboard.press('Escape');
    if (width < 1200) await button('Show right inspector').click();
    await fits(test('right-inspector'));
    for (const tab of ['pro', 'history', 'comments', 'ai', 'design']) {
      await test('inspector-tab-' + tab).click();
      assert(
        await test('right-inspector')
          .locator('.studio-scroll')
          .first()
          .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        width + ' ' + tab,
      );
    }
    if (width < 1200) {
      await page.keyboard.press('Escape');
      await button('Show left navigation rail').click();
    }
    for (const tab of ['outline', 'pages', 'snippets', 'files']) await test('left-tab-' + tab).click();
    await button('New Document').click();
    await fits(page.getByRole('dialog'));
    await page.getByLabel('Search templates').fill('blank');
    await page.getByRole('button', { name: /Blank Document/ }).click();
    await button('More export formats').click();
    await fits(page.getByRole('dialog'));
    assert.equal(await page.getByRole('menuitem').count(), 8);
    await page.keyboard.press('Escape');
    await button('Studio options').click();
    await button('Dark mode').click();
    await page.waitForSelector('html.dark');
    await page.close();
    console.log(width + 'px passed');
  }
  assert.deepEqual(failures, []);
} finally {
  await browser.close();
}
