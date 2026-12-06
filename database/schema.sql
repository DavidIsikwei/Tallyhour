-- =========================================================
-- TALLYHOUR – schema.sql  (paste into Supabase > SQL Editor > Run)
-- Roles: hr (head office), admin (one per site), timekeeper
-- Workers have NO login. They register through a site link.
-- =========================================================

-- ---------- 1. TABLES ----------
create table public.sites (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  location text,
  register_code text unique not null default substr(md5(random()::text || clock_timestamp()::text), 1, 8),
  created_at timestamptz default now()
);

create table public.profiles (          -- one row per login (hr / admin / timekeeper)
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role text not null check (role in ('hr','admin','timekeeper')),
  site_id uuid references public.sites(id),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz default now()
);

create table public.workers (           -- registered through the site link
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites(id),
  full_name text not null,
  phone text,
  position text,
  face_descriptor jsonb,                -- face numbers used for matching
  photo text,                           -- small photo (moves to Storage later)
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz default now()
);

create table public.attendance (        -- every sign in / sign out
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.workers(id),
  site_id uuid not null references public.sites(id),
  timekeeper_id uuid references public.profiles(id),
  kind text not null check (kind in ('in','out')),
  photo text,
  lat double precision,
  lng double precision,
  created_at timestamptz default now()
);

-- ---------- 2. HELPER FUNCTIONS ----------
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and status = 'approved'
$$;

create or replace function public.my_site() returns uuid
language sql stable security definer set search_path = public as $$
  select site_id from profiles where id = auth.uid() and status = 'approved'
$$;

-- ---------- 3. ADMIN SIGN-UP (creates the site + a pending profile) ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare new_site uuid;
begin
  if new.raw_user_meta_data->>'signup_as' = 'admin' then
    insert into sites (name, location)
    values (coalesce(new.raw_user_meta_data->>'site_name','New site'), new.raw_user_meta_data->>'site_location')
    returning id into new_site;
    insert into profiles (id, full_name, role, site_id, status)
    values (new.id, coalesce(new.raw_user_meta_data->>'full_name','Admin'), 'admin', new_site, 'pending');
  end if;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- 4. WORKER REGISTRATION (public, no login) ----------
create or replace function public.site_by_code(code text)
returns table (name text, location text)
language sql security definer set search_path = public as $$
  select s.name, s.location from sites s where s.register_code = code
$$;

create or replace function public.register_worker(
  code text, p_name text, p_phone text, p_position text, p_descriptor jsonb, p_photo text
) returns void
language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  select id into sid from sites where register_code = code;
  if sid is null then raise exception 'Invalid registration link'; end if;
  if not exists (select 1 from profiles where site_id = sid and role = 'admin' and status = 'approved') then
    raise exception 'This site is not approved yet';
  end if;
  insert into workers (site_id, full_name, phone, position, face_descriptor, photo)
  values (sid, p_name, p_phone, p_position, p_descriptor, p_photo);
end $$;

grant execute on function public.site_by_code(text) to anon, authenticated;
grant execute on function public.register_worker(text,text,text,text,jsonb,text) to anon, authenticated;

-- ---------- 5. SECURITY RULES (who can see what) ----------
alter table public.sites      enable row level security;
alter table public.profiles   enable row level security;
alter table public.workers    enable row level security;
alter table public.attendance enable row level security;

-- sites
create policy "sites: read" on public.sites for select
  using (my_role() = 'hr' or id = my_site() or id in (select site_id from profiles where id = auth.uid()));
create policy "sites: update" on public.sites for update
  using (my_role() = 'hr' or (my_role() = 'admin' and id = my_site()));

-- profiles
create policy "profiles: read" on public.profiles for select
  using (id = auth.uid() or my_role() = 'hr' or (my_role() = 'admin' and site_id = my_site()));
create policy "profiles: hr update" on public.profiles for update
  using (my_role() = 'hr');
create policy "profiles: admin manages timekeepers" on public.profiles for update
  using (my_role() = 'admin' and site_id = my_site() and role = 'timekeeper');

-- workers (HR sees all, admin sees own site, timekeeper sees own site's approved workers)
create policy "workers: read" on public.workers for select
  using (my_role() = 'hr' or (site_id = my_site() and (my_role() = 'admin' or status = 'approved')));
create policy "workers: admin update" on public.workers for update
  using (my_role() = 'hr' or (my_role() = 'admin' and site_id = my_site()));

-- attendance
create policy "attendance: read" on public.attendance for select
  using (my_role() = 'hr' or site_id = my_site());
create policy "attendance: timekeeper adds" on public.attendance for insert
  with check (my_role() in ('timekeeper','admin') and site_id = my_site() and timekeeper_id = auth.uid());

-- ---------- 6. LIVE UPDATES (dashboards refresh by themselves) ----------
alter publication supabase_realtime add table public.attendance, public.workers, public.profiles;

-- =========================================================
-- AFTER RUNNING: make your HR account (do this ONCE, separately)
-- 1) Supabase > Authentication > Users > Add user (tick Auto Confirm)
-- 2) Copy that user's ID, then run this with your own values:
--
-- insert into public.profiles (id, full_name, role, status)
-- values ('PASTE-USER-ID-HERE', 'HR Name', 'hr', 'approved');
-- =========================================================
