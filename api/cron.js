import { adminClient, runAgent, systemPrompt, llmKey } from './_lib.js';

// Runs on a schedule (see vercel.json). Vercel sends: Authorization: Bearer $CRON_SECRET
export default async function handler(req, res) {
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`)
    return res.status(401).json({ error: 'unauthorized' });

  const db = adminClient();
  const now = new Date(), nowIso = now.toISOString();
  const in24h = new Date(now.getTime() + 24 * 3600_000).toISOString();
  const report = { overdue: 0, upcoming: 0, agentRuns: 0 };

  // 1) overdue tasks never alerted
  const { data: overdue } = await db.from('tasks').select('id,user_id,title').neq('status', 'done')
    .lt('due_at', nowIso).is('alerted_at', null).limit(500);
  if (overdue?.length) {
    await db.from('notifications').insert(overdue.map(t => ({ user_id: t.user_id, task_id: t.id, kind: 'due', title: 'Task overdue', body: t.title })));
    await db.from('tasks').update({ alerted_at: nowIso, reminded_at: nowIso }).in('id', overdue.map(t => t.id));
    report.overdue = overdue.length;
  }

  // 2) tasks due within 24h — heads-up
  const { data: soon } = await db.from('tasks').select('id,user_id,title,due_at').neq('status', 'done')
    .gte('due_at', nowIso).lte('due_at', in24h).is('reminded_at', null).limit(500);
  if (soon?.length) {
    await db.from('notifications').insert(soon.map(t => ({ user_id: t.user_id, task_id: t.id, kind: 'reminder', title: 'Due within 24 hours', body: t.title })));
    await db.from('tasks').update({ reminded_at: nowIso }).in('id', soon.map(t => t.id));
    report.upcoming = soon.length;
  }

  // 3) auto-prioritise: escalate priority as deadlines approach (no AI cost)
  const in72h = new Date(now.getTime() + 72 * 3600_000).toISOString();
  await db.from('tasks').update({ priority: 'high' }).neq('status', 'done').neq('priority', 'high').lt('due_at', in24h);
  await db.from('tasks').update({ priority: 'medium' }).neq('status', 'done').eq('priority', 'low').lt('due_at', in72h);

  // 4) standing instructions: the AI agent works on the user's behalf
  if (llmKey()) {
    const { data: ins } = await db.from('agent_instructions').select('id,user_id,instruction').eq('active', true).limit(300);
    const byUser = new Map();
    for (const i of ins || []) byUser.set(i.user_id, [...(byUser.get(i.user_id) || []), i]);
    for (const [uid, list] of [...byUser].slice(0, 25)) {
      try {
        const reply = await runAgent({
          db, uid, system: systemPrompt('Asia/Dhaka') + '\nThis is an automatic scheduled run, not a live chat: act, then give a short report.',
          messages: [{ role: 'user', content: `Carry out my standing instructions now:\n${list.map(i => '- ' + i.instruction).join('\n')}` }],
          maxTurns: 5
        });
        await db.from('notifications').insert({ user_id: uid, kind: 'agent', title: 'Agent report', body: (reply || 'Done.').slice(0, 1000) });
        await db.from('chat_messages').insert({ user_id: uid, role: 'assistant', content: `🤖 Scheduled run:\n${reply}` });
        await db.from('agent_instructions').update({ last_run_at: nowIso }).in('id', list.map(i => i.id));
        report.agentRuns++;
      } catch (e) { console.error('agent run failed for', uid, e.message); }
    }
  }
  res.status(200).json({ ok: true, ...report });
}
