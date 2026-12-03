-- User-directed policy: three associates, configurable edit/publication, imam-only entity/team control.
alter table public.mosque_members
  add column can_edit_times boolean not null default true,
  add column can_publish_times boolean not null default true,
  add constraint associate_publication_requires_edit check (not can_publish_times or can_edit_times);
alter table public.mosque_moderator_nominations
  drop constraint mosque_moderator_nominations_slot_check,
  add constraint mosque_moderator_nominations_slot_check check (slot between 1 and 3),
  add column contact text not null default '' check (length(contact) <= 250),
  add column can_edit_times boolean not null default true,
  add column can_publish_times boolean not null default true,
  add column revision integer not null default 1,
  add constraint nomination_publication_requires_edit check (not can_publish_times or can_edit_times);
alter table public.mosque_registrations drop constraint mosque_registrations_moderators_check;
alter table public.mosque_registrations add constraint mosque_registrations_moderators_check
  check (jsonb_typeof(moderators) = 'array' and jsonb_array_length(moderators) <= 3);
alter table public.mosque_team_audit drop constraint mosque_team_audit_action_check;
alter table public.mosque_team_audit add constraint mosque_team_audit_action_check check (action in ('nominate','accept','cancel','revoke','update'));
alter table public.mosque_team_audit add column previous_value jsonb, add column new_value jsonb;
alter table public.mosques
  add column display_heading text not null default '' check (length(display_heading) <= 160),
  add column sect text not null default '' check (length(sect) <= 120),
  add column sub_sect text not null default '' check (length(sub_sect) <= 120),
  add column entity_revision integer not null default 1,
  add column deleted_at timestamptz;
