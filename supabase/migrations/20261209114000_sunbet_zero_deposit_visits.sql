-- Record an explicit R0 visit without creating anything redeemable.
alter table sunbet_scratch.entries
  drop constraint entries_purchase_amount_check,
  alter column claim_code drop not null,
  add constraint entries_purchase_amount_check check (purchase_amount >= 0),
  add constraint entries_zero_deposit_no_prize_check check (
    (purchase_amount > 0 and claim_code is not null)
    or (purchase_amount = 0 and claim_code is null
      and card_choice is null and prize_code is null and prize_name is null
      and prize_description is null and prize_tier is null and is_winner is null
      and allocation_weekend is null and selected_at is null and revealed_at is null
      and claimed_at is null and promoter_reference is null)
  ) not valid;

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
  if p_purchase_amount is null or not (p_purchase_amount between 0 and 9999999999.99)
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
    if p_purchase_amount <> 0 and sunbet_scratch.deposit_tier(p_purchase_amount) is null then
      raise exception 'minimum_purchase_not_met';
    end if;

    insert into sunbet_scratch.entries (
      entry_request_id, first_name, last_name, mobile, email, venue, purchase_amount, consent_version, claim_code
    ) values (
      p_request_id, v_first_name, v_last_name, v_mobile, v_email, v_venue, p_purchase_amount, config->>'consentVersion',
      case when p_purchase_amount > 0 then
        'SUNBET-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))
      end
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

