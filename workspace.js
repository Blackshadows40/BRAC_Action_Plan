// Workspace: Staff Profile · Components → Activities (CadenceFlow™ options) · VDO Directory · Activity documents.
import { COMPONENTS, WEEKDAYS, expandRule, resolveInheritance, assignToTimeline } from './cadenceflow.js';

const esc = (s = '') => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (s, r = document) => r.querySelector(s);
const ORD = { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th', last: 'Last' };
const S = { acts: [], vdos: [], members: [], links: [], docs: [], att: [], profile: null, openDocs: new Set(), openAtt: new Set(), attDate: {}, q: '', preview: null, ver: 0, fVdo: '', fType: '', fWealth: '' };
let sb, uid;

// ------------------------------------------------------------------ pure helpers (unit-testable)
export function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const HEAD = { topic: /topic|title|subject|lesson/i, module: /module|session|unit/i, duration: /duration|hour|minute|time/i, audience: /audience|target|vdo|group/i, date: /date|week|timeline/i };
/** Matrix of cells -> [{topic,module,duration,audience,date}]. Header row optional (first column = topic). */
export function normalizeTable(m) {
  m = m.filter(r => r.some(c => String(c ?? '').trim())); if (!m.length) return [];
  const map = {}; m[0].forEach((h, i) => { for (const k in HEAD) if (map[k] === undefined && HEAD[k].test(String(h))) map[k] = i; });
  const hasHead = map.topic !== undefined; if (!hasHead) Object.assign(map, { topic: 0, module: 1, duration: 2, audience: 3, date: 4 });
  const get = (r, k) => map[k] === undefined || map[k] >= r.length ? '' : String(r[map[k]] ?? '').trim();
  return (hasHead ? m.slice(1) : m).map(r => ({ topic: get(r, 'topic'), module: get(r, 'module'), duration: get(r, 'duration'), audience: get(r, 'audience'), date: /^\d{4}-\d{2}-\d{2}$/.test(get(r, 'date')) ? get(r, 'date') : '' })).filter(r => r.topic);
}
export const WEALTH = ['Ultra Poor', 'Poor', 'Sufficient'];
export const MTYPES = ['General', 'VDO Leader', 'VDO Secretary', 'VDO Accountant', 'VDO Sadasya Sachib'];
const p2 = (n) => String(n).padStart(2, '0');
/** Accepts YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY or an Excel serial number. Returns YYYY-MM-DD or ''. */
export function parseDob(v) {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'number' && v > 20000) return new Date(Date.UTC(1899, 11, 30) + v * 864e5).toISOString().slice(0, 10);
  const s = String(v).trim(); let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/); if (m) return `${m[1]}-${p2(m[2])}-${p2(m[3])}`;
  m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/); return m ? `${m[3]}-${p2(m[2])}-${p2(m[1])}` : '';
}
export function calcAge(dob, today = new Date()) {
  if (!dob) return null; const [y, m, d] = dob.split('-').map(Number);
  let a = today.getFullYear() - y; if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) a--;
  return a >= 0 ? a : null;
}
/** Youth indicator: age 18 or more and below 35. */
export const isYouth = (dob, today) => { const a = calcAge(dob, today); return a !== null && a >= 18 && a < 35; };
export const normWealth = (v) => { v = String(v ?? '').trim(); return !v ? '' : /ultra/i.test(v) ? 'Ultra Poor' : /poor/i.test(v) ? 'Poor' : /suff|sach|solv/i.test(v) ? 'Sufficient' : null; };
export const normType = (v) => { v = String(v ?? '').trim(); return !v || /general/i.test(v) ? 'General' : /sadas|member.?sec|sachib/i.test(v) ? 'VDO Sadasya Sachib' : /leader/i.test(v) ? 'VDO Leader' : /secret/i.test(v) ? 'VDO Secretary' : /account/i.test(v) ? 'VDO Accountant' : null; };
export const validNid = (v) => !v || /^(\d{10}|\d{13}|\d{17})$/.test(String(v).replace(/\s/g, ''));
export const validMobile = (v) => !v || /^(\+?88)?01[3-9]\d{8}$/.test(String(v).replace(/[\s-]/g, ''));
const MKEYS = [['guardian_nid', /(husband|father|guardian).*nid/i], ['guardian_phone', /(husband|father|guardian).*(mobile|phone)/i], ['guardian_name', /(husband|father|guardian)/i],
  ['nid', /nid|national/i], ['phone', /mobile|phone/i], ['dob', /birth|dob/i], ['pra_number', /pra/i], ['household_number', /house/i],
  ['wealth_category', /sach|wealth|poor/i], ['member_type', /member type|type|role/i], ['vdo', /vdo/i], ['name', /name/i]];
export const MEMBER_HEADERS = ['VDO', 'Member Name', 'Member NID', 'Date of Birth', 'Mobile Number', 'Youth', 'Husband/Father Name', 'Husband/Father NID', 'Husband/Father Mobile', 'PRA Number', 'Household Number', 'Sachchalatar Dhoron', 'Member Type'];
export function normalizeMembers(m, existing = []) {
  m = m.filter(r => r.some(c => String(c ?? '').trim())); if (!m.length) return [];
  const map = {}; m[0].forEach((h, i) => { for (const [k, re] of MKEYS) if (map[k] === undefined && re.test(String(h))) { map[k] = i; break; } });
  if (map.name === undefined) return [];
  const key = (x) => [x.vdo, x.name, x.nid, x.phone].map(v => String(v || '').trim().toLowerCase()).join('|'), seen = new Set(existing.map(key));
  return m.slice(1).map(r => {
    const g = (k) => map[k] === undefined ? '' : String(r[map[k]] ?? '').trim(), raw = (k) => map[k] === undefined ? '' : r[map[k]];
    const x = { vdo: g('vdo'), name: g('name'), nid: g('nid'), dob: parseDob(raw('dob')), phone: g('phone'), guardian_name: g('guardian_name'), guardian_nid: g('guardian_nid'), guardian_phone: g('guardian_phone'),
      pra_number: g('pra_number'), household_number: g('household_number'), wealth_category: normWealth(g('wealth_category')), member_type: normType(g('member_type')) };
    x.problem = !x.name ? 'Missing name' : !x.vdo ? 'Missing VDO' : g('dob') && !x.dob ? 'Unreadable date of birth' : x.wealth_category === null ? 'Unknown Sachchalatar Dhoron' : x.member_type === null ? 'Unknown member type'
      : !validNid(x.nid) || !validNid(x.guardian_nid) ? 'Invalid NID' : !validMobile(x.phone) || !validMobile(x.guardian_phone) ? 'Invalid mobile' : seen.has(key(x)) ? 'Duplicate' : '';
    if (!x.problem) seen.add(key(x)); return x;
  });
}
/** Attendance for one activity: sessions held (distinct dates recorded) and each member's present count. */
export function attendanceStats(rows, activityId) {
  const r = rows.filter(x => x.activity_id === activityId), held = new Set(r.map(x => x.session_date)).size, per = {};
  r.forEach(x => { if (x.status === 'present') per[x.member_id] = (per[x.member_id] || 0) + 1; });
  return { held, per };
}
export const describeRule = (r) => !r ? '—' : r.mode === 'weekday' ? (r.ordinals?.length ? r.ordinals.map(o => ORD[o]).join(' & ') + ' ' + WEEKDAYS[r.weekday] : `Every ${WEEKDAYS[r.weekday]}`) : `Every ${r.every} ${r.count === 'field' ? 'field ' : ''}days`;
/** Dates for an activity's schedule, rolling across months until `n` dates are found. */
export function timelineDates(rule, planMonth, n) {
  let [y, m] = planMonth.split('-').map(Number); const out = [];
  for (let i = 0; i < 24 && out.length < n; i++) {
    const r = rule?.mode === 'day' ? { ...rule, anchor: rule.anchor || `${planMonth}-01` } : rule;
    out.push(...expandRule(r, y, m)); if (++m > 12) { m = 1; y++; }
  }
  return out;
}

