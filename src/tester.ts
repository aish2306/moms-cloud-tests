/** What the checklist steps use to work the site, in the same way a person would: click, type, read. */
import type { Locator, Page } from '@cloudflare/playwright';

/** A step didn't go as the checklist says. The message is always our own words, never text copied from the site. */
export class Problem extends Error {}

export class Tester {
  /** Things a later step needs, e.g. the number of the donor just added. */
  memory: Record<string, string> = {};
  constructor(public page: Page, public me: { full: string[]; view: string[] }) {}

  get main() { return this.page.locator('.mm-main'); }
  get dialog() { return this.page.getByRole('dialog'); }
  get rows() { return this.page.locator('table.mm-table tbody tr'); }
  row(text: string | RegExp) { return this.rows.filter({ hasText: text }).first(); }

  async see(what: Locator, otherwise: string, ms = 8000) {
    await what.first().waitFor({ state: 'visible', timeout: ms }).catch(() => { throw new Problem(otherwise); });
  }
  async not(what: Locator, otherwise: string) { if (await what.filter({ visible: true }).count()) throw new Problem(otherwise); }
  must(ok: unknown, otherwise: string) { if (!ok) throw new Problem(otherwise); }
  /** Try until it's true, for things that change a moment later. */
  async until(check: () => Promise<boolean>, otherwise: string, ms = 8000) {
    for (const end = Date.now() + ms; ;) {
      if (await check()) return;
      if (Date.now() > end) throw new Problem(otherwise);
      await this.page.waitForTimeout(200);
    }
  }

  async click(name: string | RegExp, inside: Page | Locator = this.page) {
    const b = inside.getByRole('button', { name, exact: typeof name === 'string' }).or(inside.getByRole('link', { name, exact: typeof name === 'string' })).filter({ visible: true }).first();
    await b.click({ timeout: 8000 }).catch(() => { throw new Problem(`Couldn't click "${typeof name === 'string' ? name : name.source.replace(/[\\^$]/g, '')}": it isn't there, or it's greyed out.`); });
  }
  async fill(box: Locator, value: string, name: string) {
    await box.first().fill(value, { timeout: 8000 }).catch(() => { throw new Problem(`Couldn't type in "${name}": the box isn't there.`); });
  }
  field(path: string) { return this.page.locator(`[data-path="${path}"]`); }
  async pick(path: string, option: RegExp, name: string) {
    await this.page.locator(`input[data-path="${path}"]`).first().click({ timeout: 8000 }).catch(() => { throw new Problem(`Couldn't open the "${name}" list.`); });
    await this.page.getByRole('option', { name: option }).filter({ visible: true }).first().click({ timeout: 5000 }).catch(() => { throw new Problem(`The choice for "${name}" isn't in the list.`); });
  }

  /** Go to an address without loading the site again (loading it again would sign you out of DEV). */
  async go(path: string) {
    await this.page.keyboard.press('Escape');
    await this.page.evaluate(`(() => { history.pushState({}, '', '/'); dispatchEvent(new PopStateEvent('popstate')); history.pushState({}, '', ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent('popstate')); })()`);
    await this.settle();
  }
  async settle() {
    let last = ''; let calm = 0;
    for (const end = Date.now() + 6000; Date.now() < end && calm < 3;) {
      await this.page.waitForTimeout(120);
      const now = String(await this.page.evaluate(`(() => { const m = document.querySelector('.mm-main'); return !m || m.querySelector('[class*="Skeleton"], [class*="Loader-root"]') ? 'busy' + Math.random() : m.innerHTML.length + '|' + m.textContent.length; })()`).catch(() => ''));
      calm = now === last ? calm + 1 : 0; last = now;
    }
  }
  /** Opens a page from the menu on the left. */
  async menu(name: string) {
    await this.go('/'); // so the page opens fresh, with no filter or choice left from the step before
    await this.openMenu();
    const link = this.page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true });
    await link.click({ timeout: 8000 }).catch(() => { throw new Problem(`"${name}" isn't in the menu.`); });
    await this.settle();
  }
  async openMenu() {
    const shut = this.page.getByRole('navigation', { name: 'Main' }).locator('[role="button"][aria-expanded="false"]');
    for (let i = 0; i < 10 && await shut.count(); i++) await shut.first().click();
  }
  async menuLinks() {
    await this.openMenu();
    return (await this.page.getByRole('navigation', { name: 'Main' }).locator('a.mm-nav-sub').allInnerTexts()).map((x) => x.trim());
  }

  async message(text: string) {
    await this.see(this.page.locator('.mantine-Notification-root').filter({ hasText: text }), `The "${text}" message didn't show.`);
    return (await this.page.locator('.mantine-Notification-root').filter({ hasText: text }).last().innerText());
  }
  async noMessage(text: string) { await this.not(this.page.locator('.mantine-Notification-root').filter({ hasText: text }), `It saved: the "${text}" message showed.`); }

  /** The three dots on a row, then a choice. */
  async dots(row: Locator, choice: string | RegExp, name: string) {
    await row.getByRole('button', { name: 'Row actions' }).click({ timeout: 8000 }).catch(() => { throw new Problem(`${name} isn't in the list, or its row has no three dots.`); });
    await this.page.getByRole('menuitem', { name: choice }).first().click({ timeout: 5000 }).catch(() => { throw new Problem(`The three-dots menu for ${name} doesn't have that choice.`); });
    await this.page.waitForTimeout(300);
  }
  async tab(name: string) {
    await this.page.getByRole('tab', { name, exact: true }).click({ timeout: 8000 }).catch(() => { throw new Problem(`The record has no "${name}" tab.`); });
    await this.settle();
  }
  async findDonor(n: string) {
    await this.menu('Donor Search');
    await this.fill(this.page.getByRole('textbox', { name: /^Search by Donor ID/ }), n, 'Search');
    await this.until(async () => await this.rows.count() === 1 && (await this.rows.first().innerText()).includes(n), `Searching for ${n} didn't list only that donor.`);
  }
  async openDonor(n: string) {
    await this.findDonor(n);
    await this.dots(this.row(n), 'Open record', n);
    await this.see(this.page.getByRole('tab', { name: 'Profile', exact: true }), `The record for ${n} didn't open.`);
    await this.settle();
  }
  async outcome() {
    await this.main.locator('h1, .mantine-Alert-root').first().waitFor({ timeout: 10_000 }).catch(() => { throw new Problem('The page didn\'t finish loading.'); });
    if (await this.main.getByText("Your account doesn't have access to this page.").count()) return 'refused' as const;
    if (await this.main.getByText('You have view-only access here').count()) return 'refused (view-only)' as const;
    return 'opens' as const;
  }
}

/** A date `days` from today in California, the way date boxes want it. */
export const day = (days: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date(Date.now() + days * 86_400_000));
