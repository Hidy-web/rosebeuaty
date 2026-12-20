// 카카오톡으로 보낼 일정 글을 만들어요. (서버에서 씀)
import { dLabel, hm } from "@/lib/time";

export type SchedRow = {
  id: string;
  code: string;
  kind: string;
  name: string;
  phone: string;
  items: { name: string; n: number }[];
  address: string;
  event_note: string;
  date: string;
  start_min: number;
  duration_min: number;
  time_fixed?: boolean;
  status: string;
  memo: string;
  created_at: string;
  admin_notified_at: string | null;
};

const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
export const menuText = (b: SchedRow) => (b.items ?? []).map((i) => i.name + (i.n > 1 ? ` ×${i.n}` : "")).join(", ");
export const spanText = (b: SchedRow) => `${hm(b.start_min)}–${hm(b.start_min + b.duration_min)}${b.time_fixed === false ? " (대략)" : ""}`;

/** 관리자가 일정을 직접 추가했을 때 보내는 글 */
export function addedText(b: SchedRow) {
  if (b.kind === "block") {
    return [`[개인 일정 추가]`, `${dLabel(b.date)} ${spanText(b)}`, cut(b.memo || b.name || "개인 일정", 80)].join("\n");
  }
  const lines = [
    `[일정 추가] ${b.code}${b.status === "pending" ? " · 입금 대기" : ""}`,
    `${dLabel(b.date)} ${spanText(b)}`,
    [b.name, b.phone].filter(Boolean).join(" "),
    menuText(b),
  ];
  if (b.address) lines.push(cut(b.address, 60));
  if (b.memo) lines.push(`메모 ${cut(b.memo, 50)}`);
  return lines.filter(Boolean).join("\n");
}

/** 하루 일정 한 줄 묶음 (예약 하나) */
export function dayItemText(b: SchedRow) {
  if (b.kind === "block") return `${spanText(b)} 개인 일정${b.memo ? " · " + cut(b.memo, 30) : ""}`;
  const head = `${spanText(b)} ${b.name}${b.status === "pending" ? " (입금 대기)" : ""}`;
  const rest = [cut(menuText(b), 40), b.address ? cut(b.address, 40) : "", b.phone].filter(Boolean);
  return [head, ...rest.map((r) => "  " + r)].join("\n");
}

/** 카카오 '나에게 보내기' 글은 200자까지라, 긴 글은 예약 단위로 나눠요. */
export function splitMessages(title: string, items: string[], max = 200): string[] {
  const out: string[] = [];
  let cur = title;
  for (const it of items) {
    const next = cur ? cur + "\n\n" + it : it;
    if (next.length <= max || !cur) cur = next;
    else {
      out.push(cur);
      cur = it;
    }
  }
  if (cur) out.push(cur);
  return out;
}