// ------------------------------------------------------------------ Top Sheet bridge: Workspace activities -> calendar days
function resolvedActs() { return COMPONENTS.flatMap(c => resolveInheritance(resolveInheritance(actsOf(c), 'spot'), 'schedule')); }
function dayMap() {
  const pm = planMonth(), key = pm + '#' + S.ver; if (S._m?.key === key) return S._m.map;
  const [y, m] = pm.split('-').map(Number), first = `${pm}-01`, map = {};
  resolvedActs().forEach(a => {
    let r = a.scheduleEffective; if (!r) return;
    if (r.mode === 'day' && (!r.anchor || r.anchor > first)) r = { ...r, anchor: first };
    expandRule(r, y, m).forEach(d => { if (new Date(d + 'T00:00:00Z').getUTCDay() <= 4) (map[d] ||= []).push(a); });   // Sun-Thu field days only
  });
  S._m = { key, map }; return map;
}
/** Activities and places for one date, split into 1st/2nd half. Null when the Workspace has no activities (legacy schedule is used). */
const WIN = typeof window !== "undefined" ? window : {};
WIN.workspaceDay = (dateStr) => {
  if (!S.acts.length) return null;
  const list = dayMap()[dateStr] || [], first = [], second = [];
  list.filter(a => a.half === 'full').forEach(a => { first.push(a); second.push(a); });
  list.filter(a => a.half === 'first').forEach(a => first.push(a)); list.filter(a => a.half === 'second').forEach(a => second.push(a));
  list.filter(a => !a.half).forEach(a => (first.length <= second.length ? first : second).push(a));
  const counts = {}; new Set([...first, ...second]).forEach(a => counts[a.name] = (counts[a.name] || 0) + 1);
  const locOf = {}, disp = (a) => { const n = counts[a.name] > 1 ? `${a.name} (${a.vdo || a.component})` : a.name; locOf[n] = a.spotEffective || a.place || a.vdo || 'N/A'; return n; };
  let f = first.map(disp), s = second.map(disp);
  if (!f.length) f = ['Office Work']; if (!s.length) s = ['Office Work']; locOf['Office Work'] = 'Office';
  return { first: f, second: s, locOf };
};
WIN.workspaceInfo = () => {
  if (!S.acts.length) return null;
  const names = new Set(S.acts.map(a => a.name)), component = {}, loc = {};
  resolvedActs().forEach(a => { component[a.name] = a.component; loc[a.name] = !!(a.spotEffective || a.place); });
  return { names, component, hasLocation: (n) => !!loc[n] };
};
function renderBanner() {
  const b = $('#wsBanner'); if (!b) return;
  const res = resolvedActs(), none = res.filter(a => !a.scheduleEffective), days = Object.keys(dayMap()).length;
  b.innerHTML = S.acts.length
    ? `<div class="flex flex-wrap items-center gap-2 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-3 py-2 text-xs"><span>✅ This Top Sheet is generated from your <b>Workspace</b>: ${S.acts.length} activit${S.acts.length === 1 ? 'y' : 'ies'} on ${days} day${days === 1 ? '' : 's'} this month.</span>
        ${none.length ? `<span class="text-amber-700">⚠ ${none.length} without a schedule (not shown): ${esc(none.slice(0, 3).map(a => a.name).join(', '))}${none.length > 3 ? '…' : ''}</span>` : ''}
        <button onclick="switchTab('workspace')" class="ml-auto bg-emerald-600 text-white rounded-lg px-3 py-1 font-semibold">Edit in Workspace</button></div>`
    : `<div class="flex flex-wrap items-center gap-2 bg-slate-50 border border-slate-200 text-slate-700 rounded-xl px-3 py-2 text-xs"><span>ℹ️ Showing the old weekly schedule. Add activities in the <b>Workspace</b> to generate this Top Sheet automatically.</span><button onclick="switchTab('workspace')" class="ml-auto bg-brand-600 text-white rounded-lg px-3 py-1 font-semibold">Open Workspace</button></div>`;
}

// ------------------------------------------------------------------ UI utils
function toast(msg, bad) {
  const e = document.createElement('div'); e.className = `fixed bottom-24 sm:bottom-6 left-1/2 -translate-x-1/2 z-[90] px-4 py-2 rounded-xl text-sm text-white shadow-xl ${bad ? 'bg-rose-600' : 'bg-slate-900'}`;
  e.textContent = msg; document.body.appendChild(e); setTimeout(() => e.remove(), 3500);
}
const loadLib = (() => { const c = {}; return (url) => c[url] ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = url; s.onload = ok; s.onerror = () => no(new Error('Could not load parser library')); document.head.appendChild(s); }); })();
const inp = 'w-full border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-300';
const lab = 'block text-[11px] font-bold text-slate-500 uppercase mb-1';
const btn = 'rounded-lg px-3 py-2 text-xs font-semibold';
const planMonth = () => window.state?.planMonth || new Date().toISOString().slice(0, 7);

// ------------------------------------------------------------------ data
async function loadAll() {
  const [a, v, m, l, d, at] = await Promise.all(['component_activities', 'vdos', 'vdo_members', 'activity_members', 'activity_documents', 'attendance'].map(t => sb.from(t).select('*').order('created_at')));
  S.acts = (a.data || []).sort((x, y) => x.sequence - y.sequence); S.vdos = v.data || []; S.members = m.data || []; S.links = l.data || []; S.docs = d.data || []; S.att = at.data || []; S.ver++;
  render();
  if (window.state?.calendarDays) window.generateCalendar?.();   // Top Sheet follows the Workspace
}
async function loadProfile() {
  let { data } = await sb.from('profiles').select('*').eq('id', uid).maybeSingle();
  if (!data) { const md = window.currentUser.user_metadata || {}; const row = { id: uid, username: md.username || uid.slice(0, 8), full_name: md.full_name || '' };
    await sb.from('profiles').upsert(row); data = row; }
  S.profile = data; renderProfile();
}

