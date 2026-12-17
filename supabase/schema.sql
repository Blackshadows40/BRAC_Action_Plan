-- BRAC Action Plan — Supabase schema. Run once in Supabase > SQL Editor.
-- Every table is protected by Row Level Security: a user can only ever see their own rows.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  full_name text,
  created_at timestamptz not null default now()
);

-- The whole existing portal state (calendar, tracker, SMART goals…) as one JSON document per user
create table if not exists public.app_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  description text,
  status text not null default 'todo' check (status in ('todo','in_progress','done')),
  priority text not null default 'medium' check (priority in ('low','medium','high')),
  due_at timestamptz,
  reminded_at timestamptz,   -- "coming up" heads-up sent
  alerted_at timestamptz,    -- "due / overdue" alert sent
  completed_at timestamptz,
  created_by text not null default 'user' check (created_by in ('user','agent')),
  created_at timestamptz not null default now()
);
create index if not exists tasks_user_due_idx on public.tasks (user_id, status, due_at);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  body text,
  kind text not null default 'info',
  task_id uuid references public.tasks(id) on delete set null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, read, created_at desc);

create table if not exists public.chat_messages (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null,
  created_at timestamptz not null default now()
);
create index if not exists chat_user_idx on public.chat_messages (user_id, id desc);

-- Standing orders the AI agent carries out on the user's behalf on every scheduled run
create table if not exists public.agent_instructions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  instruction text not null,
  active boolean not null default true,
  last_run_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------- Row Level Security ----------
alter table public.profiles           enable row level security;
alter table public.app_state          enable row level security;
alter table public.tasks              enable row level security;
alter table public.notifications      enable row level security;
alter table public.chat_messages      enable row level security;
alter table public.agent_instructions enable row level security;

create policy "own profile"  on public.profiles for all using (id = auth.uid()) with check (id = auth.uid());
create policy "own state"    on public.app_state for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own tasks"    on public.tasks for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own notifs"   on public.notifications for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own chat"     on public.chat_messages for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own agent"    on public.agent_instructions for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- Auto-create profile on sign-up ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, username, full_name)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1)),
          new.raw_user_meta_data->>'full_name');
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Realtime (live task + notification updates) ----------
alter publication supabase_realtime add table public.tasks, public.notifications;
