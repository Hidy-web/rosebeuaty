-- 2026-12-18 관리자가 모든 예약·일정을 완전 삭제할 수 있게 해요 (여러 번 실행해도 괜찮아요)
-- 전에는 '취소된 예약'과 '막은 시간'만 지울 수 있었어요.
-- 이제 확정·완료·지난 예약(예: 테스트 예약)도 관리자 화면에서 지울 수 있어요.
-- 손님은 여전히 예약을 보거나 지울 수 없어요. (관리자만 돼요)
drop policy if exists "bookings admin delete" on bookings;
create policy "bookings admin delete" on bookings for delete using (is_admin());
