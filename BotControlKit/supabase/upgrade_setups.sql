-- Upgrade for installs that already ran an older schema.sql. Paste into SQL Editor and Run. Safe to run once.
alter table settings add column if not exists tp_step_points int not null default 100;
alter table settings add column if not exists split int not null default 3 check (split between 1 and 10);
alter table settings add column if not exists protective_stop boolean not null default true;
alter table settings add column if not exists max_loss_per_setup numeric not null default 0;
alter table settings add column if not exists max_setups int not null default 1;
alter table settings add column if not exists rest_after_setups int not null default 0;
alter table settings add column if not exists rest_minutes int not null default 30;
alter table bot_state add column if not exists open_setups int not null default 0;
alter table bot_state add column if not exists rest_until timestamptz;
alter table positions add column if not exists setup text;
alter table bot_state add column if not exists account_mode text;
alter table bot_state add column if not exists currency text;
alter table bot_state add column if not exists login text;
alter table bot_state add column if not exists leverage int;
alter table bot_state add column if not exists server text;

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
    'lot', s.lot, 'sl_points', s.sl_points, 'tp_points', s.tp_points,
    'tp_step_points', s.tp_step_points, 'split', s.split, 'protective_stop', s.protective_stop,
    'max_loss_per_setup', s.max_loss_per_setup, 'max_setups', s.max_setups,
    'rest_after_setups', s.rest_after_setups, 'rest_minutes', s.rest_minutes,
    'max_spread', s.max_spread, 'daily_loss_limit', s.daily_loss_limit);
end $$;

grant execute on function public.ea_sync(text,jsonb,jsonb,jsonb) to anon, authenticated;