// ------------------------------------------------------------------ Staff Profile page
function renderProfile() {
  const p = S.profile || {}, root = $('#tab-content-profile'); if (!root) return;
  const f = (k, l, t = 'text', ph = '') => `<div><label class="${lab}">${l}</label><input data-pf="${k}" type="${t}" value="${esc(p[k] || '')}" placeholder="${ph}" class="${inp}"></div>`;
  root.innerHTML = `<div class="border-b border-slate-200 pb-4"><h2 class="text-xl font-bold text-slate-800">Staff Profile</h2><p class="text-sm text-slate-500">Created automatically when you registered. Keep it current.</p></div>
  <div class="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
    <div class="flex items-center gap-4"><div class="w-20 h-20 rounded-full bg-brand-100 overflow-hidden flex items-center justify-center text-2xl font-bold text-brand-600">${p.avatar_url ? `<img src="${esc(p.avatar_url)}" class="w-full h-full object-cover">` : esc((p.full_name || p.username || '?')[0].toUpperCase())}</div>
      <div><label class="${btn} bg-slate-100 cursor-pointer inline-block">Change photo<input id="pfPhoto" type="file" accept="image/*" class="hidden"></label><div class="text-[11px] text-slate-400 mt-1">Resized to 160px automatically.</div></div></div>
    <div class="grid sm:grid-cols-2 gap-3">${f('full_name', 'Full name *')}${f('designation', 'Designation', 'text', 'Program Organizer')}${f('brac_pin', 'BRAC PIN / ID')}${f('role', 'Role')}${f('phone', 'Phone', 'tel', '01XXXXXXXXX')}${f('email', 'Email', 'email')}
      <div class="sm:col-span-2">${f('work_area', 'Assigned upazila / union / cluster', 'text', 'Batiaghata · Katianangla, Hetalbunia')}</div>
      <div class="sm:col-span-2"><label class="${lab}">Signature / notes</label><textarea data-pf="notes" rows="3" class="${inp}">${esc(p.notes || '')}</textarea></div></div>
    <div class="flex items-center justify-between"><span class="text-[11px] text-slate-400">${p.updated_at ? 'Last updated ' + new Date(p.updated_at).toLocaleString() : ''}</span><button id="pfSave" class="${btn} bg-brand-600 text-white px-5">Save changes</button></div></div>`;
  $('#pfPhoto').onchange = (e) => { const file = e.target.files[0]; if (!file) return; const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 160; const x = c.getContext('2d'), s = Math.min(img.width, img.height); x.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 160, 160); S.profile.avatar_url = c.toDataURL('image/jpeg', 0.8); renderProfile(); }; img.src = URL.createObjectURL(file); };
  $('#pfSave').onclick = async () => {
    const v = {}; root.querySelectorAll('[data-pf]').forEach(e => v[e.dataset.pf] = e.value.trim());
    if (!v.full_name) return toast('Full name is required', true);
    if (v.phone && !/^(\+?88)?01[3-9]\d{8}$/.test(v.phone.replace(/[\s-]/g, ''))) return toast('Enter a valid Bangladesh mobile number', true);
    if (v.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) return toast('Enter a valid email address', true);
    if (v.brac_pin && !/^[A-Za-z0-9-]{3,20}$/.test(v.brac_pin)) return toast('BRAC PIN: 3-20 letters, numbers or dashes', true);
    const row = { ...v, avatar_url: S.profile.avatar_url || null, updated_at: new Date().toISOString() };
    const { error } = await sb.from('profiles').update(row).eq('id', uid);
    if (error) return toast(error.message, true);
    Object.assign(S.profile, row);
    if (window.state) { window.state.staffName = v.full_name || window.state.staffName; if (v.designation) window.state.designation = v.designation; window.scheduleSave?.(); window.updateCredentialDisplays?.(); }
    renderProfile(); toast('Profile saved');
  };
}

