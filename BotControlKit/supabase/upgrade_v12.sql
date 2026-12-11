-- Upgrade to v1.2 (Scalper EA settings in pips). Paste into Supabase > SQL Editor > Run. Safe to run more than once.
-- If you are on v1.0, run upgrade_setups.sql first.
alter table settings add column if not exists base_balance    numeric not null default 0;
alter table settings add column if not exists tp_pips         numeric not null default 20;
alter table settings add column if not exists sl_pips         numeric not null default 40;
alter table settings add column if not exists confirm_pips    numeric not null default 0;
alter table settings add column if not exists tp_step_pips    numeric not null default 10;
alter table settings add column if not exists max_positions   int     not null default 0;
alter table settings add column if not exists max_spread_pips numeric not null default 4;

-- carry over old values once: old units were 0.001 price, on gold 1 pip = 0.10 = 100 units
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='settings' and column_name='sl_points')
     and not exists (select 1 from information_schema.columns where table_schema='public' and table_name='settings' and column_name='migrated_v12') then
    execute 'update settings set sl_pips = sl_points/100.0, tp_pips = tp_points/100.0,
             tp_step_pips = tp_step_points/100.0, max_spread_pips = max_spread/100.0';
    execute 'alter table settings add column migrated_v12 boolean default true';
  end if;
end $$;

create or replace function public.ea_sync(p_token text, p_state jsonb, p_positions jsonb, p_history jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare b bots%rowtype; s settings%rowtype; want_close boolean;
begin
  select * into b from bots where device_token = p_token;
  if not found then raise exception 'invalid token'; end if;

  update bot_state set
    last_seen   = now(),
    ea_running  = coalesce((p_state->>'ea_running')::boolean, false),
    symbol      = p_state->>'symbol',
    balance     = (p_state->>'balance')::numeric,
    equity      = (p_state->>'equity')::numeric,
    free_margin = (p_state->>'free_margin')::numeric,
    floating_pl = (p_state->>'floating_pl')::numeric,
    day_pl      = (p_state->>'day_pl')::numeric,
    spread      = (p_state->>'spread')::numeric,
    account_mode= p_state->>'account_mode',
    currency    = p_state->>'currency',
    login       = p_state->>'login',
    leverage    = (p_state->>'leverage')::int,
    server      = p_state->>'server',
    open_setups = coalesce((p_state->>'open_setups')::int, 0),
    rest_until  = case when coalesce((p_state->>'rest_until')::bigint, 0) > 0 then to_timestamp((p_state->>'rest_until')::bigint) else null end,
    updated_at  = now()
  where bot_id = b.id;

  delete from positions where bot_id = b.id;
  insert into positions(bot_id,ticket,symbol,type,volume,open_price,sl,tp,profit,open_time,setup)
  select b.id,(x->>'ticket')::bigint,x->>'symbol',x->>'type',(x->>'volume')::numeric,
         (x->>'open_price')::numeric,(x->>'sl')::numeric,(x->>'tp')::numeric,
         (x->>'profit')::numeric,to_timestamp((x->>'open_time')::bigint),x->>'setup'
  from jsonb_array_elements(coalesce(p_positions,'[]'::jsonb)) x;

  insert into history(bot_id,ticket,symbol,type,volume,close_price,profit,close_time)
  select b.id,(x->>'ticket')::bigint,x->>'symbol',x->>'type',(x->>'volume')::numeric,
         (x->>'close_price')::numeric,(x->>'profit')::numeric,to_timestamp((x->>'close_time')::bigint)
  from jsonb_array_elements(coalesce(p_history,'[]'::jsonb)) x
  on conflict do nothing;

  select exists(select 1 from commands where bot_id=b.id and status='pending' and cmd='close_all') into want_close;
  update commands set status='done' where bot_id=b.id and status='pending';

  select * into s from settings where bot_id = b.id;
  return jsonb_build_object(
    'running', b.running, 'close_all', want_close,
    'base_balance', s.base_balance, 'lot', s.lot,
    'tp_pips', s.tp_pips, 'sl_pips', s.sl_pips, 'confirm_pips', s.confirm_pips,
    'split', s.split, 'tp_step_pips', s.tp_step_pips, 'protective_stop', s.protective_stop,
    'max_loss_per_setup', s.max_loss_per_setup, 'rest_after_setups', s.rest_after_setups,
    'rest_minutes', s.rest_minutes, 'max_setups', s.max_setups, 'max_positions', s.max_positions,
    'max_spread_pips', s.max_spread_pips, 'daily_loss_limit', s.daily_loss_limit);
end $$;

grant execute on function public.ea_sync(text,jsonb,jsonb,jsonb) to anon, authenticated;
