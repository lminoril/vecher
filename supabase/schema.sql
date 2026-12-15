-- «Вечер»: аккаунты, синхронизация личной полки и общий каталог.
-- Выполняется один раз в SQL Editor проекта или через scripts/setup-supabase.mjs.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.user_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  items jsonb not null default '[]'::jsonb,
  history jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.shared_items (
  id uuid primary key default gen_random_uuid(),
  catalog_key text not null unique,
  contributor_id uuid references auth.users(id) on delete set null,
  item jsonb not null check (jsonb_typeof(item) = 'object'),
  status text not null default 'approved'
    check (status in ('approved', 'pending', 'rejected')),
  created_at timestamptz not null default now()
);

create index if not exists shared_items_status_created_idx
  on public.shared_items (status, created_at desc);

alter table public.profiles enable row level security;
alter table public.user_state enable row level security;
alter table public.shared_items enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated using (auth.uid() = id);
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "user_state_own" on public.user_state;
create policy "user_state_own" on public.user_state
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "shared_items_read_approved" on public.shared_items;
create policy "shared_items_read_approved" on public.shared_items
  for select to anon, authenticated
  using (status = 'approved' or contributor_id = auth.uid());

drop policy if exists "shared_items_insert_own" on public.shared_items;
create policy "shared_items_insert_own" on public.shared_items
  for insert to authenticated
  with check (contributor_id = auth.uid() and status = 'approved');

drop policy if exists "shared_items_update_own" on public.shared_items;
create policy "shared_items_update_own" on public.shared_items
  for update to authenticated
  using (contributor_id = auth.uid())
  with check (contributor_id = auth.uid() and status = 'approved');

drop policy if exists "shared_items_delete_own" on public.shared_items;
create policy "shared_items_delete_own" on public.shared_items
  for delete to authenticated using (contributor_id = auth.uid());

grant usage on schema public to anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.user_state to authenticated;
grant select on public.shared_items to anon, authenticated;
grant insert, update, delete on public.shared_items to authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    new.email,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(new.email, '@', 1))
  )
  on conflict (id) do nothing;

  insert into public.user_state (user_id, items, history)
  values (new.id, '[]'::jsonb, '[]'::jsonb)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- На всякий случай создаём профили/состояния уже существующим аккаунтам проекта.
insert into public.profiles (id, email, display_name)
select id, email, split_part(coalesce(email, ''), '@', 1)
from auth.users
on conflict (id) do nothing;

insert into public.user_state (user_id)
select id from auth.users
on conflict (user_id) do nothing;
