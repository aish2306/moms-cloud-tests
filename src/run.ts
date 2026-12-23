/**
 * One test run: opens a browser on Cloudflare, waits for the person to sign in (or picks the role on DEV), works through
 * the checklist for that role, and keeps the report. Each run is its own Durable Object, so runs don't mix.
 */
import { DurableObject } from 'cloudflare:workers';
import { launch, type Browser, type BrowserContext, type Page } from '@cloudflare/playwright';
import { rules, splitRoles, words, type Me } from './access';
import { tabsFor, type Step } from './checklist';
import { readOnlyGuard, readRoles } from './in-browser';
import { SITES, type Site } from './site';
import { Problem, Tester } from './tester';

export type Result = 'Passed' | 'Problem' | 'Not run';
export interface Row { no: number; tab: string; page: string; do: string; see: string; result: Result; what: string; person: string }
export interface RunState {
  phase: 'starting' | 'sign-in' | 'testing' | 'finished' | 'stopped' | 'failed';
  site: Site['key'];
  startedAt: number;
  endedAt?: number;
  role?: string;
  account?: string;
  total: number;
  now?: string;
  message?: string;
  notices: string[];
  rows: Row[];
}
export interface Env { BROWSER: Fetcher; RUNS: DurableObjectNamespace<Run>; ASSETS: Fetcher; APP_PASSCODE?: string }

const SIGN_IN_MINUTES = 15;
const KEEP_REPORT_DAYS = 30;
const ACTIVE = ['starting', 'sign-in', 'testing'];

