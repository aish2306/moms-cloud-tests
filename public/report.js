/** Turns a finished run into the report, for the page and for the downloaded file. */
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const REPORT_STYLE = `.r{font:15px/1.5 Arial,Helvetica,sans-serif;color:#1d2b33}.r h2{font-size:22px;margin:0 0 6px}.r h3{font-size:18px;margin:28px 0 8px}.r p{margin:0 0 10px}
.r .tiles{display:flex;flex-wrap:wrap;gap:10px;margin:14px 0}.r .tile{flex:1;min-width:130px;background:#fff;border:1px solid #cfd8dc;border-top:4px solid #55646d;border-radius:8px;padding:8px 14px}.r .tile b{display:block;font-size:28px;line-height:1.2}
.r .passed{border-top-color:#1b6e38}.r .passed b{color:#1b6e38}.r .problems{border-top-color:#a3271d}.r .problems b{color:#a3271d}
.r .notice{background:#fff5dd;color:#5c3b00;border-radius:8px;padding:10px 14px;margin:0 0 10px}.r .wide{overflow-x:auto}
.r table{border-collapse:collapse;width:100%;background:#fff}.r th,.r td{border:1px solid #cfd8dc;padding:7px 9px;text-align:left;vertical-align:top;font-size:14px;overflow-wrap:break-word}.r th{background:#1f4e5f;color:#fff}
.r .Passed{color:#1b6e38;font-weight:bold;white-space:nowrap}.r .Problem{color:#a3271d;font-weight:bold;white-space:nowrap}.r .Not{color:#55646d;white-space:nowrap}.r tr.bad td{background:#fdf3f2}.r .say{color:#5c3b00;display:block;margin-top:4px}`;

export function reportHtml(run) {
  const n = (r) => run.rows.filter((x) => x.result === r).length;
  const [passed, problems, not] = [n('Passed'), n('Problem'), n('Not run')];
  const tabs = [...new Set(run.rows.map((r) => r.tab))];
  const secs = Math.round(((run.endedAt ?? Date.now()) - run.startedAt) / 1000);
  const head = run.phase === 'stopped' ? 'You stopped this run.' : run.phase === 'failed' ? 'The run didn\'t finish.' : problems ? `${problems} problem${problems === 1 ? '' : 's'} found.` : 'No problems found.';
  const row = (r) => `<tr class="${r.result === 'Problem' ? 'bad' : ''}"><td>${r.no}</td><td><b>${esc(r.page)}</b><br>${esc(r.do)}</td><td>${esc(r.see)}</td><td><span class="${esc(r.result.split(' ')[0])}">${esc(r.result)}</span>${r.what ? `<br>${esc(r.what)}` : ''}${r.person ? `<span class="say">${esc(r.person)}</span>` : ''}</td></tr>`;
  const table = (rows) => `<div class="wide"><table><thead><tr><th>#</th><th>What was done</th><th>What should happen</th><th>Result</th></tr></thead><tbody>${rows.map(row).join('')}</tbody></table></div>`;
  return `<div class="r"><h2>MOMS 2.0 test report</h2>
<p><b>${esc(run.role ? `Role: ${run.role}` : 'No role was tested')}</b>${run.account ? ` · signed in as ${esc(run.account)}` : ''}<br>Site: ${esc(run.site)} · ${esc(new Date(run.startedAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }))} · ${secs < 60 ? `${secs} seconds` : `${Math.floor(secs / 60)} min ${secs % 60} sec`}</p>
<p><b>${esc(head)}</b>${run.message ? ` ${esc(run.message)}` : ''}</p>
${run.notices.map((x) => `<p class="notice"><b>Check this:</b> ${esc(x)}</p>`).join('')}
${run.rows.length ? `<div class="tiles"><div class="tile passed"><b>${passed}</b>passed</div><div class="tile problems"><b>${problems}</b>problems</div><div class="tile"><b>${not}</b>not run on this site</div></div>` : ''}
${problems ? `<h3>Problems</h3>${table(run.rows.filter((r) => r.result === 'Problem'))}` : ''}
${tabs.map((t) => `<h3>${esc(t === 'Who can open what' ? t : `${t} checklist`)}</h3>${table(run.rows.filter((r) => r.tab === t))}`).join('')}
</div>`;
}
