// 관리자가 '일정 직접 추가'로 일정을 넣으면 화면이 이 주소를 불러요.
// 알림 받는 사람 모두의 카카오톡으로 새 일정을 알려요. 일정 저장은 이미 끝난 뒤라, 실패해도 일정에는 영향이 없어요.
import { isAdminRequest, missingEnv, sendAll, serviceDb } from "@/lib/kakao-server";
import { addedText, type SchedRow } from "@/lib/schedule-text";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (missingEnv().length) return Response.json({ ok: false, reason: "not_set_up" });
  if (!(await isAdminRequest(req))) return Response.json({ ok: false }, { status: 403 });
  const { id } = (await req.json().catch(() => ({}))) as { id?: string };
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ ok: false }, { status: 400 });

  const db = serviceDb();
  const { data } = await db.from("bookings").select("*").eq("id", id).maybeSingle();
  const b = data as SchedRow | null;
  // 방금(15분 안) 관리자가 넣은 일정만 보내요.
  const recent = b && Date.now() - new Date(b.created_at).getTime() < 15 * 60e3;
  if (!b || !recent || (b.kind !== "manual" && b.kind !== "block")) return Response.json({ ok: false }, { status: 404 });

  // 같은 일정으로 두 번 알리지 않도록 먼저 표시해요.
  const { data: claimed } = await db
    .from("bookings")
    .update({ admin_notified_at: new Date().toISOString() })
    .eq("id", b.id)
    .is("admin_notified_at", null)
    .select("id");
  if (!claimed?.length) return Response.json({ ok: true, already: true });

  try {
    const r = await sendAll(addedText(b), `${new URL(req.url).origin}/admin`);
    return Response.json({ ok: r.sent > 0, ...r });
  } catch {
    return Response.json({ ok: false, reason: "send_failed" });
  }
}
