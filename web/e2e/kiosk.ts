import { expect, type Page } from '@playwright/test';

/** Problems seen in the browser: console errors / warnings, page errors, and calls to anything but this origin. */
export interface Watch { problems: string[] }

/** Open the kiosk in dev mode with the fake speech input, stub print(), and collect problems. */
export async function openKiosk(page: Page): Promise<Watch> {
  const watch: Watch = { problems: [] };
  const origin = new URL(process.env['BASE_URL'] ?? 'http://localhost:8080').origin;
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') watch.problems.push(`console.${m.type()}: ${m.text()}`); });
  page.on('pageerror', e => watch.problems.push(`pageerror: ${e.message}`));
  page.on('request', r => {
    const u = new URL(r.url());
    if (u.protocol.startsWith('http') && u.origin !== origin) watch.problems.push(`external request: ${u.origin}`);
  });
  await page.addInitScript(() => { (window as unknown as { print: () => void }).print = () => undefined; });
  await page.goto('/?dev=1&speech=fake');
  return watch;
}

export const stepIs = (page: Page, step: string) => expect(page.locator('[data-step]')).toHaveAttribute('data-step', step);

/** Wait until Sahayak listens, then "say" a sentence through the dev fake-speech input. */
export async function say(page: Page, text: string): Promise<void> {
  await expect(page.getByTestId('avatar-listening')).toBeVisible();
  // The dev panel (top right) holds the "heard" input; open it only to type, so it never covers a button.
  const toggle = page.locator('app-dev-panel button').first();
  const heard = page.locator('[data-dev-hear]');
  if (!(await heard.isVisible())) await toggle.click();
  await heard.fill(text);
  await heard.press('Enter');
  await toggle.click();
}

/** Idle → greet (Hindi address-change sentence) → sample Aadhaar → OTP by keypad → document step. */
export async function toDocument(page: Page): Promise<void> {
  await page.getByTestId('start').click();
  await stepIs(page, 'greet');
  await say(page, 'mujhe address badalna hai');
  await stepIs(page, 'aadhaar');
  await page.getByTestId('use-sample').click();
  await stepIs(page, 'identity');
  await expect(page.locator('app-keypad')).toBeVisible();
  for (const d of '482913') await page.locator(`[data-key="${d}"]`).click();
  await stepIs(page, 'doc');
}

/** Document step → sample bill → confirm (address read) → "ठीक है" → payment. */
export async function toPayment(page: Page): Promise<void> {
  await page.getByTestId('use-sample-bill').click();
  await stepIs(page, 'confirm');
  await expect(page.getByTestId('drain')).toBeVisible();
  await say(page, 'ठीक है');
  await stepIs(page, 'payment');
}

export const slipNo = async (page: Page) => (await page.getByTestId('slip-no').textContent())!.trim();
export const slipStatus = async (page: Page) => (await page.getByTestId('slip-status').textContent())!.trim();

/** "पर्ची से स्थिति देखें" → resume, then say the request number's digits. */
export async function resumeByVoice(page: Page, requestNo: string): Promise<void> {
  await page.locator('app-step-idle button').nth(1).click();
  await stepIs(page, 'resume');
  await say(page, requestNo.slice(4).split('').join(' '));
}
