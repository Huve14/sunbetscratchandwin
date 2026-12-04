create or replace function public.sunbet_scratch_config()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'open', coalesce(
      (config->>'startsAt')::timestamptz <= now()
      and (config->>'endsAt')::timestamptz > now()
      and nullif(config->>'consentVersion', '') is not null
      and (
        (config->>'status' = 'test' and config->'venues' = '["Sunbet Kiosk Test"]'::jsonb)
        or (
          config->>'status' = 'active'
          and nullif(config->>'privacyUrl', '') is not null
          and jsonb_array_length(config->'venues') > 0
        )
      ), false
    ),
    'activationId', (config->>'campaignKey') || ':' || (config->>'startsAt'),
    'endsAt', config->'endsAt',
    'testMode', coalesce(config->>'status' = 'test', false),
    'venues', config->'venues',
    'rulesUrl', config->'rulesUrl',
    'privacyUrl', config->'privacyUrl'
  )
  from sunbet_scratch.campaign() as c(config);
$$;
