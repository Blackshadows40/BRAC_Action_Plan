// Workspace: Staff Profile · Components → Activities (CadenceFlow™ options) · VDO Directory · Activity documents.
import { COMPONENTS, WEEKDAYS, expandRule, resolveInheritance, assignToTimeline } from './cadenceflow.js';

const esc = (s = '') => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (s, r = document) => r.querySelector(s);
const ORD = { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th', last: 'Last' };
const S = { acts: [], vdos: [], members: [], links: [], docs: [], att: [], profile: null, openDocs: new Set(), openAtt: new Set(), attDate: {}, q: '', preview: null, rpt: { month: '', groupBy: 'age', component: '', vdo: '' }, ver: 0, fVdo: '', fType: '', fWealth: '' };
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
/** Age group on a given date: Youth 18-34, Middle age 35-41, Older 42+. (Age 35 is counted as middle age so nobody falls in a gap.) */
export function ageGroup(dob, today = new Date()) {
  const a = calcAge(dob, today); return a === null ? 'Unknown' : a < 18 ? 'Under 18' : a < 35 ? 'Youth' : a < 42 ? 'Middle age' : 'Older (42+)';
}
const AGE_ORDER = ['Youth', 'Middle age', 'Older (42+)', 'Under 18', 'Unknown'];
/**
 * Monthly attendance grouped by a category, with a total row.
 * groupBy: 'age' | 'wealth' | 'type' | 'vdo' | 'component'. month: 'YYYY-MM'. Age group is taken at the end of that month.
 */
export function monthlyReport(att, members, acts, month, groupBy = 'age', f = {}) {
  const mBy = Object.fromEntries(members.map(m => [m.id, m])), aBy = Object.fromEntries(acts.map(a => [a.id, a]));
  const [y, mo] = month.split('-').map(Number), end = new Date(y, mo, 0);
  const recs = att.filter(r => String(r.session_date).startsWith(month) && (!f.component || aBy[r.activity_id]?.component === f.component) && (!f.vdo || mBy[r.member_id]?.vdo === f.vdo));
  const keyOf = (r) => { const m = mBy[r.member_id] || {}, a = aBy[r.activity_id] || {};
    return groupBy === 'age' ? ageGroup(m.dob, end) : groupBy === 'wealth' ? (m.wealth_category || 'Not set') : groupBy === 'type' ? (m.member_type || 'General') : groupBy === 'vdo' ? (m.vdo || '—') : (a.component || '—'); };
  const mk = () => ({ members: new Set(), sessions: new Set(), present: 0, absent: 0 }), g = {}, tot = mk();
  const add = (b, r) => { b.members.add(r.member_id); b.sessions.add(r.activity_id + '|' + r.session_date); r.status === 'present' ? b.present++ : b.absent++; };
  recs.forEach(r => { add(g[keyOf(r)] ||= mk(), r); add(tot, r); });
  const fin = (key, b) => ({ key, members: b.members.size, sessions: b.sessions.size, present: b.present, absent: b.absent, total: b.present + b.absent, pct: b.present + b.absent ? Math.round(b.present / (b.present + b.absent) * 100) : 0 });
  const order = groupBy === 'age' ? AGE_ORDER : groupBy === 'wealth' ? [...WEALTH, 'Not set'] : groupBy === 'type' ? MTYPES : groupBy === 'component' ? COMPONENTS : null;
  const keys = Object.keys(g).sort((a, b) => order ? order.indexOf(a) - order.indexOf(b) : a.localeCompare(b));
  return { rows: keys.map(k => fin(k, g[k])), total: fin('Total', tot) };
}
export const normWealth = (v) => { v = String(v ?? '').trim(); return !v ? '' : /ultra/i.test(v) ? 'Ultra Poor' : /poor/i.test(v) ? 'Poor' : /suff|sach|solv/i.test(v) ? 'Sufficient' : null; };
export const normType = (v) => { v = String(v ?? '').trim(); return !v || /general/i.test(v) ? 'General' : /sadas|member.?sec|sachib/i.test(v) ? 'VDO Sadasya Sachib' : /leader/i.test(v) ? 'VDO Leader' : /secret/i.test(v) ? 'VDO Secretary' : /account/i.test(v) ? 'VDO Accountant' : null; };
export const validNid = (v) => !v || /^(\d{10}|\d{13}|\d{17})$/.test(String(v).replace(/\s/g, ''));
export const validMobile = (v) => !v || /^(\+?88)?01[3-9]\d{8}$/.test(String(v).replace(/[\s-]/g, ''));
const BN = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };
export const bnDigits = (s) => String(s ?? '').replace(/[০-৯]/g, d => BN[d]);
export const cleanNid = (v) => (typeof v === 'number' ? v.toFixed(0) : bnDigits(v)).replace(/[\s-]/g, '').trim();
export const cleanPhone = (v) => { const d = (typeof v === 'number' ? v.toFixed(0) : bnDigits(v)).replace(/\D/g, ''); return /^8801\d{9}$/.test(d) ? d.slice(2) : /^1[3-9]\d{8}$/.test(d) ? '0' + d : d; };
const MKEYS = [['guardian_nid', /(husband|father|guardian).*nid/i], ['guardian_phone', /(husband|father|guardian).*(mobile|phone)/i], ['guardian_name', /(husband|father|guardian)|পিতা|স্বামী/i],
  ['nid', /nid|national|জাতীয়/i], ['phone', /mobile|phone|মোবাইল/i], ['dob', /birth|dob|জন্ম/i], ['pra_number', /pra|পি আর এ/i], ['household_number', /house|খানা/i],
  ['wealth_category', /sach|wealth|poor|স্বচ্ছল/i], ['member_type', /member type|type|role/i], ['vdo', /vdo/i], ['name', /name|নাম/i]];