// ------------------------------------------------------------------ Workspace page
function actsOf(c) { return S.acts.filter(a => a.component === c); }
function actCard(a, resolved) {
  const spotSrc = resolved.spotSource, schedSrc = resolved.scheduleSource, rule = resolved.scheduleEffective;
  const mem = S.links.filter(l => l.activity_id === a.id).length, docs = S.docs.filter(d => d.activity_id === a.id);
  const badge = (src) => `<span class="text-[9px] font-bold rounded-full px-1.5 py-0.5 ${src === 'overridden' ? 'bg-brand-100 text-brand-700' : src === 'inherited' ? 'bg-sky-100 text-sky-700' : 'bg-slate-100 text-slate-500'}">${src === 'overridden' ? 'Overridden' : src === 'inherited' ? 'Inherited' : 'Not set'}</span>`;
  const next = rule ? timelineDates(rule, planMonth(), 3).slice(0, 3).join(', ') : '';
  return `<div class="bg-white border border-slate-200 rounded-xl p-3" data-aid="${a.id}">
    <div class="flex items-start gap-2"><div class="flex-1 min-w-0"><div class="font-semibold text-sm">${esc(a.name)}</div>
      <div class="text-xs text-slate-500 mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5"><span>VDO: <b>${esc(a.vdo || '—')}</b></span><span>Place: <b>${esc(a.place || '—')}</b></span>
      <span>Spot: <b>${esc(resolved.spotEffective || '—')}</b> ${badge(spotSrc)}</span><span>Schedule: <b>${esc(describeRule(rule))}</b> ${badge(schedSrc)}</span></div>
      ${next ? `<div class="text-[11px] text-slate-400 mt-1">Next: ${next}</div>` : ''}</div>
      <div class="flex flex-col gap-1 text-[11px]"><button data-a="edit" class="${btn} bg-slate-100">Edit</button><button data-a="att" class="${btn} bg-slate-100">Attendance</button><button data-a="docs" class="${btn} bg-slate-100">Docs (${docs.length})</button><button data-a="del" class="text-rose-600">Delete</button></div></div>
    <div class="text-[11px] text-slate-500 mt-1">👥 ${mem} member${mem === 1 ? '' : 's'} · ${attSummary(a)}</div>
    ${S.openAtt.has(a.id) ? attPanel(a, rule) : ''}${S.openDocs.has(a.id) ? docsPanel(a, docs) : ''}</div>`;
}
const today = () => new Date().toISOString().slice(0, 10);
const linkedMembers = (a) => S.links.filter(l => l.activity_id === a.id).map(l => S.members.find(m => m.id === l.member_id)).filter(Boolean);
function attSummary(a) {
  const { held, per } = attendanceStats(S.att, a.id), n = linkedMembers(a).length;
  if (!held || !n) return 'no attendance yet';
  const present = Object.values(per).reduce((x, y) => x + y, 0); return `${Math.round(present / (held * n) * 100)}% attendance over ${held} session${held > 1 ? 's' : ''}`;
}
function attPanel(a, rule) {
  const sched = rule ? timelineDates(rule, planMonth(), 8) : [], past = sched.filter(d => d <= today()).at(-1);
  const date = S.attDate[a.id] || (sched.includes(today()) ? today() : past || sched[0] || today());
  const mems = linkedMembers(a), { held, per } = attendanceStats(S.att, a.id);
  const rec = (mid) => S.att.find(r => r.activity_id === a.id && r.member_id === mid && r.session_date === date);
  return `<div class="mt-3 border-t pt-3" data-attpanel="${a.id}"><div class="flex flex-wrap items-center gap-2 text-xs"><b>Attendance</b><input type="date" data-a="attdate" value="${date}" class="border rounded-lg px-2 py-1">
    ${sched.slice(0, 6).map(d => `<button data-a="attpick" data-v="${d}" class="${btn} ${d === date ? 'bg-brand-600 text-white' : 'bg-slate-100'} !px-2 !py-1">${d.slice(5)}</button>`).join('')}</div>
    ${mems.length ? `<table class="w-full text-xs mt-2"><thead class="bg-slate-50"><tr><th class="p-1 text-left">Member</th><th>Present on ${date}</th><th>Overall</th></tr></thead><tbody>
      ${mems.map(m => `<tr class="border-t"><td class="p-1">${esc(m.name)}</td><td class="text-center"><input type="checkbox" data-mem="${m.id}" ${rec(m.id)?.status === 'present' ? 'checked' : ''}></td><td class="text-center">${held ? Math.round((per[m.id] || 0) / held * 100) + '% (' + (per[m.id] || 0) + '/' + held + ')' : '—'}</td></tr>`).join('')}</tbody></table>
      <div class="mt-2 flex gap-2"><button data-a="attall" class="${btn} bg-slate-100">Mark all present</button><button data-a="attsave" class="${btn} bg-emerald-600 text-white">Save attendance</button></div>`
      : '<div class="text-xs text-amber-700 bg-amber-50 rounded-lg p-2 mt-2">No members assigned to this activity yet. Use Edit to assign members.</div>'}</div>`;
}
function docsPanel(a, docs) {
  return `<div class="mt-3 border-t pt-3"><label class="${btn} bg-brand-600 text-white cursor-pointer inline-block">Upload Activity Document<input data-a="upload" type="file" accept=".pdf,.docx,.xlsx,.csv" class="hidden"></label>
    <span class="text-[11px] text-slate-400 ml-2">.pdf .docx .xlsx .csv → editable table on this activity's timeline</span>
    ${docs.map(d => `<div class="mt-3" data-did="${d.id}"><div class="flex items-center gap-2 text-xs"><b class="flex-1 truncate">📄 ${esc(d.file_name)}</b><span class="text-slate-400">${d.rows.length} rows</span><button data-a="dl" class="${btn} bg-slate-100">Download</button><button data-a="rmdoc" class="text-rose-600">Remove</button></div>
      <div class="overflow-x-auto mt-1"><table class="w-full text-[11px] border"><thead class="bg-slate-50"><tr>${['Topic', 'Module/Session', 'Duration', 'Target VDO/Audience', 'Date'].map(h => `<th class="p-1 text-left border">${h}</th>`).join('')}</tr></thead>
      <tbody>${d.rows.map((r, i) => `<tr>${['topic', 'module', 'duration', 'audience'].map(k => `<td class="border"><input data-cell="${i}:${k}" value="${esc(r[k])}" class="w-full px-1 py-1 outline-none"></td>`).join('')}<td class="border"><input type="date" data-cell="${i}:date" value="${esc(r.date)}" class="px-1 py-1 outline-none"></td></tr>`).join('')}</tbody></table></div></div>`).join('')}</div>`;
}
const memAtt = (id) => { const r = S.att.filter(x => x.member_id === id), p = r.filter(x => x.status === 'present').length; return r.length ? `${Math.round(p / r.length * 100)}% (${p}/${r.length})` : '—'; };
const youthCell = (m) => { const a = calcAge(m.dob); return a === null ? '<span class="text-slate-300">—</span>' : isYouth(m.dob) ? `<span class="text-emerald-600 font-semibold">${a}y · Youth</span>` : `<span class="text-slate-500">${a}y · No</span>`; };
function vdoSection() {
  const q = S.q.toLowerCase(), list = S.members.filter(m => (!q || [m.name, m.vdo, m.nid, m.phone, m.pra_number, m.household_number].some(v => String(v || '').toLowerCase().includes(q))) && (!S.fVdo || m.vdo === S.fVdo) && (!S.fType || m.member_type === S.fType) && (!S.fWealth || m.wealth_category === S.fWealth));
  return `<section class="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm"><div class="flex flex-wrap items-center gap-2 mb-3"><h3 class="font-bold text-slate-800 flex-1">VDO Member Directory <span class="text-xs font-normal text-slate-400">(GE&amp;WE VDO master pool · ${S.vdos.length} VDOs · ${S.members.length} members)</span></h3>
    <button data-a="newvdo" class="${btn} bg-brand-600 text-white">+ Create VDO</button><button data-a="newmember" class="${btn} bg-brand-600 text-white">+ Add Member</button>
    <label class="${btn} bg-slate-100 cursor-pointer">Import CSV/Excel<input data-a="import" type="file" accept=".csv,.xlsx" class="hidden"></label><button data-a="export" class="${btn} bg-slate-100">Export members</button><button data-a="exportatt" class="${btn} bg-slate-100">Export attendance</button><button data-a="template" class="${btn} bg-slate-100">Template</button></div>
    ${S.preview ? previewPanel() : ''}
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2"><input data-a="search" value="${esc(S.q)}" placeholder="Search name, NID, mobile…" class="${inp} col-span-2 sm:col-span-1">
      ${[['fVdo', 'All VDOs', S.vdos.map(v => v.name)], ['fType', 'All member types', MTYPES], ['fWealth', 'All Sachchalatar Dhoron', WEALTH]].map(([k, l, o]) => `<select data-a="filter" data-k="${k}" class="${inp}"><option value="">${l}</option>${opts(o, S[k])}</select>`).join('')}</div>
    <div class="max-h-96 overflow-auto"><table class="w-full text-xs whitespace-nowrap"><thead class="bg-slate-50 sticky top-0"><tr>${['Member', 'VDO', 'Age / Youth', 'Sachchalatar Dhoron', 'Mobile', 'PRA', 'Household', 'Attendance', ''].map(h => `<th class="p-1.5 text-left">${h}</th>`).join('')}</tr></thead>
    <tbody>${list.map(m => `<tr class="border-t" data-mid="${m.id}"><td class="p-1.5"><b>${esc(m.name)}</b>${m.member_type && m.member_type !== 'General' ? ` <span class="text-[9px] bg-brand-100 text-brand-700 rounded-full px-1.5 py-0.5">${esc(m.member_type)}</span>` : ''}</td><td>${esc(m.vdo)}</td><td>${youthCell(m)}</td><td>${esc(m.wealth_category || '—')}</td><td>${esc(m.phone || '')}</td><td>${esc(m.pra_number || '')}</td><td>${esc(m.household_number || '')}</td><td>${memAtt(m.id)}</td><td><button data-a="editmember" class="text-brand-600 mr-2">Edit</button><button data-a="delmember" class="text-rose-600">✕</button></td></tr>`).join('') || `<tr><td colspan="9" class="text-center text-slate-400 py-6">No members yet. Create a VDO, then add members or import a file.</td></tr>`}</tbody></table></div></section>`;
}
const previewPanel = () => `<div class="border border-amber-300 bg-amber-50 rounded-xl p-3 mb-3 text-xs"><b>Import preview</b> · ${S.preview.filter(r => !r.problem).length} ready, ${S.preview.filter(r => r.problem).length} skipped
  <div class="max-h-40 overflow-auto mt-2">${S.preview.map(r => `<div class="${r.problem ? 'text-rose-600' : ''}">${esc(r.name)} · ${esc(r.vdo)} ${r.problem ? '— ' + r.problem : ''}</div>`).join('')}</div>
  <div class="mt-2 flex gap-2"><button data-a="commit" class="${btn} bg-emerald-600 text-white">Import ${S.preview.filter(r => !r.problem).length} members</button><button data-a="cancelprev" class="${btn} bg-white border">Cancel</button></div></div>`;

