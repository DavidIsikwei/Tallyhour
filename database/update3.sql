-- update3.sql: run once in Supabase (SQL Editor). Safe to run again.
-- Adds staff details and the project field.

alter table public.sites
  add column if not exists project text;

alter table public.profiles
  add column if not exists staff_number text,
  add column if not exists position text,
  add column if not exists department text,
  add column if not exists phone text;

alter table public.workers
  add column if not exists staff_number text,
  add column if not exists department text;

-- one staff number per worker (rejected registrations don't count)
create unique index if not exists workers_staff_uq
  on public.workers (lower(staff_number))
  where status <> 'rejected' and staff_number is not null;

-- admin / timekeeper sign-up
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare new_site uuid; sid uuid; m jsonb := new.raw_user_meta_data;
begin
  if (m->>'signup_as') in ('admin','timekeeper') and exists (
      select 1 from profiles where lower(staff_number) = lower(m->>'staff_number')) then
    raise exception 'This staff number is already registered';
  end if;

  if m->>'signup_as' = 'admin' then
    insert into sites (name, location, project)
    values (coalesce(m->>'site_name','Work site'), m->>'site_location', nullif(trim(m->>'project'), ''))
    returning id into new_site;
    insert into profiles (id, full_name, role, site_id, status, staff_number, position, department, phone)
    values (new.id, coalesce(m->>'full_name','Admin'), 'admin', new_site, 'pending',
            m->>'staff_number', m->>'position', m->>'department', m->>'phone');

  elsif m->>'signup_as' = 'timekeeper' then
    select s.id into sid from sites s
    where s.register_code = m->>'site_code'
      and exists (select 1 from profiles p where p.site_id = s.id and p.role = 'admin' and p.status = 'approved');
    if sid is null then raise exception 'Invalid or unapproved timekeeper link'; end if;
    insert into profiles (id, full_name, role, site_id, status, staff_number, position, department, phone)
    values (new.id, coalesce(m->>'full_name','Timekeeper'), 'timekeeper', sid, 'pending',
            m->>'staff_number', m->>'position', m->>'department', m->>'phone');
  end if;
  return new;
end $$;

-- worker registration (public link)
drop function if exists public.register_worker(text,text,text,text,jsonb,text);
create or replace function public.register_worker(
  code text, p_name text, p_staff text, p_phone text, p_position text,
  p_department text, p_descriptor jsonb, p_photo text
) returns void
language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  select id into sid from sites where register_code = code;
  if sid is null then raise exception 'Invalid registration link'; end if;
  if not exists (select 1 from profiles where site_id = sid and role = 'admin' and status = 'approved') then
    raise exception 'This project is not approved yet';
  end if;
  if coalesce(trim(p_staff),'') = '' then raise exception 'Staff number is required'; end if;
  if exists (select 1 from workers where lower(staff_number) = lower(trim(p_staff)) and status <> 'rejected') then
    raise exception 'This staff number is already registered';
  end if;
  insert into workers (site_id, full_name, staff_number, phone, position, department, face_descriptor, photo)
  values (sid, p_name, trim(p_staff), p_phone, p_position, p_department, p_descriptor, p_photo);
end $$;

grant execute on function public.register_worker(text,text,text,text,text,text,jsonb,text) to anon, authenticated;
