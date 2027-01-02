/**
 * The page shows one reader while another tab signs them out and somebody else in. What was
 * pressed for the first reader is never sent as the second, whether the page has heard of the
 * change or hears of it halfway (src/account/person-client.ts). The backend's own tests are in
 * src/account/session-moved.test.ts; these hold the components to whom they were pressed for.
 */
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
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
  // This tab misses what the other one does to the session, as a page asleep does.
  await page.addInitScript(() =>
    addEventListener('storage', (e) => {
      if (e.key === 'stepwise:auth') e.stopImmediatePropagation();
    }),
  );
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
      (ids) => ids.map((id) => localStorage.getItem(`stepwise:copy:${id}:theme`)),
      [USER.id, OTHER.id],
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

test('signed out, the page is nobody’s: what is done there goes to who signs in next', async ({
  page,
}) => {
  const mock = await mockSupabase(page);
  const theme = header(page).getByRole('combobox', { name: 'Theme' });
  const recent = page.getByRole('region', { name: 'Pick up where you left off' });
  const progress = page.getByRole('region', { name: 'Your progress' });
  const lesson = page.locator('.learn .lesson').getByRole('checkbox').first();
  // The first reader reads a lesson, chooses a theme, and signs out on the home page.
  await page.goto('/bst/');
  await menu(page).click();
  await shows(page, USER.email);
  await theme.selectOption('dark');
  await page.getByRole('tab', { name: 'Learn' }).click();
  await lesson.check();
  await page.goto('/');
  await expect(progress).toBeVisible();
  await expect(recent.locator('.title')).toHaveText(['Binary search tree']);
  await menu(page).click();
  await expect(header(page).locator('.menu')).toContainText(
    'While you are signed out, your settings and progress do not show here. They come back when you sign in again.',
  );
  await header(page).getByRole('button', { name: 'Sign out' }).click();
  await expect(
    page.getByText(
      'Signed out, so your settings and progress do not show. Anything kept in your account shows again when you sign in.',
    ),
  ).toBeVisible();
  await expect(theme).toHaveValue('auto');
  await expect(progress).toHaveCount(0);
  await expect(recent).toHaveCount(0);

  // Somebody else studies before signing in; it is still there after a reload.
  await page.goto('/avl/');
  await page.getByRole('tab', { name: 'Learn' }).click();
  await expect(lesson).not.toBeChecked();
  await lesson.check();
  await theme.selectOption('light');
  await page.goto('/');
  await page.reload();
  await expect(theme).toHaveValue('light');
  await expect(recent.locator('.title')).toHaveText(['AVL tree']);
  await header(page).getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('dialog', { name: 'Sign in' })).toContainText(
    'The settings and progress made here while nobody is signed in are added to the account you sign in to.',
  );
  await page.keyboard.press('Escape');

  // They sign in: theirs, and not the first reader's.
  const arrives = (session: unknown) =>
    page.evaluate((s) => {
      localStorage.setItem('stepwise:auth', JSON.stringify(s));
      new BroadcastChannel('stepwise:auth').postMessage({ event: 'SIGNED_IN', session: s });
    }, session);
  await arrives(OTHER_SESSION);
  await expect
    .poll(() => Object.keys((mock.otherPreferences?.progress as { pages: object })?.pages ?? {}))
    .toEqual(['avl']);
  expect(mock.otherPreferences?.prefs).toMatchObject({ theme: { value: 'light' } });
  await expect(recent.locator('.title')).toHaveText(['AVL tree']);

  // And the first reader finds their own.
  await menu(page).click();
  await header(page).getByRole('button', { name: 'Sign out' }).click();
  await expect(progress).toHaveCount(0);
  await arrives(SESSION);
  await expect(theme).toHaveValue('dark');
  await expect(recent.locator('.title')).toHaveText(['Binary search tree']);
  await expect.poll(() => mock.preferences?.prefs).toMatchObject({ theme: { value: 'dark' } });
  expect(Object.keys((mock.preferences!.progress as { pages: object }).pages)).toEqual(['bst']);
});

