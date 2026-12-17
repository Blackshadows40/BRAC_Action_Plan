import { createClient } from '@supabase/supabase-js';

const opts = { auth: { persistSession: false, autoRefreshToken: false } };

/** Client acting AS the user: Row Level Security applies. */
export const userClient = (token) =>
  createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    ...opts, global: { headers: { Authorization: `Bearer ${token}` } }
  });

/** Service-role client (cron only). Every query below also filters by user_id explicitly. */
export const adminClient = () =>
  createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, opts);

// ---------------------------------------------------------------- tools the agent can use
export const TOOLS = [
  { name: 'list_tasks', description: "List the user's tasks. Optional status filter.",
    input_schema: { type: 'object', properties: { status: { type: 'string', enum: ['todo', 'in_progress', 'done'] } } } },
  { name: 'create_task', description: 'Create a task. due_at must be an ISO 8601 timestamp with timezone offset.',
    input_schema: { type: 'object', required: ['title'], properties: {
      title: { type: 'string' }, description: { type: 'string' },
      priority: { type: 'string', enum: ['low', 'medium', 'high'] }, due_at: { type: 'string' } } } },
  { name: 'update_task', description: 'Update a task by id (title, description, status, priority, due_at).',
    input_schema: { type: 'object', required: ['id'], properties: {
      id: { type: 'string' }, title: { type: 'string' }, description: { type: 'string' },
      status: { type: 'string', enum: ['todo', 'in_progress', 'done'] },
      priority: { type: 'string', enum: ['low', 'medium', 'high'] }, due_at: { type: 'string' } } } },
  { name: 'delete_task', description: 'Delete a task by id.',
    input_schema: { type: 'object', required: ['id'], properties: { id: { type: 'string' } } } },
  { name: 'send_notification', description: 'Send the user an in-app notification right now.',
    input_schema: { type: 'object', required: ['title'], properties: { title: { type: 'string' }, body: { type: 'string' } } } },
  { name: 'get_progress_summary', description: "Summarise the user's work: task counts, overdue items, daily-report activity and SMART-goal achievement.",
    input_schema: { type: 'object', properties: {} } },
  { name: 'save_standing_instruction', description: 'Remember a recurring instruction that the agent will carry out automatically on each scheduled run (e.g. "every morning list overdue tasks and remind me").',
    input_schema: { type: 'object', required: ['instruction'], properties: { instruction: { type: 'string' } } } },
  { name: 'list_standing_instructions', description: 'List saved standing instructions.', input_schema: { type: 'object', properties: {} } },
  { name: 'remove_standing_instruction', description: 'Remove a standing instruction by id.',
    input_schema: { type: 'object', required: ['id'], properties: { id: { type: 'string' } } } }
];

const TASK_FIELDS = 'id,title,description,status,priority,due_at,created_by';
const validDate = (v) => v && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null;

