-- Deposit thresholds use exact PostgreSQL decimals. Values between whole-rand
-- cutoffs remain in the lower tier until they reach the next cutoff.
create function sunbet_scratch.deposit_tier(p_amount numeric)
returns text
language sql
immutable
strict
set search_path = ''
as $$
  select case
    when p_amount >= 1000 then 'gold'
    when p_amount >= 151 then 'silver'
    when p_amount >= 50 then 'bronze'
  end;
$$;

create function sunbet_scratch.deposit_outcomes()
returns table (code text, tier text, name text, description text)
language sql
immutable
set search_path = ''
as $$
  values
    ('BRONZE', 'bronze', 'Bronze', 'Show your Bronze result to the promoter.'),
    ('SILVER', 'silver', 'Silver', 'Show your Silver result to the promoter.'),
    ('GOLD_MONEY_MACHINE', 'gold', 'Money Machine Entry', 'Show this code to the promoter to enter the Money Machine.');
$$;

revoke all on function sunbet_scratch.deposit_tier(numeric), sunbet_scratch.deposit_outcomes()
  from public, anon, authenticated;
grant execute on function sunbet_scratch.deposit_tier(numeric), sunbet_scratch.deposit_outcomes()
  to service_role;

create or replace function public.sunbet_scratch_config()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'open', coalesce(config->>'status' = 'active'
      and (config->>'startsAt')::timestamptz <= now()
      and (config->>'endsAt')::timestamptz > now()
      and nullif(config->>'consentVersion', '') is not null
      and nullif(config->>'rulesUrl', '') is not null
      and nullif(config->>'privacyUrl', '') is not null
      and jsonb_array_length(config->'venues') > 0, false),
    'venues', config->'venues',
    'rulesUrl', config->'rulesUrl',
    'privacyUrl', config->'privacyUrl'
  )
  from sunbet_scratch.campaign() as c(config);
$$;

create or replace function public.sunbet_scratch_create_entry(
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
    if sunbet_scratch.deposit_tier(p_purchase_amount) is null then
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

create or replace function public.sunbet_scratch_select_card(p_play_id uuid, p_card_choice smallint)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_entry sunbet_scratch.entries%rowtype;
  v_prize record;
begin
  if p_card_choice is null or p_card_choice not between 1 and 3 then
    raise exception 'invalid_card_choice';
  end if;

  select * into v_entry from sunbet_scratch.entries where id = p_play_id for update;
  if not found then
    raise exception 'play_not_found';
  end if;
  if v_entry.card_choice is not null then
    if v_entry.card_choice <> p_card_choice then
      raise exception 'card_already_selected';
    end if;
    return true;
  end if;

  select * into v_prize
  from sunbet_scratch.deposit_outcomes() p
  where p.tier = sunbet_scratch.deposit_tier(v_entry.purchase_amount);

  if not found then
    raise exception 'minimum_purchase_not_met';
  end if;

  update sunbet_scratch.entries
  set card_choice = p_card_choice, selected_at = now(),
    prize_code = v_prize.code, prize_name = v_prize.name, prize_description = v_prize.description,
    prize_tier = v_prize.tier, is_winner = true,
    allocation_weekend = sunbet_scratch.current_weekend()
  where id = p_play_id;

  return true;
end;
$$;

create or replace function sunbet_scratch.inventory()
returns table (
  code text, tier text, name text, description text, is_winner boolean,
  total_quantity integer, weekend_quantity integer, awarded bigint, weekend_awarded bigint
)
language sql
stable
set search_path = ''
as $$
  select p.code, p.tier, p.name, p.description, true, 0, 0,
    count(e.id),
    count(e.id) filter (where e.allocation_weekend = sunbet_scratch.current_weekend())
  from sunbet_scratch.deposit_outcomes() p
  left join sunbet_scratch.entries e on e.prize_tier = p.tier
  group by p.code, p.tier, p.name, p.description;
$$;
