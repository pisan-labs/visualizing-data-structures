<script lang="ts">
  import { tick } from 'svelte';
  import {
    account,
    confirmFinish,
    confirmSwitch,
    connect,
    continueWithGoogle,
    declineFinish,
    declineSwitch,
    dropHeldCode,
    sendSignInLink,
    signInWithCode,
    nameOf,
    signOut,
  } from '../account/account.svelte';
  import { asAccountError, type AccountUser } from '../account/backend';
  import { googleG } from '../account/google-g';
  import {
    CODE_LENGTH,
    CODE_MINUTES,
    codeAskedRecently,
    codeMessage,
    ENTER_CODE_LABEL,
  } from '../account/sign-in-code';
  import { deleteMyData, sync } from '../account/sync.svelte';
  import { loadTurnstile, type Turnstile } from '../account/turnstile';
  import { notify, prefs } from './state.svelte';
  import ListsMenuEntry from '../lists/ListsMenuEntry.svelte';

  /**
   * "Sign in" in the site header, and the account menu once signed in. App.svelte shows it only
   * when accounts are on and the page is not an embed.
   */

  let dialog: HTMLDialogElement | undefined = $state();
  let signInButton: HTMLButtonElement | undefined = $state();
  let emailInput: HTMLInputElement | undefined = $state();
  let email = $state('');
  let busy = $state<'' | 'email' | 'google' | 'code'>('');
  /** The address a link-only email went to (the service could not keep a code). */
  let sentTo = $state('');
  let problem = $state('');

  // The code step: the address the code went to (empty: the email form shows), what was sent,
  // the code typed, and why the last one did not sign in.
  let codeFor = $state('');
  let codeNote = $state('');
  let code = $state('');
  let codeError = $state('');
  let codeInput: HTMLInputElement | undefined = $state();
  /** This browser asked for a code in the last 10 minutes: offer the way back the email names. */
  let codeRecent = $state(false);

  // The service may ask to wait before it sends another email to an address (1, 3, 5, 8, 13 and
  // 21 minutes, growing). "Email me a sign-in code" stays off until then.
  let waitUntil = $state(0);
  let now = $state(Date.now());
  const waiting = $derived(waitUntil > now);
  $effect(() => {
    const ms = waitUntil - Date.now();
    if (ms <= 0) return;
    const t = setTimeout(() => (now = Date.now()), ms + 50);
    return () => clearTimeout(t);
  });
  const clock = (ms: number) =>
    new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  // A Turnstile check, shown only when the service asks for one.
  let challenge = $state<{ failed: boolean } | null>(null);
  let widgetBox: HTMLDivElement | undefined = $state();
  let turnstile: Turnstile | null = null;
  let widgetId: string | undefined;
  /** The address the check is for: once it passes, the same request goes again. */
  let challenged = '';

  function endChallenge() {
    if (turnstile && widgetId) turnstile.remove(widgetId);
    widgetId = undefined;
    challenge = null;
  }

  async function showChallenge(siteKey: string, failed: boolean, to: string) {
    challenged = to;
    challenge = { failed };
    if (widgetId) return;
    await tick();
    try {
      turnstile = await loadTurnstile();
    } catch (err) {
      problem = asAccountError(err).message;
      challenge = null;
      return;
    }
    if (!widgetBox || widgetId) return;
    widgetId = turnstile.render(widgetBox, {
      sitekey: siteKey,
      action: 'sign-in',
      theme: prefs.theme === 'dark' ? 'dark' : prefs.theme === 'auto' ? 'auto' : 'light',
      size: widgetBox.clientWidth < 300 ? 'compact' : 'normal',
      callback: (token) => void request(challenged, token),
      'error-callback': () => {
        problem = 'The check could not run. Try again, or use Google.';
      },
    });
  }

  async function request(to: string, token?: string) {
    busy = 'email';
    problem = '';
    sentTo = '';
    try {
      const answer = await sendSignInLink(to, token);
      if (answer.status === 'sent') {
        endChallenge();
        if (answer.withCode) {
          const again = codeFor === to;
          codeFor = to;
          code = '';
          codeError = '';
          codeRecent = true;
          codeNote = again
            ? `We sent a new code to ${to}. Earlier codes no longer work.`
            : `We sent a ${CODE_LENGTH}-digit code to ${to}. It works for ${CODE_MINUTES} minutes, in this browser.`;
          await tick();
          codeInput?.focus();
        } else {
          // The service could not keep a code, so the email has the link only.
          codeFor = '';
          sentTo = to;
        }
      } else if (answer.status === 'wait') {
        now = Date.now();
        waitUntil = Date.parse(answer.retryAt);
        endChallenge();
      } else {
        await showChallenge(answer.siteKey, answer.failed, to);
      }
    } catch (err) {
      // The address stays in the field, ready for another try.
      problem = asAccountError(err).message;
    } finally {
      busy = '';
      // A check's token works once: the next request needs a new one.
      if (token && turnstile && widgetId) turnstile.reset(widgetId);
    }
  }

  function open() {
    problem = '';
    sentTo = '';
    codeRecent = codeAskedRecently();
    endChallenge();
    dialog?.showModal();
    // Back with a code step open (the dialog was closed meanwhile): straight to the code box.
    if (codeFor) void tick().then(() => codeInput?.focus());
    // Load the account library now, so the buttons answer at once.
    connect().catch((e: unknown) => (problem = asAccountError(e).message));
  }

  function close() {
    dialog?.close();
  }

  // Closed (Escape, Close, the backdrop, or signed in): a code typed here goes, and so does a
  // sign-in kept after a lost connection, so the next person at this computer finds neither.
  function closed() {
    dropHeldCode();
    code = '';
    codeError = '';
  }

  function emailLink(e: SubmitEvent) {
    e.preventDefault();
    const to = email.trim();
    if (!to || waiting || busy) return;
    void request(to);
  }

  async function checkCode(e: SubmitEvent) {
    e.preventDefault();
    if (busy) return;
    busy = 'code';
    codeError = '';
    const result = await signInWithCode(codeFor, code);
    busy = '';
    if (result.status === 'signed-in') {
      // The dialog goes with the signed-out view: the focus goes to the account menu.
      dialog?.close();
      await tick();
      accountSummary?.focus();
      return;
    }
    codeError = codeMessage(result);
    await tick();
    codeInput?.focus();
    codeInput?.select();
  }

  function resend() {
    if (busy || waiting || !codeFor) return;
    void request(codeFor);
  }

  async function otherEmail() {
    dropHeldCode();
    codeFor = '';
    code = '';
    codeError = '';
    problem = '';
    await tick();
    emailInput?.focus();
  }

  /** ENTER_CODE_LABEL: the code step for the address typed above. */
  async function haveCode() {
    const to = email.trim();
    problem = '';
    if (!/^[^@\s]+@[^@\s]+$/.test(to)) {
      problem = 'Type the address the code went to, then choose this again.';
      emailInput?.focus();
      return;
    }
    dropHeldCode();
    codeFor = to;
    code = '';
    codeError = '';
    codeNote = `Type the ${CODE_LENGTH}-digit code from the email we sent to ${to}.`;
    await tick();
    codeInput?.focus();
  }

  // Signed in (here or in another tab): what was typed for the last sign-in goes, so that the next
  // person on this computer does not find it in the dialog.
  $effect(() => {
    if (!account.user) return;
    email = '';
    sentTo = '';
    problem = '';
    codeFor = '';
    codeNote = '';
    code = '';
    codeError = '';
    codeRecent = false;
  });

  async function google() {
    busy = 'google';
    problem = '';
    try {
      // On success the page leaves for Google's sign-in.
      await continueWithGoogle();
    } catch (err) {
      problem = asAccountError(err).message;
      busy = '';
    }
  }

  // The account menu, signed in.
  let menu: HTMLDetailsElement | undefined = $state();
  let accountSummary: HTMLElement | undefined = $state();
  let notifyBusy = $state(false);

  async function setNotify(e: Event & { currentTarget: HTMLInputElement }) {
    const box = e.currentTarget;
    notifyBusy = true;
    try {
      await sync.setNotifyNewPages(box.checked);
    } catch (err) {
      notify(asAccountError(err).message, 'error');
      box.checked = sync.notifyNewPages;
    } finally {
      notifyBusy = false;
    }
  }

  const syncNote = $derived(
    sync.status === 'syncing'
      ? 'Saving your settings and progress in your account…'
      : sync.status === 'offline'
        ? `${sync.problem} Your settings and progress are kept in this browser meanwhile.`
        : sync.status === 'unavailable'
          ? 'Your settings and progress are kept in this browser.'
          : 'Your settings and progress are kept in your account too.',
  );

  // "Delete my StepWise data", with a question first.
  let deleteDialog: HTMLDialogElement | undefined = $state();
  let keepButton: HTMLButtonElement | undefined = $state();
  let closeButton: HTMLButtonElement | undefined = $state();
  let deleting = $state(false);
  /** What the dialog says once it is done; empty until then. */
  let deleted = $state('');
  let deleteProblem = $state('');
  /** Whose data the open question is about: the reader the page showed as it opened. */
  let deleteFor = $state.raw<AccountUser | null>(null);

  async function askDelete() {
    deleted = '';
    deleteProblem = '';
    deleteFor = account.user;
    if (menu) menu.open = false;
    deleteDialog?.showModal();
    await tick();
    keepButton?.focus();
  }

  async function confirmDelete() {
    deleting = true;
    deleteProblem = '';
    try {
      await deleteMyData(deleteFor);
      const other = account.user;
      deleted =
        `The StepWise data of ${nameOf(deleteFor!)} is deleted, ` +
        (other
          ? `and that account is no longer signed in here. ${nameOf(other)} has signed in since, and nothing of theirs was deleted.`
          : 'and that account is signed out here.');
      await tick();
      closeButton?.focus();
    } catch (err) {
      deleteProblem = asAccountError(err).message;
    } finally {
      deleting = false;
    }
  }

  async function deleteClosed() {
    if (!deleted) return;
    // The menu that opened it is gone (signed out): put focus on Sign in. With somebody else
    // signed in, on their menu.
    await tick();
    (signInButton ?? accountSummary)?.focus();
  }

  // An emailed link for another account came back while someone is signed in here.
  let switchDialog: HTMLDialogElement | undefined = $state();
  $effect(() => {
    if (account.switchTo && !switchDialog?.open) switchDialog?.showModal();
    else if (!account.switchTo && switchDialog?.open) switchDialog.close();
  });

  // An emailed link came back while nobody is signed in: it is used only when the reader clicks.
  let finishDialog: HTMLDialogElement | undefined = $state();
  $effect(() => {
    if (account.finishLink && !finishDialog?.open) finishDialog?.showModal();
    else if (!account.finishLink && finishDialog?.open) finishDialog.close();
  });
