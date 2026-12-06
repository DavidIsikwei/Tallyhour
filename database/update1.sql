-- =========================================================
-- update1.sql  (run ONCE in Supabase > SQL Editor)
-- Lets timekeepers register with their site's link.
-- The admin then approves them from the admin dashboard.
-- =========================================================
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare new_site uuid; sid uuid;
begin
  if new.raw_user_meta_data->>'signup_as' = 'admin' then
    insert into sites (name, location)
    values (coalesce(new.raw_user_meta_data->>'site_name','New site'), new.raw_user_meta_data->>'site_location')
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
