/**
 * High contrast: a checkbox in the header, right before the light and dark mode switch, where the
 * Theme menu used to be (the third Tab stop). It is drawn over the dark mode; turning it off goes
 * back to the light or dark mode the reader had before, or to the device's. Only the reader turns
 * it off: the device's setting changing never does.
 */
import { expect, test, type Page } from '@playwright/test';
import { chooseTheme, emptyStart } from './helpers';
import { accountsOn, mockSupabase } from './supabase-mock';

const contrast = (page: Page) => page.getByRole('checkbox', { name: 'High contrast' });
const html = (page: Page) => page.locator('html');
const switchButton = (page: Page) =>
  page.locator('header.site hw-theme-toggle').getByRole('button');

/** What has the focus, in a word. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const a = document.activeElement;
    if (!a) return 'nothing';
    if (a.tagName === 'HW-THEME-TOGGLE') return 'switch';
    if (a.getAttribute('type') === 'checkbox')
      return `checkbox ${a.closest('header') ? 'in' : 'outside'} header`;
    return a.tagName.toLowerCase();
  });

for (const path of ['/', '/stack-array/']) {
  test(`${path}: the checkbox is in the header, the third Tab stop, right before the switch`, async ({
    page,
  }) => {
    await page.goto(path);
    await expect(contrast(page)).toHaveCount(1);
    await expect(
      page.locator('header.site').getByRole('checkbox', { name: 'High contrast' }),
    ).toBeVisible();
    await expect(page.locator('footer.site input[type="checkbox"]')).toHaveCount(0);
    const stops: string[] = [];
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Tab');
      stops.push(await focused(page));
    }
    // The skip link, the home link, then high contrast and the switch.
    expect(stops.slice(2)).toEqual(['checkbox in header', 'switch']);
    // Space on the checkbox turns high contrast on, and it is drawn.
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Space');
    await expect(html(page)).toHaveAttribute('data-contrast', 'high');
    await expect(html(page)).toHaveAttribute('data-theme', 'dark');
    await page.keyboard.press('Space');
    await expect(html(page)).not.toHaveAttribute('data-contrast', 'high');
  });
}

// The device is set to the other mode, so going back has to come from the reader's choice.
for (const [mode, device] of [
  ['light', 'dark'],
  ['dark', 'light'],
] as const) {
  test(`turning high contrast off goes back to ${mode}, after a reload too`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: device });
    await page.goto(emptyStart('stack-array'));
    await chooseTheme(page, mode);
    await chooseTheme(page, 'contrast');
    await page.reload();
    await expect(contrast(page)).toBeChecked();
    await expect(html(page)).toHaveAttribute('data-contrast', 'high');
    await contrast(page).uncheck();
    await expect(html(page)).toHaveAttribute('data-theme', mode);
    await expect(html(page)).not.toHaveAttribute('data-contrast', 'high');
    await expect(switchButton(page)).toHaveAttribute(
      'aria-label',
      mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode',
    );
    // And it stays there after a reload.
    await page.reload();
    await expect(html(page)).toHaveAttribute('data-theme', mode);
    await expect(html(page)).not.toHaveAttribute('data-contrast', 'high');
  });
}

/** What this browser holds for the theme: StepWise's choice and the switch's. */
const storedThemes = (page: Page) =>
  page.evaluate(() => ({
    stepwise: localStorage.getItem('stepwise:theme'),
    switch: localStorage.getItem('hw-theme'),
  }));

test('with nothing chosen, turning high contrast off goes back to the device', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(emptyStart('stack-array'));
  await chooseTheme(page, 'contrast');
  await contrast(page).uncheck();
  await expect(html(page)).not.toHaveAttribute('data-contrast', 'high');
  await expect(html(page)).toHaveAttribute('data-theme', 'dark');
  expect(await storedThemes(page)).toEqual({ stepwise: '"auto"', switch: null });
  // It follows the device again.
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(html(page)).toHaveAttribute('data-theme', 'light');
  expect(await storedThemes(page)).toEqual({ stepwise: '"auto"', switch: null });
});

