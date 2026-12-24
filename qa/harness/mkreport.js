const fs = require('fs'); const S = __dirname;
const files = ['pass5', 'pass5b', 'pass6', 'pass7', 'pass8'];
let rows = []; for (const f of files) rows.push(...JSON.parse(fs.readFileSync(`${S}/results-${f}.json`, 'utf8')));
const by = {}; for (const r of rows) { by[r.pass] = by[r.pass] || { Pass: 0, Fail: 0, Blocked: 0, Unknown: 0 }; by[r.pass][r.status]++; }
let md = '| Pass | Area | Pass | Fail | Blocked | Unknown | Not run |\n|---|---|---|---|---|---|---|\n';
const names = { 5: 'Effects layer', 6: 'Scenes, save/load, persistence', 7: 'Chat, dice, assistant, UI chrome', 8: 'Responsive, touch, deployed' };
for (const p of ['5', '6', '7', '8']) md += `| ${p} | ${names[p]} | ${by[p].Pass} | ${by[p].Fail} | ${by[p].Blocked} | ${by[p].Unknown} | 0 |\n`;
const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ').slice(0, 260);
let t = '| ID | Area | Case | Expected (source) | Actual | Status | Severity | Evidence |\n|---|---|---|---|---|---|---|---|\n';
for (const r of rows) t += `| ${r.id} | ${esc(r.area)} | ${esc(r.case)} | ${esc(r.expected)} (${esc(r.source)}) | ${r.status === 'Pass' ? '—' : esc(r.actual)} | ${r.status} | ${r.severity || ''} | ${esc(r.evidence)} |\n`;
fs.writeFileSync(`${S}/summary.md`, md); fs.writeFileSync(`${S}/table.md`, t);
console.log(md); console.log(rows.filter(r => r.status !== 'Pass').map(r => `${r.status} ${r.severity} ${r.id} ${r.case}`).join('\n'));
