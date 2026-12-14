const assert = require('node:assert/strict');
const { readdirSync } = require('node:fs');
const { join } = require('node:path');

const BASE_URL = 'http://localhost:5173';
const LOCAL_APP_DATA = process.env.LOCALAPPDATA;
const NPM_CACHE = join(LOCAL_APP_DATA, 'npm-cache', '_npx');
const PLAYWRIGHT_PACKAGE = readdirSync(NPM_CACHE)
  .map((cacheId) => join(NPM_CACHE, cacheId, 'node_modules', 'playwright'))
  .find((packagePath) => {
    try {
      require.resolve(packagePath);
      return true;
    } catch {
      return false;
    }
  });
const PLAYWRIGHT_BROWSERS = join(LOCAL_APP_DATA, 'ms-playwright');
const CHROMIUM_VERSION = readdirSync(PLAYWRIGHT_BROWSERS)
  .filter((entry) => entry.startsWith('chromium-'))
  .sort((left, right) => Number(right.slice(9)) - Number(left.slice(9)))[0];
const CHROMIUM_PATH = join(PLAYWRIGHT_BROWSERS, CHROMIUM_VERSION, 'chrome-win64', 'chrome.exe');
if (!PLAYWRIGHT_PACKAGE || !CHROMIUM_VERSION) {
  throw new Error('cached Windows Playwright package or Chromium executable was not found');
}
const { chromium } = require(PLAYWRIGHT_PACKAGE);

async function run() {
  const browser = await chromium.launch({ headless: true, executablePath: CHROMIUM_PATH });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(BASE_URL);
  await page.getByRole('button', { name: /Filters/ }).waitFor();
  assert.match(await page.locator('.ranked-context').innerText(), /Default size: Base/);

  for (const width of [375, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    const dimensions = await page.evaluate(() => ({
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    assert.equal(dimensions.scrollWidth, dimensions.clientWidth, `horizontal overflow at ${width}px`);
    assert.equal(await page.locator('.desktop-metric-control').isVisible(), false, 'phone has one metric control');
    assert.equal(await page.getByRole('combobox', { name: 'Output metric' }).isVisible(), true);
  }

  await page.setViewportSize({ width: 768, height: 900 });
  assert.equal(await page.locator('.desktop-metric-control').isVisible(), false, 'tablet ranked view has one metric control');
  await page.setViewportSize({ width: 390, height: 844 });

  await page.getByRole('combobox', { name: 'Range' }).selectOption('6');
  assert.match(await page.locator('.ranked-context').innerText(), /6"/);
  await page.getByRole('combobox', { name: 'Second target' }).selectOption('heavy-vehicle');
  await page.getByRole('combobox', { name: 'Primary target' }).selectOption('heavy-vehicle');
  assert.equal(await page.getByRole('combobox', { name: 'Second target' }).inputValue(), '');

  await page.getByRole('button', { name: 'Search' }).focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Search unit or weapon');
  await page.locator('.toolbar-mobile-bar').getByRole('searchbox', { name: 'Search unit or weapon' }).fill('no-such-detachment');
  await page.getByRole('button', { name: 'Clear search and filters' }).click();
  assert.ok(await page.locator('.ranked-row').count() > 0);

  await page.getByRole('button', { name: /Filters/ }).click();
  await page.getByRole('combobox', { name: 'Faction' }).selectOption('Solar Auxilia');
  assert.equal(await page.locator('body').evaluate((body) => body.style.overflow), 'hidden');
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.waitForFunction(() => window.matchMedia('(min-width: 769px)').matches && !document.body.style.overflow);
  assert.equal(await page.getByRole('dialog', { name: 'Filters and comparison controls' }).count(), 0);
  assert.equal(await page.locator('.table-wrap').isVisible(), false);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: /Filters/ }).click();
  await page.getByRole('combobox', { name: 'Faction' }).selectOption('All');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: /Filters/ }).click();
  await page.getByRole('group', { name: 'Detachment size' }).getByRole('button', { name: 'Max' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  assert.match(await page.locator('.ranked-context').innerText(), /Default size: Max/);
  const kratos = page.locator('.ranked-results:visible .ranked-row').filter({ has: page.locator('.ranked-name', { hasText: /^Legion Kratos Squadron$/ }) });
  await kratos.click();
  const sizeDrawer = page.getByRole('dialog');
  await sizeDrawer.waitFor();
  await sizeDrawer.getByRole('button', { name: '4 (270)' }).click();
  assert.equal(await kratos.locator('.custom-label').innerText(), 'Customized');
  await sizeDrawer.getByRole('button', { name: 'Reset customization' }).click();
  assert.equal(await sizeDrawer.locator('.size-tier-picker button.active').innerText(), '6 (390)');
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: /Filters/ }).click();
  await page.getByRole('group', { name: 'Detachment size' }).getByRole('button', { name: 'Base' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  assert.match(await page.locator('.ranked-context').innerText(), /Default size: Base/);
  await page.setViewportSize({ width: 1280, height: 800 });
  const kratosMatrixRow = page.locator('.table-wrap:visible table.matrix tbody tr').filter({ has: page.locator('.unit-name', { hasText: /^Legion Kratos Squadron$/ }) });
  await kratosMatrixRow.click();
  await page.getByRole('dialog').getByRole('button', { name: '4 (270)' }).click();
  assert.equal(await kratosMatrixRow.locator('.custom-dot').getAttribute('title'), 'Customized');
  await page.getByRole('dialog').getByRole('button', { name: 'Reset customization' }).click();
  assert.equal(await page.getByRole('dialog').locator('.size-tier-picker button.active').innerText(), '2 (140)');
  await page.getByRole('button', { name: 'Close' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  const landRaider = page.locator('.ranked-results:visible .ranked-row').filter({ has: page.locator('.ranked-name', { hasText: /^Land Raider$/ }) });
  await landRaider.click();
  const drawer = page.getByRole('dialog');
  await drawer.waitFor();
  const targetName = await drawer.locator('.drawer-output-summary').innerText();
  assert.match(targetName, /Heavy Veh/);
  await page.getByRole('button', { name: /Pintle Mounted multi-melta/ }).click();
  await page.locator('.range-bars').getByRole('button', { name: /^12"/ }).click();
  assert.match(await drawer.locator('.drawer-output-summary').innerText(), /12"/);
  await page.getByRole('button', { name: 'Close' }).click();
  assert.equal(await page.locator('.ranked-results:visible .ranked-row').filter({ hasText: 'Land Raider' }).locator('.custom-label').count(), 1);
  assert.equal(await page.locator('.ranked-results:visible .ranked-row').filter({ hasText: 'Legion Kratos Squadron' }).locator('.custom-label').count(), 0);
  await page.setViewportSize({ width: 1280, height: 800 });
  assert.equal(await page.locator('table.matrix').isVisible(), true);
  assert.equal(await page.locator('.ranked-results').isVisible(), false);
  assert.equal(await page.locator('.table-wrap:visible table.matrix tbody tr').filter({ has: page.locator('.unit-name', { hasText: /^Land Raider$/ }) }).count(), 1);

  assert.deepEqual(errors, []);
  await browser.close();
  console.log('mobile UX browser regressions passed: phone overflow/metric, range, target invariant, search focus/empty reset, filter resize cleanup, desktop matrix, detail close, no page errors');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
