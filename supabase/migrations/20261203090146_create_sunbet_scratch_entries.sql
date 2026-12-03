create schema sunbet_scratch;
revoke all on schema sunbet_scratch from public, anon, authenticated;
grant usage on schema sunbet_scratch to service_role;

create table sunbet_scratch.entries (
  id uuid primary key default gen_random_uuid(),
  entry_request_id uuid not null unique,
  first_name text not null check (char_length(first_name) between 2 and 80),
  last_name text not null check (char_length(last_name) between 2 and 80),
  mobile text not null check (mobile ~ '^\+?[0-9]{9,13}$'),
  email text,
  venue text not null,
  purchase_amount numeric(12,2) not null check (purchase_amount > 0),
  consent_version text not null,
  created_at timestamptz not null default now(),
  claim_code text not null unique default ('SUNBET-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  card_choice smallint check (card_choice between 1 and 3),
  prize_code text,
  prize_name text,
  prize_description text,
  prize_tier text check (prize_tier in ('gold', 'silver', 'bronze')),
  is_winner boolean,
  allocation_weekend date,
  selected_at timestamptz,
  revealed_at timestamptz,
  claimed_at timestamptz,
  promoter_reference text,
  check (selected_at is null or (
    card_choice is not null and prize_code is not null and prize_name is not null
    and prize_description is not null and prize_tier is not null
    and is_winner is not null and allocation_weekend is not null
  )),
  check (revealed_at is null or selected_at is not null),
  check (claimed_at is null or (revealed_at is not null and is_winner is true))
);

create index sunbet_entries_created_idx on sunbet_scratch.entries (created_at desc);
create index sunbet_entries_venue_idx on sunbet_scratch.entries (venue, created_at);
create index sunbet_entries_inventory_idx on sunbet_scratch.entries (prize_code, allocation_weekend)
  where prize_code is not null;

alter table sunbet_scratch.entries enable row level security;
revoke all on sunbet_scratch.entries from public, anon, authenticated;
grant select, insert, update on sunbet_scratch.entries to service_role;

-- Supply approved Sunbet settings in a follow-up migration.
create function sunbet_scratch.campaign()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select '{
    "campaignKey":"sunbet-scratch-win-2026",
    "name":"Sunbet Scratch & Win",
    "status":"draft",
    "startsAt":null,
    "endsAt":null,
    "inventoryFinal":false,
    "minimumPurchaseAmount":0,
    "consentVersion":null,
    "rulesUrl":null,
    "privacyUrl":null,
    "venues":[],
    "prizes":[]
  }'::jsonb;
$$;

create function sunbet_scratch.current_weekend()
returns date
language sql
stable
set search_path = ''
as $$
  select (date_trunc('week', timezone('Africa/Johannesburg', now())) + interval '5 days')::date;
$$;

create function public.sunbet_scratch_config()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'open', config->>'status' = 'active'
      and config->>'inventoryFinal' = 'true'
      and (config->>'startsAt')::timestamptz <= now()
      and (config->>'endsAt')::timestamptz > now()
      and nullif(config->>'consentVersion', '') is not null
      and nullif(config->>'rulesUrl', '') is not null
      and nullif(config->>'privacyUrl', '') is not null
      and jsonb_array_length(config->'venues') > 0
      and jsonb_array_length(config->'prizes') > 0,
    'venues', config->'venues',
    'rulesUrl', config->'rulesUrl',
    'privacyUrl', config->'privacyUrl'
  )
  from sunbet_scratch.campaign() as c(config);
$$;