function render() {
  renderBanner();
  const root = $('#tab-content-workspace'); if (!root) return;
  root.innerHTML = `<div class="border-b border-slate-200 pb-4"><h2 class="text-xl font-bold text-slate-800">Components &amp; Activities</h2><p class="text-sm text-slate-500">Every activity lives under one of the 7 components and carries its CadenceFlow™ options.</p></div>
    ${COMPONENTS.map(c => { const list = actsOf(c), res = resolveInheritance(resolveInheritance(list, 'spot'), 'schedule');
      return `<details class="bg-slate-50 border border-slate-200 rounded-2xl" data-comp="${esc(c)}" ${list.length ? 'open' : ''}><summary class="cursor-pointer list-none p-4 flex items-center gap-2"><span class="font-bold text-brand-700">${esc(c)}</span><span class="text-xs text-slate-400 flex-1">${list.length} activit${list.length === 1 ? 'y' : 'ies'}</span><button data-a="add" class="${btn} bg-brand-600 text-white">+ Add Activity</button></summary>
      <div class="px-4 pb-4 space-y-2">${list.length ? list.map((a, i) => actCard(a, res[i])).join('') : '<div class="text-xs text-slate-400 py-2">No activities yet.</div>'}</div></details>`; }).join('')}
    ${vdoSection()}`;
}

