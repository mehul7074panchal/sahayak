import { expect, test } from '@playwright/test';
import { openKiosk, say, stepIs } from './kiosk';

/**
 * README screenshots → docs/screenshots/*.png (1024×768, 2× for sharp text):
 *   cd web && npm run screenshots
 * The dev panel is hidden in the pictures.
 */
const OUT = '../docs/screenshots';
const HIDE_DEV = 'app-dev-panel { display: none !important; }';

test.use({ deviceScaleFactor: 2 });

test('README screenshots', async ({ page }) => {
  await openKiosk(page);
  const shot = (name: string) => page.screenshot({ path: `${OUT}/${name}.png`, style: HIDE_DEV, animations: 'disabled' });

  await stepIs(page, 'idle');
  await expect(page.getByTestId('team-logo')).toBeVisible();
  await shot('1-idle');

  await page.getByTestId('start').click();
  await stepIs(page, 'greet');
  await say(page, 'mujhe address badalna hai');   // → Hindi, intent understood
  await expect(page.getByText('भाषा: हिंदी')).toBeVisible().catch(() => undefined);
  await shot('2-greet-language');

  await stepIs(page, 'aadhaar');
  await page.getByTestId('use-sample').click();
  await stepIs(page, 'identity');
  for (const d of '482913') await page.locator(`[data-key="${d}"]`).click();
  await stepIs(page, 'doc');
  await page.getByTestId('use-sample-bill').click();
  await stepIs(page, 'confirm');
  await expect(page.getByTestId('drain')).toBeVisible();
  await shot('3-confirm-address');

  await say(page, 'ठीक है');
  await stepIs(page, 'payment');
  await page.getByTestId('pay-cash').click();
  await stepIs(page, 'cash');
  await page.locator('[data-note="50"]').click();
  await stepIs(page, 'submitting');
  await expect(page.getByTestId('done-check')).toBeVisible();
  await page.waitForTimeout(700);   // let the check finish popping in
  await shot('4-done');
});

