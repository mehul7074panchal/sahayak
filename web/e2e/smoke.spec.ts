import { expect, test } from '@playwright/test';
import { openKiosk, resumeByVoice, say, slipNo, slipStatus, stepIs, toDocument, toPayment, type Watch } from './kiosk';

/**
 * Smoke test of the whole mock flow (DEVELOPMENT.md §12), run against docker compose:
 *   cd web && npm run e2e
 * Each test also fails on console errors / warnings, page errors and requests to other origins.
 */
let watch: Watch;
test.beforeEach(async ({ page }) => { watch = await openKiosk(page); });
test.afterEach(() => { expect(watch.problems, 'browser problems').toEqual([]); });

test('cash path → submitting → slip "जमा हुआ"', async ({ page }) => {
  await toDocument(page);
  await toPayment(page);
  await say(page, 'कैश');
  await stepIs(page, 'cash');
  for (const n of [20, 10, 100]) await page.locator(`[data-note="${n}"]`).click();
  await expect(page.getByTestId('change')).toContainText('80');
  await stepIs(page, 'submitting');
  await expect(page.getByTestId('done-check')).toBeVisible();
  await stepIs(page, 'slip');
  expect(await slipStatus(page)).toBe('जमा हुआ');
  await page.getByTestId('slip-done').click();
  await stepIs(page, 'idle');
});

test('UPI path with a different spoken address → slip "जमा हुआ · अपुष्ट"', async ({ page }) => {
  await toDocument(page);
  await page.getByTestId('use-sample-bill').click();
  await stepIs(page, 'confirm');
  await expect(page.getByTestId('drain')).toBeVisible();
  await say(page, '22 MG Road, Navrangpura, Ahmedabad, Gujarat 380009');
  await page.getByTestId('continue-anyway').click();
  await stepIs(page, 'payment');
  await page.getByTestId('pay-upi').click();
  await expect(page.getByTestId('upi-paid')).toBeVisible();
  await stepIs(page, 'submitting');
  await stepIs(page, 'slip');
  expect(await slipStatus(page)).toBe('जमा हुआ · अपुष्ट');
});

test('pay later → pending slip → resume by number → cash → "जमा हुआ"', async ({ page }) => {
  await toDocument(page);
  await toPayment(page);
  await page.getByTestId('pay-later').click();
  await stepIs(page, 'slip');
  expect(await slipStatus(page)).toBe('फीस बाकी');
  const no = await slipNo(page);
  await page.getByTestId('slip-done').click();
  await stepIs(page, 'idle');

  await resumeByVoice(page, no);
  await stepIs(page, 'payment');
  await expect(page.getByTestId('pay-later')).toHaveCount(0);   // no second "later"
  await page.getByTestId('pay-cash').click();
  await stepIs(page, 'cash');
  await page.locator('[data-note="50"]').click();
  await stepIs(page, 'submitting');
  await stepIs(page, 'slip');
  expect(await slipStatus(page)).toBe('जमा हुआ');
  expect(await slipNo(page)).toBe(no);
});

test('save for later at the document step → "अधूरा" slip → resume lands on the document step', async ({ page }) => {
  await toDocument(page);
  await say(page, 'baad mein');
  await stepIs(page, 'slip');
  expect(await slipStatus(page)).toBe('अधूरा');
  const no = await slipNo(page);
  await page.getByTestId('slip-done').click();
  await stepIs(page, 'idle');

  await resumeByVoice(page, no);
  await stepIs(page, 'doc');
  await toPayment(page);
  await page.getByTestId('pay-upi').click();
  await stepIs(page, 'slip');
  expect(await slipStatus(page)).toBe('जमा हुआ');
  expect(await slipNo(page)).toBe(no);
});