// ------------------------------------------------------------------ drawer: activity / vdo / member forms
function drawer(html) {
  let d = $('#wsDrawer'); if (!d) { document.body.insertAdjacentHTML('beforeend', `<aside id="wsDrawer" class="fixed inset-y-0 right-0 z-[75] w-full sm:w-[440px] bg-white shadow-2xl overflow-y-auto p-5 hidden print:hidden"></aside>`); d = $('#wsDrawer'); }
  d.innerHTML = html; d.classList.remove('hidden'); return d;
}
const closeDrawer = () => $('#wsDrawer')?.classList.add('hidden');
const head = (t) => `<div class="flex items-center justify-between mb-4"><h3 class="font-bold text-lg">${t}</h3><button data-d="close" class="text-slate-400 text-xl">✕</button></div>`;
const opts = (arr, sel) => arr.map(v => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(v)}</option>`).join('');

const uniq = (l) => [...new Set(l.filter(Boolean))].sort();
const placeOpts = () => uniq([...S.acts.map(a => a.place), ...S.vdos.map(v => v.default_place), ...S.vdos.map(v => v.union_village)]);
const spotOpts = () => uniq([...S.acts.map(a => a.spot), ...S.vdos.map(v => v.default_spot)]);
/** Dropdown with a "+ Add new…" entry that reveals a text box. */
const pick = (name, label, options, cur, blank) => `<div data-pick="${name}"><label class="${lab}">${label}</label><select name="${name}_sel" class="${inp}"><option value="">${esc(blank)}</option>${[...new Set([...(cur && !options.includes(cur) ? [cur] : []), ...options])].map(o => `<option ${o === cur ? 'selected' : ''}>${esc(o)}</option>`).join('')}<option value="__new">＋ Add new…</option></select><input name="${name}_new" placeholder="Type the new ${name}" class="${inp} mt-1 hidden"></div>`;
const pickVal = (f, name) => f.elements[name + '_sel'].value === '__new' ? f.elements[name + '_new'].value.trim() : f.elements[name + '_sel'].value;
function activityDrawer(comp, a) {
  const edit = !!a, rule = a?.schedule, mode = rule?.mode || 'inherit', prev = actsOf(comp).filter(x => x.id !== a?.id).at(-1);
  const d = drawer(`${head(edit ? 'Edit activity' : `New activity · ${esc(comp)}`)}<form class="space-y-3" data-form="act">
    <div><label class="${lab}">Activity name *</label><input name="name" required value="${esc(a?.name || '')}" class="${inp}"></div>
    <div><label class="${lab}">1 · VDO</label><select name="vdo" class="${inp}"><option value="">— none —</option>${opts(S.vdos.map(v => v.name), a?.vdo)}</select>${S.vdos.length ? '' : '<div class="text-[11px] text-amber-600 mt-1">Create a VDO first (VDO Member Directory below).</div>'}</div>
    ${pick('place', '2 · Place (union / ward / mouza / village)', placeOpts(), a?.place, '— none —')}
    ${pick('spot', '3 · Spot', spotOpts(), a?.spot, prev?.spot ? `Inherit: ${prev.spot}` : 'Inherit from previous activity')}
    <div><label class="${lab}">Session on the Top Sheet</label><select name="half" class="${inp}"><option value="">Auto (fill the free half)</option><option value="first" ${a?.half === 'first' ? 'selected' : ''}>1st half (8:30–1:30)</option><option value="second" ${a?.half === 'second' ? 'selected' : ''}>2nd half (2:30–5:30)</option><option value="full" ${a?.half === 'full' ? 'selected' : ''}>Full day</option></select></div>
    <div><label class="${lab}">4 · Weekday &amp; 5 · Repeat mode</label><select name="mode" class="${inp}"><option value="inherit" ${mode === 'inherit' ? 'selected' : ''}>Inherit from previous activity</option><option value="weekday" ${mode === 'weekday' ? 'selected' : ''}>By Weekday (e.g. Monday 1st &amp; 3rd)</option><option value="day" ${mode === 'day' ? 'selected' : ''}>By Day (every N days)</option></select></div>
    <div data-sec="weekday" class="${mode === 'weekday' ? '' : 'hidden'} space-y-2"><select name="weekday" class="${inp}">${WEEKDAYS.map((w, i) => `<option value="${i}" ${rule?.weekday === i ? 'selected' : ''}>${w}</option>`).join('')}</select>
      <div class="flex flex-wrap gap-3 text-xs">${Object.entries(ORD).map(([k, l]) => `<label><input type="checkbox" name="ord" value="${k}" ${rule?.ordinals?.map(String).includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}<span class="text-slate-400">none = every week</span></div></div>
    <div data-sec="day" class="${mode === 'day' ? '' : 'hidden'} flex gap-2"><input name="every" type="number" min="1" value="${rule?.every || 7}" class="${inp}"><select name="count" class="${inp}"><option value="calendar" ${rule?.count !== 'field' ? 'selected' : ''}>Calendar days</option><option value="field" ${rule?.count === 'field' ? 'selected' : ''}>Field days (Sun–Thu)</option></select></div>
    <div><label class="${lab}">Assigned members</label><div class="max-h-40 overflow-auto border rounded-lg p-2 text-xs space-y-1" id="memPick">${S.members.length ? S.members.map(m => `<label class="flex gap-2"><input type="checkbox" name="mem" value="${m.id}" ${S.links.some(l => l.activity_id === a?.id && l.member_id === m.id) ? 'checked' : ''}> ${esc(m.name)} <span class="text-slate-400">${esc(m.vdo)}</span></label>`).join('') : '<span class="text-slate-400">No members yet.</span>'}</div></div>
    <button class="${btn} bg-brand-600 text-white w-full py-2.5">${edit ? 'Save changes' : 'Create activity'}</button></form>`);
  const f = $('form', d);
  ['place', 'spot'].forEach(n => { f.elements[n + '_sel'].onchange = () => f.elements[n + '_new'].classList.toggle('hidden', f.elements[n + '_sel'].value !== '__new'); });
  f.elements.vdo.onchange = () => {            // choosing a VDO pre-fills its default place / spot
    const v = S.vdos.find(x => x.name === f.elements.vdo.value); if (!v) return;
    [['place', v.default_place || v.union_village], ['spot', v.default_spot]].forEach(([n, val]) => { const s = f.elements[n + '_sel']; if (!val || s.value) return;
      if (![...s.options].some(o => o.value === val)) s.insertBefore(new Option(val, val), s.options[s.options.length - 1]); if (n === 'place' || !prev?.spot) s.value = val; });
  };
  f.elements.mode.onchange = () => ['weekday', 'day'].forEach(s => $(`[data-sec="${s}"]`, d).classList.toggle('hidden', f.elements.mode.value !== s));
  f.onsubmit = async (e) => {
    e.preventDefault(); const v = new FormData(f), m = v.get('mode');
    const schedule = m === 'weekday' ? { mode: 'weekday', weekday: Number(v.get('weekday')), ordinals: v.getAll('ord').map(o => o === 'last' ? 'last' : Number(o)) }
      : m === 'day' ? { mode: 'day', every: Math.max(1, Number(v.get('every')) || 1), count: v.get('count'), anchor: `${planMonth()}-01` } : null;
    const row = { name: v.get('name').trim(), vdo: v.get('vdo') || null, place: pickVal(f, 'place') || null, spot: pickVal(f, 'spot') || null, half: v.get('half') || null, schedule };
    let id = a?.id;
    if (edit) { const { error } = await sb.from('component_activities').update(row).eq('id', id); if (error) return toast(error.message, true); }
    else { const { data, error } = await sb.from('component_activities').insert({ ...row, component: comp, sequence: Math.max(0, ...actsOf(comp).map(x => x.sequence)) + 1 }).select().single(); if (error) return toast(error.message, true); id = data.id; }
    await sb.from('activity_members').delete().eq('activity_id', id);
    const mems = v.getAll('mem'); if (mems.length) await sb.from('activity_members').insert(mems.map(member_id => ({ activity_id: id, member_id })));
    closeDrawer(); await loadAll(); toast(edit ? 'Activity updated' : 'Activity created');
  };
}
function vdoDrawer() {
  const d = drawer(`${head('Create VDO')}<form class="space-y-3">${[['name', 'VDO name *'], ['code', 'Code'], ['union_village', 'Union / village'], ['default_place', 'Default place'], ['default_spot', 'Default spot']].map(([k, l]) => `<div><label class="${lab}">${l}</label><input name="${k}" ${k === 'name' ? 'required' : ''} class="${inp}"></div>`).join('')}<button class="${btn} bg-brand-600 text-white w-full py-2.5">Create VDO</button></form>`);
  $('form', d).onsubmit = async (e) => { e.preventDefault(); const row = Object.fromEntries(new FormData(e.target)); const { error } = await sb.from('vdos').insert(row);
    if (error) return toast(/duplicate/i.test(error.message) ? 'A VDO with this name already exists' : error.message, true); closeDrawer(); await loadAll(); toast('VDO created'); };
}
function memberDrawer(m) {
  const edit = !!m, v = (k) => esc(m?.[k] || ''), fld = (k, l, t = 'text', extra = '') => `<div><label class="${lab}">${l}</label><input name="${k}" type="${t}" value="${v(k)}" ${extra} class="${inp}"></div>`;
  const d = drawer(`${head(edit ? 'Edit member' : 'Add member')}<form class="space-y-3">
    <div><label class="${lab}">VDO *</label><select name="vdo" required class="${inp}"><option value="">Choose…</option>${opts(S.vdos.map(x => x.name), m?.vdo)}</select></div>
    ${fld('name', '1 · Member name *', 'text', 'required')}${fld('nid', '2 · Member NID number', 'text', 'inputmode="numeric" placeholder="10, 13 or 17 digits"')}
    ${fld('dob', '3 · Date of birth', 'date')}${fld('phone', '4 · Mobile number', 'tel', 'placeholder="01XXXXXXXXX"')}
    <div><label class="${lab}">5 · Youth indicator (age 18 to under 35)</label><div id="youthOut" class="rounded-lg bg-slate-50 border px-3 py-2 text-sm"></div></div>
    ${fld('guardian_name', '6 · Husband / Father name')}${fld('guardian_nid', '7 · Husband / Father NID number', 'text', 'inputmode="numeric"')}${fld('guardian_phone', '8 · Husband / Father mobile', 'tel')}
    ${fld('pra_number', '9 · PRA number')}${fld('household_number', '10 · Household number')}
    <div><label class="${lab}">11 · Sachchalatar Dhoron</label><select name="wealth_category" class="${inp}"><option value="">Select…</option>${opts(WEALTH, m?.wealth_category)}</select></div>
    <div><label class="${lab}">12 · Member type</label><select name="member_type" class="${inp}">${opts(MTYPES, m?.member_type || 'General')}</select></div>
    <button class="${btn} bg-brand-600 text-white w-full py-2.5">${edit ? 'Save changes' : 'Add member'}</button></form>`);
  const f = $('form', d), youth = () => { const dob = f.elements.dob.value, a = calcAge(dob); $('#youthOut', d).innerHTML = a === null ? '<span class="text-slate-400">Enter date of birth</span>' : `Age ${a} · <b class="${isYouth(dob) ? 'text-emerald-600' : 'text-slate-600'}">${isYouth(dob) ? 'Youth: Yes' : 'Youth: No'}</b>`; };
  f.elements.dob.onchange = youth; youth();
  f.onsubmit = async (e) => {
    e.preventDefault(); const row = Object.fromEntries(new FormData(f)); Object.keys(row).forEach(k => row[k] = String(row[k]).trim() || null); row.member_type ||= 'General';
    if (row.dob && (row.dob > today() || calcAge(row.dob) === null)) return toast('Date of birth cannot be in the future', true);
    if (!validNid(row.nid) || !validNid(row.guardian_nid)) return toast('NID must be 10, 13 or 17 digits', true);
    if (!validMobile(row.phone) || !validMobile(row.guardian_phone)) return toast('Enter valid Bangladesh mobile numbers', true);
    const { error } = edit ? await sb.from('vdo_members').update(row).eq('id', m.id) : await sb.from('vdo_members').insert(row);
    if (error) return toast(/duplicate/i.test(error.message) ? 'This member already exists in that VDO' : error.message, true);
    closeDrawer(); await loadAll(); toast(edit ? 'Member updated' : 'Member added');
  };
}

