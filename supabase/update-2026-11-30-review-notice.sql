-- 2026-11-30 손님 리뷰 탭 안내 문구 (관리자 리뷰 탭에서 작성, 여러 번 실행해도 괜찮아요)
alter table settings add column if not exists review_notice text;
