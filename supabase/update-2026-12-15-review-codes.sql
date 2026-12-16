-- ───────────────────────────────────────────────────────────────
-- 2026-12-15 업데이트: 리뷰 작성 번호 (RV-XXXXXX)
-- 다른 방법(전화·카톡·지인 등)으로 예약받은 손님에게 관리자가 번호와 링크를 만들어 주면
-- 손님이 리뷰 화면에서 번호를 넣거나 링크를 눌러 리뷰를 써요.
--
-- 실행 방법 (한 번만 하면 돼요)
--   1) supabase.com 에 로그인 → 이 프로젝트 열기
--   2) 왼쪽 메뉴에서 "SQL Editor" 누르기 → "New query"
--   3) 이 파일 내용을 전부 복사해서 붙여넣기
--   4) 오른쪽 아래 "Run" 누르기 → "Success. No rows returned" 가 나오면 끝
--   여러 번 실행해도 괜찮아요.
-- ───────────────────────────────────────────────────────────────

-- REVIEW_CODES_START
-- 1) 리뷰 작성 번호 표 (관리자만 보고 바꿀 수 있어요)
create table if not exists review_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  memo text not null default '' check (char_length(memo) <= 60),          -- 누구에게 줬는지 (관리자만 봄)
  service_label text not null default '' check (char_length(service_label) <= 60), -- 리뷰에 보일 시술 이름
  max_uses int not null default 1 check (max_uses between 1 and 50),     -- 몇 번 쓸 수 있는지
  used_count int not null default 0,
  expires_on date not null,                                              -- 이 날짜까지 쓸 수 있어요 (서울 시간)
  review_ids uuid[] not null default '{}',                               -- 이 번호로 쓴 리뷰들
  closed boolean not null default false,                                 -- 관리자가 일찍 끝낸 번호
  created_at timestamptz not null default now()
);
alter table review_codes enable row level security;
drop policy if exists "review codes admin" on review_codes;
create policy "review codes admin" on review_codes for all using (is_admin()) with check (is_admin());
revoke all on public.review_codes from anon;
grant select, insert, update, delete on public.review_codes to authenticated;

-- 2) 관리자가 번호 만들기. 헷갈리는 글자(0·O·1·I·L)는 빼고 만들어요.
create or replace function create_review_code(p_memo text, p_label text, p_max_uses int, p_days int)
returns review_codes
language plpgsql security definer set search_path = public as $$
declare
  abc text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c text;
  r review_codes;
  i int;
begin
  if not coalesce(is_admin(), false) then raise exception 'not_admin'; end if;
  if p_max_uses is null or p_max_uses not between 1 and 50 then raise exception 'invalid_uses'; end if;
  if p_days is null or p_days not between 1 and 365 then raise exception 'invalid_days'; end if;
  loop
    c := 'RV-';
    for i in 1..6 loop
      c := c || substr(abc, 1 + floor(random() * length(abc))::int, 1);
    end loop;
    exit when not exists (select 1 from review_codes where code = c);
  end loop;
  insert into review_codes (code, memo, service_label, max_uses, expires_on)
  values (c, left(btrim(coalesce(p_memo, '')), 60), left(btrim(coalesce(p_label, '')), 60), p_max_uses,
          (now() at time zone 'Asia/Seoul')::date + p_days)
  returning * into r;
  return r;
end $$;
revoke execute on function create_review_code(text, text, int, int) from public, anon;
grant execute on function create_review_code(text, text, int, int) to authenticated;

-- 3) 손님이 번호를 넣으면 쓸 수 있는 번호인지 알려 줘요. (메모는 보여 주지 않아요)
create or replace function check_review_code(p_code text)
returns json
language plpgsql stable security definer set search_path = public as $$
declare
  r review_codes;
begin
  select * into r from review_codes where code = upper(btrim(coalesce(p_code, '')));
  if not found then raise exception 'code_not_found'; end if;
  if r.closed or r.expires_on < (now() at time zone 'Asia/Seoul')::date then raise exception 'code_expired'; end if;
  if r.used_count >= r.max_uses then raise exception 'code_used_up'; end if;
  return json_build_object('code', r.code, 'service_label', r.service_label, 'expires_on', r.expires_on,
                           'left', r.max_uses - r.used_count);
end $$;
grant execute on function check_review_code(text) to anon, authenticated;

-- 4) 번호로 리뷰 쓰기. 번호로 쓴 리뷰는 관리자가 승인해야 손님 화면에 보여요.
--    손님 화면에서는 일반 리뷰와 똑같이 보여요. (번호로 썼다는 표시 없음)
create or replace function submit_review_with_code(p_code text, p_name text, p_rating int, p_body text, p_photos text[] default '{}')
returns void
language plpgsql security definer set search_path = public as $$
declare
  r review_codes;
  new_id uuid;
begin
  p_name := btrim(coalesce(p_name, ''));
  if char_length(p_name) not between 1 and 20 then raise exception 'invalid_name'; end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'invalid_rating'; end if;
  if char_length(btrim(coalesce(p_body, ''))) < 5 then raise exception 'invalid_body'; end if;
  p_photos := coalesce(p_photos, '{}');
  if cardinality(p_photos) > 3 then raise exception 'invalid_photos'; end if;
  if exists (select 1 from unnest(p_photos) ph where ph !~ '^pending/[0-9a-f-]{36}\.jpg$'
               or not exists (select 1 from storage.objects o where o.bucket_id = 'review-photos' and o.name = ph)
               or exists (select 1 from reviews x where ph = any (x.photos))) then
    raise exception 'invalid_photos';
  end if;

  select * into r from review_codes where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then raise exception 'code_not_found'; end if;
  if r.closed or r.expires_on < (now() at time zone 'Asia/Seoul')::date then raise exception 'code_expired'; end if;
  if r.used_count >= r.max_uses then raise exception 'code_used_up'; end if;

  insert into reviews (name, rating, service_label, body, photos, hidden, pending)
  values (left(p_name, 1) || '*', p_rating, r.service_label, left(btrim(p_body), 1000), p_photos, true, true)
  returning id into new_id;
  update review_codes set used_count = used_count + 1, review_ids = review_ids || new_id where id = r.id;
end $$;
grant execute on function submit_review_with_code(text, text, int, text, text[]) to anon, authenticated;
-- REVIEW_CODES_END
