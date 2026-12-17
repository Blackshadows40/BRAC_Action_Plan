# BRAC Action Plan — Portal + Task Manager + AI Assistant

Multi-user field portal (Supabase) with User ID / Password login, task manager, notifications,
an AI assistant that acts on the user's behalf, and an installable mobile app (PWA). Deploys on Vercel.

## 1. Supabase (≈5 min)
1. Create a project at supabase.com.
2. **SQL Editor** → paste all of `supabase/schema.sql` → Run.
3. **Authentication → Providers → Email**: turn **OFF "Confirm email"** (users sign in with a User ID, not a real email).
4. **Project Settings → API**: copy the Project URL, `anon` key and `service_role` key.

## 2. Vercel
1. Push this folder to GitHub, then **Vercel → Add New → Project → import the repo** (no build settings needed).
2. **Settings → Environment Variables** (see `.env.example`):
   `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY` (from console.groq.com), `CRON_SECRET`.
3. Redeploy. Open the site → **Create an account**.

## 3. Mobile app
Open the site on a phone → **Android/Chrome:** menu → *Install app*. **iPhone/Safari:** Share → *Add to Home Screen*.
It then runs full-screen like a native app with its own icon. (Play Store / App Store packaging can be added with Capacitor.)

## How it works
| Feature | Where |
|---|---|
| Login / registration by User ID + password | `index.html` (Supabase Auth) |
| Per-user cloud data (all existing tabs) | table `app_state`, protected by Row Level Security |
| Task manager, alerts, chat, agent panel | `assistant.js` (sparkle button, bottom-right) |
| AI agent (Groq, Llama 3.3 70B tool-calling) | `api/chat.js`, `api/_lib.js` |
| Scheduled reminders + standing instructions | `api/cron.js` (daily, `vercel.json`) |

**Agent scope:** it can create/update/complete/delete tasks, send in-app notifications, summarise progress,
and run *standing instructions* automatically each day. It cannot email, call, or touch external BRAC systems.

**Notes**
- Vercel Hobby cron runs once a day; use Pro for hourly. While the app is open, reminders fire on time.
- Notifications with the app fully closed need Web Push (not included yet).
- Data saved in a browser before accounts existed is adopted into the first account that signs in on that browser.
- Uploaded files are stored inside the JSON state; keep them small (a few MB per user).