export const MEMBER_HEADERS = ['VDO', 'Member Name', 'Member NID', 'Date of Birth', 'Mobile Number', 'Youth', 'Age Group', 'Husband/Father Name', 'Husband/Father NID', 'Husband/Father Mobile', 'PRA Number', 'Household Number', 'Sachchalatar Dhoron', 'Member Type'];
const lev = (a, b) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
/** Reuse an existing VDO when the sheet name is the same or a near spelling of it (e.g. "Uttar Para" vs "Uttorpara"). */
export function matchVdo(name, existing) {
  const k = (s) => String(s).toLowerCase().replace(/[^a-z0-9\u0980-\u09ff]/g, ''); let best = name, bd = 3;
  existing.forEach(e => { const d = lev(k(name), k(e)); if (d < bd) { bd = d; best = e; } }); return best;
}
const TICK = /[✓✔☑√]/;
/** BRAC VDO register sheet (Bangla headers, wealth marked by ticks). Returns raw rows or null if the sheet is not in that format. */
export function parseRegisterSheet(m) {
  const hi = m.findIndex(r => r.some(c => /সদস্যের নাম/.test(String(c ?? '')))); if (hi < 0) return null;
  const H = m[hi].map(c => String(c ?? '')), H2 = (m[hi + 1] || []).map(c => String(c ?? '')), col = (re, a = H) => a.findIndex(h => re.test(h));
  const c = { name: col(/সদস্যের নাম/), guardian: col(/পিতা|স্বামী/), nid: col(/জাতীয় পরিচয়/), phone: col(/মোবাইল/), hh: col(/খানা/), pra: col(/পি আর এ|পিআরএ|PRA/i) };
  const wc = { ultra: col(/নিঃস্ব|অতিদরিদ্র/, H2), poor: col(/গরীব|গরিব/, H2), low: col(/নিম্নবিত্ত/, H2) }, tick = (r, i) => i >= 0 && TICK.test(String(r[i] ?? ''));
  const out = [];
  for (const r of m.slice(hi + 2)) {
    if (/মোট|total/i.test(String(r[0] ?? ''))) continue;
    const g = (i) => i < 0 ? '' : String(r[i] ?? '').trim(); if (!g(c.name) && !g(c.nid)) continue;
    out.push({ name: g(c.name), guardian_name: g(c.guardian), nid: c.nid < 0 ? '' : r[c.nid], phone: c.phone < 0 ? '' : r[c.phone], household_number: g(c.hh), pra_number: g(c.pra),
      wealth_category: tick(r, wc.ultra) ? 'Ultra Poor' : tick(r, wc.poor) ? 'Poor' : tick(r, wc.low) ? 'Sufficient' : '' });
  }
  return out;
}
function genericRows(m) {
  m = m.filter(r => r.some(c => String(c ?? '').trim())); if (!m.length) return [];
  const map = {}; m[0].forEach((h, i) => { for (const [k, re] of MKEYS) if (map[k] === undefined && re.test(String(h))) { map[k] = i; break; } });
  if (map.name === undefined && map.nid === undefined) return [];
  const g = (r, k) => map[k] === undefined ? '' : String(r[map[k]] ?? '').trim(), raw = (r, k) => map[k] === undefined ? '' : r[map[k]];
  return m.slice(1).map(r => ({ vdo: g(r, 'vdo'), name: g(r, 'name'), nid: raw(r, 'nid'), dobRaw: raw(r, 'dob'), phone: raw(r, 'phone'), guardian_name: g(r, 'guardian_name'), guardian_nid: raw(r, 'guardian_nid'), guardian_phone: raw(r, 'guardian_phone'),
    pra_number: g(r, 'pra_number'), household_number: g(r, 'household_number'), wealth_raw: g(r, 'wealth_category'), type_raw: g(r, 'member_type') }));
}
/**
 * sheets: [{name, matrix}]. Only member name and NID are mandatory; everything else is optional and problems in it are warnings.
 * A member whose NID already exists becomes an 'update' (blank fields get filled, existing values are kept).
 */