create function public.sunbet_scratch_create_entry(
  p_first_name text, p_last_name text, p_mobile text, p_email text,
  p_request_id uuid, p_store text, p_purchase_amount numeric, p_consent boolean
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  config jsonb := sunbet_scratch.campaign();
  v_first_name text := trim(coalesce(p_first_name, ''));
  v_last_name text := trim(coalesce(p_last_name, ''));
  v_mobile text := regexp_replace(coalesce(p_mobile, ''), '[^0-9+]', '', 'g');
  v_email text := nullif(lower(trim(p_email)), '');
  v_venue text := trim(p_store);
  v_entry sunbet_scratch.entries%rowtype;
begin
  if p_consent is distinct from true then
    raise exception 'consent_required';
  end if;
  if char_length(v_first_name) not between 2 and 80 or char_length(v_last_name) not between 2 and 80 then
    raise exception 'invalid_name';
  end if;
  if v_mobile !~ '^\+?[0-9]{9,13}$' then
    raise exception 'invalid_mobile';
  end if;
  if v_email is not null and (length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then
    raise exception 'invalid_email';
  end if;
  if p_request_id is null then
    raise exception 'invalid_entry_request';
  end if;
  if p_purchase_amount is null or not (p_purchase_amount between 0.01 and 9999999999.99)
    or p_purchase_amount <> round(p_purchase_amount, 2) then
    raise exception 'invalid_purchase_amount';
  end if;

  select * into v_entry from sunbet_scratch.entries where entry_request_id = p_request_id;
  if not found then
    if (public.sunbet_scratch_config()->>'open')::boolean is distinct from true then
      raise exception 'campaign_not_ready';
    end if;
    if not coalesce(config->'venues' ? v_venue, false) then
      raise exception 'store_not_participating';
    end if;
    if p_purchase_amount < (config->>'minimumPurchaseAmount')::numeric then
      raise exception 'minimum_purchase_not_met';
    end if;

    insert into sunbet_scratch.entries (
      entry_request_id, first_name, last_name, mobile, email, venue, purchase_amount, consent_version
    ) values (
      p_request_id, v_first_name, v_last_name, v_mobile, v_email, v_venue, p_purchase_amount, config->>'consentVersion'
    )
    on conflict (entry_request_id) do nothing
    returning * into v_entry;

    if not found then
      select * into strict v_entry from sunbet_scratch.entries where entry_request_id = p_request_id;
    end if;
  end if;

  if (v_entry.first_name, v_entry.last_name, v_entry.mobile, v_entry.email, v_entry.venue, v_entry.purchase_amount)
    is distinct from (v_first_name, v_last_name, v_mobile, v_email, v_venue, p_purchase_amount) then
    raise exception 'entry_request_conflict';
  end if;
  return v_entry.id;
end;
$$;

-- The same draw pool and counts are used for allocation and reporting.
create function sunbet_scratch.inventory()
returns table (
  code text, tier text, name text, description text, is_winner boolean,
  total_quantity integer, weekend_quantity integer, awarded bigint, weekend_awarded bigint
)
language sql
stable
set search_path = ''
as $$
  select p.code, p.tier, p.name, p.description, p."isWinner", p."totalQuantity", p."weekendQuantity",
    count(e.id),
    count(e.id) filter (where e.allocation_weekend = sunbet_scratch.current_weekend())
  from jsonb_to_recordset(sunbet_scratch.campaign()->'prizes') as p(
    code text, tier text, name text, description text, "isWinner" boolean,
    "totalQuantity" integer, "weekendQuantity" integer
  )
  left join sunbet_scratch.entries e on e.prize_code = p.code
  group by p.code, p.tier, p.name, p.description, p."isWinner", p."totalQuantity", p."weekendQuantity";
$$;

create function public.sunbet_scratch_select_card(p_play_id uuid, p_card_choice smallint)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_selected smallint;
  v_prize record;
begin
  if p_card_choice is null or p_card_choice not between 1 and 3 then
    raise exception 'invalid_card_choice';
  end if;

  select card_choice into v_selected from sunbet_scratch.entries where id = p_play_id for update;
  if not found then
    raise exception 'play_not_found';
  end if;
  if v_selected is not null then
    if v_selected <> p_card_choice then
      raise exception 'card_already_selected';
    end if;
    return true;
  end if;

  -- Serialize draws for this campaign so concurrent selections cannot oversell the pool.
  perform pg_advisory_xact_lock(hashtextextended('sunbet-scratch-win-2026', 0));
  select * into v_prize
  from sunbet_scratch.inventory() p
  where p.total_quantity > p.awarded and p.weekend_quantity > p.weekend_awarded
  order by -ln(greatest(random(), 0.000000000001)) /
    least(p.total_quantity - p.awarded, p.weekend_quantity - p.weekend_awarded)::double precision
  limit 1;

  if not found then
    raise exception 'weekend_prize_pool_exhausted';
  end if;

  update sunbet_scratch.entries
  set card_choice = p_card_choice, selected_at = now(),
    prize_code = v_prize.code, prize_name = v_prize.name, prize_description = v_prize.description,
    prize_tier = v_prize.tier, is_winner = v_prize.is_winner,
    allocation_weekend = sunbet_scratch.current_weekend()
  where id = p_play_id;

  return true;
end;
$$;

create function public.sunbet_scratch_reveal(p_play_id uuid)
returns table (tier text, name text, description text, is_winner boolean, claim_code text)
language plpgsql
set search_path = ''
as $$
declare
  v_entry sunbet_scratch.entries%rowtype;
begin
  select * into v_entry from sunbet_scratch.entries where id = p_play_id for update;
  if not found then
    raise exception 'play_not_found';
  end if;
  if v_entry.selected_at is null then
    raise exception 'card_not_selected';
  end if;

  if v_entry.revealed_at is null then
    update sunbet_scratch.entries set revealed_at = now() where id = p_play_id;
  end if;
  return query select v_entry.prize_tier, v_entry.prize_name, v_entry.prize_description,
    v_entry.is_winner, v_entry.claim_code;
end;
$$;

create function public.sunbet_scratch_mark_claimed(p_claim_code text, p_promoter_reference text)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_entry sunbet_scratch.entries%rowtype;
begin
  select * into v_entry from sunbet_scratch.entries
  where claim_code = upper(trim(p_claim_code)) for update;
  if not found or v_entry.is_winner is distinct from true then
    raise exception 'claim_not_found';
  end if;
  if v_entry.revealed_at is null then
    raise exception 'result_not_revealed';
  end if;
  if v_entry.claimed_at is null then
    update sunbet_scratch.entries
    set claimed_at = now(), promoter_reference = nullif(trim(p_promoter_reference), '')
    where id = v_entry.id;
  end if;
  return true;
end;
$$;

revoke all on all functions in schema sunbet_scratch from public, anon, authenticated;
grant execute on all functions in schema sunbet_scratch to service_role;
revoke all on function public.sunbet_scratch_config(),
  public.sunbet_scratch_create_entry(text,text,text,text,uuid,text,numeric,boolean),
  public.sunbet_scratch_select_card(uuid,smallint), public.sunbet_scratch_reveal(uuid),
  public.sunbet_scratch_mark_claimed(text,text) from public, anon, authenticated;
grant execute on function public.sunbet_scratch_config(),
  public.sunbet_scratch_create_entry(text,text,text,text,uuid,text,numeric,boolean),
  public.sunbet_scratch_select_card(uuid,smallint), public.sunbet_scratch_reveal(uuid),
  public.sunbet_scratch_mark_claimed(text,text) to service_role;

create function public.sunbet_scratch_admin_report(
  p_entry_limit integer default 100
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
with campaign as (
  select config from sunbet_scratch.campaign() as c(config)
), campaign_entries as (
  select * from sunbet_scratch.entries
), campaign_stores as (
  select value as name, true as active
  from campaign cross join lateral jsonb_array_elements_text(config->'venues')
),
summary as (
  select
    count(*)::integer as total_entries,
    count(*) filter (
      where timezone('Africa/Johannesburg', e.created_at)::date =
        timezone('Africa/Johannesburg', now())::date
    )::integer as entries_today,
    count(distinct e.mobile)::integer as unique_customers,
    coalesce(sum(e.purchase_amount), 0)::numeric(14,2) as purchase_value,
    coalesce(avg(e.purchase_amount), 0)::numeric(14,2) as average_purchase,
    count(*) filter (where e.selected_at is not null)::integer as selected,
    count(*) filter (where e.revealed_at is not null)::integer as revealed,
    count(*) filter (where e.claimed_at is not null)::integer as claimed
  from campaign_entries e
),
prize_rows as (
  select pt.tier as sort_order,
    jsonb_build_object(
      'prizeCode', pt.code,
      'tier', pt.tier,
      'name', pt.name,
      'totalQuantity', pt.total_quantity,
      'remainingQuantity', greatest(pt.total_quantity - pt.awarded, 0),
      'awardedQuantity', pt.awarded,
      'weekendLimit', pt.weekend_quantity,
      'weekendAwarded', pt.weekend_awarded
    ) as item
  from sunbet_scratch.inventory() pt
),
store_rows as (
  select
    s.name,
    jsonb_build_object(
      'name', s.name,
      'active', s.active,
      'entries', count(e.id)::integer,
      'purchaseValue', coalesce(sum(e.purchase_amount), 0)::numeric(14,2),
      'gold', count(e.id) filter (where e.prize_tier = 'gold')::integer,
      'silver', count(e.id) filter (where e.prize_tier = 'silver')::integer,
      'bronze', count(e.id) filter (where e.prize_tier = 'bronze')::integer
    ) as item
  from campaign_stores s
  left join campaign_entries e on e.venue = s.name
  group by s.name, s.active
),
day_series as (
  select generate_series(
    timezone('Africa/Johannesburg', now())::date - 13,
    timezone('Africa/Johannesburg', now())::date,
    interval '1 day'
  )::date as day
),
daily_rows as (
  select
    d.day,
    jsonb_build_object(
      'date', d.day,
      'entries', count(e.id)::integer,
      'purchaseValue', coalesce(sum(e.purchase_amount), 0)::numeric(14,2)
    ) as item
  from day_series d
  left join campaign_entries e
    on timezone('Africa/Johannesburg', e.created_at)::date = d.day
  group by d.day
),
recent_rows as (
  select
    e.created_at,
    jsonb_build_object(
      'id', e.id,
      'firstName', e.first_name,
      'lastName', e.last_name,
      'mobile', e.mobile,
      'email', e.email,
      'store', e.venue,
      'purchaseAmount', e.purchase_amount,
      'prizeName', e.prize_name,
      'prizeTier', e.prize_tier,
      'claimCode', e.claim_code,
      'createdAt', e.created_at,
      'selectedAt', e.selected_at,
      'revealedAt', e.revealed_at,
      'claimedAt', e.claimed_at,
      'status', case
        when e.claimed_at is not null then 'claimed'
        when e.revealed_at is not null then 'revealed'
        when e.selected_at is not null then 'selected'
        else 'entered'
      end
    ) as item
  from campaign_entries e
  order by e.created_at desc
  limit least(greatest(coalesce(p_entry_limit, 100), 1), 5000)
)
select jsonb_build_object(
  'generatedAt', now(),
  'campaign', c.config - 'venues' - 'prizes' - 'consentVersion' - 'rulesUrl' - 'privacyUrl',
  'summary', jsonb_build_object(
    'totalEntries', sm.total_entries,
    'entriesToday', sm.entries_today,
    'uniqueCustomers', sm.unique_customers,
    'purchaseValue', sm.purchase_value,
    'averagePurchase', sm.average_purchase,
    'selected', sm.selected,
    'revealed', sm.revealed,
    'claimed', sm.claimed,
    'claimRate', case
      when sm.revealed = 0 then 0
      else round((sm.claimed::numeric / sm.revealed::numeric) * 100, 1)
    end
  ),
  'prizeTiers', coalesce(
    (select jsonb_agg(pr.item order by pr.sort_order) from prize_rows pr),
    '[]'::jsonb
  ),
  'stores', coalesce(
    (select jsonb_agg(sr.item order by (sr.item->>'entries')::integer desc, sr.name) from store_rows sr),
    '[]'::jsonb
  ),
  'dailyEntries', coalesce(
    (select jsonb_agg(dr.item order by dr.day) from daily_rows dr),
    '[]'::jsonb
  ),
  'recentEntries', coalesce(
    (select jsonb_agg(rr.item order by rr.created_at desc) from recent_rows rr),
    '[]'::jsonb
  )
)
from campaign c
cross join summary sm;
$$;

revoke all on function public.sunbet_scratch_admin_report(integer)
  from public, anon, authenticated;
grant execute on function public.sunbet_scratch_admin_report(integer)
  to service_role;

comment on function public.sunbet_scratch_admin_report(integer) is
  'Server-only campaign reporting payload for the authenticated Sunbet admin dashboard.';

create function public.sunbet_scratch_admin_foot_traffic()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
with campaign_stores as (
  select value as name, true as active
  from jsonb_array_elements_text(sunbet_scratch.campaign()->'venues')
),
campaign_entries as (
  select * from sunbet_scratch.entries
),
campaign_total as (
  select count(*)::integer as entries
  from campaign_entries
),
store_summary as (
  select
    s.name,
    s.active,
    count(e.id)::integer as total_entries,
    count(e.id) filter (
      where timezone('Africa/Johannesburg', e.created_at)::date =
        timezone('Africa/Johannesburg', now())::date
    )::integer as entries_today,
    count(e.id) filter (
      where timezone('Africa/Johannesburg', e.created_at)::date >=
        timezone('Africa/Johannesburg', now())::date - 6
    )::integer as entries_last_7_days,
    coalesce(sum(e.purchase_amount), 0)::numeric(14,2) as purchase_value,
    coalesce(avg(e.purchase_amount), 0)::numeric(14,2) as average_purchase
  from campaign_stores s
  left join campaign_entries e on e.venue = s.name
  group by s.name, s.active
),
day_series as (
  select generate_series(
    timezone('Africa/Johannesburg', now())::date - 13,
    timezone('Africa/Johannesburg', now())::date,
    interval '1 day'
  )::date as day
),
store_daily as (
  select
    s.name as venue,
    d.day,
    count(e.id)::integer as entries,
    coalesce(sum(e.purchase_amount), 0)::numeric(14,2) as purchase_value
  from campaign_stores s
  cross join day_series d
  left join campaign_entries e
    on e.venue = s.name
    and timezone('Africa/Johannesburg', e.created_at)::date = d.day
  group by s.name, d.day
)
select coalesce(
  jsonb_agg(
    jsonb_build_object(
      'name', summary.name,
      'active', summary.active,
      'totalEntries', summary.total_entries,
      'entriesToday', summary.entries_today,
      'entriesLast7Days', summary.entries_last_7_days,
      'purchaseValue', summary.purchase_value,
      'averagePurchase', summary.average_purchase,
      'trafficShare', case
        when total.entries = 0 then 0
        else round((summary.total_entries::numeric / total.entries::numeric) * 100, 1)
      end,
      'dailyEntries', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'date', daily.day,
            'entries', daily.entries,
            'purchaseValue', daily.purchase_value
          ) order by daily.day
        )
        from store_daily daily
        where daily.venue = summary.name
      ), '[]'::jsonb)
    )
    order by summary.total_entries desc, summary.name
  ),
  '[]'::jsonb
)
from store_summary summary
cross join campaign_total total;
$$;

revoke all on function public.sunbet_scratch_admin_foot_traffic()
  from public, anon, authenticated;
grant execute on function public.sunbet_scratch_admin_foot_traffic()
  to service_role;

comment on function public.sunbet_scratch_admin_foot_traffic() is
  'Server-only store entry traffic reporting for the authenticated Sunbet admin dashboard.';
