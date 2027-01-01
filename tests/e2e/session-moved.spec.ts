/**
 * The page shows one reader while another tab signs them out and somebody else in. What was
 * pressed for the first reader is never sent as the second, whether the page has heard of the
 * change or hears of it halfway (src/account/person-client.ts). The backend's own tests are in
 * src/account/session-moved.test.ts; these hold the components to whom they were pressed for.
 */
import { expect, test, type Page } from '@playwright/test';
import { listRow } from './lists-mock';
import {
  accountsOn,
  HOST,
  mockSupabase,
  OTHER,
  OTHER_SESSION,
  row,
  SESSION,
  storedSession,
  USER,
} from './supabase-mock';

const NOT_SENT = 'so the request was not sent. Someone else may have signed in here.';

/** Every table or function request, as "POST lesson_lists as reader@example.com". */
function requests(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (!r.url().startsWith(`${HOST}/rest/v1/`) || r.method() === 'OPTIONS') return;
    const payload = (r.headers()['authorization'] ?? '').split('.')[1];
    const sub = payload && JSON.parse(Buffer.from(payload, 'base64url').toString()).sub;
    const who = sub === USER.id ? USER.email : sub === OTHER.id ? OTHER.email : 'nobody';
    seen.push(`${r.method()} ${url.pathname.slice('/rest/v1/'.length)} as ${who}`);
  });
  return seen;
}
const asOther = (seen: string[], what: string) =>
  seen.filter((s) => s.includes(what) && s.endsWith(OTHER.email));

/** Another tab signs the other reader in; with `hears`, this page is told as tabs tell each other. */
const otherTab = (page: Page, hears: boolean) =>
  page.evaluate(
    ([session, tell]) => {
      localStorage.setItem('stepwise:auth', JSON.stringify(session));
      if (tell) new BroadcastChannel('stepwise:auth').postMessage({ event: 'SIGNED_IN', session });
    },
    [OTHER_SESSION, hears] as const,
  );

/** Hold the first request like this until the returned function is called. */
async function hold(page: Page, method: string, table: string) {
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => (release = r));
  let arrived: () => void = () => {};
  const held = new Promise<void>((r) => (arrived = r));
  let first = true;
  await page.route(`${HOST}/rest/v1/${table}*`, async (route) => {
    if (first && route.request().method() === method) {
      first = false;
      arrived();
      await gate;
    }
    await route.fallback();
  });
  return { held, release };
}

const header = (page: Page) => page.getByRole('banner');
const menu = (page: Page) => header(page).getByText('Account', { exact: true });
const shows = async (page: Page, email: string) =>
  expect(header(page).locator('.menu .email')).toHaveText(email);

test.beforeEach(async ({ page }) => {
  await accountsOn(page);
  await storedSession(page);
});

test('the delete question names the account, and a yes to it deletes nobody else’s', async ({
  page,
}) => {
  const seen = requests(page);
  await mockSupabase(page);
  await page.goto('/');
  await menu(page).click();
  await shows(page, USER.email);
  await header(page).getByRole('button', { name: 'Delete my StepWise data' }).click();
  const ask = page.getByRole('dialog', { name: 'Delete my StepWise data' });
  await expect(ask.locator('.email')).toHaveText(USER.email);

  // The page itself moves on to the other reader while the question is open.
  await otherTab(page, true);
  await shows(page, OTHER.email);
  await expect(ask.locator('.email')).toHaveText(USER.email);
  await ask.getByRole('button', { name: 'Delete my data' }).click();
  await expect(ask.getByRole('status')).toContainText(NOT_SENT);
  await expect(ask).not.toContainText(/reload|refresh/i);
  expect(seen.filter((s) => s.includes('delete_my_data'))).toEqual([]);

  // Asked again, it names the reader it would act for.
  await ask.getByRole('button', { name: 'Keep my data' }).click();
  await menu(page).click();
  await header(page).getByRole('button', { name: 'Delete my StepWise data' }).click();
  await expect(ask.locator('.email')).toHaveText(OTHER.email);
});

test('a Save in a page that has not heard is refused in words, and keeps the name', async ({
  page,
}) => {
  const seen = requests(page);
  const mock = await mockSupabase(page);
  await page.goto('/stack-array/');
  await page.getByRole('tab', { name: 'Examples' }).click();
  await expect(page.getByText('Nothing from this page in your account yet.')).toBeVisible();
  await otherTab(page, false);
  await page.getByPlaceholder('Name this example').fill('Two pushes');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.notice', { hasText: NOT_SENT })).toBeVisible();
  await expect(page.getByPlaceholder('Name this example')).toHaveValue('Two pushes');
  // Longer than a short notice stays: there are three sentences to read.
  await page.waitForTimeout(6000);
  await expect(page.locator('.notice', { hasText: NOT_SENT })).toBeVisible();
  expect(asOther(seen, 'saved_examples')).toEqual([]);
  expect(mock.rows).toEqual([]);
});