export function membersFromSheets(sheets, existing = [], vdoNames = []) {
  const byNid = new Map(existing.filter(e => e.nid).map(e => [cleanNid(e.nid), e])), seen = new Set(), out = [];
  for (const sh of sheets) {
    const reg = parseRegisterSheet(sh.matrix), vdo = reg ? matchVdo(sh.name, vdoNames) : '';
    for (const r of reg ? reg.map(x => ({ ...x, vdo })) : genericRows(sh.matrix)) {
      const x = { vdo: r.vdo || '', name: String(r.name || '').trim(), nid: cleanNid(r.nid), dob: parseDob(r.dobRaw ?? ''), phone: cleanPhone(r.phone), guardian_name: r.guardian_name || '', guardian_nid: cleanNid(r.guardian_nid),
        guardian_phone: cleanPhone(r.guardian_phone), pra_number: r.pra_number || '', household_number: r.household_number || '' }, warn = [];
      if (r.dobRaw && !x.dob) warn.push('unreadable date of birth ignored');
      const wl = r.wealth_category !== undefined ? r.wealth_category : normWealth(r.wealth_raw); x.wealth_category = wl === null ? '' : wl; if (wl === null) warn.push('unknown Sachchalatar Dhoron ignored');
      const mt = normType(r.type_raw); x.member_type = mt === null ? 'General' : mt; if (mt === null) warn.push('unknown member type set to General');
      if (x.nid && ![10, 13, 17].includes(x.nid.length)) warn.push(`NID has ${x.nid.length} digits, please check`);
      if (x.phone && !validMobile(x.phone)) warn.push('mobile looks wrong, please check');
      x.problem = !x.name ? 'Missing name' : !x.nid ? 'Missing NID' : seen.has(x.nid) ? 'Duplicate NID in file' : '';
      x.warn = warn.join('; '); x.existingId = byNid.get(x.nid)?.id || null; x.action = x.problem ? 'skip' : x.existingId ? 'update' : 'new';
      if (!x.problem) seen.add(x.nid); out.push(x);
    }
  }
  return out;
}
export const normalizeMembers = (m, existing = []) => membersFromSheets([{ name: '', matrix: m }], existing, []);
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
const loadLib = (() => { const c = {}; return (url, g) => (g && typeof window !== 'undefined' && window[g]) ? Promise.resolve() : c[url] ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = url; s.onload = ok; s.onerror = () => no(new Error('Could not load parser library')); document.head.appendChild(s); }); })();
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
const grp = (label, k, vals) => vals.length ? `<optgroup label="${label}">${vals.map(v => `<option value="${k}:${esc(v)}">${esc(v)}</option>`).join('')}</optgroup>` : '';
/** "Quick select" dropdown: tick many members at once — all, by VDO, age group, Sachchalatar Dhoron or member type. */
const quickSel = (mems) => `<select data-a="qsel" class="${inp} !w-auto !py-1 text-xs"><option value="">Quick select…</option><option value="all">✔ Select all</option><option value="none">✖ Clear all</option>
  ${grp('By VDO', 'vdo', uniq(mems.map(m => m.vdo)))}${grp('By age group', 'age', AGE_ORDER.filter(g => mems.some(m => ageGroup(m.dob) === g)))}${grp('By Sachchalatar Dhoron', 'wealth', WEALTH.filter(x => mems.some(m => m.wealth_category === x)))}${grp('By member type', 'type', MTYPES.filter(x => mems.some(m => (m.member_type || 'General') === x)))}</select>`;
