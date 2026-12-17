// AI assistant drawer: Chat · Tasks · Alerts · Agent. Starts after sign-in (event "brac:ready").
const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
const fmt = (d) => d ? new Date(d).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'No due date';
const toLocalInput = (d) => { const x = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return x.toISOString().slice(0, 16); };

let sb, uid, tab = 'chat', open = false;
const S = { tasks: [], notifs: [], msgs: [], instr: [], busy: false, filter: 'open' };
const $ = (s) => document.querySelector(s);

function start() {
  if (window.__aiStarted) return; window.__aiStarted = true;
  sb = window.sb; uid = window.currentUser.id;
  mount(); loadAll(); subscribe();
  setInterval(checkDue, 60000);
}

// ------------------------------------------------------------------ data
async function loadTasks() {
  const { data } = await sb.from('tasks').select('*').order('due_at', { ascending: true, nullsFirst: false }).order('created_at', { ascending: false });
  S.tasks = data || []; render(); checkDue();
}
async function loadNotifs() {
  const { data } = await sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(50);
  S.notifs = data || []; render();
}
async function loadMsgs() {
  const { data } = await sb.from('chat_messages').select('role,content').order('id', { ascending: false }).limit(50);
  S.msgs = (data || []).reverse(); render();
}
async function loadInstr() {
  const { data } = await sb.from('agent_instructions').select('*').order('created_at');
  S.instr = data || []; render();
}
const loadAll = () => Promise.all([loadTasks(), loadNotifs(), loadMsgs(), loadInstr()]);

function subscribe() {
  sb.channel('brac-' + uid)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks', filter: `user_id=eq.${uid}` }, loadTasks)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${uid}` }, (p) => {
      S.notifs.unshift(p.new); render(); alertUser(p.new.title, p.new.body);
    })
    .subscribe();
}

// Client-side reminders: while the app is open, alert exactly when tasks come due (cron covers closed-app, daily)
async function checkDue() {
  const now = Date.now(), lead = (window.state?.notifySettings?.leadMinutes ?? 15) * 60000;
  for (const t of S.tasks) {
    if (t.status === 'done' || !t.due_at) continue;
    const due = Date.parse(t.due_at);
    if (!t.alerted_at && due <= now) {
      t.alerted_at = new Date().toISOString();
      const { data } = await sb.from('tasks').update({ alerted_at: t.alerted_at }).eq('id', t.id).is('alerted_at', null).select('id');
      if (data?.length) await sb.from('notifications').insert({ user_id: uid, task_id: t.id, kind: 'due', title: now - due > 3600000 ? 'Task overdue' : 'Task due now', body: t.title });
    } else if (!t.reminded_at && !t.alerted_at && due - lead <= now) {
      t.reminded_at = new Date().toISOString();
      const { data } = await sb.from('tasks').update({ reminded_at: t.reminded_at }).eq('id', t.id).is('reminded_at', null).select('id');
      if (data?.length) await sb.from('notifications').insert({ user_id: uid, task_id: t.id, kind: 'reminder', title: 'Coming up soon', body: `${t.title} — ${fmt(t.due_at)}` });
    }
  }
}

function alertUser(title, body) {
  toast(title, body);
  if ('Notification' in window && Notification.permission === 'granted') {
    const opts = { body: body || '', icon: '/icons/icon-192.png', badge: '/icons/icon-192.png' };
    if (navigator.serviceWorker?.ready) navigator.serviceWorker.ready.then(r => r.showNotification(title, opts)).catch(() => new Notification(title, opts));
    else new Notification(title, opts);
  }
}
function toast(title, body) {
  const el = document.createElement('div');
  el.className = 'fixed top-4 right-4 z-[70] max-w-xs bg-slate-900 text-white rounded-xl shadow-2xl px-4 py-3 text-sm print:hidden';
  el.innerHTML = `<div class="font-semibold">${esc(title)}</div>${body ? `<div class="text-slate-300 mt-0.5">${esc(body)}</div>` : ''}`;
  document.body.appendChild(el); setTimeout(() => el.remove(), 6000);
}