test('a page left open at a sign-out is not in the next visitor’s recent pages', async ({
  page,
}) => {
  await mockSupabase(page);
  await page.goto('/bst/');
  await menu(page).click();
  await shows(page, USER.email);
  await page.getByRole('button', { name: 'Step back' }).click();
  await header(page).getByRole('button', { name: 'Sign out' }).click();
  await expect(header(page).getByRole('button', { name: 'Sign in' })).toBeVisible();
  const recents = () =>
    page.evaluate(
      (id) =>
        ['', `copy:${id}:`].map((c) =>
          (JSON.parse(localStorage.getItem(`stepwise:${c}recent`) ?? '[]') as { id: string }[]).map(
            (r) => r.id,
          ),
        ),
      USER.id,
    );
  await page.goto('/');
  expect(await recents()).toEqual([[], ['bst']]);

  // Worked on after the sign-out, it is.
  await page.goto('/bst/');
  await expect(page.getByRole('button', { name: 'Step back' })).toBeVisible();
  await page.goto('/');
  expect(await recents()).toEqual([['bst'], ['bst']]);
});

test('a session that is over as the page starts shows nobody’s copy, and says why', async ({
  page,
}) => {
  await mockSupabase(page);
  await page.addInitScript((id) => {
    localStorage.setItem(`stepwise:copy:${id}:theme`, '"dark"');
  }, USER.id);
  await page.route(`${HOST}/auth/v1/user`, (route) =>
    route.fulfill({
      status: 403,
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { code: 403, error_code: 'session_not_found', msg: 'Session not found' },
    }),
  );
  await page.goto('/');
  await expect(page.getByText('You are signed out here')).toHaveCount(1);
  await expect(header(page).getByRole('combobox', { name: 'Theme' })).toHaveValue('auto');
  await expect(header(page).getByRole('button', { name: 'Sign in' })).toBeVisible();
});

test('a session that could not be renewed as the page starts shows nobody’s copy, and says why', async ({
  page,
}) => {
  await mockSupabase(page);
  await page.addInitScript(
    ([id, session]) => {
      localStorage.setItem(`stepwise:copy:${id}:theme`, '"dark"');
      localStorage.setItem('stepwise:auth', JSON.stringify(session));
    },
    [USER.id, { ...SESSION, expires_at: 1_700_000_000 }] as const,
  );
  await page.route(`${HOST}/auth/v1/token*`, (route) =>
    route.fulfill({
      status: 400,
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { code: 400, error_code: 'refresh_token_not_found', msg: 'Not found' },
    }),
  );
  await page.goto('/');
  await expect(page.getByText('You are signed out here')).toHaveCount(1);
  await expect(header(page).getByRole('combobox', { name: 'Theme' })).toHaveValue('auto');
});

test('a signed-in reader’s recent pages are their own list, which Clear empties', async ({
  page,
}) => {
  await mockSupabase(page);
  await page.addInitScript(() => {
    if (!localStorage.getItem('stepwise:recent'))
      localStorage.setItem('stepwise:recent', JSON.stringify([]));
  });
  for (const id of ['bst', 'avl']) {
    await page.goto(`/${id}/`);
    await menu(page).click();
    await shows(page, USER.email);
    await expect(page.getByRole('button', { name: 'Step back' })).toBeVisible();
  }
  await page.goto('/');
  const titles = page.getByRole('region', { name: 'Pick up where you left off' }).locator('.title');
  await expect(titles).toHaveText(['AVL tree', 'Binary search tree']);
  await page.getByRole('button', { name: 'Clear recent pages' }).click();
  await expect(titles).toHaveCount(0);
  await page.reload();
  await menu(page).click();
  await shows(page, USER.email);
  await expect(titles).toHaveCount(0);
});