</script>

{#if account.user}
  <details class="account-menu" bind:this={menu}>
    <summary class="btn small" bind:this={accountSummary}>Account</summary>
    <div class="menu card">
      <p>Signed in as <strong class="email">{account.user.email ?? 'you'}</strong></p>
      <ListsMenuEntry />
      <p class="muted small">{syncNote}</p>
      <div class="notify">
        <label>
          <input
            type="checkbox"
            checked={sync.notifyNewPages}
            disabled={notifyBusy || sync.status === 'unavailable'}
            onchange={setNotify}
            aria-describedby="notify-note"
          />
          Email me when StepWise adds new pages (at most once a day)
        </label>
        <p id="notify-note" class="muted small">You can turn this off here at any time.</p>
      </div>
      <div class="actions">
        <button class="btn small" onclick={() => signOut()} aria-describedby="signout-note"
          >Sign out</button
        >
        <button class="btn small danger" onclick={askDelete}>Delete my StepWise data</button>
      </div>
      <p id="signout-note" class="muted small">
        While you are signed out, your settings and progress do not show here. They come back when
        you sign in again.
      </p>
    </div>
  </details>
{:else}
  <button class="btn small" bind:this={signInButton} onclick={open} disabled={account.checking}>
    {account.checking ? 'Signing in…' : 'Sign in'}
  </button>
  <dialog
    bind:this={dialog}
    class="signin card"
    aria-labelledby="signin-title"
    onclose={closed}
    onclick={(e) => {
      // A click on the backdrop (outside the box) closes it.
      if (e.target === dialog) close();
    }}
  >
    <div class="box">
      <div class="head">
        <h2 id="signin-title">Sign in</h2>
        <button class="btn small" onclick={close}>Close</button>
      </div>
      <p>Keep your examples, settings and progress in an account and use them on any computer.</p>
      <p class="small">
        The settings and progress made here while nobody is signed in are added to the account you
        sign in to.
      </p>

      <!-- Google's branding guidelines: Google's own G, its colours and type, a pill shape. Both
           Gs are in the page and the theme shows one (no shared ids). -->
      <button class="gsi" onclick={google} disabled={busy !== ''}>
        <!-- Google's own G, a file bundled at build time; never reader input. -->
        <!-- eslint-disable-next-line svelte/no-at-html-tags -->
        <span class="g g-light">{@html googleG('light')}</span>
        <!-- eslint-disable-next-line svelte/no-at-html-tags -->
        <span class="g g-dark">{@html googleG('dark')}</span>
        <span>{busy === 'google' ? 'Opening Google…' : 'Continue with Google'}</span>
      </button>

      <div class="or" aria-hidden="true"><span>or</span></div>

      {#if codeFor}
        <div class="code-step">
          <p id="signin-code-note" class="status" class:problem={!!problem} role="status">
            {#if problem}
              {problem}
            {:else}
              <strong>Check your email.</strong>
              {codeNote}{waiting ? ` You can ask for another code at ${clock(waitUntil)}.` : ''}
            {/if}
          </p>
          <form onsubmit={checkCode} novalidate>
            <label for="signin-code">Sign-in code</label>
            <p id="signin-code-hint" class="small muted">
              {CODE_LENGTH} digits, from the email. Its link works too, in any browser.
            </p>
            <div class="row">
              <!-- No maxlength or pattern: "123 456" and "123-456" paste in whole. -->
              <input
                id="signin-code"
                class="field grow code"
                type="text"
                name="code"
                inputmode="numeric"
                autocomplete="one-time-code"
                autocapitalize="none"
                spellcheck="false"
                aria-describedby="signin-code-note signin-code-hint signin-code-error"
                aria-invalid={codeError ? 'true' : undefined}
                bind:this={codeInput}
                bind:value={code}
                oninput={() => (codeError = '')}
              />
              <button class="gsi" type="submit" disabled={busy !== ''}>
                {busy === 'code' ? 'Signing in…' : 'Sign in'}
              </button>
            </div>
            <p id="signin-code-error" class="problem" role="alert">{codeError}</p>
          </form>
          <div class="actions">
            <button
              class="btn small"
              type="button"
              onclick={resend}
              disabled={busy !== '' || waiting}
            >
              {busy === 'email' ? 'Sending…' : 'Send a new code'}
            </button>
            <button class="btn small" type="button" onclick={otherEmail} disabled={busy !== ''}>
              Use a different email address
            </button>
          </div>
        </div>
      {:else}
        <form onsubmit={emailLink}>
          <label for="signin-email">Email</label>
          <div class="row">
            <input
              id="signin-email"
              class="field grow"
              type="email"
              autocomplete="email"
              required
              bind:this={emailInput}
              bind:value={email}
            />
            <button class="gsi" type="submit" disabled={busy !== '' || waiting}>
              {busy === 'email' ? 'Sending…' : 'Email me a sign-in code'}
            </button>
          </div>
          {#if codeRecent}
            <button class="btn small have-code" type="button" onclick={haveCode}>
              {ENTER_CODE_LABEL}
            </button>
          {/if}
          <p class="status" class:problem={!!problem} role="status">
            {#if problem}
              {problem}
            {:else if sentTo}
              <strong>Check your email.</strong> We sent a sign-in link to {sentTo}.
            {:else if waiting}
              {`You can ask for another code at ${clock(waitUntil)}.`}
            {/if}
          </p>
        </form>
      {/if}
      {#if challenge}
        <div class="check">
          <p>
            {challenge.failed
              ? 'That check did not work; try again.'
              : 'One more step before we send the code: the check below.'}
          </p>
          <div class="widget" bind:this={widgetBox}></div>
        </div>
      {/if}

      <p class="privacy small muted">
        Your account keeps your email address, a display name, the examples you save, your lesson
        lists, your settings (theme, speed, detail, code view and tab), your progress, the last
        release you saw, and whether you want email about new pages. With Google, it also keeps what
        Google sends: your name, picture link and Google account id. One account works on every
        HintWise app and is stored in the US. Asking for a sign-in email keeps two things in this
        browser: a random id for this browser, so the sign-in service can tell repeated requests
        apart and accept a code only here, and the time you last asked for a code (never your
        address or the code). Signing in removes the time; the id stays until you clear this site's
        data. Pages count visits and clicks anonymously, with no cookies and nothing kept in your
        browser, and send nothing under Global Privacy Control.{challenge
          ? ' This check is run by Cloudflare.'
          : ''}
      </p>
    </div>
  </dialog>
{/if}

<dialog
  bind:this={deleteDialog}
  class="ask card"
  aria-labelledby="delete-title"
  onclose={deleteClosed}
>
  <div class="box">
    <h2 id="delete-title">Delete my StepWise data</h2>
    {#if deleted}
      <p role="status"><strong class="email">{deleted}</strong></p>
      <p>
        The account itself is shared with other HintWise apps, so it stays. To delete it too, email
        <a href="mailto:builder@hintwise.org">builder@hintwise.org</a>.
      </p>
      <div class="actions">
        <button class="btn" bind:this={closeButton} onclick={() => deleteDialog?.close()}
          >Close</button
        >
      </div>
    {:else}
      <p>
        This deletes, for good, the rows StepWise keeps in your account,
        <strong class="email">{deleteFor ? nameOf(deleteFor) : ''}</strong>:
      </p>
      <ul>
        <li>your saved examples;</li>
        <li>
          your preferences: settings, progress, the last release you saw and the email choice;
        </li>
        <li>your lesson lists.</li>
      </ul>
      <p>
        It also clears this browser's copy of your settings and progress and the list of pages you
        opened last, and signs you out here. Examples saved in this browser only are kept. Sign out
        on your other computers first, or they save their copy again.
      </p>
      <p>
        Your account itself is shared with other HintWise apps and is not deleted here. Deleting it
        (email <a href="mailto:builder@hintwise.org">builder@hintwise.org</a>) also removes these
        rows.
      </p>
      {#if deleteProblem}<p class="problem" role="status">{deleteProblem}</p>{/if}
      <div class="actions">
        <button class="btn danger" onclick={confirmDelete} disabled={deleting}>
          {deleting ? 'Deleting…' : 'Delete my data'}
        </button>
        <button class="btn" bind:this={keepButton} onclick={() => deleteDialog?.close()}
          >Keep my data</button
        >
      </div>
    {/if}
  </div>
</dialog>

<dialog
  bind:this={switchDialog}
  class="ask card"
  aria-labelledby="switch-title"
  oncancel={() => declineSwitch()}
>
  {#if account.switchTo}
    <div class="box">
      <h2 id="switch-title">Use this sign-in link?</h2>
      <p>
        You are signed in as
        <strong class="email">{account.user?.email ?? 'someone'}</strong>. The link signs in whoever
        it was sent to, which may be another account.
      </p>
      <div class="actions">
        <button class="btn" onclick={() => void confirmSwitch()}>Use the link</button>
        <button class="btn" onclick={() => declineSwitch()}>Stay signed in</button>
      </div>
    </div>
  {/if}
</dialog>

<dialog
  bind:this={finishDialog}
  class="ask card"
  aria-labelledby="finish-title"
  oncancel={() => declineFinish()}
>
  {#if account.finishLink}
    <div class="box">
      <h2 id="finish-title">Finish signing in</h2>
      <p>Your sign-in link is ready.</p>
      <div class="actions">
        <button class="btn" onclick={() => void confirmFinish()}>Finish signing in</button>
        <button class="btn" onclick={() => declineFinish()}>Not now</button>
      </div>
    </div>
  {/if}
</dialog>

<style>
  .account-menu {
    position: relative;
  }

  summary {
    list-style: none;
    cursor: pointer;
  }

  summary::-webkit-details-marker {
    display: none;
  }

  .menu {
    position: absolute;
    right: 0;
    top: calc(100% + 6px);
    z-index: 30;
    display: grid;
    gap: 10px;
    width: min(320px, calc(100vw - 32px));
    padding: 12px 14px;
    box-shadow: 0 8px 24px rgb(0 0 0 / 0.16);
  }

  .menu p {
    margin: 0;
    font-size: 0.92rem;
  }

  .menu .small {
    font-size: 0.85rem;
  }

  .notify label {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    font-size: 0.92rem;
    font-weight: 600;
    cursor: pointer;
  }

  .notify input {
    flex: none;
    width: 18px;
    height: 18px;
    margin: 1px 0 0;
  }

  .notify p {
    margin: 2px 0 0 26px;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .actions .btn {
    white-space: normal;
  }

  .danger {
    border-color: var(--c-error);
    color: var(--c-error);
  }

  .email {
    overflow-wrap: anywhere;
  }

  .signin,
  .ask {
    width: min(460px, calc(100vw - 32px));
    max-height: calc(100dvh - 32px);
    padding: 0;
    color: var(--text);
  }

  .signin::backdrop,
  .ask::backdrop {
    background: rgb(0 0 0 / 0.45);
  }

  .box {
    display: grid;
    gap: 8px;
    padding: 16px 18px 18px;
  }

  .ask .box {
    gap: 10px;
  }

  .ask ul {
    margin: 0;
    padding-left: 1.3em;
    font-size: 0.95rem;
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  h2 {
    margin: 0;
    font-size: 1.25rem;
  }

  p {
    margin: 0;
    font-size: 0.95rem;
  }

  .small {
    font-size: 0.86rem;
  }

  /* Google's sign-in button (light values; dark values below), and the email button in the same
     shape and type so that it is no more prominent. */
  .gsi {
    display: inline-flex;
    align-items: center;
    justify-content: flex-start;
    min-height: 40px;
    padding: 0 12px;
    border: 1px solid #747775;
    border-radius: 20px;
    background: #ffffff;
    color: #1f1f1f;
    font-family: 'Google Sans', Roboto, Arial, sans-serif;
    font-weight: 500;
    font-size: 14px;
    line-height: 20px;
    text-align: left;
    cursor: pointer;
  }
  .gsi:first-of-type {
    margin-top: 6px;
    align-self: flex-start;
  }
  .gsi:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .gsi:focus-visible {
    outline: 2px solid var(--focus, #2457c5);
    outline-offset: 2px;
  }
  .g {
    display: inline-flex;
    flex: none;
    width: 20px;
    height: 20px;
    margin-right: 10px;
  }
  .g-dark {
    display: none;
  }
  :global(:root[data-theme='dark']) .gsi,
  :global(:root[data-theme='contrast']) .gsi {
    border-color: #8e918f;
    background: #131314;
    color: #e3e3e3;
  }
  :global(:root[data-theme='dark']) .g-light,
  :global(:root[data-theme='contrast']) .g-light {
    display: none;
  }
  :global(:root[data-theme='dark']) .g-dark,
  :global(:root[data-theme='contrast']) .g-dark {
    display: inline-flex;
  }
  @media (prefers-color-scheme: dark) {
    :global(:root:not([data-theme='light']):not([data-theme='contrast'])) .gsi {
      border-color: #8e918f;
      background: #131314;
      color: #e3e3e3;
    }
    :global(:root:not([data-theme='light']):not([data-theme='contrast'])) .g-light {
      display: none;
    }
    :global(:root:not([data-theme='light']):not([data-theme='contrast'])) .g-dark {
      display: inline-flex;
    }
  }

  .or {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 6px 0 2px;
    color: var(--text-2);
    font-size: 0.86rem;
  }

  .or::before,
  .or::after {
    content: '';
    flex: 1;
    border-top: 1px solid var(--line);
  }

  form {
    display: grid;
    gap: 6px;
  }

  label {
    font-weight: 600;
    font-size: 0.92rem;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .row .gsi {
    white-space: normal;
  }

  .grow {
    flex: 1 1 200px;
    min-width: 0;
  }

  .check {
    display: grid;
    gap: 6px;
  }

  .code-step {
    display: grid;
    gap: 8px;
  }

  .code {
    font-family: var(--mono);
    letter-spacing: 0.12em;
  }

  .have-code {
    justify-self: start;
    white-space: normal;
    text-align: left;
  }

  .widget {
    min-height: 65px;
    max-width: 100%;
    overflow: hidden;
  }

  .status {
    overflow-wrap: anywhere;
  }

  .problem {
    color: var(--c-error);
    font-weight: 600;
  }

  .privacy {
    margin-top: 6px;
    padding-top: 10px;
    border-top: 1px solid var(--line);
  }
</style>
