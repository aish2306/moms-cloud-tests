/** Who should be able to open what. The rules are in role-access.json, the same ones as the checklist's "Who can open what" tab. */
import data from './role-access.json';

export interface Me { name: string; account: string; full: string[]; view: string[] }
export type Outcome = 'opens' | 'refused' | 'refused (view-only)';
export interface PageRule { name: string; path: string; roles: string[] | 'everyone'; menu?: string; createOnly?: boolean; record?: boolean }
interface Rules { adminViewsEverything: boolean; people: { key: string; name: string; account: string; full: string[]; view: string[] }[]; areas: { key: string; name: string; pages: PageRule[] }[] }
export const rules = data as unknown as Rules;

const ROLES = ['Screener', 'Management', 'Receiver', 'Lab', 'Delivery', 'Accounting', 'Reports', 'Admin'];
/** Splits role names the way MOMS does: "Screener" = full, "Screener.Read" = view only, anything else is ignored by the site. */
export function splitRoles(names: string[]) {
  const full = ROLES.filter((r) => names.includes(r));
  const view = ROLES.filter((r) => names.includes(`${r}.Read`) && !names.includes(r));
  return { full, view, ignored: names.filter((n) => !ROLES.includes(n.replace(/\.Read$/, ''))) };
}
export const words = (r: { full: string[]; view: string[] }) => [...r.full, ...r.view.map((x) => `${x} (view only)`)].join(' + ');

export function expected(p: PageRule, me: Me): Outcome {
  if (p.roles === 'everyone' || p.roles.some((r) => me.full.includes(r))) return 'opens';
  const admin = rules.adminViewsEverything && me.full.includes('Admin') && !p.roles.includes('Admin');
  if (admin || p.roles.some((r) => me.view.includes(r))) return p.createOnly ? 'refused (view-only)' : 'opens';
  return 'refused';
}
export const pages = () => rules.areas.filter((a) => a.key !== 'home').flatMap((a) => a.pages.map((p) => ({ ...p, area: a.name })));
export const expectedMenu = (me: Me) => pages().filter((p) => p.menu && expected(p, me) === 'opens').map((p) => p.menu!);
