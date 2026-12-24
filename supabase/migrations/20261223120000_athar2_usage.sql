-- «اسأل أثر»: what the new AI may spend in a day, for each person and for everyone.
-- Its own limits, apart from the old one's (companion_*), which older versions of
-- the app still use. Only counts are kept: no question,
-- no answer, and nothing about what was asked.

create table if not exists public.athar2_person_usage (
  user_id uuid primary key references auth.users (id) on delete cascade,
  utc_day date not null,
  requests integer not null default 0 check (requests >= 0),
  micro_usd bigint not null default 0 check (micro_usd >= 0),
  last_minute timestamptz[] not null default '{}'
);
create table if not exists public.athar2_day_usage (
  utc_day date primary key,
  requests integer not null default 0 check (requests >= 0),
  micro_usd bigint not null default 0 check (micro_usd >= 0),
  guest_requests integer not null default 0 check (guest_requests >= 0),
  guest_micro_usd bigint not null default 0 check (guest_micro_usd >= 0)
);
comment on table public.athar2_person_usage is 'How many answers of «اسأل أثر» a person asked for today, and their cost. No question and no answer is kept.';
comment on table public.athar2_day_usage is 'What «اسأل أثر» cost each day, for everyone together.';

alter table public.athar2_person_usage enable row level security;
alter table public.athar2_day_usage enable row level security;
revoke all on table public.athar2_person_usage, public.athar2_day_usage from public, anon, authenticated;
grant select, insert, update, delete on table public.athar2_person_usage, public.athar2_day_usage to service_role;

-- Takes room for one answer before it is asked for. A null person is a guest.
-- p_counts is false for what is only a part of asking, such as writing down a spoken question:
-- it takes from the money, and neither from the day's questions nor from the minute's.
-- Says 'ok', or which limit is in the way: 'minute', 'person', 'guests', 'everyone'.
create or replace function public.athar2_reserve(p_user_id uuid, p_micro_usd bigint, p_counts boolean default true)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_today date := (v_now at time zone 'UTC')::date;
  v_one integer := case when p_counts is not false then 1 else 0 end;
  v_day public.athar2_day_usage%rowtype;
  v_person public.athar2_person_usage%rowtype;
  v_minute timestamptz[];
  c_everyone constant bigint := 2000000;     -- $2 a day in all
  c_guests constant bigint := 1000000;       -- of which guests may use $1
  c_person constant bigint := 400000;        -- $0.40 a day for one person
  c_person_requests constant integer := 40;
  c_minute constant integer := 5;
begin
  if p_micro_usd is null or p_micro_usd < 0 or p_micro_usd > 1000000 then
    return 'everyone';
  end if;

  insert into public.athar2_day_usage (utc_day) values (v_today) on conflict (utc_day) do nothing;
  -- Always the day first, then the person, so that two requests never wait for each other.
  select * into v_day from public.athar2_day_usage where utc_day = v_today for update;
  if v_day.micro_usd + p_micro_usd > c_everyone then
    return 'everyone';
  end if;

  if p_user_id is null then
    if v_day.guest_micro_usd + p_micro_usd > c_guests then
      return 'guests';
    end if;
    update public.athar2_day_usage
    set requests = requests + v_one, micro_usd = micro_usd + p_micro_usd, guest_requests = guest_requests + v_one, guest_micro_usd = guest_micro_usd + p_micro_usd
    where utc_day = v_today;
    return 'ok';
  end if;

  insert into public.athar2_person_usage (user_id, utc_day) values (p_user_id, v_today) on conflict (user_id) do nothing;
  select * into v_person from public.athar2_person_usage where user_id = p_user_id for update;
  if v_person.utc_day <> v_today then
    v_person.requests := 0;
    v_person.micro_usd := 0;
  end if;
  select coalesce(pg_catalog.array_agg(t), '{}') into v_minute from pg_catalog.unnest(v_person.last_minute) as t where t > v_now - interval '1 minute';
  if v_one = 1 and pg_catalog.cardinality(v_minute) >= c_minute then
    return 'minute';
  end if;
  if (v_one = 1 and v_person.requests >= c_person_requests) or v_person.micro_usd + p_micro_usd > c_person then
    return 'person';
  end if;

  update public.athar2_person_usage
  set utc_day = v_today, requests = v_person.requests + v_one, micro_usd = v_person.micro_usd + p_micro_usd, last_minute = case when v_one = 1 then pg_catalog.array_append(v_minute, v_now) else v_minute end
  where user_id = p_user_id;
  update public.athar2_day_usage set requests = requests + v_one, micro_usd = micro_usd + p_micro_usd where utc_day = v_today;
  return 'ok';
end;
$$;

-- Puts the real cost of an answer in the place of what was taken for it.
create or replace function public.athar2_settle(p_user_id uuid, p_reserved bigint, p_spent bigint)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_today date := (pg_catalog.clock_timestamp() at time zone 'UTC')::date;
  v_change bigint := greatest(coalesce(p_spent, 0), 0) - greatest(coalesce(p_reserved, 0), 0);
begin
  update public.athar2_day_usage
  set micro_usd = greatest(micro_usd + v_change, 0),
      guest_micro_usd = case when p_user_id is null then greatest(guest_micro_usd + v_change, 0) else guest_micro_usd end
  where utc_day = v_today;
  if p_user_id is not null then
    update public.athar2_person_usage set micro_usd = greatest(micro_usd + v_change, 0) where user_id = p_user_id and utc_day = v_today;
  end if;
end;
$$;

revoke all on function public.athar2_reserve(uuid, bigint, boolean) from public, anon, authenticated;
revoke all on function public.athar2_settle(uuid, bigint, bigint) from public, anon, authenticated;
grant execute on function public.athar2_reserve(uuid, bigint, boolean) to service_role;
grant execute on function public.athar2_settle(uuid, bigint, bigint) to service_role;