export class Run extends DurableObject<Env> {
  private state?: RunState;
  private browser?: Browser;
  private page?: Page;
  private context?: BrowserContext;
  private working = false;
  private lastSeen = Date.now();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    void ctx.blockConcurrencyWhile(async () => { this.state = await ctx.storage.get<RunState>('state'); });
  }
  private async save(change: Partial<RunState> = {}) { this.state = { ...this.state!, ...change }; await this.ctx.storage.put('state', this.state); }

  async start(siteKey: string, roles: string[]): Promise<{ error?: string }> {
    if (this.state) return { error: 'This run has already started.' };
    const site = SITES.find((s) => s.key === siteKey);
    if (!site) return { error: 'Choose a site.' };
    const chosen = splitRoles(roles);
    if (site.signIn === 'switches' && !words(chosen)) return { error: 'Choose the role to test.' };
    await this.save({ phase: 'starting', site: site.key, startedAt: Date.now(), total: 0, notices: [], rows: [] });
    await this.ctx.storage.setAlarm(Date.now() + KEEP_REPORT_DAYS * 86_400_000);
    this.working = true;
    this.ctx.waitUntil(this.work(site, chosen));
    return {};
  }

  async status(): Promise<RunState | null> {
    this.lastSeen = Date.now();
    // Cloudflare can restart things at any time. A run that was cut off that way can't carry on, so say so.
    if (this.state && ACTIVE.includes(this.state.phase) && !this.working) await this.save({ phase: 'failed', endedAt: Date.now(), message: 'Cloudflare restarted the app in the middle of this run. Please run it again.' });
    return this.state ?? null;
  }

  /** A fresh link to the live sign-in window. It only works for a minute if it isn't opened, and only during sign-in. */
  async signInWindow(): Promise<{ url?: string; error?: string }> {
    if (this.state?.phase !== 'sign-in' || !this.page || !this.context) return { error: 'The sign-in window isn\'t open.' };
    const cdp = await this.context.newCDPSession(this.page);
    try {
      const r = await (cdp.send as unknown as (m: string, p: object) => Promise<{ devtoolsFrontendUrl: string }>).call(cdp, 'Cloudflare.getLiveView', { mode: 'tab', expiresInMs: 60_000 });
      return { url: r.devtoolsFrontendUrl };
    } catch { return { error: 'Cloudflare didn\'t give a sign-in window. This only works once the app is deployed, not on your own computer.' }; } finally { await cdp.detach().catch(() => undefined); }
  }

  async stop() {
    if (this.state && ACTIVE.includes(this.state.phase)) await this.save({ phase: 'stopped', endedAt: Date.now(), now: '' });
    await this.browser?.close().catch(() => undefined);
  }
  /** Reports are deleted after 30 days. */
  async alarm() { this.state = undefined; await this.ctx.storage.deleteAll(); }

  private get over() { return !ACTIVE.includes(this.state!.phase); }

  private async work(site: Site, chosen: ReturnType<typeof splitRoles>) {
    try {
      // Never recorded: on TEST the window shows a sign-in and copies of real records.
      this.browser = await launch(this.env.BROWSER, { keep_alive: 120_000, recording: false });
      if (this.over) return;
      this.context = await this.browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'America/Los_Angeles', locale: 'en-US' });
      if (site.realRecords) await this.context.addInitScript(readOnlyGuard(new URL(site.url).host));
      this.page = await this.context.newPage();
      const me = site.signIn === 'microsoft' ? await this.personSignsIn(site) : await this.switchOn(site, chosen);
      if (!me || this.over) return;
      await this.test(site, me);
      if (!this.over) await this.save({ phase: 'finished', endedAt: Date.now(), now: '' });
    } catch (e) {
      const text = String(e);
      if (!this.over) await this.save({ phase: 'failed', endedAt: Date.now(), now: '', message: e instanceof Problem ? e.message
        : /429|limit/i.test(text) ? 'Cloudflare\'s browser limit has been reached. Wait a few minutes and try again. On the Free plan the limit is 10 minutes a day.'
          : /net::ERR|Timeout/.test(text) ? 'The site didn\'t load. Check it opens in your own browser, then try again.' : 'The browser on Cloudflare closed unexpectedly. Please run it again.' });
      console.log('run failed', site.key, e instanceof Error ? e.name : 'unknown'); // no details: they could quote the page
    } finally {
      this.working = false;
      await this.browser?.close().catch(() => undefined);
      this.browser = this.page = this.context = undefined;
    }
  }

  /** TEST: the person types their password and MFA code on Microsoft's own page, in the live window. This app never sees them. */
  private async personSignsIn(site: Site): Promise<Me | null> {
    await this.page!.goto(site.url, { timeout: 45_000 });
    await this.save({ phase: 'sign-in' });
    this.lastSeen = Date.now();
    const nav = this.page!.getByRole('navigation', { name: 'Main' });
    for (const end = Date.now() + SIGN_IN_MINUTES * 60_000; ;) {
      if (this.over) return null;
      if (await nav.isVisible().catch(() => false)) break;
      if (Date.now() > end) throw new Problem(`Nobody finished signing in within ${SIGN_IN_MINUTES} minutes, so no tests ran.`);
      if (Date.now() - this.lastSeen > 90_000) throw new Problem('The page was closed before anyone finished signing in, so no tests ran.');
      await new Promise((r) => setTimeout(r, 1000));
    }
    await this.save({ phase: 'testing', now: 'Checking your role' });
    let given = null as { names: string[]; account: string; access: boolean } | null;
    const accounts = rules.people.map((p) => p.account).filter((a) => a.startsWith('test.'));
    for (const end = Date.now() + 15_000; !given?.access && Date.now() < end;) {
      given = await this.page!.evaluate(readRoles(accounts)).catch(() => null) as typeof given;
      if (!given?.access) await this.page!.waitForTimeout(500);
    }
    if (!given) throw new Problem('You signed in, but the app couldn\'t read your role from the sign-in, so no tests ran.');
    await this.leaveLiveWindow(site);
    const roles = splitRoles(given.names);
    const notices: string[] = [];
    const should = rules.people.find((p) => p.account && p.account === given!.account);
    if (should && words(should) !== words(roles)) notices.push(`${should.account} should have the role ${words(should)}, but Microsoft gave it ${words(roles) || 'no role MOMS knows'}. Ask your Microsoft admin to check it.`);
    if (roles.ignored.length) notices.push(`Microsoft also gave this account ${roles.ignored.map((x) => `"${x}"`).join(', ')}, which MOMS doesn't know and ignores.`);
    if (!words(roles)) throw new Problem(`You signed in, but this account has no role MOMS knows, so there is nothing to test. ${notices.join(' ')}`);
    await this.save({ notices });
    return this.person(roles, given.account);
  }

  /**
   * The live window stays connected to its tab. So nobody can change that tab during the tests, and copies of real records
   * aren't streamed anywhere, carry on in a new tab (which starts with its own copy of the sign-in) and close the first one.
   */
  private async leaveLiveWindow(site: Site) {
    const first = this.page!;
    try {
      const [next] = await Promise.all([this.context!.waitForEvent('page', { timeout: 10_000 }), first.evaluate(`void window.open(${JSON.stringify(`${site.url}/`)}, '_blank')`)]);
      await next.goto(`${site.url}/`, { timeout: 30_000 }); // a tab opened this way can miss the save guard: loading it again puts it on
      await next.getByRole('navigation', { name: 'Main' }).waitFor({ timeout: 20_000 });
      if (!await this.guarded(next)) throw new Error('no guard');
      this.page = next;
      await first.close();
    } catch {
      if (this.page === first) for (const p of this.context!.pages()) if (p !== first) await p.close().catch(() => undefined);
    }
  }

  /** Is everything that would save being stopped in this tab? */
  private guarded(page: Page) { return page.evaluate('Array.isArray(window.__blocked)').then((x) => x === true, () => false); }

  /** DEV: set the role switches on the site's own sign-in page. */
  private async switchOn(site: Site, chosen: ReturnType<typeof splitRoles>): Promise<Me> {
    const p = this.page!;
    await p.goto(site.url, { timeout: 45_000 });
    const switches = p.locator('.mantine-SegmentedControl-root');
    if (!await switches.nth(7).waitFor({ timeout: 15_000 }).then(() => true, () => false)) { await p.goto(site.url); await switches.nth(7).waitFor({ timeout: 20_000 }); }
    for (const [i, r] of ['Screener', 'Management', 'Receiver', 'Lab', 'Delivery', 'Accounting', 'Reports', 'Admin'].entries()) {
      await switches.nth(i).locator('label', { hasText: chosen.full.includes(r) ? /^Full$/ : chosen.view.includes(r) ? /^View$/ : /^None$/ }).click();
    }
    await p.getByRole('button', { name: 'Sign in (dev)' }).click();
    await p.getByRole('navigation', { name: 'Main' }).waitFor({ timeout: 20_000 });
    return this.person(chosen, '');
  }
  private person(roles: { full: string[]; view: string[] }, account: string): Me {
    return { name: rules.people.find((p) => words(p) === words(roles))?.name ?? words(roles), account, full: roles.full, view: roles.view };
  }

  private async test(site: Site, me: Me) {
    const tabs = tabsFor(me, site.realRecords);
    await this.save({ phase: 'testing', role: me.name, account: me.account, total: tabs.reduce((n, t) => n + t.steps.length, 0) });
    let t = new Tester(this.page!, me);
    await this.page!.waitForTimeout(1500); // the menu fills in just after the roles arrive
    for (const [i, tab] of tabs.entries()) {
      // On DEV each part starts from the original made-up data. (Signing in again resets it.)
      if (i && site.signIn === 'switches') { await this.switchOn(site, me as unknown as ReturnType<typeof splitRoles>); t = new Tester(this.page!, me); }
      for (const [n, step] of tab.steps.entries()) {
        if (this.over) return;
        if (site.realRecords && !await this.guarded(this.page!)) throw new Problem('The tests stopped because the protection against saving wasn\'t on. Nothing was saved. Please run it again.');
        await this.save({ now: `${tab.name}: ${step.page}` });
        const [result, what] = await this.one(site, step, t);
        if (this.over) return;
        await this.save({ rows: [...this.state!.rows, { no: n + 1, tab: tab.name, page: step.page, do: step.do, see: step.see, result, what, person: step.person ?? '' }] });
      }
    }
  }
  private async one(site: Site, step: Step, t: Tester): Promise<[Result, string]> {
    if (site.realRecords && !step.look) return ['Not run', 'It saves something or needs the made-up records, and this site has copies of real records.'];
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Problem('It took longer than a minute, so the test gave up.')), 60_000); });
      await Promise.race([step.run(t), late]);
      return ['Passed', ''];
    } catch (e) {
      if (!this.browser?.isConnected()) throw e;
      // Our own words only. Anything else could quote what was on the screen.
      return ['Problem', e instanceof Problem ? e.message : 'Something on the page wasn\'t where the test expected it: a button, box or list was missing or couldn\'t be used.'];
    } finally { clearTimeout(timer); }
  }
}