// ------------------------------------------------------------------ file parsing
async function fileToMatrix(file) {
  const ext = file.name.split('.').pop().toLowerCase(), buf = await file.arrayBuffer();
  if (ext === 'csv') return parseCsv(new TextDecoder().decode(buf).replace(/^\uFEFF/, ''));
  if (ext === 'xlsx') { await loadLib('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'); const wb = XLSX.read(buf), ws = wb.Sheets[wb.SheetNames[0]]; return XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' }); }
  if (ext === 'docx') { await loadLib('https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js');
    const { value } = await mammoth.convertToHtml({ arrayBuffer: buf }), doc = new DOMParser().parseFromString(value, 'text/html'), t = doc.querySelector('table');
    return t ? [...t.rows].map(r => [...r.cells].map(c => c.textContent.trim())) : [...doc.body.querySelectorAll('p,li')].map(p => [p.textContent.trim()]); }
  if (ext === 'pdf') { await loadLib('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js'); pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    const pdf = await pdfjsLib.getDocument({ data: buf }).promise, lines = [];
    for (let p = 1; p <= pdf.numPages; p++) { const items = (await (await pdf.getPage(p)).getTextContent()).items, byY = new Map();
      items.forEach(i => { const y = Math.round(i.transform[5]); byY.set(y, [...(byY.get(y) || []), i]); });
      [...byY.entries()].sort((a, b) => b[0] - a[0]).forEach(([, its]) => lines.push(its.sort((a, b) => a.transform[4] - b.transform[4]).map(i => i.str.trim()).filter(Boolean))); }
    return lines.filter(l => l.length); }
  throw new Error('Unsupported file type');
}
async function uploadDoc(actId, file) {
  const a = S.acts.find(x => x.id === actId);
  try {
    let rows = normalizeTable(await fileToMatrix(file));
    if (!rows.length) { rows = [{ topic: '', module: '', duration: '', audience: '', date: '' }]; toast('No readable rows found (scanned PDF?). Add rows manually.', true); }
    const res = resolveInheritance(actsOf(a.component), 'schedule').find(x => x.id === actId), dates = timelineDates(res?.scheduleEffective, planMonth(), rows.length);
    const placed = assignToTimeline(rows, dates);
    rows = rows.map((r, i) => ({ ...r, date: r.date || placed[i].date || '' }));
    const { error } = await sb.from('activity_documents').insert({ activity_id: actId, component: a.component, file_name: file.name, rows }); if (error) throw error;
    await loadAll(); toast(`${rows.length} rows added${dates.length ? ' and placed on the CadenceFlow™ timeline' : ' (set a schedule to auto-assign dates)'}`);
  } catch (e) { toast('Upload failed: ' + e.message, true); }
}
const download = (name, text) => { const u = URL.createObjectURL(new Blob([text], { type: 'text/csv' })), a = document.createElement('a'); a.href = u; a.download = name; a.click(); URL.revokeObjectURL(u); };
const toCsv = (rows) => rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');

// ------------------------------------------------------------------ events
async function onClick(e) {
  const t = e.target.closest('[data-a],[data-d]'); if (!t) return;
  if (t.dataset.d === 'close') return closeDrawer();
  const act = t.dataset.a, comp = t.closest('[data-comp]')?.dataset.comp, aid = t.closest('[data-aid]')?.dataset.aid, did = t.closest('[data-did]')?.dataset.did;
  if (act === 'add') { e.preventDefault(); return activityDrawer(comp); }
  if (act === 'edit') return activityDrawer(comp, S.acts.find(a => a.id === aid));
  if (act === 'del') { if (confirm('Delete this activity and its documents?')) { await sb.from('component_activities').delete().eq('id', aid); loadAll(); } return; }
  if (act === 'docs') { S.openDocs.has(aid) ? S.openDocs.delete(aid) : S.openDocs.add(aid); return render(); }
  if (act === 'rmdoc') { if (confirm('Remove this document?')) { await sb.from('activity_documents').delete().eq('id', did); loadAll(); } return; }
  if (act === 'dl') { const d = S.docs.find(x => x.id === did); return download(d.file_name.replace(/\.\w+$/, '') + '.csv', toCsv([['Topic', 'Module/Session', 'Duration', 'Target VDO/Audience', 'Date'], ...d.rows.map(r => [r.topic, r.module, r.duration, r.audience, r.date])])); }
  if (act === 'newvdo') return vdoDrawer();
  if (act === 'newmember') return S.vdos.length ? memberDrawer() : (toast('Create a VDO first', true), vdoDrawer());
  if (act === 'editmember') return memberDrawer(S.members.find(x => x.id === t.closest('[data-mid]').dataset.mid));
  if (act === 'delmember') { await sb.from('vdo_members').delete().eq('id', t.closest('[data-mid]').dataset.mid); return loadAll(); }
  if (act === 'export') return download('vdo_members.csv', toCsv([MEMBER_HEADERS, ...S.members.map(m => [m.vdo, m.name, m.nid, m.dob, m.phone, isYouth(m.dob) ? 'Yes' : m.dob ? 'No' : '', m.guardian_name, m.guardian_nid, m.guardian_phone, m.pra_number, m.household_number, m.wealth_category, m.member_type])]));
  if (act === 'template') return download('vdo_members_template.csv', toCsv([MEMBER_HEADERS.filter(h => h !== 'Youth')]));
  if (act === 'exportatt') return download('attendance_all_activities.csv', toCsv([['Component', 'Activity', 'Date', 'VDO', 'Member', 'Status'], ...S.att.map(r => { const a = S.acts.find(x => x.id === r.activity_id) || {}, m = S.members.find(x => x.id === r.member_id) || {}; return [a.component, a.name, r.session_date, m.vdo, m.name, r.status]; }).sort((x, y) => String(x[0] + x[1] + x[2]).localeCompare(y[0] + y[1] + y[2]))]));
  if (act === 'att') { S.openAtt.has(aid) ? S.openAtt.delete(aid) : S.openAtt.add(aid); return render(); }
  if (act === 'attpick') { S.attDate[aid] = t.dataset.v; return render(); }
  if (act === 'attall') { t.closest('[data-attpanel]').querySelectorAll('[data-mem]').forEach(c => c.checked = true); return; }
  if (act === 'attsave') {
    const panel = t.closest('[data-attpanel]'), date = $('[data-a="attdate"]', panel).value; if (!date) return toast('Choose a session date', true);
    const rows = [...panel.querySelectorAll('[data-mem]')].map(c => ({ activity_id: aid, member_id: c.dataset.mem, session_date: date, status: c.checked ? 'present' : 'absent' }));
    const { error } = await sb.from('attendance').upsert(rows, { onConflict: 'activity_id,member_id,session_date' });
    if (error) return toast(error.message, true); S.attDate[aid] = date; await loadAll(); return toast(`Attendance saved for ${date}`);
  }
  if (act === 'cancelprev') { S.preview = null; return render(); }
  if (act === 'commit') {
    const ok = S.preview.filter(r => !r.problem), vd = [...new Set(ok.map(r => r.vdo))].filter(n => !S.vdos.some(v => v.name.toLowerCase() === n.toLowerCase()));
    if (vd.length) await sb.from('vdos').insert(vd.map(name => ({ name })));
    const { error } = await sb.from('vdo_members').insert(ok.map(({ problem, ...r }) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === '' ? null : v]))));
    S.preview = null; if (error) toast(error.message, true); else toast(`${ok.length} members imported`); return loadAll();
  }
}
async function onChange(e) {
  const t = e.target;
  if (t.dataset.a === 'filter') { S[t.dataset.k] = t.value; return render(); }
  if (t.dataset.a === 'attdate') { S.attDate[t.closest('[data-aid]').dataset.aid] = t.value; return render(); }
  if (t.dataset.a === 'upload') { const f = t.files[0]; t.value = ''; if (f) uploadDoc(t.closest('[data-aid]').dataset.aid, f); return; }
  if (t.dataset.a === 'import') { const f = t.files[0]; t.value = ''; if (!f) return; try { S.preview = normalizeMembers(await fileToMatrix(f), S.members); if (!S.preview.length) { S.preview = null; return toast('No member rows found. Use the template: VDO, Name, Member ID, Phone, Village.', true); } render(); } catch (err) { toast(err.message, true); } return; }
  if (t.dataset.cell) {
    const [i, k] = t.dataset.cell.split(':'), d = S.docs.find(x => x.id === t.closest('[data-did]').dataset.did); d.rows[i][k] = t.value;
    const { error } = await sb.from('activity_documents').update({ rows: d.rows }).eq('id', d.id); if (error) toast(error.message, true);
  }
}