function applyQuick(box, sel, val) {
  const i = val.indexOf(':'), k = i < 0 ? val : val.slice(0, i), v = i < 0 ? '' : val.slice(i + 1);
  box.querySelectorAll(sel).forEach(cb => { const m = S.members.find(x => x.id === (cb.dataset.mem || cb.value)); if (!m) return;
    if (k === 'none') cb.checked = false;
    else if (k === 'all' || (k === 'vdo' && m.vdo === v) || (k === 'age' && ageGroup(m.dob) === v) || (k === 'wealth' && m.wealth_category === v) || (k === 'type' && (m.member_type || 'General') === v)) cb.checked = true; });
}
function handleQuick(t) {
  const box = t.closest('[data-attpanel]') || t.closest('#wsDrawer'); if (!box || !t.value) return;
  applyQuick(box, box.matches('[data-attpanel]') ? '[data-mem]' : 'input[name="mem"]', t.value); t.value = '';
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
    ${mems.length ? `<table class="w-full text-xs mt-2"><thead class="bg-slate-50"><tr><th class="p-1 text-left">Member</th><th class="text-left">VDO · age group</th><th>Present on ${date}</th><th>Overall</th></tr></thead><tbody>
      ${mems.map(m => `<tr class="border-t"><td class="p-1">${esc(m.name)}</td><td class="text-[10px] text-slate-500">${esc(m.vdo)} · ${ageGroup(m.dob)}</td><td class="text-center"><input type="checkbox" data-mem="${m.id}" ${rec(m.id)?.status === 'present' ? 'checked' : ''}></td><td class="text-center">${held ? Math.round((per[m.id] || 0) / held * 100) + '% (' + (per[m.id] || 0) + '/' + held + ')' : '—'}</td></tr>`).join('')}</tbody></table>
      <div class="mt-2 flex flex-wrap items-center gap-2">${quickSel(mems)}<span class="text-[11px] text-slate-400">ticks = present</span><button data-a="attsave" class="${btn} bg-emerald-600 text-white">Save attendance</button></div>`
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
const youthCell = (m) => { const a = calcAge(m.dob), g = ageGroup(m.dob); return a === null ? '<span class="text-slate-300">—</span>' : `<span class="${g === 'Youth' ? 'text-emerald-600 font-semibold' : g === 'Middle age' ? 'text-amber-600 font-semibold' : 'text-slate-500'}">${a}y · ${g}</span>`; };
function vdoSection() {
  const q = S.q.toLowerCase(), list = S.members.filter(m => (!q || [m.name, m.vdo, m.nid, m.phone, m.pra_number, m.household_number].some(v => String(v || '').toLowerCase().includes(q))) && (!S.fVdo || m.vdo === S.fVdo) && (!S.fType || m.member_type === S.fType) && (!S.fWealth || m.wealth_category === S.fWealth));
  return `<section class="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm"><div class="flex flex-wrap items-center gap-2 mb-3"><h3 class="font-bold text-slate-800 flex-1">VDO Member Directory <span class="text-xs font-normal text-slate-400">(GE&amp;WE VDO master pool · ${S.vdos.length} VDOs · ${S.members.length} members)</span></h3>
    <button data-a="newvdo" class="${btn} bg-brand-600 text-white">+ Create VDO</button><button data-a="newmember" class="${btn} bg-brand-600 text-white">+ Add Member</button>
    <label class="${btn} bg-slate-100 cursor-pointer">Import CSV/Excel<input data-a="import" type="file" accept=".csv,.xlsx" class="hidden"></label><button data-a="export" class="${btn} bg-slate-100">Export members</button><button data-a="exportatt" class="${btn} bg-slate-100">Export attendance</button><button data-a="template" class="${btn} bg-slate-100">Template</button></div>
    ${S.preview ? previewPanel() : ''}
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2"><input data-a="search" value="${esc(S.q)}" placeholder="Search name, NID, mobile…" class="${inp} col-span-2 sm:col-span-1">
      ${[['fVdo', 'All VDOs', S.vdos.map(v => v.name)], ['fType', 'All member types', MTYPES], ['fWealth', 'All Sachchalatar Dhoron', WEALTH]].map(([k, l, o]) => `<select data-a="filter" data-k="${k}" class="${inp}"><option value="">${l}</option>${opts(o, S[k])}</select>`).join('')}</div>
    <div class="max-h-96 overflow-auto"><table class="w-full text-xs whitespace-nowrap"><thead class="bg-slate-50 sticky top-0"><tr>${['Member', 'NID', 'VDO', 'Age / Group', 'Sachchalatar Dhoron', 'Mobile', 'PRA', 'Household', 'Attendance', ''].map(h => `<th class="p-1.5 text-left">${h}</th>`).join('')}</tr></thead>
    <tbody>${list.map(m => `<tr class="border-t" data-mid="${m.id}"><td class="p-1.5"><b>${esc(m.name)}</b>${m.member_type && m.member_type !== 'General' ? ` <span class="text-[9px] bg-brand-100 text-brand-700 rounded-full px-1.5 py-0.5">${esc(m.member_type)}</span>` : ''}</td><td>${esc(m.nid || '')}</td><td>${esc(m.vdo || '—')}</td><td>${youthCell(m)}</td><td>${esc(m.wealth_category || '—')}</td><td>${esc(m.phone || '')}</td><td>${esc(m.pra_number || '')}</td><td>${esc(m.household_number || '')}</td><td>${memAtt(m.id)}</td><td><button data-a="editmember" class="text-brand-600 mr-2">Edit</button><button data-a="delmember" class="text-rose-600">✕</button></td></tr>`).join('') || `<tr><td colspan="10" class="text-center text-slate-400 py-6">No members yet. Create a VDO, then add members or import a file.</td></tr>`}</tbody></table></div></section>`;
}
const previewPanel = () => { const P = S.preview, n = (a) => P.filter(r => r.action === a).length, warns = P.filter(r => r.warn && !r.problem).length;
  return `<div class="border border-amber-300 bg-amber-50 rounded-xl p-3 mb-3 text-xs"><b>Import preview</b> · <span class="text-emerald-700">${n('new')} new</span> · <span class="text-sky-700">${n('update')} to update (blank fields filled, your entries kept)</span> · <span class="text-rose-600">${n('skip')} skipped</span>${warns ? ` · <span class="text-amber-700">${warns} with warnings</span>` : ''}
  <div class="max-h-48 overflow-auto mt-2 space-y-0.5">${P.map(r => `<div class="${r.problem ? 'text-rose-600' : r.warn ? 'text-amber-800' : ''}"><b class="inline-block w-14">${r.action === 'new' ? 'NEW' : r.action === 'update' ? 'UPDATE' : 'SKIP'}</b>${esc(r.name || '(no name)')} · ${esc(r.vdo || 'no VDO')} ${r.problem ? '— ' + r.problem : r.warn ? '— ⚠ ' + esc(r.warn) : ''}</div>`).join('')}</div>
  <div class="mt-2 flex gap-2"><button data-a="commit" class="${btn} bg-emerald-600 text-white">Import ${n('new') + n('update')} members</button><button data-a="cancelprev" class="${btn} bg-white border">Cancel</button></div></div>`; };

const RPT_LABEL = { age: 'Age group', wealth: 'Sachchalatar Dhoron', type: 'Member type', vdo: 'VDO', component: 'Component' };
function reportRows() { const r = S.rpt; return monthlyReport(S.att, S.members, S.acts, r.month || planMonth(), r.groupBy, { component: r.component, vdo: r.vdo }); }
function reportSection() {
  const r = S.rpt, { rows, total } = reportRows(), cell = 'p-2 text-right', row = (x, bold) => `<tr class="${bold ? 'bg-slate-100 font-bold border-t-2' : 'border-t'}"><td class="p-2 text-left">${esc(x.key)}</td><td class="${cell}">${x.members}</td><td class="${cell}">${x.sessions}</td><td class="${cell} text-emerald-700">${x.present}</td><td class="${cell} text-rose-600">${x.absent}</td><td class="${cell}">${x.total}</td><td class="${cell}">${x.pct}%</td></tr>`;
  return `<details class="bg-white border border-slate-200 rounded-2xl shadow-sm" open><summary class="cursor-pointer list-none p-4 flex items-center gap-2"><span class="font-bold text-slate-800 flex-1">Monthly Attendance Report</span><span class="text-xs text-slate-400">by ${RPT_LABEL[r.groupBy].toLowerCase()}</span></summary>
    <div class="px-4 pb-4"><div class="flex flex-wrap gap-2 mb-3"><input type="month" data-a="rpt" data-k="month" value="${r.month || planMonth()}" class="${inp} !w-auto">
      <select data-a="rpt" data-k="groupBy" class="${inp} !w-auto">${Object.entries(RPT_LABEL).map(([k, l]) => `<option value="${k}" ${k === r.groupBy ? 'selected' : ''}>Group by: ${l}</option>`).join('')}</select>
      <select data-a="rpt" data-k="component" class="${inp} !w-auto"><option value="">All components</option>${opts(COMPONENTS, r.component)}</select>
      <select data-a="rpt" data-k="vdo" class="${inp} !w-auto"><option value="">All VDOs</option>${opts(S.vdos.map(v => v.name), r.vdo)}</select>
      <button data-a="exportrpt" class="${btn} bg-slate-100 ml-auto">Export CSV</button></div>
    <div class="overflow-x-auto"><table class="w-full text-xs"><thead class="bg-slate-50"><tr><th class="p-2 text-left">${RPT_LABEL[r.groupBy]}</th>${['Members', 'Sessions', 'Present', 'Absent', 'Total records', 'Attendance %'].map(h => `<th class="p-2 text-right">${h}</th>`).join('')}</tr></thead>
      <tbody>${rows.length ? rows.map(x => row(x)).join('') + row(total, true) : '<tr><td colspan="7" class="text-center text-slate-400 py-6">No attendance recorded for this month and filter.</td></tr>'}</tbody></table></div></div></details>`;
}
function render() {
  renderBanner();
  const root = $('#tab-content-workspace'); if (!root) return;
  root.innerHTML = `<div class="border-b border-slate-200 pb-4"><h2 class="text-xl font-bold text-slate-800">Components &amp; Activities</h2><p class="text-sm text-slate-500">Every activity lives under one of the 7 components and carries its CadenceFlow™ options.</p></div>
    ${COMPONENTS.map(c => { const list = actsOf(c), res = resolveInheritance(resolveInheritance(list, 'spot'), 'schedule');
      return `<details class="bg-slate-50 border border-slate-200 rounded-2xl" data-comp="${esc(c)}" ${list.length ? 'open' : ''}><summary class="cursor-pointer list-none p-4 flex items-center gap-2"><span class="font-bold text-brand-700">${esc(c)}</span><span class="text-xs text-slate-400 flex-1">${list.length} activit${list.length === 1 ? 'y' : 'ies'}</span><button data-a="add" class="${btn} bg-brand-600 text-white">+ Add Activity</button></summary>
      <div class="px-4 pb-4 space-y-2">${list.length ? list.map((a, i) => actCard(a, res[i])).join('') : '<div class="text-xs text-slate-400 py-2">No activities yet.</div>'}</div></details>`; }).join('')}
    ${reportSection()}
    ${vdoSection()}`;
}

// ------------------------------------------------------------------ drawer: activity / vdo / member forms
function drawer(html) {
  let d = $('#wsDrawer'); if (!d) { document.body.insertAdjacentHTML('beforeend', `<aside id="wsDrawer" class="fixed inset-y-0 right-0 z-[75] w-full sm:w-[440px] bg-white shadow-2xl overflow-y-auto p-5 hidden print:hidden"></aside>`); d = $('#wsDrawer'); }
  d.innerHTML = html; d.classList.remove('hidden');
  if (!d._q) { d._q = true; d.addEventListener('change', (e) => { if (e.target.dataset.a === 'qsel') handleQuick(e.target); }); }
  return d;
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
    <div><div class="flex items-center justify-between mb-1"><label class="${lab} !mb-0">Assigned members</label>${quickSel(S.members)}</div><div class="max-h-40 overflow-auto border rounded-lg p-2 text-xs space-y-1" id="memPick">${S.members.length ? S.members.map(m => `<label class="flex gap-2"><input type="checkbox" name="mem" value="${m.id}" ${S.links.some(l => l.activity_id === a?.id && l.member_id === m.id) ? 'checked' : ''}> ${esc(m.name)} <span class="text-slate-400">${esc(m.vdo)}</span></label>`).join('') : '<span class="text-slate-400">No members yet.</span>'}</div></div>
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
    <div><label class="${lab}">VDO (optional)</label><select name="vdo" class="${inp}"><option value="">— none —</option>${opts(S.vdos.map(x => x.name), m?.vdo)}</select></div>
    ${fld('name', '1 · Member name * (required)', 'text', 'required')}${fld('nid', '2 · Member NID number * (required)', 'text', 'required inputmode="numeric" placeholder="10, 13 or 17 digits"')}
    ${fld('dob', '3 · Date of birth', 'date')}${fld('phone', '4 · Mobile number', 'tel', 'placeholder="01XXXXXXXXX"')}
    <div><label class="${lab}">5 · Youth indicator (age 18 to under 35)</label><div id="youthOut" class="rounded-lg bg-slate-50 border px-3 py-2 text-sm"></div></div>
    ${fld('guardian_name', '6 · Husband / Father name')}${fld('guardian_nid', '7 · Husband / Father NID number', 'text', 'inputmode="numeric"')}${fld('guardian_phone', '8 · Husband / Father mobile', 'tel')}
    ${fld('pra_number', '9 · PRA number')}${fld('household_number', '10 · Household number')}
    <div><label class="${lab}">11 · Sachchalatar Dhoron</label><select name="wealth_category" class="${inp}"><option value="">Select…</option>${opts(WEALTH, m?.wealth_category)}</select></div>
    <div><label class="${lab}">12 · Member type</label><select name="member_type" class="${inp}">${opts(MTYPES, m?.member_type || 'General')}</select></div>
    <button class="${btn} bg-brand-600 text-white w-full py-2.5">${edit ? 'Save changes' : 'Add member'}</button></form>`);
  const f = $('form', d), youth = () => { const dob = f.elements.dob.value, a = calcAge(dob); $('#youthOut', d).innerHTML = a === null ? '<span class="text-slate-400">Enter date of birth</span>' : `Age ${a} · <b class="${isYouth(dob) ? 'text-emerald-600' : 'text-slate-600'}">${isYouth(dob) ? 'Youth: Yes' : 'Youth: No'}</b> · Group: <b>${ageGroup(dob)}</b>`; };
  f.elements.dob.onchange = youth; youth();
  f.onsubmit = async (e) => {
    e.preventDefault(); const row = Object.fromEntries(new FormData(f)); Object.keys(row).forEach(k => row[k] = String(row[k]).trim() || null); row.member_type ||= 'General';
    row.nid = row.nid ? cleanNid(row.nid) : null; row.guardian_nid = row.guardian_nid ? cleanNid(row.guardian_nid) : null; row.phone = row.phone ? cleanPhone(row.phone) : null; row.guardian_phone = row.guardian_phone ? cleanPhone(row.guardian_phone) : null;
    if (!row.name) return toast('Member name is required', true);
    if (!row.nid) return toast('NID number is required', true);
    if (row.dob && (row.dob > today() || calcAge(row.dob) === null)) return toast('Date of birth cannot be in the future', true);
    const warn = []; if (![10, 13, 17].includes(row.nid.length)) warn.push(`NID has ${row.nid.length} digits`); if (row.phone && !validMobile(row.phone)) warn.push('mobile looks wrong');
    const { error } = edit ? await sb.from('vdo_members').update(row).eq('id', m.id) : await sb.from('vdo_members').insert(row);
    if (error) return toast(/duplicate/i.test(error.message) ? 'A member with this NID already exists' : error.message, true);
    closeDrawer(); await loadAll(); toast((edit ? 'Member updated' : 'Member added') + (warn.length ? ' · check: ' + warn.join(', ') : ''));
  };
}

// ------------------------------------------------------------------ file parsing
async function fileToMatrix(file) {
  const ext = file.name.split('.').pop().toLowerCase(), buf = await file.arrayBuffer();
  if (ext === 'csv') return parseCsv(new TextDecoder().decode(buf).replace(/^\uFEFF/, ''));
  if (ext === 'xlsx') { await loadLib('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js', 'XLSX'); const wb = XLSX.read(buf), ws = wb.Sheets[wb.SheetNames[0]]; return XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' }); }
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
async function fileToMembers(file) {
  const ext = file.name.split('.').pop().toLowerCase(), names = S.vdos.map(v => v.name);
  if (ext !== 'xlsx') return membersFromSheets([{ name: '', matrix: await fileToMatrix(file) }], S.members, names);
  await loadLib('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js', 'XLSX');
  const wb = XLSX.read(await file.arrayBuffer());
  return membersFromSheets(wb.SheetNames.map(n => ({ name: n, matrix: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', raw: false }) })), S.members, names);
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
  if (act === 'exportrpt') { const { rows, total } = reportRows(); return download(`attendance_report_${S.rpt.month || planMonth()}.csv`, toCsv([[RPT_LABEL[S.rpt.groupBy], 'Members', 'Sessions', 'Present', 'Absent', 'Total records', 'Attendance %'], ...[...rows, total].map(x => [x.key, x.members, x.sessions, x.present, x.absent, x.total, x.pct + '%'])])); }
  if (act === 'newvdo') return vdoDrawer();
  if (act === 'newmember') return memberDrawer();
  if (act === 'editmember') return memberDrawer(S.members.find(x => x.id === t.closest('[data-mid]').dataset.mid));
  if (act === 'delmember') { await sb.from('vdo_members').delete().eq('id', t.closest('[data-mid]').dataset.mid); return loadAll(); }
  if (act === 'export') return download('vdo_members.csv', toCsv([MEMBER_HEADERS, ...S.members.map(m => [m.vdo, m.name, m.nid, m.dob, m.phone, isYouth(m.dob) ? 'Yes' : m.dob ? 'No' : '', m.dob ? ageGroup(m.dob) : '', m.guardian_name, m.guardian_nid, m.guardian_phone, m.pra_number, m.household_number, m.wealth_category, m.member_type])]));
  if (act === 'template') return download('vdo_members_template.csv', toCsv([MEMBER_HEADERS.filter(h => h !== 'Youth' && h !== 'Age Group')]));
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
    const ok = S.preview.filter(r => !r.problem), have = new Set(S.vdos.map(v => v.name.toLowerCase())), newVdos = [...new Set(ok.map(r => r.vdo).filter(Boolean))].filter(n => !have.has(n.toLowerCase()));
    if (newVdos.length) await sb.from('vdos').insert(newVdos.map(name => ({ name })));
    const nz = (v) => v === '' || v === undefined ? null : v;
    const rows = ok.map(r => { const ex = r.existingId && S.members.find(m => m.id === r.existingId), pick = (k) => (ex && ex[k] != null && ex[k] !== '') ? ex[k] : nz(r[k]);
      return { user_id: uid, vdo: pick('vdo'), name: pick('name'), nid: r.nid, dob: pick('dob'), phone: pick('phone'), guardian_name: pick('guardian_name'), guardian_nid: pick('guardian_nid'), guardian_phone: pick('guardian_phone'),
        pra_number: pick('pra_number'), household_number: pick('household_number'), wealth_category: pick('wealth_category'), member_type: (ex && ex.member_type && ex.member_type !== 'General') ? ex.member_type : (r.member_type || 'General') }; });
    let err = null; for (let i = 0; i < rows.length && !err; i += 100) err = (await sb.from('vdo_members').upsert(rows.slice(i, i + 100), { onConflict: 'user_id,nid' })).error;
    const added = ok.filter(r => r.action === 'new').length, upd = ok.filter(r => r.action === 'update').length; S.preview = null;
    if (err) toast(err.message, true); else toast(`${added} members added, ${upd} updated`); return loadAll();
  }
}
async function onChange(e) {
  const t = e.target;
  if (t.dataset.a === 'qsel') return handleQuick(t);
  if (t.dataset.a === 'rpt') { S.rpt[t.dataset.k] = t.value; return render(); }
  if (t.dataset.a === 'filter') { S[t.dataset.k] = t.value; return render(); }
  if (t.dataset.a === 'attdate') { S.attDate[t.closest('[data-aid]').dataset.aid] = t.value; return render(); }
  if (t.dataset.a === 'upload') { const f = t.files[0]; t.value = ''; if (f) uploadDoc(t.closest('[data-aid]').dataset.aid, f); return; }
  if (t.dataset.a === 'import') { const f = t.files[0]; t.value = ''; if (!f) return; try { S.preview = await fileToMembers(f); if (!S.preview.length) { S.preview = null; return toast('No member rows found. Use the template, or a BRAC VDO register sheet.', true); } render(); } catch (err) { toast(err.message, true); } return; }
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
if (typeof window !== 'undefined') { window.bracWorkspace = { membersFromSheets, parseRegisterSheet, matchVdo, ageGroup, monthlyReport, parseCsv, normalizeTable, normalizeMembers, describeRule, timelineDates, calcAge, isYouth, parseDob, attendanceStats }; if (window.bracReady) start(); else window.addEventListener('brac:ready', start, { once: true }); }