test("the device's setting going light leaves high contrast on and stores nothing", async ({
  page,
}) => {
  // A device on automatic appearance, dark in the evening; the reader never clicked the switch.
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(emptyStart('stack-array'));
  await chooseTheme(page, 'contrast');
  const before = await storedThemes(page);
  expect(before.stepwise).toBe('"contrast"');
  // Morning: the device turns light while the page is open.
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForTimeout(500);
  await expect(html(page)).toHaveAttribute('data-contrast', 'high');
  await expect(html(page)).toHaveAttribute('data-theme', 'dark');
  await expect(contrast(page)).toBeChecked();
  expect(await storedThemes(page)).toEqual(before);
  await page.reload();
  await expect(html(page)).toHaveAttribute('data-contrast', 'high');
  await expect(contrast(page)).toBeChecked();
});

test('two tabs: turning high contrast off in one takes both back to the device, storing no choice', async ({
  page,
  context,
}) => {
  await page.goto(emptyStart('stack-array'));
  await chooseTheme(page, 'contrast');
  const other = await context.newPage();
  await other.goto('/');
  await expect(html(other)).toHaveAttribute('data-contrast', 'high');
  await contrast(page).uncheck();
  // The other tab follows: high contrast off, the device's light, and nothing written as light.
  await expect(html(other)).not.toHaveAttribute('data-contrast', 'high');
  await expect(html(other)).toHaveAttribute('data-theme', 'light');
  await expect(contrast(other)).not.toBeChecked();
  await other.waitForTimeout(500);
  expect(await storedThemes(page)).toEqual({ stepwise: '"auto"', switch: null });
  // Both still follow the device.
  await page.emulateMedia({ colorScheme: 'dark' });
  await other.emulateMedia({ colorScheme: 'dark' });
  await expect(html(page)).toHaveAttribute('data-theme', 'dark');
  await expect(html(other)).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(html(page)).toHaveAttribute('data-theme', 'dark');
  await expect(html(page)).not.toHaveAttribute('data-contrast', 'high');
});

test('two tabs: the switch clicked in one turns high contrast off in both', async ({
  page,
  context,
}) => {
  await page.goto(emptyStart('stack-array'));
  await chooseTheme(page, 'contrast');
  const other = await context.newPage();
  await other.goto('/');
  await expect(html(other)).toHaveAttribute('data-contrast', 'high');
  await switchButton(page).click();
  await expect(html(page)).toHaveAttribute('data-theme', 'light');
  await expect(html(other)).toHaveAttribute('data-theme', 'light');
  await expect(html(other)).not.toHaveAttribute('data-contrast', 'high');
  expect(await storedThemes(other)).toEqual({ stepwise: '"light"', switch: 'light' });
});

test('the switch turns high contrast off and goes light', async ({ page }) => {
  await page.goto(emptyStart('stack-array'));
  await chooseTheme(page, 'contrast');
  await switchButton(page).click();
  await expect(html(page)).toHaveAttribute('data-theme', 'light');
  await expect(html(page)).not.toHaveAttribute('data-contrast', 'high');
  await expect(contrast(page)).not.toBeChecked();
});

test('a stored high contrast choice is drawn before the app has run', async ({ page }) => {
  await page.goto(emptyStart('stack-array'));
  await chooseTheme(page, 'contrast');
  // Hold the app back: only the page's own head scripts run.
  await page.route('**/assets/*.js', (route) => route.abort());
  await page.reload();
  await expect(html(page)).toHaveAttribute('data-contrast', 'high');
  await expect(html(page)).toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(
    'rgb(0, 0, 0)',
  );
});

for (const width of [320, 375]) {
  test(`at ${width}px the header keeps everything on screen, the checkbox 44px tall`, async ({
    page,
  }) => {
    await accountsOn(page);
    await mockSupabase(page);
    await page.setViewportSize({ width, height: 740 });
    await page.goto('/stack-array/');
    const signIn = page.locator('header.site').getByRole('button', { name: 'Sign in' });
    await expect(signIn).toBeVisible();
    const label = page.locator('header.site label').filter({ has: contrast(page) });
    for (const el of [page.locator('header.site .brand'), label, switchButton(page), signIn]) {
      const box = (await el.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    expect((await label.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(
      await page.evaluate(() => {
        const h = document.querySelector('header.site')!;
        return h.scrollWidth - h.clientWidth;
      }),
    ).toBeLessThanOrEqual(0);
    // The shorter label on a phone, the whole name for assistive technology.
    await expect(label).toContainText('Contrast');
    await expect(contrast(page)).toHaveAccessibleName('High contrast');
  });
}
