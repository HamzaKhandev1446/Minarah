-- Existing mosques can manage their two associates without registering again.
create function public.can_manage_mosque_team(target_mosque uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from auth.users where id = auth.uid() and email_confirmed_at is not null)
    and (public.is_platform_admin() or exists(select 1 from public.mosque_members
      where mosque_id = target_mosque and user_id = auth.uid()
        and status = 'active' and role in ('owner','admin')));
$$;

create table public.mosque_team_audit (
  id uuid primary key default gen_random_uuid(),
  mosque_id uuid not null references public.mosques(id),
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (action in ('nominate','accept','cancel','revoke')),
  subject_id uuid references auth.users(id) on delete set null,
  nominee_email text not null,
  created_at timestamptz not null default now()
);
create index mosque_team_audit_mosque on public.mosque_team_audit(mosque_id, created_at desc);
alter table public.mosque_team_audit enable row level security;
create policy team_audit_read on public.mosque_team_audit for select to authenticated
  using (public.can_manage_mosque_team(mosque_id));
create policy team_members_read on public.mosque_members for select to authenticated
  using (public.can_manage_mosque_team(mosque_id));
revoke all on public.mosque_team_audit from public, anon, authenticated;
grant select on public.mosque_team_audit to authenticated;

create function public.nominate_mosque_associate(target_mosque uuid, nominee_name text, nominee_email text)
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
    + (select count(*) from public.mosque_moderator_nominations where mosque_id = target_mosque and accepted_by is null) >= 2 then
    raise exception 'Two associate limit, including pending nominations' using errcode = '23514';
  end if;
  select s::smallint into free_slot from generate_series(1,2) s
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

create function public.remove_mosque_associate(target_mosque uuid, nomination_id uuid)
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

create function public.revoke_mosque_associate(target_mosque uuid, associate_id uuid)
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
  if (select count(*) from public.mosque_members where mosque_id = target and role = 'moderator' and status = 'active' and user_id <> auth.uid()) >= 2 then
    raise exception 'Two associate limit' using errcode = '23514';
  end if;
  insert into public.mosque_members(mosque_id,user_id,role) values(target,auth.uid(),'moderator')
    on conflict(mosque_id,user_id) do update set status = 'active'
      where public.mosque_members.role = 'moderator';
  update public.mosque_moderator_nominations set accepted_by = auth.uid(), accepted_at = now() where id = nomination_id;
  insert into public.mosque_team_audit(mosque_id,actor_id,action,subject_id,nominee_email)
    values(target,auth.uid(),'accept',auth.uid(),confirmed_email);
end;
$$;

revoke all on function public.can_manage_mosque_team(uuid), public.nominate_mosque_associate(uuid,text,text),
  public.remove_mosque_associate(uuid,uuid), public.revoke_mosque_associate(uuid,uuid) from public, anon, authenticated;
grant execute on function public.can_manage_mosque_team(uuid), public.nominate_mosque_associate(uuid,text,text),
  public.remove_mosque_associate(uuid,uuid), public.revoke_mosque_associate(uuid,uuid) to authenticated;