// ------------------------------------------------------------------ mount
function start() {
  if (window.__wsStarted) return; window.__wsStarted = true; sb = window.sb; uid = window.currentUser.id;
  const ref = $('#tab-btn-setup'), mref = $('#tab-btn-mobile-setup'), tabs = [['workspace', 'Workspace', 'layout-list'], ['profile', 'Staff Profile', 'user-round']];
  tabs.forEach(([id, label, icon]) => {
    ref.insertAdjacentHTML('afterend', `<button onclick="switchTab('${id}')" id="tab-btn-${id}" class="${ref.className}"><i data-lucide="${icon}" class="w-4 h-4"></i> ${label}</button>`);
    mref.insertAdjacentHTML('afterend', `<button onclick="switchTab('${id}')" id="tab-btn-mobile-${id}" class="${mref.className}"><i data-lucide="${icon}" class="w-5 h-5"></i><span class="text-[9px] font-semibold leading-none">${id === 'profile' ? 'Profile' : 'Work'}</span></button>`);
    $('#tab-content-smart').insertAdjacentHTML('afterend', `<div id="tab-content-${id}" class="tab-content hidden max-w-5xl mx-auto space-y-4 print:hidden"></div>`);
  });
  const root = document.body; root.addEventListener('click', (e) => { if (e.target.closest('#tab-content-workspace,#wsDrawer')) onClick(e); });
  $('#tab-content-workspace').addEventListener('change', onChange);
  $('#tab-content-workspace').addEventListener('input', (e) => { if (e.target.dataset.a === 'search') { S.q = e.target.value; const p = e.target.selectionStart; render(); const n = $('[data-a="search"]'); n.focus(); n.setSelectionRange(p, p); } });
  $('#tab-content-calendar')?.insertAdjacentHTML('afterbegin', '<div id="wsBanner" class="print:hidden mb-2"></div>'); renderBanner();
  window.lucide?.createIcons(); loadProfile(); loadAll();
}
if (typeof window !== 'undefined') { window.bracWorkspace = { parseCsv, normalizeTable, normalizeMembers, describeRule, timelineDates, calcAge, isYouth, parseDob, attendanceStats }; if (window.bracReady) start(); else window.addEventListener('brac:ready', start, { once: true }); }
