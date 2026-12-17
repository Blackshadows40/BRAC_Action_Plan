import { userClient, runAgent, systemPrompt } from './_lib.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!process.env.ANTHROPIC_API_KEY) return res.status(500).json({ error: 'ANTHROPIC_API_KEY is not configured on the server' });

  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Not signed in' });
  const db = userClient(token);
  const { data: { user }, error: authErr } = await db.auth.getUser(token);
  if (authErr || !user) return res.status(401).json({ error: 'Session expired — please sign in again' });

  const message = String(req.body?.message || '').trim().slice(0, 2000);
  if (!message) return res.status(400).json({ error: 'Empty message' });

  // simple abuse/cost guard: 60 messages per hour per user
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await db.from('chat_messages').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('role', 'user').gte('created_at', since);
  if ((count || 0) >= 60) return res.status(429).json({ error: 'Hourly message limit reached. Try again later.' });

  const { data: rows } = await db.from('chat_messages').select('role,content').eq('user_id', user.id).order('id', { ascending: false }).limit(12);
  let history = (rows || []).reverse();
  while (history.length && history[0].role !== 'user') history.shift();
  const messages = history.map(m => ({ role: m.role, content: m.content }));
  if (messages.at(-1)?.role === 'user') messages.at(-1).content += '\n\n' + message; else messages.push({ role: 'user', content: message });

  await db.from('chat_messages').insert({ user_id: user.id, role: 'user', content: message });
  try {
    const reply = await runAgent({
      db, uid: user.id, messages, system: systemPrompt(req.body?.tz),
      model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5'
    }) || 'Done.';
    await db.from('chat_messages').insert({ user_id: user.id, role: 'assistant', content: reply });
    res.status(200).json({ reply });
  } catch (e) {
    console.error('chat error', e);
    res.status(502).json({ error: 'The assistant is unavailable right now. Please try again.' });
  }
}
