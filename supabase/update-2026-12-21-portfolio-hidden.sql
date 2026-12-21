-- 2026-12-21 포트폴리오 사진 숨기기 (여러 번 실행해도 괜찮아요)
-- 관리자 포트폴리오 탭에서 '숨기기'를 누른 사진은 손님 화면(대문 슬라이드·포트폴리오 탭)에 안 보여요.
alter table portfolio_items add column if not exists hidden boolean not null default false;