export async function runTool(db, uid, name, a = {}) {
  const fail = (error) => ({ error: error?.message || String(error) });
  try {
    switch (name) {
      case 'list_tasks': {
        let q = db.from('tasks').select(TASK_FIELDS).eq('user_id', uid)
          .order('due_at', { ascending: true, nullsFirst: false }).limit(60);
        if (a.status) q = q.eq('status', a.status);
        const { data, error } = await q; return error ? fail(error) : { tasks: data };
      }
      case 'create_task': {
        if (a.due_at && !validDate(a.due_at)) return { error: 'due_at is not a valid ISO date' };
        const { data, error } = await db.from('tasks').insert({
          user_id: uid, title: String(a.title).slice(0, 300), description: a.description?.slice(0, 2000),
          priority: a.priority || 'medium', due_at: validDate(a.due_at), created_by: 'agent'
        }).select(TASK_FIELDS).single();
        return error ? fail(error) : { created: data };
      }
      case 'update_task': {
        const patch = {};
        for (const k of ['title', 'description', 'status', 'priority']) if (a[k] !== undefined) patch[k] = a[k];
        if (a.due_at !== undefined) { patch.due_at = validDate(a.due_at); patch.reminded_at = null; patch.alerted_at = null; }
        if (a.status) patch.completed_at = a.status === 'done' ? new Date().toISOString() : null;
        const { data, error } = await db.from('tasks').update(patch).eq('id', a.id).eq('user_id', uid).select(TASK_FIELDS).maybeSingle();
        return error ? fail(error) : data ? { updated: data } : { error: 'Task not found' };
      }
      case 'delete_task': {
        const { data, error } = await db.from('tasks').delete().eq('id', a.id).eq('user_id', uid).select('id');
        return error ? fail(error) : { deleted: data?.length || 0 };
      }
      case 'send_notification': {
        const { error } = await db.from('notifications').insert({ user_id: uid, title: String(a.title).slice(0, 200), body: a.body?.slice(0, 1000), kind: 'agent' });
        return error ? fail(error) : { sent: true };
      }
      case 'get_progress_summary': {
        const { data: tasks } = await db.from('tasks').select('status,due_at').eq('user_id', uid);
        const now = Date.now(), t = tasks || [];
        const { data: st } = await db.from('app_state').select('data').eq('user_id', uid).maybeSingle();
        const s = st?.data || {};
        const reports = Object.keys(s.dailyReports || {}).sort();
        const goals = Object.values(s.smartGoals || {});
        return {
          tasks: {
            todo: t.filter(x => x.status === 'todo').length, in_progress: t.filter(x => x.status === 'in_progress').length,
            done: t.filter(x => x.status === 'done').length,
            overdue: t.filter(x => x.status !== 'done' && x.due_at && Date.parse(x.due_at) < now).length
          },
          portal: {
            plan_month: s.planMonth, daily_reports_filed: reports.length, last_report_date: reports.at(-1) || null,
            smart_goals_tracked: goals.length,
            smart_goals_target_total: goals.reduce((n, g) => n + (Number(g.target) || 0), 0),
            smart_goals_achieved_total: goals.reduce((n, g) => n + (Number(g.achieved) || 0), 0)
          }
        };
      }
      case 'save_standing_instruction': {
        const { data, error } = await db.from('agent_instructions').insert({ user_id: uid, instruction: String(a.instruction).slice(0, 1000) }).select('id,instruction').single();
        return error ? fail(error) : { saved: data };
      }
      case 'list_standing_instructions': {
        const { data, error } = await db.from('agent_instructions').select('id,instruction,active').eq('user_id', uid);
        return error ? fail(error) : { instructions: data };
      }
      case 'remove_standing_instruction': {
        const { data, error } = await db.from('agent_instructions').delete().eq('id', a.id).eq('user_id', uid).select('id');
        return error ? fail(error) : { removed: data?.length || 0 };
      }
      default: return { error: `Unknown tool ${name}` };
    }
  } catch (e) { return fail(e); }
}

// ---------------------------------------------------------------- agent loop (Claude tool use)
export async function runAgent({ db, uid, system, messages, model, maxTurns = 6 }) {
  const msgs = [...messages];
  for (let turn = 0; turn < maxTurns; turn++) {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model, max_tokens: 1024, system, tools: TOOLS, messages: msgs })
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j?.error?.message || `Anthropic API error ${r.status}`);
    msgs.push({ role: 'assistant', content: j.content });
    if (j.stop_reason !== 'tool_use') return j.content.filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
    const results = [];
    for (const b of j.content.filter(b => b.type === 'tool_use'))
      results.push({ type: 'tool_result', tool_use_id: b.id, content: JSON.stringify(await runTool(db, uid, b.name, b.input)) });
    msgs.push({ role: 'user', content: results });
  }
  return 'I stopped after several steps — please check your task list and tell me if anything is left to do.';
}

export const systemPrompt = (tz) => `You are the work assistant inside the BRAC Action Plan portal, acting on behalf of a BRAC field staff member.
Current time: ${new Date().toISOString()} (user timezone: ${tz || 'Asia/Dhaka'}). Resolve phrases like "tomorrow 10am" in that timezone and send due_at as ISO 8601 with offset.
You can ONLY act through your tools: manage the user's tasks, send in-app notifications, summarise progress, and save standing instructions that you will execute automatically on each scheduled run. You cannot email, call, or contact anyone, or access BRAC systems — say so plainly if asked.
Do what the user instructs without unnecessary questions. Ask before deleting several tasks or doing anything ambiguous and irreversible. After acting, say briefly what you did. Reply in the user's language (English or Bangla). Keep answers short.`;
