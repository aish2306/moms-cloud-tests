import { REPORT_STYLE, reportHtml } from './report.js';
const $ = (id) => document.getElementById(id);
const el = (tag, text) => { const e = document.createElement(tag); e.textContent = text; return e; };
// Kept only in this tab, and gone when it closes.
let passcode = sessionStorage.getItem('passcode') ?? '';
let id = location.hash.match(/^#run=([0-9a-f-]{36})$/)?.[1] ?? '';
let run = null; let sites = []; let shown = '';
const pick = { site: '', role: '' };
const ROLES = [['Screener'], ['Management', 'Nurse', 'The site calls this role Management'], ['Receiver'], ['Lab'], ['Delivery', 'Distribution', 'The site calls this role Delivery'], ['Accounting'], ['Screener.Read', 'View only', 'A Screener who can look but not change']];

const style = new CSSStyleSheet(); style.replaceSync(REPORT_STYLE); document.adoptedStyleSheets = [style];

function problem(text) { $('problem').textContent = text ?? ''; $('problem').hidden = !text; }
function view(name) { if (shown === name) return; shown = name; for (const x of ['lock', 'choose', 'running', 'result']) $(x).hidden = x !== name; scrollTo({ top: 0 }); }

async function call(path, body) {
  let res;
  try { res = await fetch(path, { method: body ? 'POST' : 'GET', headers: { 'x-passcode': passcode, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); } catch { throw new Error('Couldn\'t reach the app. Check your internet connection.'); }
  const x = await res.json().catch(() => ({ message: 'The app had a problem. Please try again.' }));
  if (x.error === 'passcode') { sessionStorage.removeItem('passcode'); const had = passcode; passcode = ''; view('lock'); throw new Error(had ? x.message : ''); }
  if (!res.ok) throw Object.assign(new Error(x.message ?? 'The app had a problem. Please try again.'), { code: x.error });
  return x;
}

function options(box, name, list, chosen, choose) {
  $(box).replaceChildren(...list.map(([value, title, small]) => {
    const label = el('label', ''); label.className = 'opt'; const input = el('input', ''); const face = el('span', '');
    Object.assign(input, { type: 'radio', name, value, checked: value === chosen }); input.onchange = () => { choose(value); draw(); };
    face.append(el('b', title ?? value)); if (small) face.append(el('small', small)); label.append(input, face); return label;
  }));
  if (chosen) $(box).querySelector('input:checked')?.focus({ preventScroll: true });
}
function draw() {
  const site = sites.find((s) => s.key === pick.site);
  options('roles', 'role', ROLES, pick.role, (v) => { pick.role = v; });
  options('sites', 'site', sites.map((s) => [s.key, s.key, s.about]), pick.site, (v) => { pick.site = v; });
  if (pick.role && site?.signIn === 'switches') $('roles').querySelector('input:checked')?.focus({ preventScroll: true });
  $('roleBox').hidden = site?.signIn !== 'switches';
  $('go').disabled = !site || (site.signIn === 'switches' && !pick.role);
  $('go').textContent = site?.signIn === 'microsoft' ? 'Sign in and start the tests' : 'Start the tests';
}

function show() {
  if (['finished', 'stopped', 'failed'].includes(run.phase)) { $('report').innerHTML = reportHtml(run); view('result'); return; }
  view('running');
  const text = run.phase === 'sign-in' ? 'Waiting for you to sign in' : run.phase === 'testing' ? `Testing${run.role ? ` as ${run.role}` : ''}…` : 'Opening a browser on Cloudflare…';
  if ($('phase').textContent !== text) $('phase').textContent = text;
  $('signIn').hidden = run.phase !== 'sign-in'; $('meter').hidden = run.phase !== 'testing';
  const done = run.rows.length; const bad = run.rows.filter((r) => r.result === 'Problem').length;
  $('fill').style.width = run.total ? `${100 * done / run.total}%` : '0'; $('track').setAttribute('aria-valuemax', run.total); $('track').setAttribute('aria-valuenow', done);
  $('soFar').textContent = `${run.total ? `${done} of ${run.total} steps finished${bad ? `, ${bad} problem${bad === 1 ? '' : 's'} so far` : ''}` : ''}${run.now ? ` · ${run.now}` : ''}`;
}
let timer;
async function watch() {
  clearTimeout(timer); if (!id) return; const mine = id;
  try { run = await call(`/api/runs/${id}`); if (id !== mine) return; problem(''); show(); if (['finished', 'stopped', 'failed'].includes(run.phase)) return; }
  catch (e) { problem(e.message); if (e.code === 'gone' || !passcode) { if (e.code === 'gone') home(); return; } }
  timer = setTimeout(watch, 1500);
}
async function home() {
  clearTimeout(timer); id = ''; run = null; history.replaceState(null, '', location.pathname);
  sites = await call('/api/sites'); draw(); view('choose');
}
async function begin() {
  if (!passcode) { view('lock'); $('passcode').focus(); return; }
  try { if (id) { sites = await call('/api/sites'); await watch(); } else await home(); } catch (e) { problem(e.message); if (e.code !== 'setup') view('lock'); else { passcode = ''; view(''); } }
}

$('lock').onsubmit = async (e) => { e.preventDefault(); problem(''); passcode = $('passcode').value.trim(); $('passcode').value = ''; await begin(); if (passcode) sessionStorage.setItem('passcode', passcode); };
$('choose').onsubmit = async (e) => {
  e.preventDefault(); problem(''); $('go').disabled = true;
  try { ({ id } = await call('/api/runs', { site: pick.site, roles: pick.role ? [pick.role] : [] })); history.replaceState(null, '', `#run=${id}`); await watch(); } catch (x) { problem(x.message); } finally { $('go').disabled = false; }
};
$('openWindow').onclick = async () => {
  const w = window.open('about:blank', '_blank'); // opened straight away, so the browser doesn't block it as a pop-up
  try { const { url, error } = await call(`/api/runs/${id}/window`, {}); if (error) throw new Error(error); if (!w) throw new Error('Your browser blocked the new tab. Allow pop-ups for this page and click again.'); w.opener = null; w.location.replace(url); } catch (e) { w?.close(); problem(e.message); }
};
$('stop').onclick = async () => { $('stop').disabled = true; try { run = await call(`/api/runs/${id}/stop`, {}); clearTimeout(timer); show(); } catch (e) { problem(e.message); } finally { $('stop').disabled = false; } };
$('again').onclick = () => { pick.role = ''; home().catch((e) => problem(e.message)); };
$('download').onclick = () => {
  const name = `MOMS test report - ${run.site} - ${(run.role ?? 'no role').replace(/[^\w ()+-]/g, '')} - ${new Date(run.startedAt).toLocaleDateString('en-CA')}.html`;
  const a = el('a', ''); a.href = URL.createObjectURL(new Blob([`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>MOMS 2.0 test report</title><style>body{margin:24px auto;max-width:1000px;padding:0 16px;background:#f3f6f7}${REPORT_STYLE}</style>${reportHtml(run)}</html>`], { type: 'text/html' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
};
begin();
