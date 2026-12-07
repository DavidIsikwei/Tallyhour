-- =========================================================
-- update2.sql  (run ONCE in Supabase > SQL Editor)
-- Adds a "project" to each site so HR can group sites,
-- and lets admins type a project when they register.
-- =========================================================
alter table public.sites add column if not exists project text;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare new_site uuid; sid uuid;
begin
  if new.raw_user_meta_data->>'signup_as' = 'admin' then
    insert into sites (name, location, project)
    values (coalesce(new.raw_user_meta_data->>'site_name','New site'),
            new.raw_user_meta_data->>'site_location',
            nullif(trim(new.raw_user_meta_data->>'project'), ''))
    returning id into new_site;
    insert into profiles (id, full_name, role, site_id, status)
    values (new.id, coalesce(new.raw_user_meta_data->>'full_name','Admin'), 'admin', new_site, 'pending');

  elsif new.raw_user_meta_data->>'signup_as' = 'timekeeper' then
    select s.id into sid from sites s
    where s.register_code = new.raw_user_meta_data->>'site_code'
      and exists (select 1 from profiles p where p.site_id = s.id and p.role = 'admin' and p.status = 'approved');
    if sid is null then raise exception 'Invalid or unapproved timekeeper link'; end if;
    insert into profiles (id, full_name, role, site_id, status)
    values (new.id, coalesce(new.raw_user_meta_data->>'full_name','Timekeeper'), 'timekeeper', sid, 'pending');
  end if;
  return new;
end $$;