test('a list made without an answer is not made again by the next press', async ({ page }) => {
  const mock = await mockSupabase(page, {
    rows: [row({ viz: 'stack-array', title: 'Mine', example: { format: 1 } })],
  });
  await page.goto('/stack-array/');
  await page.getByRole('tab', { name: 'Examples' }).click();
  await page.getByRole('button', { name: 'Add Mine to a lesson list' }).click();
  await page.getByLabel('Name of the new list').fill('Week 1');
  let cut = true;
  await page.route(`${HOST}/rest/v1/lesson_lists*`, async (route) => {
    if (!cut || route.request().method() !== 'POST') return route.fallback();
    cut = false;
    // The server makes the list, and its answer is lost.
    mock.lists.push(listRow({ title: 'Week 1' }));
    await route.abort();
  });
  const press = page.getByRole('button', { name: 'Make the list and add' });
  await press.click();
  await expect(page.getByText('Could not reach the account server.')).toBeVisible();
  await press.click();
  await expect(page.getByText('Added "Mine" to "Week 1".')).toBeVisible();
  expect([mock.lists.length, mock.items.length]).toEqual([1, 1]);
});

test.describe('two tabs of one browser', () => {
  /** One account service for every tab. */
  async function browserOf(context: BrowserContext) {
    await accountsOn(context as unknown as Page);
    return mockSupabase(context as unknown as Page);
  }
  /** Sign in (the emailed link, in this tab) and wait until the page shows them. */
  async function signsIn(tab: Page, who: typeof USER) {
    await tab.goto(`/?token_hash=${who === OTHER ? 'other' : 'reader'}&type=email`);
    await tab.getByRole('button', { name: 'Finish signing in' }).click();
    await shows(tab, who.email);
  }
  async function signsOut(tab: Page) {
    await menu(tab).click();
    await header(tab).getByRole('button', { name: 'Sign out' }).click();
    await expect(header(tab).getByRole('button', { name: 'Sign in' })).toBeVisible();
  }
  const lesson = (tab: Page) => tab.locator('.learn .lesson').getByRole('checkbox').first();
  const openLesson = async (tab: Page, id: string) => {
    await tab.goto(`/${id}/`);
    await tab.getByRole('tab', { name: 'Learn' }).click();
  };
  const pagesOf = (row: { progress: unknown } | undefined) =>
    Object.keys((row?.progress as { pages?: object } | undefined)?.pages ?? {});

  for (const reload of [false, true])
    test(`a tab loaded signed out follows a sign-in in another${reload ? ', and a reload' : ''}`, async ({
      context,
    }) => {
      const mock = await browserOf(context);
      const [one, two] = [await context.newPage(), await context.newPage()];
      await one.goto('/');
      await openLesson(two, 'avl');
      await expect(header(two).getByRole('button', { name: 'Sign in' })).toBeVisible();

      await signsIn(one, USER);
      await shows(two, USER.email);
      await lesson(two).check();
      if (reload) {
        await two.reload();
        await two.getByRole('tab', { name: 'Learn' }).click();
      }
      await expect(lesson(two)).toBeChecked();
      await expect.poll(() => pagesOf(mock.preferences), { timeout: 10_000 }).toEqual(['avl']);

      // They sign out in one tab; the other shows nobody, and says why.
      await signsOut(one);
      await expect(lesson(two)).not.toBeChecked();
      await expect(two.getByText('You are signed out here, so')).toHaveCount(1);

      // The next person gets none of it.
      await signsIn(one, OTHER);
      await shows(two, OTHER.email);
      await expect(lesson(two)).not.toBeChecked();
      await one.waitForTimeout(3500);
      expect(pagesOf(mock.otherPreferences)).toEqual([]);
      expect(pagesOf(mock.preferences)).toEqual(['avl']);
    });

  test('a delete with a lesson page open in a second tab leaves nothing of them here', async ({
    context,
  }) => {
    await browserOf(context);
    const one = await context.newPage();
    await signsIn(one, USER);
    const two = await context.newPage();
    await openLesson(two, 'bst');
    await shows(two, USER.email);
    await lesson(two).check();
    // A lesson on screen for a second counts as read: let that pass while it is still theirs.
    await two.waitForTimeout(1500);
    await menu(one).click();
    await header(one).getByRole('button', { name: 'Delete my StepWise data' }).click();
    const ask = one.getByRole('dialog', { name: 'Delete my StepWise data' });
    await ask.getByRole('button', { name: 'Delete my data' }).click();
    await expect(ask.getByRole('status')).toContainText('is deleted');
    await expect(
      two.getByText(
        'You are signed out here, so your settings and progress do not show. Anything kept in your account shows again when you sign in.',
      ),
    ).toBeVisible();
    await expect(lesson(two)).not.toBeChecked();
    const left = () =>
      one.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('stepwise:copy:')));
    expect(await left()).toEqual([]);
    await two.close();
    expect(await left()).toEqual([]);
  });

  test('a delete stays a delete when another tab renews the session, and saves, meanwhile', async ({
    context,
  }) => {
    const mock = await browserOf(context);
    const one = await context.newPage();
    await signsIn(one, USER);
    await openLesson(one, 'avl');
    await lesson(one).check();
    await expect.poll(() => pagesOf(mock.preferences), { timeout: 10_000 }).toEqual(['avl']);
    const two = await context.newPage();
    await openLesson(two, 'bst');
    await shows(two, USER.email);

    await menu(one).click();
    await header(one).getByRole('button', { name: 'Delete my StepWise data' }).click();
    const ask = one.getByRole('dialog', { name: 'Delete my StepWise data' });
    // The page's own listener was there first, so it has heard by the time this one has.
    const heard = one.evaluate(
      () =>
        new Promise<void>((r) =>
          addEventListener('storage', (e) => {
            if (e.key === 'stepwise:auth') r();
          }),
        ),
    );
    // The host has deleted everything, and its answer is still on its way.
    let answer: () => void = () => {};
    const gate = new Promise<void>((r) => (answer = r));
    let gone: () => void = () => {};
    const deleted = new Promise<void>((r) => (gone = r));
    await one.route(`${HOST}/rest/v1/rpc/delete_my_data`, async (route) => {
      if (route.request().method() === 'OPTIONS') return route.fallback();
      mock.preferences = undefined;
      gone();
      await gate;
      await route.fallback();
    });
    await ask.getByRole('button', { name: 'Delete my data' }).click();
    await deleted;
    const asked = [requests(one), requests(two)];
    await two.evaluate(
      (session) => localStorage.setItem('stepwise:auth', JSON.stringify(session)),
      { ...SESSION, refresh_token: 'renewed' },
    );
    await heard;
    // The second tab has a change, and saves it at once, as a page that is left does.
    await lesson(two).check();
    await two.evaluate(() => void dispatchEvent(new Event('pagehide')));
    answer();
    await expect(ask.getByRole('status')).toContainText('is deleted');
    expect(asked.flat().filter((r) => r.includes('preferences'))).toEqual([]);
    expect(mock.preferences).toBeUndefined();
    await ask.getByRole('button', { name: 'Close' }).click();
    await expect(lesson(one)).not.toBeChecked();

    // The next person finds nothing of it.
    await expect(header(two).getByRole('button', { name: 'Sign in' })).toBeVisible();
    await two.close();
    await signsIn(one, OTHER);
    await openLesson(one, 'avl');
    await expect(lesson(one)).not.toBeChecked();
    expect(pagesOf(mock.otherPreferences)).toEqual([]);
  });

  test('a start without a connection shows whose session is kept, until they are signed out', async ({
    context,
  }) => {
    test.setTimeout(120_000);
    const mock = await browserOf(context);
    await context.route('**/blank-page', (r) =>
      r.fulfill({ contentType: 'text/html', body: '<title>blank</title>' }),
    );
    const page = await context.newPage();
    await page.goto('/blank-page');
    // The first reader's token has run out, and the account service cannot be reached.
    await page.evaluate(
      ([id, session]) => {
        localStorage.setItem(`stepwise:copy:${id}:theme`, '"dark"');
        localStorage.setItem('stepwise:auth', JSON.stringify(session));
      },
      [USER.id, { ...SESSION, expires_at: 1_700_000_000 }] as const,
    );
    let down = true;
    await context.route(`${HOST}/**`, (r) =>
      down ? r.abort('internetdisconnected') : r.fallback(),
    );
    await openLesson(page, 'avl');
    // supabase-js tries for about 25 seconds.
    await expect(menu(page)).toBeVisible({ timeout: 60_000 });
    await shows(page, USER.email);
    await expect(header(page).getByRole('button', { name: 'Sign in' })).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await menu(page).click();
    await expect(header(page).locator('.menu')).toContainText(
      'Could not reach the account server. Try again in a minute; the rest of the page still works. Your settings and progress are kept in this browser meanwhile.',
    );

    // Somebody else has to sign them out first. Then the page is nobody's.
    await header(page).getByRole('button', { name: 'Sign out' }).click();
    await expect(header(page).getByRole('button', { name: 'Sign in' })).toBeVisible();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark');
    await lesson(page).check();
    down = false;
    await signsIn(page, OTHER);
    await expect.poll(() => pagesOf(mock.otherPreferences), { timeout: 10_000 }).toEqual(['avl']);
    await signsOut(page);
    await signsIn(page, USER);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.waitForTimeout(3500);
    expect(pagesOf(mock.preferences)).toEqual([]);
  });

  for (const told of [true, false])
    test(`a page back from the browser’s cache shows its copy as it is now (${told ? 'with' : 'without'} storage events)`, async ({
      baseURL,
    }) => {
      test.setTimeout(60_000);
      // Playwright turns this cache off, and its small headless browser has none, so this test
      // starts a whole Chromium of its own.
      const browser = await chromium.launch({
        channel: 'chromium',
        ignoreDefaultArgs: ['--disable-back-forward-cache'],
      });
      try {
        const context = await browser.newContext({ baseURL, serviceWorkers: 'block' });
        const mock = await browserOf(context);
        await context.route('**/blank-page', (r) =>
          r.fulfill({ contentType: 'text/html', body: '<title>blank</title>' }),
        );
        await context.addInitScript((hears) => {
          addEventListener('pageshow', (e) => {
            if (e.persisted) document.documentElement.dataset.fromCache = 'yes';
          });
          // As in a browser that does not keep them for a page in its cache.
          if (!hears) addEventListener('storage', (e) => e.stopImmediatePropagation());
        }, told);
        const page = await context.newPage();
        await openLesson(page, 'avl');
        // The last lesson: one that is on screen for a second counts as read by itself.
        const last = page.locator('.learn .lesson').getByRole('checkbox').last();
        await last.check();
        const slugs = (row: { progress: unknown } | undefined) =>
          Object.keys(
            (row?.progress as { pages?: { avl?: { lessons: object } } } | undefined)?.pages?.avl
              ?.lessons ?? {},
          );
        await page.evaluate(() => scrollTo(0, 0));
        // That second runs on when the page is back, so let it end, off screen, before leaving.
        await page.waitForTimeout(1500);
        await header(page).getByRole('combobox', { name: 'Theme' }).selectOption('dark');
        await page.goto('/blank-page');

        // Meanwhile somebody signs in, which takes that work to their account, and signs out.
        const other = await context.newPage();
        await signsIn(other, OTHER);
        await expect
          .poll(() => slugs(mock.otherPreferences), { timeout: 10_000 })
          .toContain('try-this');
        await signsOut(other);

        await page.goBack({ waitUntil: 'commit' });
        await expect(page.locator('html')).toHaveAttribute('data-from-cache', 'yes');
        await expect(last).not.toBeChecked();
        await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark');
        await expect(page.locator('.notice')).toHaveCount(0);
        // What is done now is the next reader's, and only that.
        await page.locator('.learn .lesson').getByRole('checkbox').nth(1).check();
        await signsIn(other, USER);
        await expect
          .poll(() => slugs(mock.preferences).length, { timeout: 10_000 })
          .toBeGreaterThan(0);
        expect(slugs(mock.preferences)).not.toContain('try-this');
      } finally {
        await browser.close();
      }
    });

  test('an embed open at a sign-out lets go of the reader’s theme', async ({ context }) => {
    await browserOf(context);
    const one = await context.newPage();
    await signsIn(one, USER);
    await header(one).getByRole('combobox', { name: 'Theme' }).selectOption('dark');
    const embed = await context.newPage();
    await embed.goto('/bst/#embed=1');
    await expect(embed.locator('html')).toHaveAttribute('data-theme', 'dark');
    await signsOut(one);
    await expect(embed.locator('html')).not.toHaveAttribute('data-theme', 'dark');
  });
});
