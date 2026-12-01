-- ───────────────────────────────────────────────────────────────
-- 2026-12-01 업데이트 (2): 같은 시간 예약도 받아요
--   손님이 방문 시간과 나가는 시간을 직접 적고, 이미 예약된 시간과 겹쳐도 예약이 들어와요.
--   겹치는 예약은 관리자가 '예약·일정' 탭에서 보고 다른 아티스트에게 나눠요.
--   휴무일, 영업 시간 밖, 오늘 2시간 이내 시간은 여전히 막아요.
--
-- 실행 방법 (한 번만 하면 돼요)
--   1) supabase.com 에 로그인 → 이 프로젝트 열기
--   2) 왼쪽 메뉴에서 "SQL Editor" 누르기 → "New query"
--   3) 이 파일 내용을 전부 복사해서 붙여넣기
--   4) 오른쪽 아래 "Run" 누르기 → "Success. No rows returned" 가 나오면 끝
--   여러 번 실행해도 괜찮아요.
-- ───────────────────────────────────────────────────────────────

create or replace function create_booking(
  p_name text, p_phone text, p_items jsonb, p_region text, p_address text,
  p_event_note text, p_date date, p_start int, p_leave int, p_memo text
) returns json
language plpgsql security definer set search_path = public as $$
declare
  s settings;
  it jsonb;
  svc services;
  n int;
  dur int;
  sub int := 0;
  fee int;
  region_name text;
  items_out jsonb := '[]'::jsonb;
  now_seoul timestamp := now() at time zone 'Asia/Seoul';
  new_code text;
  people int := 0;
  early int := 0;
  disc int := 0;
  tot int;
  dep int;
begin
  select * into s from settings where id = 1;

  p_name := btrim(coalesce(p_name, ''));
  p_phone := btrim(coalesce(p_phone, ''));
  p_address := btrim(coalesce(p_address, ''));
  if char_length(p_name) not between 1 and 20 then raise exception 'invalid_name'; end if;
  if p_phone !~ '^01[0-9]-?[0-9]{3,4}-?[0-9]{4}$' then raise exception 'invalid_phone'; end if;
  if char_length(p_address) not between 2 and 200 then raise exception 'invalid_address'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 20 then raise exception 'invalid_items'; end if;

  for it in select * from jsonb_array_elements(p_items) loop
    n := (it->>'n')::int;
    if n is null or n not between 1 and 10 then raise exception 'invalid_items'; end if;
    select * into svc from services where id = (it->>'id')::uuid and not deleted;
    if not found then raise exception 'menu_not_found'; end if;
    sub := sub + svc.price * n;
    people := people + n;
    items_out := items_out || jsonb_build_object('id', svc.id, 'name', svc.name, 'price', svc.price, 'n', n);
  end loop;

  select (x->>'fee')::int, x->>'name' into fee, region_name
  from jsonb_array_elements(s.regions) x where x->>'id' = p_region;
  if region_name is null then raise exception 'invalid_region'; end if;

  if p_date < now_seoul::date or p_date > now_seoul::date + 180 then raise exception 'invalid_date'; end if;
  if p_date = any (s.closed_dates) then raise exception 'closed_day'; end if;
  if p_start is null or p_leave is null or p_start < s.open_min or p_leave > s.close_min or p_leave - p_start < 30 then
    raise exception 'invalid_time';
  end if;
  if p_date = now_seoul::date and p_start <= extract(hour from now_seoul) * 60 + extract(minute from now_seoul) + 120 then
    raise exception 'invalid_time';
  end if;
  dur := p_leave - p_start;

  -- 같은 시간에 다른 예약이 있어도 받아요. 관리자가 일정을 보고 아티스트에게 나눠요.

  -- 금액 계산 (lib/pricing.ts 와 같은 규칙)
  select coalesce(max((t->>'fee')::int), 0) into early
    from jsonb_array_elements(coalesce(s.early_fees, '[]'::jsonb)) t where p_start < (t->>'before')::int;
  if s.weekday_discount_pct > 0 and extract(isodow from p_date) between 1 and 5 then
    disc := disc + floor(sub * s.weekday_discount_pct / 100.0 / 1000) * 1000;
  end if;
  if s.group_min > 0 and people >= s.group_min then disc := disc + s.group_discount * people; end if;
  disc := least(disc, sub);
  tot := sub - disc + coalesce(fee, 0) + early;
  dep := case when s.deposit_pct > 0 then greatest(s.deposit, (floor(tot * s.deposit_pct / 100.0 / 1000) * 1000)::int) else s.deposit end;

  new_code := 'R' || to_char(now_seoul, 'MMDD') || '-' || upper(substr(md5(gen_random_uuid()::text), 1, 4));
  insert into bookings (code, name, phone, items, region, region_name, address, event_note, date, start_min,
                        duration_min, subtotal, travel_fee, total, deposit, memo, early_fee, discount, time_fixed)
  values (new_code, p_name, p_phone, items_out, p_region, region_name, p_address, left(coalesce(p_event_note, ''), 100),
          p_date, p_start, dur, sub, fee, tot, dep, left(coalesce(p_memo, ''), 500), early, disc, false);

  return json_build_object('code', new_code, 'items', items_out, 'subtotal', sub, 'travel_fee', fee,
                           'total', tot, 'deposit', dep, 'duration', dur, 'early_fee', early, 'discount', disc,
                           'region_name', region_name);
end;
$$;
grant execute on function create_booking(text, text, jsonb, text, text, text, date, int, int, text) to anon, authenticated;