test('an example going into a new list stays with the reader who pressed Add', async ({ page }) => {
  const seen = requests(page);
  await mockSupabase(page, {
    rows: [row({ viz: 'stack-array', title: 'Mine', example: { format: 1 } })],
  });
  await page.goto('/stack-array/');
  await page.getByRole('tab', { name: 'Examples' }).click();
  await page.getByRole('button', { name: 'Add Mine to a lesson list' }).click();
  await page.getByLabel('Name of the new list').fill('Week 1');
  const { held, release } = await hold(page, 'POST', 'lesson_lists');
  await page.getByRole('button', { name: 'Make the list and add' }).click();
  await held;
  await otherTab(page, true);
  // The panel is the other reader's now.
  await expect(page.getByText('Nothing from this page in your account yet.')).toBeVisible();
  release();
  // The list was made before the change: the words say so.
  await expect(
    page.getByText('The list "Week 1" was made, and it is empty. This browser could not confirm'),
  ).toContainText(NOT_SENT);
  expect(seen).toContain(`POST lesson_lists as ${USER.email}`);
  expect(seen.filter((s) => s.includes('lesson_list_items'))).toEqual([]);
});

test('the lists offered for an example are those of the reader the page shows', async ({
  page,
}) => {
  const theirs = row({
    viz: 'stack-array',
    title: 'Theirs',
    owner: OTHER.id,
    example: { format: 1 },
  });
  const seen = requests(page);
  await mockSupabase(page, {
    rows: [row({ viz: 'stack-array', title: 'Mine', example: { format: 1 } }), theirs],
    lists: [listRow({ title: 'Class A' })],
  });
  // The mock's tables hold one reader's rows; this one is the other's.
  await page.route(`${HOST}/rest/v1/saved_examples*`, async (route) => {
    if (!route.request().url().includes(OTHER.id)) return route.fallback();
    await route.fulfill({ json: [theirs], headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await page.goto('/stack-array/');
  await page.getByRole('tab', { name: 'Examples' }).click();
  await page.getByRole('button', { name: 'Add Mine to a lesson list' }).click();
  await expect(page.getByLabel('Lesson list', { exact: true })).toBeVisible();
  await otherTab(page, true);
  await page.getByRole('button', { name: 'Add Theirs to a lesson list' }).click();
  await expect.poll(() => asOther(seen, 'GET lesson_lists').length).toBe(1);
});

test('a list made as the page moves on is not opened as the other reader', async ({ page }) => {
  const seen = requests(page);
  await mockSupabase(page);
  await page.goto('/#lists');
  await page.getByLabel('New list').fill('Week 1');
  const { held, release } = await hold(page, 'POST', 'lesson_lists');
  await page.getByRole('button', { name: 'Make the list' }).click();
  await held;
  await otherTab(page, true);
  await expect.poll(() => asOther(seen, 'GET lesson_lists').length).toBe(1);
  release();
  await expect(page.getByText('Made the list "Week 1".')).toBeVisible();
  await page.waitForTimeout(500);
  // Only the other reader's own lists were read.
  expect(asOther(seen, 'lesson_lists')).toHaveLength(1);
});

test('a list made whose example did not get an answer: says so, and Add again uses it', async ({
  page,
}) => {
  const mock = await mockSupabase(page, {
    rows: [row({ viz: 'stack-array', title: 'Mine', example: { format: 1 } })],
  });
  await page.goto('/stack-array/');
  await page.getByRole('tab', { name: 'Examples' }).click();
  await page.getByRole('button', { name: 'Add Mine to a lesson list' }).click();
  await page.getByLabel('Name of the new list').fill('Week 1');
  let cut = true;
  await page.route(`${HOST}/rest/v1/lesson_list_items*`, (route) =>
    cut && route.request().method() === 'POST' ? route.abort() : route.fallback(),
  );
  await page.getByRole('button', { name: 'Make the list and add' }).click();
  await expect(
    page.getByText(
      'The list "Week 1" was made, but the example may not be in it. Could not reach the account server.',
    ),
  ).toBeVisible();
  cut = false;
  // The list is the one picked now, so there is no second one.
  await expect(page.getByLabel('Lesson list', { exact: true })).toHaveValue(mock.lists[0]!.id);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Added "Mine" to "Week 1".')).toBeVisible();
  expect([mock.lists.length, mock.items.length]).toEqual([1, 1]);
});

test('settings and progress stay with the reader they were made by, in both tabs', async ({
  page,
  context,
}) => {
  const mock = await mockSupabase(page);
  await page.goto('/stack-array/');
  await menu(page).click();
  await shows(page, USER.email);
  const theme = (p: Page) => header(p).getByRole('combobox', { name: 'Theme' });
  await theme(page).selectOption('dark');
  await expect
    .poll(() => mock.preferences?.prefs, { timeout: 10_000 })
    .toMatchObject({
      theme: { value: 'dark' },
    });

  // Another tab signs the other reader in, and is kept from telling this one.
  const tab = await context.newPage();
  await tab.addInitScript(() => Reflect.deleteProperty(window, 'BroadcastChannel'));
  await accountsOn(tab);
  const second = await mockSupabase(tab);
  await tab.addInitScript(
    (s) => localStorage.setItem('stepwise:auth', JSON.stringify(s)),
    OTHER_SESSION,
  );
  await tab.goto('/stack-array/');
  await menu(tab).click();
  await shows(tab, OTHER.email);
  // They start with the usual settings, not the first reader's.
  await expect(theme(tab)).toHaveValue('auto');
  await theme(tab).selectOption('light');
  await expect
    .poll(() => second.otherPreferences?.prefs, { timeout: 10_000 })
    .toMatchObject({ theme: { value: 'light' } });

  // A change in the first tab is still the first reader's, and is not sent.
  const keys = () =>
    page.evaluate(
      (id) => ['', `copy:${id}:`].map((c) => localStorage.getItem(`stepwise:${c}theme`)),
      OTHER.id,
    );
  await theme(page).selectOption('contrast');
  expect(await keys()).toEqual(['"contrast"', '"light"']);

  // The first tab hears: it shows the other reader's settings, and sends them nothing of the first's.
  await otherTab(page, true);
  await shows(page, OTHER.email);
  await expect(theme(page)).toHaveValue('light');
  await page.waitForTimeout(4000);
  for (const m of [mock, second])
    expect(JSON.stringify(m.otherPreferences ?? null)).not.toMatch(/dark|contrast/);
  expect(mock.preferences?.prefs).toMatchObject({ theme: { value: 'dark' } });

  // A new page opens with the copy on show last, and the first reader finds their change again.
  await page.reload();
  await expect(theme(page)).toHaveValue('light');
  await page.evaluate((s) => {
    localStorage.setItem('stepwise:auth', JSON.stringify(s));
    new BroadcastChannel('stepwise:auth').postMessage({ event: 'SIGNED_IN', session: s });
  }, SESSION);
  await expect(theme(page)).toHaveValue('contrast');
  await expect.poll(() => mock.preferences?.prefs).toMatchObject({ theme: { value: 'contrast' } });
});

test('a delete leaves a reader who signed in meanwhile signed in, and says whose data is gone', async ({
  page,
}) => {
  const mock = await mockSupabase(page);
  await page.goto('/');
  await menu(page).click();
  await shows(page, USER.email);
  await header(page).getByRole('button', { name: 'Delete my StepWise data' }).click();
  const ask = page.getByRole('dialog', { name: 'Delete my StepWise data' });
  const { held, release } = await hold(page, 'POST', 'rpc/delete_my_data');
  await ask.getByRole('button', { name: 'Delete my data' }).click();
  await held;
  await otherTab(page, false);
  release();
  await expect(ask.getByRole('status')).toHaveText(
    `The StepWise data of ${USER.email} is deleted, and that account is no longer signed in here. ${OTHER.email} has signed in since, and nothing of theirs was deleted.`,
  );
  await shows(page, OTHER.email);
  expect(mock.calls.filter((c) => c.url.pathname === '/auth/v1/logout')).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('stepwise:auth'))).toContain(OTHER.id);
  await ask.getByRole('button', { name: 'Close' }).click();
  await expect(menu(page)).toBeFocused();
});

test('Sign out leaves a reader the page had not heard of signed in, and shows them', async ({
  page,
}) => {
  const mock = await mockSupabase(page);
  await page.goto('/');
  await menu(page).click();
  await shows(page, USER.email);
  await otherTab(page, false);
  await header(page).getByRole('button', { name: 'Sign out' }).click();
  await expect(
    page.getByText(
      `${USER.email} was no longer signed in here: ${OTHER.email} has signed in since, and stays signed in.`,
    ),
  ).toBeVisible();
  await shows(page, OTHER.email);
  expect(mock.calls.filter((c) => c.url.pathname === '/auth/v1/logout')).toEqual([]);
});
