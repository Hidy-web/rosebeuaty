-- ───────────────────────────────────────────────────────────────
-- 2026-12-01 업데이트: 손님은 15분 단위로 대략적인 시간을 적고, 관리자가 10분 단위로 시간을 막아요
--
-- 실행 방법 (한 번만 하면 돼요)
--   1) supabase.com 에 로그인 → 이 프로젝트 열기
--   2) 왼쪽 메뉴에서 "SQL Editor" 누르기 → "New query"
--   3) 이 파일 내용을 전부 복사해서 붙여넣기
--   4) 오른쪽 아래 "Run" 누르기 → "Success. No rows returned" 가 나오면 끝
--   여러 번 실행해도 괜찮아요.
-- ───────────────────────────────────────────────────────────────

-- 1) 손님이 적은 시간이 "대략"인지 표시하는 칸
--    false = 손님이 적은 대략적인 시간이라 전화로 맞춰야 함, true = 관리자가 시간을 확정함
alter table bookings add column if not exists time_fixed boolean not null default true;

-- 2) 손님 예약 함수 (새 버전)
--    p_start = 방문 희망 시간(아티스트가 집에 도착했으면 하는 시간)
--    p_leave = 손님이 집에서 나가야 하는 시간
--    두 시간 사이가 이미 예약됐거나 관리자가 막아 둔 시간과 겹치면 예약할 수 없어요.
--    이동 시간은 관리자가 '예약·일정' 탭에서 직접 막아요. (자동으로 더하지 않아요)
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
  if p_start is null or p_leave is null or p_start % 5 <> 0 or p_leave % 5 <> 0
     or p_start < s.open_min or p_leave > s.close_min or p_leave - p_start < 30 then
    raise exception 'invalid_time';
  end if;
  if p_date = now_seoul::date and p_start <= extract(hour from now_seoul) * 60 + extract(minute from now_seoul) + 120 then
    raise exception 'invalid_time';
  end if;
  dur := p_leave - p_start;

  -- 같은 날짜 예약이 동시에 들어와도 겹치지 않도록 잠금
  perform pg_advisory_xact_lock(hashtext('booking-' || p_date::text));
  if exists (
    select 1 from bookings b
    where b.date = p_date and b.status in ('pending','confirmed')
      and p_start < b.start_min + b.duration_min
      and p_leave > b.start_min
  ) then
    raise exception 'slot_taken';
  end if;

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
-- 예전 함수(시간을 30분 단위로 고르던 방식)는 새 화면이 올라간 뒤에도 남아 있어도 괜찮아요.
-- 새 화면은 위의 새 함수만 써요.

-- 3) 예약 확인 탭에서 "시간 조율 중"을 보여 줄 수 있게 정보를 조금 더 돌려줘요
create or replace function lookup_booking(p_code text, p_phone text)
returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('code', code, 'status', status, 'date', date, 'start_min', start_min,
                           'duration_min', duration_min, 'time_fixed', time_fixed,
                           'items', items, 'total', total, 'deposit', deposit, 'address', address)
  from bookings
  where code = upper(btrim(p_code))
    and regexp_replace(phone, '[^0-9]', '', 'g') = regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g')
  limit 1;
$$;
grant execute on function lookup_booking(text, text) to anon, authenticated;
