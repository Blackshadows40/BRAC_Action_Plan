// SMART Rules: every planning rule is scored on Specific · Measurable · Achievable · Relevant · Time-bound,
// checked live against the generated calendar, and (window + pause) enforced by the calendar generator.
const COMPONENTS = ['AFS', 'UPG', 'Education', 'Health', 'SDP', 'WASH', 'GE&WE'];
const SKIP = new Set(['', 'Friday', 'Saturday', 'Office Work', 'Operational Meeting', 'Training & Official Work']);
const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const st = () => window.state;
const openIds = new Set();
let mounted = false;

// ------------------------------------------------------------------ helpers
function monthBounds() {
  const [y, m] = String(st().planMonth || '').split('-').map(Number);
  if (!y || !m) return { from: '', to: '' };
  return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(new Date(y, m, 0).getDate())}` };
}
const arr = (v) => Array.isArray(v) ? v : v ? [v] : [];
function weeklyActivities() {
  const ws = window.workspaceInfo?.(); if (ws) return ws.names;
  const out = new Set();
  Object.values(st().scheduleLogic || {}).forEach(l => [...arr(l.firstHalf), ...arr(l.secondHalf)].forEach(a => out.add(a)));
  return out;
}
function activityNames() {
  const ws = window.workspaceInfo?.(); if (ws) return [...ws.names].sort();
  const out = new Set([...weeklyActivities(), ...Object.keys(st().locationsLogic || {})]);
  Object.values(st().componentActivities || {}).forEach(l => (l || []).forEach(a => a.name && out.add(a.name)));
  return [...out].filter(a => !SKIP.has(a)).sort();
}
function componentOf(name) {
  const ws = window.workspaceInfo?.(); if (ws) return ws.component[name] || '';
  for (const [c, list] of Object.entries(st().componentActivities || {})) if ((list || []).some(a => a.name === name)) return c;
  return '';
}
function planned(r) {
  let n = 0;
  for (const d of st().calendarDays || []) {
    if (r.from && d.dateStr < r.from) continue;
    if (r.to && d.dateStr > r.to) continue;
    n += (d.firstHalfList || []).filter(a => a === r.activity).length + (d.secondHalfList || []).filter(a => a === r.activity).length;
  }
  return n;
}

// ------------------------------------------------------------------ SMART evaluation
const P = (msg) => ({ s: 'pass', msg }), W = (msg) => ({ s: 'warn', msg }), F = (msg) => ({ s: 'fail', msg });
function evaluate(r) {
  const n = planned(r), target = Number(r.target), mb = monthBounds();
  const locs = window.workspaceInfo ? (window.workspaceInfo()?.hasLocation(r.activity) ? 1 : (window.workspaceInfo() ? 0 : (st().locationsLogic?.[r.activity] || []).length)) : (st().locationsLogic?.[r.activity] || []).length, weekly = weeklyActivities().has(r.activity);
  const S = !r.activity ? F('Choose the activity this rule is about.')
    : !locs ? W('Add at least one place/VO/spot for this activity.')
    : !weekly ? W('Not in the weekly schedule yet. Add it to a day under Day-wise Schedule.')
    : P(`Clear what, where (${locs} place${locs > 1 ? 's' : ''}) and when (weekly slot).`);
  const M = Number.isInteger(target) && target > 0 ? P(`Target: ${target} half-day sessions.`) : F('Set a numeric target (half-day sessions in this period).');
  const A = M.s === 'fail' ? F('Set a target first.')
    : n >= target && n <= target * 1.5 ? P(`Plan has ${n} sessions for a target of ${target}.`)
    : n > target * 1.5 ? W(`Plan has ${n} sessions, well above the target of ${target}. Raise the target or free up slots.`)
    : n >= target * 0.8 ? W(`${target - n} session${target - n > 1 ? 's' : ''} short of target. Add a slot or lower the target.`)
    : F(`Only ${n} slots for a target of ${target}. Add ${target - n} sessions or lower the target.`);
  const hasC = COMPONENTS.includes(r.component), hasP = String(r.purpose || '').trim().length >= 15;
  const R = hasC && hasP ? P(`Linked to ${r.component} with a stated purpose.`)
    : hasC || hasP ? W(hasC ? 'Explain why it matters (15+ characters).' : 'Link this rule to a component.')
    : F('Link a component and state its purpose (why it matters).');
  const T = !r.from || !r.to ? F('Set a start and end date.')
    : r.from > r.to ? F('Start date is after the end date.')
    : mb.from && (r.to < mb.from || r.from > mb.to) ? W('Window does not overlap the plan month.')
    : P(`Runs ${r.from} to ${r.to}.`);
  const checks = { S, M, A, R, T };
  const score = Math.round(Object.values(checks).reduce((a, c) => a + (c.s === 'pass' ? 1 : c.s === 'warn' ? 0.5 : 0), 0) / 5 * 100);
  return { checks, score, planned: n, target };
}

// ------------------------------------------------------------------ calendar enforcement (called by generateCalendar)
window.smartRuleFilter = function (list, dateStr) {
  const rules = st()?.smartRules;
  if (!rules?.length) return list;
  const kept = list.filter(a => {
    const rs = rules.filter(x => x.activity === a);
    return !rs.length || rs.some(x => x.active !== false && (!x.from || dateStr >= x.from) && (!x.to || dateStr <= x.to));
  });
  return kept.length || !list.length ? kept : ['Office Work'];
};

// ------------------------------------------------------------------ UI
const COL = { pass: 'bg-emerald-500 text-white', warn: 'bg-amber-400 text-slate-900', fail: 'bg-rose-500 text-white' };
const LABEL = { S: 'Specific', M: 'Measurable', A: 'Achievable', R: 'Relevant', T: 'Time-bound' };

function ring(pct) {
  const c = 2 * Math.PI * 34, col = pct >= 80 ? '#10b981' : pct >= 50 ? '#f59e0b' : '#f43f5e';
  return `<svg viewBox="0 0 80 80" class="w-20 h-20 -rotate-90"><circle cx="40" cy="40" r="34" fill="none" stroke="#e2e8f0" stroke-width="8"/><circle cx="40" cy="40" r="34" fill="none" stroke="${col}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${c * pct / 100} ${c}"/></svg>
    <div class="absolute inset-0 flex items-center justify-center font-extrabold text-lg text-slate-800">${pct}%</div>`;
}

function ruleCard(r) {
  const e = evaluate(r), pct = e.target > 0 ? Math.min(100, Math.round(e.planned / e.target * 100)) : 0;
  const hints = Object.entries(e.checks).filter(([, c]) => c.s !== 'pass');
  const names = activityNames();
  const inp = 'w-full border border-slate-200 rounded-lg px-2.5 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-300';
  const lab = 'block text-[10px] font-bold text-slate-500 uppercase mb-1';
  return `<details data-rid="${r.id}" ${openIds.has(r.id) ? 'open' : ''} class="bg-white border border-slate-200 rounded-2xl shadow-sm ${r.active === false ? 'opacity-60' : ''}">
    <summary class="list-none cursor-pointer p-4 flex items-center gap-3">
      <div class="min-w-0 flex-1">
        <div class="font-semibold text-slate-800 truncate">${esc(r.activity || 'New rule')} ${r.component ? `<span class="ml-1 text-[10px] font-bold bg-brand-50 text-brand-700 rounded-full px-2 py-0.5 align-middle">${esc(r.component)}</span>` : ''}${r.active === false ? '<span class="ml-1 text-[10px] bg-slate-200 rounded-full px-2 py-0.5 align-middle">Paused</span>' : ''}</div>
        <div class="text-xs text-slate-500 mt-0.5">${e.target > 0 ? `${e.planned} of ${e.target} sessions planned` : 'No target set'}${r.from && r.to ? ` · ${esc(r.from)} → ${esc(r.to)}` : ''}</div>
        <div class="h-1.5 bg-slate-100 rounded-full mt-2 overflow-hidden"><div class="h-full ${pct >= 100 ? 'bg-emerald-500' : pct >= 80 ? 'bg-amber-400' : 'bg-rose-400'}" style="width:${pct}%"></div></div>
      </div>
      <div class="flex gap-1">${Object.entries(e.checks).map(([k, c]) => `<span title="${LABEL[k]}: ${esc(c.msg)}" class="w-6 h-6 rounded-md text-[11px] font-extrabold flex items-center justify-center ${COL[c.s]}">${k}</span>`).join('')}</div>
      <div class="w-10 text-right text-sm font-bold ${e.score >= 80 ? 'text-emerald-600' : e.score >= 50 ? 'text-amber-600' : 'text-rose-600'}">${e.score}%</div>
    </summary>
    <div class="px-4 pb-4 border-t border-slate-100 pt-3 space-y-3">
      ${hints.length ? `<div class="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 space-y-1">${hints.map(([k, c]) => `<div><strong>${LABEL[k]}:</strong> ${esc(c.msg)}</div>`).join('')}</div>` : '<div class="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-800 font-medium">✓ This rule is fully SMART.</div>'}
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div><label class="${lab}">Specific · Activity</label><select data-f="activity" class="${inp}"><option value="">Choose…</option>${names.map(n => `<option ${n === r.activity ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
        <div><label class="${lab}">Relevant · Component</label><select data-f="component" class="${inp}"><option value="">Choose…</option>${COMPONENTS.map(c => `<option ${c === r.component ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
        <div class="sm:col-span-2"><label class="${lab}">Relevant · Purpose (why does this matter?)</label><textarea data-f="purpose" rows="2" class="${inp}" placeholder="e.g. Identify dropout-risk students early and reach their families">${esc(r.purpose || '')}</textarea></div>
        <div><label class="${lab}">Measurable · Target (half-day sessions)</label><input data-f="target" type="number" min="1" step="1" value="${r.target ?? ''}" class="${inp}"></div>
        <div class="flex items-end gap-2"><div class="flex-1"><label class="${lab}">Time-bound · From</label><input data-f="from" type="date" value="${esc(r.from || '')}" class="${inp}"></div><div class="flex-1"><label class="${lab}">To</label><input data-f="to" type="date" value="${esc(r.to || '')}" class="${inp}"></div></div>
      </div>
      <div class="flex items-center justify-between text-xs">
        <label class="flex items-center gap-2 cursor-pointer"><input data-f="active" type="checkbox" ${r.active !== false ? 'checked' : ''}> Active in calendar</label>
        <button data-del="${r.id}" class="text-rose-600 hover:underline font-semibold">Delete rule</button>
      </div>
    </div></details>`;
}

function render() {
  const box = document.getElementById('smartRulesSection'); if (!box || !st()) return;
  const rules = st().smartRules || [], evals = rules.map(evaluate);
  const avg = evals.length ? Math.round(evals.reduce((a, e) => a + e.score, 0) / evals.length) : 0;
  const full = evals.filter(e => e.score === 100).length, attention = evals.filter(e => e.score < 70).length;
  const tp = evals.reduce((a, e) => a + Math.min(e.planned, e.target || 0), 0), tt = evals.reduce((a, e) => a + (e.target || 0), 0);
  const tile = (v, l, c) => `<div class="bg-white border border-slate-200 rounded-2xl p-3 text-center"><div class="text-2xl font-extrabold ${c}">${v}</div><div class="text-[11px] text-slate-500">${l}</div></div>`;
  box.innerHTML = `
    <div class="flex flex-col sm:flex-row sm:items-center gap-4 mb-4">
      <div class="relative shrink-0 w-20 h-20">${ring(avg)}</div>
      <div class="flex-1"><h3 class="text-base font-extrabold text-slate-900">SMART Rules</h3>
        <p class="text-xs text-slate-500 mt-0.5">Every rule needs to be <b>S</b>pecific, <b>M</b>easurable, <b>A</b>chievable, <b>R</b>elevant and <b>T</b>ime-bound. Scores update live from your monthly calendar. Dates and the Active switch are enforced in the plan.</p></div>
      <div class="flex gap-2 shrink-0"><button data-act="gen" class="bg-slate-900 text-white rounded-xl px-3 py-2 text-xs font-semibold">⚡ Generate from my schedule</button><button data-act="add" class="bg-brand-600 text-white rounded-xl px-3 py-2 text-xs font-semibold">+ New rule</button></div>
    </div>
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">${tile(rules.length, 'Rules', 'text-slate-800')}${tile(full, 'Fully SMART', 'text-emerald-600')}${tile(attention, 'Need attention', attention ? 'text-rose-600' : 'text-slate-400')}${tile(tt ? Math.round(tp / tt * 100) + '%' : '–', 'Target coverage', 'text-brand-600')}</div>
    <div class="space-y-2">${rules.length ? rules.map(ruleCard).join('') : `<div class="text-center text-sm text-slate-500 bg-white border border-dashed border-slate-300 rounded-2xl py-8 px-4">No rules yet. Tap <b>Generate from my schedule</b> to turn your weekly plan into measurable rules in one step.</div>`}</div>`;
}

// ------------------------------------------------------------------ actions
const save = (regen) => { window.scheduleSave?.(); if (regen) window.generateCalendar?.(); else render(); };

function generate() {
  const mb = monthBounds(), have = new Set((st().smartRules || []).map(r => r.activity));
  let added = 0;
  [...weeklyActivities()].filter(a => !SKIP.has(a) && !have.has(a)).forEach(a => {
    const r = { id: 'r' + Math.random().toString(36).slice(2, 9), activity: a, component: componentOf(a), purpose: '', target: 0, from: mb.from, to: mb.to, active: true };
    r.target = planned(r) || ''; st().smartRules.push(r); openIds.add(r.id); added++;
  });
  save(false);
  if (!added) alert('Every activity in your weekly schedule already has a rule.');
}

function onEvent(e) {
  const t = e.target;
  if (e.type === 'click') {
    const b = t.closest('[data-act],[data-del]'); if (!b) return;
    if (b.dataset.act === 'gen') return generate();
    if (b.dataset.act === 'add') {
      const mb = monthBounds(), r = { id: 'r' + Math.random().toString(36).slice(2, 9), activity: '', component: '', purpose: '', target: '', from: mb.from, to: mb.to, active: true };
      st().smartRules.push(r); openIds.add(r.id); return save(false);
    }
    if (b.dataset.del && confirm('Delete this rule?')) { st().smartRules = st().smartRules.filter(r => r.id !== b.dataset.del); return save(true); }
  }
  if (e.type === 'toggle' && t.dataset?.rid) { t.open ? openIds.add(t.dataset.rid) : openIds.delete(t.dataset.rid); return; }
  if (e.type === 'change' && t.dataset?.f) {
    const id = t.closest('[data-rid]')?.dataset.rid, r = st().smartRules.find(x => x.id === id); if (!r) return;
    const f = t.dataset.f;
    r[f] = f === 'active' ? t.checked : f === 'target' ? (t.value === '' ? '' : Number(t.value)) : t.value;
    if (f === 'activity') { if (!r.component) r.component = componentOf(r.activity); if (!r.target) r.target = planned(r) || ''; }
    save(['activity', 'from', 'to', 'active'].includes(f));
  }
}

// ------------------------------------------------------------------ mount (after sign-in)
function start() {
  if (mounted) return; mounted = true;
  const tab = document.getElementById('tab-content-setup'); if (!tab) return;
  if (!Array.isArray(st().smartRules)) st().smartRules = [];
  st().locationsLogic ||= {}; st().locationsLogic['Office Work'] ||= ['Office'];

  document.head.insertAdjacentHTML('beforeend', `<style>
    #tab-content-setup section{border-radius:1rem;border-color:#eef0f4;box-shadow:0 1px 2px rgba(15,23,42,.04),0 10px 28px -16px rgba(15,23,42,.18)}
    #tab-content-setup section>h3{font-size:.95rem;letter-spacing:-.01em}
    #smartRulesSection summary::-webkit-details-marker{display:none}
  </style>`);
  const head = tab.firstElementChild;
  const h2 = head?.querySelector('h2'), p = head?.querySelector('p');
  if (h2) h2.textContent = 'CadenceFlow™'; if (p) p.textContent = 'Smart VDO & Component Scheduling Engine. SMART rules decide what, how many, by when and why.';
  head?.insertAdjacentHTML('afterend', '<section id="smartRulesSection" class="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5"></section>');
  const box = document.getElementById('smartRulesSection');
  const rest = []; for (let n = box.nextElementSibling; n; n = n.nextElementSibling) rest.push(n);
  if (rest.length) { const dt = document.createElement('details'); dt.className = 'bg-white border border-slate-200 rounded-2xl'; dt.innerHTML = '<summary class="cursor-pointer p-4 font-semibold text-slate-600 text-sm">Legacy weekly schedule &amp; locations <span class="font-normal text-slate-400">(only used while the Workspace has no activities)</span></summary><div class="p-4 pt-0 space-y-4"></div>'; box.after(dt); rest.forEach(n => dt.lastElementChild.appendChild(n)); }
  box.addEventListener('click', onEvent); box.addEventListener('change', onEvent); box.addEventListener('toggle', onEvent, true);

  const orig = window.generateCalendar;   // re-score whenever the calendar is rebuilt
  window.generateCalendar = function (...a) { const r = orig.apply(this, a); render(); return r; };
  window.generateCalendar();               // apply rule windows to the plan now
  window.lucide?.createIcons();
}
if (window.bracReady) start(); else window.addEventListener('brac:ready', start, { once: true });
