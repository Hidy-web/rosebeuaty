// 매일 저녁 Vercel 이 이 주소를 불러요(vercel.json 의 crons). 내일 일정을 카카오톡으로 보내요.
// Vercel 환경 변수 CRON_SECRET 이 있어야 동작해요. (다른 사람이 주소를 불러도 보내지 않게)
import { missingEnv, sendAll, serviceDb } from "@/lib/kakao-server";
import { dayItemText, splitMessages, type SchedRow } from "@/lib/schedule-text";
import { addDays, dLabel, seoulNow } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  if (!secret) return Response.json({ ok: false, reason: "no_cron_secret" });
  if (req.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ ok: false }, { status: 401 });
  if (missingEnv().length) return Response.json({ ok: false, reason: "not_set_up" });

  const url = new URL(req.url);
  // ?day=today 로 부르면 오늘 일정을 보내요. 기본은 내일이에요.
  const today = seoulNow().date;
  const day = url.searchParams.get("day") === "today" ? today : addDays(today, 1);

  const { data, error } = await serviceDb()
    .from("bookings")
    .select("*")
    .eq("date", day)
    .in("status", ["pending", "confirmed"])
    .order("start_min");
  if (error) return Response.json({ ok: false, reason: "db_error" });
  const rows = (data as SchedRow[]) ?? [];
  // 일정이 없는 날은 보내지 않아요.
  if (!rows.length) return Response.json({ ok: true, day, count: 0, sent: 0 });

  const title = `[${day === today ? "오늘" : "내일"} 일정] ${dLabel(day)} · ${rows.length}건`;
  const msgs = splitMessages(title, rows.map(dayItemText));
  let sent = 0;
  try {
    // 순서가 섞이지 않게 한 통씩 차례로 보내요.
    for (const m of msgs) sent += (await sendAll(m, `${url.origin}/admin`)).sent;
  } catch {
    return Response.json({ ok: false, reason: "send_failed" });
  }
  return Response.json({ ok: sent > 0, day, count: rows.length, messages: msgs.length, sent });
}