// ------------------------------------------------------------------ UI
function mount() {
  document.body.insertAdjacentHTML('beforeend', `
  <button id="aiFab" aria-label="Open assistant" class="fixed right-4 bottom-24 sm:bottom-6 z-40 w-14 h-14 rounded-full bg-brand-600 hover:bg-brand-700 text-white shadow-brand-lg flex items-center justify-center print:hidden">
    <i data-lucide="sparkles" class="w-6 h-6"></i><span id="aiBadge" class="hidden absolute -top-1 -right-1 bg-amber-400 text-slate-900 text-[10px] font-bold rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center"></span>
  </button>
  <aside id="aiPanel" class="fixed inset-y-0 right-0 z-[60] w-full sm:w-[420px] bg-white shadow-2xl flex flex-col translate-x-full transition-transform duration-200 print:hidden" style="padding-top:env(safe-area-inset-top)">
    <div class="bg-gradient-to-br from-brand-600 to-brand-800 text-white px-4 py-3 flex items-center justify-between">
      <div class="font-bold flex items-center gap-2"><i data-lucide="sparkles" class="w-5 h-5"></i> Work Assistant</div>
      <button data-act="close" aria-label="Close" class="p-1 rounded hover:bg-white/20"><i data-lucide="x" class="w-5 h-5"></i></button>
    </div>
    <div id="aiTabs" class="flex border-b text-sm font-medium"></div>
    <div id="aiBody" class="flex-1 overflow-y-auto p-3 bg-slate-50"></div>
    <div id="aiFoot" class="border-t bg-white p-2" style="padding-bottom:calc(0.5rem + env(safe-area-inset-bottom))"></div>
  </aside>`);
  $('#aiFab').onclick = () => setOpen(!open);
  const panel = $('#aiPanel');
  panel.addEventListener('click', onClick);
  panel.addEventListener('change', onChange);
  panel.addEventListener('submit', onSubmit);
  render();
}
function setOpen(v) {
  open = v; $('#aiPanel').classList.toggle('translate-x-full', !v);
  if (v) { render(); if (tab === 'chat') scrollChat(); }
}
const scrollChat = () => requestAnimationFrame(() => { const b = $('#aiBody'); if (b) b.scrollTop = b.scrollHeight; });

function render() {
  if (!$('#aiPanel')) return;
  const unread = S.notifs.filter(n => !n.read).length;
  const badge = $('#aiBadge'); badge.textContent = unread; badge.classList.toggle('hidden', !unread);
  const openCount = S.tasks.filter(t => t.status !== 'done').length;
  const tabs = [['chat', 'Chat'], ['tasks', `Tasks${openCount ? ` (${openCount})` : ''}`], ['alerts', `Alerts${unread ? ` (${unread})` : ''}`], ['agent', 'Agent']];
  $('#aiTabs').innerHTML = tabs.map(([k, l]) => `<button data-tab="${k}" class="flex-1 py-2.5 ${tab === k ? 'text-brand-600 border-b-2 border-brand-600 bg-white' : 'text-slate-500'}">${l}</button>`).join('');
  const body = $('#aiBody'), foot = $('#aiFoot'), keep = body.scrollTop;
  if (tab === 'chat') { body.innerHTML = chatHtml(); foot.innerHTML = chatFoot(); foot.classList.remove('hidden'); }
  else { foot.classList.add('hidden'); body.innerHTML = { tasks: tasksHtml, alerts: alertsHtml, agent: agentHtml }[tab](); body.scrollTop = keep; }
  window.lucide?.createIcons();
  if (tab === 'chat') scrollChat();
}

function chatHtml() {
  if (!S.msgs.length) return `<div class="text-sm text-slate-500 space-y-2 p-2"><p class="font-semibold text-slate-700">Tell me what to do — I'll do it for you.</p>
    ${['Remind me tomorrow 10am to submit the Home Visit report', 'Show my overdue tasks', 'Every morning, list my overdue tasks and remind me', 'How am I doing this month?']
      .map(s => `<button data-act="suggest" data-text="${esc(s)}" class="block w-full text-left bg-white border rounded-lg px-3 py-2 hover:border-brand-400">${esc(s)}</button>`).join('')}</div>`;
  return S.msgs.map(m => `<div class="flex ${m.role === 'user' ? 'justify-end' : 'justify-start'} mb-2"><div class="max-w-[85%] rounded-2xl px-3 py-2 text-sm ${m.role === 'user' ? 'bg-brand-600 text-white' : m.error ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-white border text-slate-800'}">${rich(m.content)}</div></div>`).join('')
    + (S.busy ? `<div class="text-xs text-slate-400 px-2 animate-pulse">Assistant is working…</div>` : '');
}
const chatFoot = () => `<form data-form="chat" class="flex gap-2"><input name="msg" autocomplete="off" ${S.busy ? 'disabled' : ''} placeholder="Instruct the assistant…" class="flex-1 border rounded-full px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"><button ${S.busy ? 'disabled' : ''} class="bg-brand-600 text-white rounded-full w-10 h-10 flex items-center justify-center disabled:opacity-50"><i data-lucide="send" class="w-4 h-4"></i></button></form>`;