-- Do not infer or publish private registration classification without an imam's explicit edit.
create table public.mosque_entity_audit (
  id uuid primary key default gen_random_uuid(),
  mosque_id uuid not null references public.mosques(id),
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (action in ('update','delete')),
  previous_value jsonb not null, new_value jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.mosque_entity_audit enable row level security;
create policy entity_audit_read on public.mosque_entity_audit for select to authenticated
  using (public.can_manage_mosque_team(mosque_id));
revoke all on public.mosque_entity_audit from public,anon,authenticated;
grant select on public.mosque_entity_audit to authenticated;
create index mosque_entity_audit_mosque on public.mosque_entity_audit(mosque_id,created_at desc);

create or replace function public.can_manage_mosque(target_mosque uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.mosque_members mm join public.mosques m on m.id=mm.mosque_id
    where mm.mosque_id=target_mosque and mm.user_id=auth.uid() and mm.status='active'
      and mm.role in ('owner','admin','editor') and m.deleted_at is null and m.verification_status <> 'rejected');
$$;
create or replace function public.can_edit_timetable(target_mosque uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.can_manage_mosque(target_mosque) or exists(
    select 1 from public.mosque_members mm join public.mosques m on m.id=mm.mosque_id
    where mm.mosque_id=target_mosque and mm.user_id=auth.uid() and mm.status='active'
      and mm.role='moderator' and mm.can_edit_times and m.deleted_at is null and m.verification_status <> 'rejected');
$$;
create function public.can_publish_timetable(target_mosque uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.can_manage_mosque(target_mosque) or exists(
    select 1 from public.mosque_members mm join public.mosques m on m.id=mm.mosque_id
    where mm.mosque_id=target_mosque and mm.user_id=auth.uid() and mm.status='active'
      and mm.role='moderator' and mm.can_edit_times and mm.can_publish_times
      and m.deleted_at is null and m.verification_status <> 'rejected');
$$;
create policy associate_audit_read on public.schedule_change_log for select to authenticated
  using(public.can_edit_timetable(mosque_id));

create or replace function public.nominate_mosque_associate(target_mosque uuid, nominee_name text, nominee_email text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result uuid; free_slot smallint; normalized_email text := lower(trim(nominee_email));
begin
  -- All team mutations lock the mosque first, then nominations/memberships.
  perform 1 from public.mosques where id = target_mosque and verification_status <> 'rejected' for update;
  if not found or not public.can_manage_mosque_team(target_mosque) then
    raise exception 'Mosque owner or administrator required' using errcode = '42501';
  end if;
  if nominee_name is null or length(trim(nominee_name)) not between 2 and 120
    or normalized_email is null or length(normalized_email) > 254
    or normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Valid associate name and email required' using errcode = '22023';
  end if;
  if exists(select 1 from auth.users u where lower(u.email) = normalized_email and u.id = auth.uid())
    or exists(select 1 from public.mosque_members m join auth.users u on u.id = m.user_id
      where m.mosque_id = target_mosque and lower(u.email) = normalized_email
        and (m.status = 'active' or m.role <> 'moderator')) then
    raise exception 'This account already has mosque access' using errcode = '23514';
  end if;
  if exists(select 1 from public.mosque_moderator_nominations where mosque_id = target_mosque and email = normalized_email) then
    raise exception 'This email is already nominated' using errcode = '23505';
  end if;
  if (select count(*) from public.mosque_members where mosque_id = target_mosque and role = 'moderator' and status = 'active')
    + (select count(*) from public.mosque_moderator_nominations where mosque_id = target_mosque and accepted_by is null) >= 3 then
    raise exception 'Three associate limit, including pending nominations' using errcode = '23514';
  end if;
  select s::smallint into free_slot from generate_series(1,3) s
    where not exists(select 1 from public.mosque_moderator_nominations n where n.mosque_id = target_mosque and n.slot = s)
    order by s limit 1;
  if free_slot is null then raise exception 'Remove an old nomination first' using errcode = '23514'; end if;
  insert into public.mosque_moderator_nominations(mosque_id,slot,name,email)
    values(target_mosque,free_slot,trim(nominee_name),normalized_email) returning id into result;
  insert into public.mosque_team_audit(mosque_id,actor_id,action,nominee_email)
    values(target_mosque,auth.uid(),'nominate',normalized_email);
  return result;
end;
$$;

create or replace function public.remove_mosque_associate(target_mosque uuid, nomination_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare nomination public.mosque_moderator_nominations%rowtype;
begin
  perform 1 from public.mosques where id = target_mosque for update;
  if not found or not public.can_manage_mosque_team(target_mosque) then
    raise exception 'Mosque owner or administrator required' using errcode = '42501';
  end if;
  select * into nomination from public.mosque_moderator_nominations
    where id = nomination_id and mosque_id = target_mosque for update;
  if not found then raise exception 'Nomination changed; reload' using errcode = '40001'; end if;
  -- Never revoke a stronger role if a formerly nominated associate was promoted.
  if nomination.accepted_by is not null then
    update public.mosque_members set status = 'suspended'
      where mosque_id = target_mosque and user_id = nomination.accepted_by and role = 'moderator';
  end if;
  insert into public.mosque_team_audit(mosque_id,actor_id,action,subject_id,nominee_email)
    values(target_mosque,auth.uid(),case when nomination.accepted_by is null then 'cancel' else 'revoke' end,
      nomination.accepted_by,nomination.email);
  delete from public.mosque_moderator_nominations where id = nomination.id;
end;
$$;

create or replace function public.revoke_mosque_associate(target_mosque uuid, associate_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare subject_email text;
begin
  perform 1 from public.mosques where id = target_mosque for update;
  if not found or not public.can_manage_mosque_team(target_mosque) then
    raise exception 'Mosque owner or administrator required' using errcode = '42501';
  end if;
  update public.mosque_members set status = 'suspended'
    where mosque_id = target_mosque and user_id = associate_id and role = 'moderator' and status = 'active';
  if not found then raise exception 'Active associate not found; reload' using errcode = '40001'; end if;
  select email into subject_email from auth.users where id = associate_id;
  insert into public.mosque_team_audit(mosque_id,actor_id,action,subject_id,nominee_email)
    values(target_mosque,auth.uid(),'revoke',associate_id,coalesce(subject_email,''));
  delete from public.mosque_moderator_nominations where mosque_id = target_mosque and accepted_by = associate_id;
end;
$$;

create or replace function public.accept_moderator_nomination(nomination_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare nomination public.mosque_moderator_nominations%rowtype; confirmed_email text; target uuid;
begin
  select lower(email) into confirmed_email from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if auth.uid() is null or confirmed_email is null then raise exception 'Confirmed sign-in required' using errcode = '42501'; end if;
  select mosque_id into target from public.mosque_moderator_nominations where id = nomination_id;
  perform 1 from public.mosques where id = target and verification_status <> 'rejected' for update;
  if not found then raise exception 'Nomination unavailable' using errcode = '42501'; end if;
  select * into nomination from public.mosque_moderator_nominations where id = nomination_id for update;
  if not found or nomination.email <> confirmed_email or nomination.accepted_by is not null then
    raise exception 'Nomination unavailable' using errcode = '42501';
  end if;
  if exists(select 1 from public.mosque_members where mosque_id = target and user_id = auth.uid() and role <> 'moderator') then
    raise exception 'Existing stronger membership must be reviewed by the owner' using errcode = '42501';
  end if;
  if (select count(*) from public.mosque_members where mosque_id = target and role = 'moderator' and status = 'active' and user_id <> auth.uid()) >= 3 then
    raise exception 'Three associate limit' using errcode = '23514';
  end if;
  insert into public.mosque_members(mosque_id,user_id,role) values(target,auth.uid(),'moderator')
    on conflict(mosque_id,user_id) do update set status = 'active'
      where public.mosque_members.role = 'moderator';
  update public.mosque_members set can_edit_times = nomination.can_edit_times, can_publish_times = nomination.can_publish_times
    where mosque_id = target and user_id = auth.uid() and role = 'moderator';
  update public.mosque_moderator_nominations set accepted_by = auth.uid(), accepted_at = now() where id = nomination_id;
  insert into public.mosque_team_audit(mosque_id,actor_id,action,subject_id,nominee_email)
    values(target,auth.uid(),'accept',auth.uid(),confirmed_email);
end;
$$;


create function public.update_mosque_associate(target_mosque uuid, nomination_id uuid, expected_revision integer, payload jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare old public.mosque_moderator_nominations%rowtype; updated public.mosque_moderator_nominations%rowtype;
begin
  perform 1 from public.mosques where id=target_mosque and deleted_at is null and verification_status <> 'rejected' for update;
  if not found or not public.can_manage_mosque_team(target_mosque) then raise exception 'Imam authority required' using errcode='42501'; end if;
  select * into old from public.mosque_moderator_nominations where id=nomination_id and mosque_id=target_mosque for update;
  if not found or expected_revision is null or old.revision<>expected_revision then raise exception 'Associate changed; reload' using errcode='40001'; end if;
  if payload is null or jsonb_typeof(payload)<>'object' or payload->>'name' is null or length(trim(payload->>'name')) not between 2 and 120
    or payload->>'contact' is null or length(payload->>'contact')>250
    or jsonb_typeof(payload->'canEdit') is distinct from 'boolean'
    or jsonb_typeof(payload->'canPublish') is distinct from 'boolean' then
    raise exception 'Invalid associate details' using errcode='22023';
  end if;
  update public.mosque_moderator_nominations set name=trim(payload->>'name'),contact=trim(payload->>'contact'),
    can_edit_times=(payload->>'canEdit')::boolean,can_publish_times=(payload->>'canPublish')::boolean,revision=revision+1
    where id=nomination_id returning * into updated;
  update public.mosque_members set can_edit_times=updated.can_edit_times,can_publish_times=updated.can_publish_times
    where mosque_id=target_mosque and user_id=old.accepted_by and role='moderator';
  insert into public.mosque_team_audit(mosque_id,actor_id,action,subject_id,nominee_email,previous_value,new_value)
    values(target_mosque,auth.uid(),'update',old.accepted_by,old.email,to_jsonb(old),to_jsonb(updated));
end;
$$;

create function public.update_mosque_entity(target_mosque uuid, expected_revision integer, payload jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare old public.mosques%rowtype; updated public.mosques%rowtype;
begin
  select * into old from public.mosques where id=target_mosque and deleted_at is null and verification_status <> 'rejected' for update;
  if not found or not public.can_manage_mosque_team(target_mosque) then raise exception 'Imam authority required' using errcode='42501'; end if;
  if expected_revision is null or old.entity_revision<>expected_revision then raise exception 'Mosque changed; reload' using errcode='40001'; end if;
  if payload is null or jsonb_typeof(payload)<>'object'
    or payload->>'name' is null or length(trim(payload->>'name')) not between 2 and 160
    or payload->>'heading' is null or length(payload->>'heading')>160
    or payload->>'sect' is null or length(payload->>'sect')>120
    or payload->>'subSect' is null or length(payload->>'subSect')>120
    or payload->>'addressLine' is null or length(trim(payload->>'addressLine')) not between 2 and 250
    or payload->>'locality' is null or length(payload->>'locality')>120
    or payload->>'city' is null or length(trim(payload->>'city')) not between 2 and 120 then
    raise exception 'Invalid mosque details' using errcode='22023';
  end if;
  update public.mosques set name=trim(payload->>'name'),display_heading=trim(payload->>'heading'),
    sect=trim(payload->>'sect'),sub_sect=trim(payload->>'subSect'),address_line=trim(payload->>'addressLine'),
    locality=trim(payload->>'locality'),city=trim(payload->>'city'),entity_revision=entity_revision+1,updated_at=now()
    where id=target_mosque returning * into updated;
  insert into public.mosque_entity_audit(mosque_id,actor_id,action,previous_value,new_value)
    values(target_mosque,auth.uid(),'update',to_jsonb(old),to_jsonb(updated));
end;
$$;
create function public.delete_mosque_entity(target_mosque uuid, expected_revision integer, confirmation text)
returns void language plpgsql security definer set search_path = '' as $$
declare old public.mosques%rowtype; updated public.mosques%rowtype;
begin
  select * into old from public.mosques where id=target_mosque and deleted_at is null for update;
  if not found or not public.can_manage_mosque_team(target_mosque) then raise exception 'Imam authority required' using errcode='42501'; end if;
  if expected_revision is null or old.entity_revision<>expected_revision then raise exception 'Mosque changed; reload' using errcode='40001'; end if;
  if confirmation is null or confirmation<>old.name then raise exception 'Type the exact mosque name' using errcode='22023'; end if;
  update public.mosques set deleted_at=now(),verification_status='rejected',verified_at=null,entity_revision=entity_revision+1,updated_at=now()
    where id=target_mosque returning * into updated;
  insert into public.mosque_entity_audit(mosque_id,actor_id,action,previous_value,new_value)
    values(target_mosque,auth.uid(),'delete',to_jsonb(old),to_jsonb(updated));
  update public.mosque_members set status='suspended' where mosque_id=target_mosque;
  update public.mosque_qr_codes set status='disabled' where mosque_id=target_mosque;
  -- Keep nominations/history as evidence. Rejected mosque blocks acceptance/public reads.
end;
$$;

create or replace function public.save_schedule_draft(
  target_mosque uuid, effective_start date, effective_end date,
  entries jsonb, friday_sessions jsonb default '[]'::jsonb,
  overrides jsonb default '[]'::jsonb,
  draft_id uuid default null, expected_revision integer default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  saved_id uuid;
  current_draft public.jamaat_schedules%rowtype;
begin
  perform 1 from public.mosques where id = target_mosque for update;
  if auth.uid() is null or not public.can_edit_timetable(target_mosque) then
    raise exception 'Active mosque membership required' using errcode = '42501';
  end if;
  if effective_start is null or (effective_end is not null and effective_end < effective_start) then
    raise exception 'Invalid effective period' using errcode = '22023';
  end if;
  if entries is null or jsonb_typeof(entries) <> 'array' or friday_sessions is null or jsonb_typeof(friday_sessions) <> 'array' or overrides is null or jsonb_typeof(overrides) <> 'array' then
    raise exception 'Schedule data must be arrays' using errcode = '22023';
  end if;
  if jsonb_array_length(entries) <> 5 or jsonb_array_length(friday_sessions) > 10 or jsonb_array_length(overrides) > 500 then
    raise exception 'Provide five prayers, at most ten Friday sessions and 500 overrides' using errcode = '22023';
  end if;
  if exists(select 1 from jsonb_array_elements(entries || friday_sessions || overrides) e where e->>'localTime' is null or e->>'localTime' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') then
    raise exception 'Times must use HH:mm' using errcode = '22023';
  end if;
  if exists(select 1 from jsonb_array_elements(overrides) o where o->>'localDate' is null or o->>'localDate' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or ((o->>'localDate')::date < effective_start or (effective_end is not null and (o->>'localDate')::date > effective_end))) then
    raise exception 'Override dates must fall within the effective period' using errcode = '22023';
  end if;
  if draft_id is null then
    insert into public.jamaat_schedules(mosque_id, effective_from, effective_to, created_by)
    values(target_mosque, effective_start, effective_end, auth.uid()) returning id into saved_id;
  else
    select * into current_draft from public.jamaat_schedules where id = draft_id for update;
    if not found or current_draft.mosque_id <> target_mosque or current_draft.status <> 'draft' then
      raise exception 'Editable draft not found' using errcode = '22023';
    end if;
    if expected_revision is null or current_draft.revision <> expected_revision then
      raise exception 'Draft changed; reload before saving' using errcode = '40001';
    end if;
    saved_id := draft_id;
    update public.jamaat_schedules set effective_from = effective_start, effective_to = effective_end, revision = revision + 1, updated_at = now() where id = saved_id;
    delete from public.jamaat_schedule_entries where schedule_id = saved_id;
    delete from public.jumuah_sessions where schedule_id = saved_id;
    delete from public.schedule_overrides where schedule_id = saved_id;
  end if;
  insert into public.jamaat_schedule_entries(schedule_id, prayer, local_time)
    select saved_id, e->>'prayer', (e->>'localTime')::time from jsonb_array_elements(entries) e;
  insert into public.jumuah_sessions(schedule_id, position, local_time, label)
    select saved_id, (j->>'position')::integer, (j->>'localTime')::time, j->>'label' from jsonb_array_elements(friday_sessions) j;
  insert into public.schedule_overrides(schedule_id, local_date, prayer, local_time)
    select saved_id, (o->>'localDate')::date, o->>'prayer', (o->>'localTime')::time from jsonb_array_elements(overrides) o;
  return saved_id;
end;
$$;


create or replace function public.publish_schedule(target_schedule uuid, expected_revision integer) returns void
language plpgsql security definer set search_path = '' as $$
declare target_mosque uuid;
begin
  select mosque_id into target_mosque from public.jamaat_schedules where id = target_schedule;
  if not found then raise exception 'Schedule not found' using errcode = '22023'; end if;
  perform 1 from public.mosques where id = target_mosque for update;
  if auth.uid() is null or not public.can_publish_timetable(target_mosque) then
    raise exception 'Active mosque membership required' using errcode = '42501';
  end if;
  perform public.publish_schedule_bundle(target_schedule, expected_revision);
end;
$$;



create or replace function public.register_mosque(payload jsonb, representative jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare result uuid; nominees jsonb; owner_email text;
begin
  select lower(email) into owner_email from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if auth.uid() is null or owner_email is null then raise exception 'Confirmed sign-in required' using errcode = '42501'; end if;
  if representative is null or jsonb_typeof(representative) <> 'object' then raise exception 'Representative details required' using errcode = '22023'; end if;
  nominees := coalesce(representative->'moderators', '[]'::jsonb);
  if jsonb_typeof(nominees) <> 'array' then raise exception 'Invalid moderators' using errcode = '22023'; end if;
  if jsonb_array_length(nominees) > 3 or exists(select 1 from jsonb_array_elements(nominees) n where n->>'name' is null or length(trim(n->>'name')) not between 2 and 120 or n->>'email' is null or length(n->>'email') > 254 or n->>'email' !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or lower(n->>'email') = owner_email)
    or (select count(distinct lower(n->>'email')) from jsonb_array_elements(nominees) n) <> jsonb_array_length(nominees) then raise exception 'Provide up to three distinct moderators other than yourself' using errcode = '22023'; end if;
  result := public.submit_mosque(payload);
  insert into public.mosque_registrations(submission_id, representative_name, representative_role, representative_contact, authority, moderators, sect, sub_sect)
  values(result, trim(representative->>'representativeName'), trim(representative->>'representativeRole'), trim(representative->>'representativeContact'), trim(representative->>'authority'), nominees, coalesce(representative->>'sect', 'Not specified'), coalesce(trim(representative->>'subSect'), ''));
  return result;
end;
$$;



revoke all on function public.can_publish_timetable(uuid),public.update_mosque_associate(uuid,uuid,integer,jsonb),
  public.update_mosque_entity(uuid,integer,jsonb),public.delete_mosque_entity(uuid,integer,text) from public,anon,authenticated;
grant execute on function public.can_publish_timetable(uuid),public.update_mosque_associate(uuid,uuid,integer,jsonb),
  public.update_mosque_entity(uuid,integer,jsonb),public.delete_mosque_entity(uuid,integer,text) to authenticated;

