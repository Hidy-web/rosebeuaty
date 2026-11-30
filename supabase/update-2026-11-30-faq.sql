-- 2026-11-30 손님 첫 화면 '자주 묻는 질문' (여러 번 실행해도 괜찮아요)
-- 비어 있으면 손님 화면에 기본 질문이 보이고, 관리자 '자주 묻는 질문' 탭에서 저장하면 여기에 들어가요.
alter table settings add column if not exists faq jsonb;