function tasksHtml() {
  const now = Date.now();
  const list = S.tasks.filter(t => S.filter === 'all' || (S.filter === 'done' ? t.status === 'done' : t.status !== 'done'));
  const pc = { high: 'bg-rose-100 text-rose-700', medium: 'bg-amber-100 text-amber-700', low: 'bg-slate-200 text-slate-600' };
  return `<form data-form="task" class="bg-white border rounded-xl p-3 mb-3 space-y-2">
      <input name="title" required maxlength="300" placeholder="New task…" class="w-full border rounded-lg px-3 py-2 text-sm">
      <div class="flex gap-2"><input name="due" type="datetime-local" class="flex-1 border rounded-lg px-2 py-1.5 text-sm min-w-0">
      <select name="priority" class="border rounded-lg px-2 text-sm"><option value="medium">Medium</option><option value="high">High</option><option value="low">Low</option></select></div>
      <button class="w-full bg-brand-600 text-white rounded-lg py-2 text-sm font-semibold">Add task</button></form>
    <div class="flex gap-1 mb-2 text-xs">${[['open', 'Open'], ['done', 'Done'], ['all', 'All']].map(([k, l]) => `<button data-act="filter" data-v="${k}" class="px-3 py-1 rounded-full ${S.filter === k ? 'bg-brand-600 text-white' : 'bg-white border'}">${l}</button>`).join('')}</div>
    ${list.length ? list.map(t => {
      const late = t.status !== 'done' && t.due_at && Date.parse(t.due_at) < now;
      return `<div class="bg-white border rounded-xl p-3 mb-2 ${t.status === 'done' ? 'opacity-60' : ''}">
        <div class="flex items-start gap-2"><div class="flex-1 min-w-0"><div class="font-medium text-sm ${t.status === 'done' ? 'line-through' : ''}">${esc(t.title)}</div>
        ${t.description ? `<div class="text-xs text-slate-500 mt-0.5">${esc(t.description)}</div>` : ''}
        <div class="text-xs mt-1 ${late ? 'text-rose-600 font-semibold' : 'text-slate-500'}">${late ? 'Overdue · ' : ''}${fmt(t.due_at)}${t.created_by === 'agent' ? ' · 🤖 by assistant' : ''}</div></div>
        <button data-act="del-task" data-id="${t.id}" aria-label="Delete" class="text-slate-400 hover:text-rose-600"><i data-lucide="trash-2" class="w-4 h-4"></i></button></div>
        <div class="flex items-center gap-2 mt-2"><span class="text-[10px] px-2 py-0.5 rounded-full ${pc[t.priority]}">${t.priority}</span>
        <select data-act="status" data-id="${t.id}" class="text-xs border rounded px-1 py-0.5 ml-auto">${[['todo', 'To do'], ['in_progress', 'In progress'], ['done', 'Done']].map(([v, l]) => `<option value="${v}" ${t.status === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>`;
    }).join('') : `<p class="text-center text-sm text-slate-400 py-8">Nothing here.</p>`}`;
}

function alertsHtml() {
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  return `${perm === 'default' ? `<button data-act="enable-push" class="w-full mb-3 bg-brand-50 border border-brand-200 text-brand-700 rounded-xl py-2 text-sm font-semibold">🔔 Enable device notifications</button>` : ''}
    ${perm === 'denied' ? `<p class="text-xs text-amber-700 bg-amber-50 rounded-lg p-2 mb-3">Device notifications are blocked in browser settings; alerts still appear here.</p>` : ''}
    ${S.notifs.some(n => !n.read) ? `<button data-act="read-all" class="text-xs text-brand-600 mb-2 underline">Mark all read</button>` : ''}
    ${S.notifs.length ? S.notifs.map(n => `<div data-act="read" data-id="${n.id}" class="bg-white border rounded-xl p-3 mb-2 text-sm ${n.read ? 'opacity-60' : 'border-l-4 border-l-brand-500'}"><div class="font-semibold">${esc(n.title)}</div>${n.body ? `<div class="text-slate-600 mt-0.5">${rich(n.body)}</div>` : ''}<div class="text-[11px] text-slate-400 mt-1">${fmt(n.created_at)}</div></div>`).join('') : `<p class="text-center text-sm text-slate-400 py-8">No notifications yet.</p>`}`;
}

function agentHtml() {
  return `<p class="text-xs text-slate-600 mb-3">Standing instructions are carried out by the assistant automatically on each scheduled run (daily), and the result arrives in Alerts. You can also say "every morning…" in Chat.</p>
    <form data-form="instr" class="flex gap-2 mb-3"><input name="text" required maxlength="1000" placeholder="e.g. Every morning list overdue tasks" class="flex-1 border rounded-lg px-3 py-2 text-sm min-w-0"><button class="bg-brand-600 text-white rounded-lg px-3 text-sm font-semibold">Add</button></form>
    ${S.instr.length ? S.instr.map(i => `<div class="bg-white border rounded-xl p-3 mb-2 text-sm flex gap-2 items-start"><div class="flex-1"><div class="${i.active ? '' : 'line-through opacity-50'}">${esc(i.instruction)}</div><div class="text-[11px] text-slate-400 mt-1">${i.last_run_at ? 'Last run ' + fmt(i.last_run_at) : 'Not run yet'}</div></div>
      <button data-act="toggle-instr" data-id="${i.id}" data-v="${i.active}" class="text-xs px-2 py-1 rounded border">${i.active ? 'Pause' : 'Resume'}</button>
      <button data-act="del-instr" data-id="${i.id}" aria-label="Delete" class="text-slate-400 hover:text-rose-600"><i data-lucide="trash-2" class="w-4 h-4"></i></button></div>`).join('') : `<p class="text-center text-sm text-slate-400 py-6">No standing instructions.</p>`}`;
}

// ------------------------------------------------------------------ events
async function onClick(e) {
  const t = e.target.closest('[data-tab],[data-act]'); if (!t) return;
  if (t.dataset.tab) { tab = t.dataset.tab; return render(); }
  const { act, id, v, text } = t.dataset;
  if (act === 'close') return setOpen(false);
  if (act === 'suggest') return send(text);
  if (act === 'filter') { S.filter = v; return render(); }
  if (act === 'del-task') { S.tasks = S.tasks.filter(x => x.id !== id); render(); await sb.from('tasks').delete().eq('id', id); }
  if (act === 'enable-push') { await Notification.requestPermission(); render(); }
  if (act === 'read-all') { S.notifs.forEach(n => n.read = true); render(); await sb.from('notifications').update({ read: true }).eq('read', false); }
  if (act === 'read') { const n = S.notifs.find(x => x.id === id); if (n && !n.read) { n.read = true; render(); await sb.from('notifications').update({ read: true }).eq('id', id); } }
  if (act === 'toggle-instr') { await sb.from('agent_instructions').update({ active: v !== 'true' }).eq('id', id); loadInstr(); }
  if (act === 'del-instr') { await sb.from('agent_instructions').delete().eq('id', id); loadInstr(); }
}
async function onChange(e) {
  const t = e.target; if (t.dataset.act !== 'status') return;
  const status = t.value, task = S.tasks.find(x => x.id === t.dataset.id); if (task) task.status = status;
  render();
  await sb.from('tasks').update({ status, completed_at: status === 'done' ? new Date().toISOString() : null }).eq('id', t.dataset.id);
}
async function onSubmit(e) {
  e.preventDefault(); const f = e.target, k = f.dataset.form, d = new FormData(f);
  if (k === 'chat') { const m = String(d.get('msg')).trim(); if (m) send(m); }
  if (k === 'task') {
    const due = d.get('due');
    const { error } = await sb.from('tasks').insert({ user_id: uid, title: String(d.get('title')).trim(), priority: d.get('priority'), due_at: due ? new Date(due).toISOString() : null });
    if (error) toast('Could not add task', error.message); else { f.reset(); loadTasks(); }
  }
  if (k === 'instr') { await sb.from('agent_instructions').insert({ user_id: uid, instruction: String(d.get('text')).trim() }); f.reset(); loadInstr(); }
}

async function send(text) {
  if (S.busy) return;
  S.msgs.push({ role: 'user', content: text }); S.busy = true; render();
  try {
    const { data: { session } } = await sb.auth.getSession();
    const r = await fetch('/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
      body: JSON.stringify({ message: text, tz: Intl.DateTimeFormat().resolvedOptions().timeZone })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Request failed');
    S.msgs.push({ role: 'assistant', content: j.reply });
  } catch (err) { S.msgs.push({ role: 'assistant', content: err.message, error: true }); }
  S.busy = false; render(); loadTasks(); loadInstr();
}

// Start last, so every helper above is initialised even if the user was already signed in
if (window.bracReady) start(); else window.addEventListener('brac:ready', start, { once: true });
