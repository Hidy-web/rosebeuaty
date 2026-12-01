// 날짜는 모두 한국 시간 기준 "YYYY-MM-DD" 문자열로 다뤄요.
const pad = (n: number) => String(n).padStart(2, "0");

export const DOW = ["일", "월", "화", "수", "목", "금", "토"];

export function seoulNow() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

export function parseD(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
export function dstr(d: Date) {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
export function addDays(s: string, n: number) {
  const d = parseD(s);
  d.setUTCDate(d.getUTCDate() + n);
  return dstr(d);
}
export function dow(s: string) {
  return parseD(s).getUTCDay();
}
export function dLabel(s: string) {
  const d = parseD(s);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${DOW[d.getUTCDay()]})`;
}
export const hm = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
export const DEFAULT_EXTRA_NOTICE = "주차비는 실비로 받아요. (무료 주차가 되면 0원)\n가발(헤어피스)·속눈썹 비용은 별도로 받아요.";
export const won = (n: number) => n.toLocaleString("ko-KR") + "원";

/** 하루 안의 시간 구간 [시작, 끝) (분) */
export type Span = [number, number];

/** 겹치거나 붙어 있는 구간을 하나로 합쳐요. */
export function mergeSpans(spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const [s, e] of [...spans].filter(([s, e]) => e > s).sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else out.push([s, e]);
  }
  return out;
}

/** open~close 사이에서 busy 구간을 뺀 빈 구간 (최소 minLen 분 이상) */
export function freeSpans(busy: Span[], open: number, close: number, minLen = 30): Span[] {
  const out: Span[] = [];
  let t = open;
  for (const [s, e] of mergeSpans(busy)) {
    if (s > t) out.push([t, Math.min(s, close)]);
    t = Math.max(t, e);
  }
  if (t < close) out.push([t, close]);
  return out.filter(([s, e]) => e - s >= minLen);
}

/** step분 단위 시간 목록 (손님 화면은 15분, 관리자 화면은 10분) */
export function stepTimes(from: number, to: number, step: number) {
  const out: number[] = [];
  for (let t = Math.ceil(from / step) * step; t <= to; t += step) out.push(t);
  return out;
}

/** 10분 단위 시간 목록 */
export const tenMinTimes = (from: number, to: number) => stepTimes(from, to, 10);

/** "1시간 30분" 같은 길이 표시 */
export function durLabel(m: number) {
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h && r ? `${h}시간 ${r}분` : h ? `${h}시간` : `${r}분`;
}
