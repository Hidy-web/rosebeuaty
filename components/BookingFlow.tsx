"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { bookingErrorText, sb } from "@/lib/supabase";
import { DOW, addDays, dLabel, dow, freeSpans, hm, seoulNow, stepTimes, won, type Span } from "@/lib/time";
import type { ShopData } from "./useShopData";
import { ConsentSummary } from "./PrivacyPolicy";
import ExtraNotice from "./ExtraNotice";
import { copyText, kakaoEnabled, shareKakao, shareNative } from "@/lib/share";
import { DEFAULT_REFUND_POLICY, lines, price } from "@/lib/pricing";

type Busy = { date: string; start_min: number; end_min: number };
type Made = {
  code: string;
  items: { name: string; price: number; n: number }[];
  subtotal: number;
  travel_fee: number | null;
  total: number;
  deposit: number;
  region_name: string;
};

const MAX_DAYS = 180; // 예약 받는 기간 (데이터베이스 함수와 같아요)
const MONTHS = 6;
const GUEST_STEP = 15; // 손님이 고르는 시간 간격(분). 관리자 시간 막기는 10분 단위예요.

type PostcodeData = { zonecode: string; roadAddress: string; jibunAddress: string; buildingName: string; apartment: string; sido: string };
declare global {
  interface Window {
    daum?: { Postcode: new (o: { oncomplete: (d: PostcodeData) => void; width: string; height: string }) => { embed: (el: HTMLElement) => void } };
  }
}
const POSTCODE_SRC = "https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js";
function loadPostcode(): Promise<void> {
  if (window.daum?.Postcode) return Promise.resolve();
  return new Promise((ok, fail) => {
    const el = document.createElement("script");
    el.src = POSTCODE_SRC;
    el.async = true;
    el.onload = () => (window.daum?.Postcode ? ok() : fail());
    el.onerror = () => fail();
    document.head.appendChild(el);
  });
}

function monthKey(ds: string) {
  return ds.slice(0, 7);
}
function addMonths(key: string, n: number) {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
function daysInMonth(key: string) {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export default function BookingFlow({ data, onExit, toast }: { data: ShopData; onExit: () => void; toast: (m: string) => void }) {
  const { settings: st, cats, services } = data;
  const [step, setStep] = useState(1);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [date, setDate] = useState<string | null>(null);
  /** 방문 희망 시간 (아티스트가 집에 도착했으면 하는 시간) */
  const [start, setStart] = useState<number | null>(null);
  /** 손님이 집에서 나가야 하는 시간 */
  const [leave, setLeave] = useState<number | null>(null);
  const [busy, setBusy] = useState<Busy[] | null>(null);
  const [form, setForm] = useState({ name: "", phone: "", region: st.regions[0]?.id ?? "", zip: "", base: "", detail: "", event: "", memo: "" });
  const [finder, setFinder] = useState<"closed" | "loading" | "open" | "failed">("closed");
  const finderEl = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const [agree, setAgree] = useState(false);
  const [agreeRefund, setAgreeRefund] = useState(false);
  const [made, setMade] = useState<{ res: Made; date: string; start: number; leave: number; deadline: Date } | null>(null);

  const now = seoulNow();
  const lastDay = addDays(now.date, MAX_DAYS);
  const months = Array.from({ length: MONTHS + 1 }, (_, i) => addMonths(monthKey(now.date), i)).filter((k) => k <= monthKey(lastDay));
  const [month, setMonth] = useState(monthKey(now.date));
  // 입금 기한: 신청 후 deadline_hours 시간. 방문이 그보다 가까우면 방문 1시간 전까지로 당겨요.
  function payDeadline(d: string, startMin: number) {
    const byHours = Date.now() + st.deadline_hours * 3600e3;
    const visit = new Date(`${d}T${String(Math.floor(startMin / 60)).padStart(2, "0")}:${String(startMin % 60).padStart(2, "0")}:00+09:00`).getTime();
    const beforeVisit = visit - 3600e3;
    return beforeVisit < byHours ? { at: new Date(beforeVisit), early: true } : { at: new Date(byHours), early: false };
  }
  const fmtDl = (t: Date) => t.toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
  const address = form.base ? `${form.zip ? `[${form.zip}] ` : ""}${form.base}${form.detail.trim() ? `, ${form.detail.trim()}` : ""}` : form.detail.trim();

  const live = (cid: string) => services.filter((s) => s.category_id === cid && !s.deleted);
  const items = Object.entries(cart)
    .filter(([, n]) => n > 0)
    .map(([id, n]) => ({ svc: services.find((s) => s.id === id)!, n }))
    .filter((x) => x.svc && !x.svc.deleted);
  const subtotal = items.reduce((a, i) => a + i.svc.price * i.n, 0);
  const people = items.reduce((a, i) => a + i.n, 0);
  const region = st.regions.find((r) => r.id === form.region) ?? st.regions[0];
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => setIsMobile(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)), []);
  const payUrl = /^https:\/\/qr\.kakaopay\.com\/\S+$/.test((st.kakaopay_url ?? "").trim()) ? st.kakaopay_url!.trim() : "";
  const pr = price(st, { subtotal, people, travelFee: region?.fee ?? null, date, start });
  const refundLines = lines(st.refund_policy ?? DEFAULT_REFUND_POLICY);
  const itemsText = items.map((i) => i.svc.name + (i.n > 1 ? ` ×${i.n}` : "")).join(", ");

  async function loadBusy() {
    setBusy(null);
    const { data: rows, error } = await sb().rpc("busy_slots", { d_from: now.date, d_to: lastDay });
    if (error) {
      toast("예약 가능한 시간을 불러오지 못했어요. 잠시 후 다시 시도해 주세요");
      setBusy([]);
      return;
    }
    setBusy((rows ?? []) as Busy[]);
  }
  useEffect(() => {
    if (step === 2) loadBusy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  // 그날 손님이 고를 수 있는 빈 시간대 (이미 받은 예약과 관리자가 막은 시간을 뺀 나머지)
  // 이동 시간은 관리자가 '예약·일정' 탭에서 10분 단위로 직접 막아요.
  const spansFor = useMemo(
    () => (ds: string): Span[] => {
      const b = (busy ?? []).filter((x) => x.date === ds).map((x) => [x.start_min, x.end_min] as Span);
      const from = ds === now.date ? Math.max(st.open_min, Math.ceil((now.minutes + 121) / GUEST_STEP) * GUEST_STEP) : st.open_min;
      return freeSpans(b, from, st.close_min, 30);
    },
    [busy, st, now.date, now.minutes]
  );
  const spans = date ? spansFor(date) : [];
  const times = stepTimes(st.open_min, st.close_min, GUEST_STEP);
  // 방문 희망 시간이 들어 있는 빈 시간대 (도착 후 30분 이상 머물 수 있어야 해요)
  const startSpan = start === null ? null : spans.find(([a, e]) => start >= a && start <= e - 30) ?? null;
  // 나가는 시간이 들어 있는 빈 시간대
  const leaveSpan = leave === null ? null : spans.find(([a, e]) => leave >= a + 30 && leave <= e) ?? null;
  // 도착 시간: 나가는 시간보다 30분 이상 먼저, 나가는 시간과 같은 빈 시간대 안
  const startOk = (t: number) => (leaveSpan ? t >= leaveSpan[0] && t <= leave! - 30 : spans.some(([a, e]) => t >= a && t <= e - 30));
  // 나가는 시간: 도착 시간보다 30분 이상 뒤, 도착 시간과 같은 빈 시간대 안
  const leaveOk = (t: number) => (startSpan ? t >= start! + 30 && t <= startSpan[1] : spans.some(([a, e]) => t >= a + 30 && t <= e));

  function setN(id: string, d: number) {
    setCart((c) => ({ ...c, [id]: Math.max(0, Math.min(10, (c[id] ?? 0) + d)) }));
    setDate(null);
    setStart(null);
    setLeave(null);
  }

  async function openFinder() {
    setFinder("loading");
    try {
      await loadPostcode();
      setFinder("open");
    } catch {
      setFinder("failed");
    }
  }
  useEffect(() => {
    if (finder !== "open" || !finderEl.current || !window.daum) return;
    finderEl.current.innerHTML = "";
    new window.daum.Postcode({
      width: "100%",
      height: "100%",
      oncomplete: (d) => {
        const extra = d.buildingName ? ` (${d.buildingName})` : "";
        const seoul = d.sido.startsWith("서울");
        const match = st.regions.find((r) => (seoul ? r.name.includes("서울") : !r.name.includes("서울")));
        setForm((f) => ({ ...f, zip: d.zonecode, base: (d.roadAddress || d.jibunAddress) + extra, region: match?.id ?? f.region }));
        setFinder("closed");
        setTimeout(() => document.getElementById("g-detail")?.focus(), 50);
      },
    }).embed(finderEl.current);
  }, [finder, st.regions]);

  async function submit() {
    if (finder !== "failed" && !form.base) return toast("주소 검색으로 방문 주소를 찾아 주세요");
    if (!address) return toast("방문 주소를 입력해 주세요");
    if (!form.name.trim()) return toast("예약자 이름을 입력해 주세요");
    if (!/^01[0-9]-?\d{3,4}-?\d{4}$/.test(form.phone.trim())) return toast("연락처를 010-0000-0000 형식으로 입력해 주세요");
    if (refundLines.length && !agreeRefund) return toast("취소·환불 규정을 확인하고 동의해 주세요");
    if (!agree) return toast("개인정보 수집·이용에 동의해 주세요");
    if (!date || start === null || leave === null) return;
    setSaving(true);
    const { data: res, error } = await sb().rpc("create_booking", {
      p_name: form.name,
      p_phone: form.phone,
      p_items: items.map((i) => ({ id: i.svc.id, n: i.n })),
      p_region: form.region,
      p_address: address,
      p_event_note: form.event,
      p_date: date,
      p_start: start,
      p_leave: leave,
      p_memo: form.memo,
    });
    setSaving(false);
    if (error) {
      const msg = bookingErrorText(error.message);
      toast(msg);
      if (/slot_taken|invalid_time|closed_day|invalid_date/.test(error.message)) {
        setStart(null);
        setLeave(null);
        setStep(2);
      }
      return;
    }
    // 관리자 카카오톡으로 새 예약 알림 (기다리지 않아요. 실패해도 예약은 이미 저장됐어요)
    fetch("/api/notify-booking", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: (res as Made).code, phone: form.phone }),
      keepalive: true,
    }).catch(() => {});
    setMade({ res: res as Made, date, start, leave, deadline: payDeadline(date, start).at });
    setStep(4);
    window.scrollTo(0, 0);
  }

  function bookingText(short: boolean) {
    if (!made) return "";
    const r = made.res;
    const menu = r.items.map((i) => i.name + (i.n > 1 ? ` ×${i.n}` : "")).join(", ");
    const dl = fmtDl(made.deadline);
    const acct = st.account.trim() ? `${st.bank} ${st.account}${st.holder ? ` (${st.holder})` : ""}` : "확인 연락 때 안내";
    const rows = [
      `[${st.shop_name}] 예약 신청`,
      `예약번호 ${r.code}`,
      `${dLabel(made.date)} ${hm(made.start)} 방문 희망 · ${hm(made.leave)} 출발 (대략, 전화로 조율)`,
      short && menu.length > 30 ? menu.slice(0, 29) + "…" : menu,
      `총 ${won(r.total)}${r.travel_fee == null ? " + 출장비" : ""}`,
      `예약금 ${won(r.deposit)} / 현장 결제 ${won(Math.max(0, r.total - r.deposit))}${r.travel_fee == null ? " + 출장비" : ""}`,
      `입금 ${acct}`,
      `입금 기한 ${dl}까지`,
    ];
    if (!short && payUrl) rows.push(`카카오페이 송금 ${payUrl}`);
    if (!short) rows.push(`방문 주소 ${address}`, "", "예약 확인은 아래 링크에서 예약번호와 연락처로 할 수 있어요.");
    return rows.join("\n");
  }
  const lookupUrl = () => (made ? `${window.location.origin}/?lookup=${encodeURIComponent(made.res.code)}` : "");

  async function saveToKakao() {
    if (kakaoEnabled() && (await shareKakao(bookingText(true), lookupUrl(), "예약 확인하기"))) return;
    const r = await shareNative(`${st.shop_name} 예약`, bookingText(false), lookupUrl());
    if (r) return;
    if (await copyText(`${bookingText(false)}\n${lookupUrl()}`)) toast("예약 내용을 복사했어요. 카톡 '나와의 채팅'에 붙여넣어 저장하세요");
    else toast("복사하지 못했어요. 화면을 캡처해 두세요");
  }

  async function copyBooking() {
    if (await copyText(`${bookingText(false)}\n${lookupUrl()}`)) toast("예약 내용을 복사했어요. 카톡 '나와의 채팅'에 붙여넣어 저장하세요");
    else toast("복사하지 못했어요. 화면을 캡처해 두세요");
  }

  // 토스 앱 송금 화면을 은행·계좌·금액이 채워진 채로 열어요. (토스 공식 기능이 아니라 앱 주소를 쓰는 방식)
  // 앱이 없으면 아무 일도 일어나지 않으니, 먼저 계좌를 복사해 두고 안내해요.
  async function sendToss() {
    if (!made) return;
    const acct = st.account.replace(/[^0-9]/g, "");
    const url = `supertoss://send?bank=${encodeURIComponent(st.bank.trim())}&accountNo=${acct}&amount=${made.res.deposit}`;
    await copyText(`${st.bank} ${st.account}`);
    let left = false;
    const onHide = () => { if (document.hidden) left = true; };
    document.addEventListener("visibilitychange", onHide);
    window.location.href = url;
    setTimeout(() => {
      document.removeEventListener("visibilitychange", onHide);
      if (!left) toast("토스 앱을 열지 못했어요. 계좌번호를 복사해 두었으니 은행 앱에 붙여넣어 보내 주세요");
    }, 1800);
  }

  async function copyAccount() {
    const txt = `${st.bank} ${st.account}`;
    try {
      await navigator.clipboard.writeText(txt);
      toast("계좌번호를 복사했어요");
    } catch {
      const el = document.getElementById("acct");
      if (el) {
        const r = document.createRange();
        r.selectNodeContents(el);
        const s = window.getSelection();
        s?.removeAllRanges();
        s?.addRange(r);
      }
      toast("계좌번호를 선택했어요. 길게 눌러 복사하세요");
    }
  }

  const go = (n: number) => {
    setStep(n);
    window.scrollTo(0, 0);
  };
  const labels = ["메뉴·인원", "날짜·대략 시간", "방문 정보", "입금 안내"];

  const Summary = ({ withTime }: { withTime: boolean }) => (
    <div className="card summary">
      <div><span className="muted">메뉴</span><b style={{ textAlign: "right" }}>{itemsText}</b></div>
      {withTime && date && start !== null && leave !== null && (
        <div><span className="muted">희망 시간</span><b className="num" style={{ textAlign: "right" }}>{dLabel(date)}<br />{hm(start)} 도착 · {hm(leave)} 출발</b></div>
      )}
      <div><span className="muted">시술 금액</span><span className="num">{won(subtotal)}</span></div>
      <div><span className="muted">출장비 ({region?.name.split(" (")[0]})</span><span className="num">{region?.fee == null ? "상담 후 안내" : region.fee === 0 ? "무료" : won(region.fee)}</span></div>
      {pr.early > 0 && <div><span className="muted">이른 시간 할증</span><span className="num">+{won(pr.early)}</span></div>}
      {pr.weekday > 0 && <div><span className="muted">평일 할인 ({st.weekday_discount_pct}%)</span><span className="num disc">−{won(pr.weekday)}</span></div>}
      {pr.group > 0 && <div><span className="muted">{st.group_min}인 이상 할인</span><span className="num disc">−{won(pr.group)}</span></div>}
      <div><span className="muted">총 금액</span><b className="num">{won(pr.total)}{region?.fee == null ? " + 출장비" : ""}</b></div>
      <div><span className="muted">예약금 (먼저 입금)</span><b className="num">{won(pr.deposit)}</b></div>
      <div><span className="muted">현장 결제 금액 (당일)</span><b className="num">{won(Math.max(0, pr.total - pr.deposit))}{region?.fee == null ? " + 출장비" : ""}</b></div>
    </div>
  );

  return (
    <div className="book">
      {step < 4 && (
        <div>
          <button className="btn ghost sm" onClick={() => (step === 1 ? onExit() : go(step - 1))}>
            ← {step === 1 ? "처음으로" : "이전"}
          </button>
        </div>
      )}
      <div className="steps">
        {labels.map((l, i) => (
          <span key={l} className={step === i + 1 ? "on" : ""}>
            {i + 1}. {l}
          </span>
        ))}
      </div>

      {step === 1 && (
        <>
          <h2>어떤 메뉴를 몇 분이 받으시나요?</h2>
          <p className="muted">여러 메뉴를 함께 고를 수 있어요. 예: 혼주 메이크업 1명, 혼주(남) 1명, 하객 헤어 1명</p>
          {cats.filter((c) => live(c.id).length).map((c) => (
            <div className="svc-list" key={c.id}>
              <h3>{c.name}</h3>
              {live(c.id).map((s) => {
                const n = cart[s.id] ?? 0;
                return (
                  <div className="svc" key={s.id} aria-pressed={n > 0}>
                    <span className="info">
                      <b>{s.name}</b>
                      <br />
                      <small className="muted">
                        {won(s.price)}
                        {s.description && ` · ${s.description}`}
                      </small>
                    </span>
                    <span className="counter">
                      <button onClick={() => setN(s.id, -1)} disabled={!n} aria-label={`${s.name} 한 명 빼기`}>−</button>
                      <span className="n num">{n}</span>
                      <button onClick={() => setN(s.id, 1)} disabled={n >= 10} aria-label={`${s.name} 한 명 더하기`}>+</button>
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
          {items.length ? (
            <div className="cartbar">
              <span className="num">{people}명 · {won(subtotal)}</span>
              <button className="btn" onClick={() => go(2)}>다음</button>
            </div>
          ) : (
            <div><button className="btn" disabled>메뉴를 골라 주세요</button></div>
          )}
        </>
      )}

      {step === 2 && (
        <>
          <h2>행사 날짜와 대략적인 시간을 알려 주세요</h2>
          <p className="muted">{itemsText}</p>
          {busy === null ? (
            <div className="center-msg" style={{ margin: "24px auto" }}><div className="spinner" /></div>
          ) : (
            <>
              <div className="months" role="tablist" aria-label="월 선택">
                {months.map((k) => {
                  const [y, m] = k.split("-").map(Number);
                  const showYear = y !== Number(now.date.slice(0, 4));
                  return (
                    <button key={k} role="tab" className="month" aria-selected={month === k} onClick={() => { setMonth(k); setDate(null); setStart(null); setLeave(null); }}>
                      {showYear && <small>{y}년</small>}
                      {m}월
                    </button>
                  );
                })}
              </div>
              <div className="days">
                {DOW.map((d, i) => <div className={"dow" + (i === 0 ? " sun" : i === 6 ? " sat" : "")} key={d}>{d}</div>)}
                {Array.from({ length: dow(month + "-01") }, (_, i) => <span key={"b" + i} />)}
                {Array.from({ length: daysInMonth(month) }, (_, i) => {
                  const ds = `${month}-${String(i + 1).padStart(2, "0")}`;
                  const past = ds < now.date || ds > lastDay;
                  const closed = st.closed_dates.includes(ds);
                  const full = !past && !closed && spansFor(ds).length === 0;
                  const wd = dow(ds);
                  return (
                    <button key={ds} className={"day num" + (wd === 0 ? " sun" : wd === 6 ? " sat" : "") + (ds === now.date ? " today" : "")}
                      aria-pressed={date === ds} disabled={past || closed || full} aria-label={dLabel(ds) + (closed && !past ? " 휴무" : full ? " 마감" : "")}
                      onClick={() => { setDate(ds); setStart(null); setLeave(null); }}>
                      <b>{i + 1}</b>
                      <small>{past ? "\u00a0" : closed ? "휴무" : full ? "마감" : ds === now.date ? "오늘" : "\u00a0"}</small>
                    </button>
                  );
                })}
              </div>
              {date && (
                <>
                  <h3>{dLabel(date)}</h3>
                  <div className="free-spans">
                    <span className="muted">이 날 예약 가능한 시간대</span>
                    <div>{spans.map(([a, e]) => <span key={a} className="pill num">{hm(a)}–{hm(e)}</span>)}</div>
                  </div>
                  <div className="settings">
                    <div className="field">
                      <label htmlFor="g-start">방문 희망 시간</label>
                      <select id="g-start" value={start ?? ""} onChange={(e) => {
                        const v = e.target.value === "" ? null : Number(e.target.value);
                        setStart(v);
                        if (v !== null && leave !== null && !(v <= leave - 30 && spans.some(([a, x]) => v >= a && leave <= x))) setLeave(null);
                      }}>
                        <option value="">시간 고르기</option>
                        {times.filter((t) => t <= st.close_min - 30).map((t) => (
                          <option key={t} value={t} disabled={!startOk(t)}>{hm(t)}{startOk(t) ? "" : " (마감)"}</option>
                        ))}
                      </select>
                      <small className="muted">저희가 댁에 도착했으면 하는 시간이에요.</small>
                    </div>
                    <div className="field">
                      <label htmlFor="g-leave">댁에서 나가시는 시간</label>
                      <select id="g-leave" value={leave ?? ""} onChange={(e) => {
                        const v = e.target.value === "" ? null : Number(e.target.value);
                        setLeave(v);
                        if (v !== null && start !== null && !(start <= v - 30 && spans.some(([a, x]) => start >= a && v <= x))) setStart(null);
                      }}>
                        <option value="">시간 고르기</option>
                        {times.filter((t) => t >= st.open_min + 30 && (start === null || t >= start + 30)).map((t) => (
                          <option key={t} value={t} disabled={!leaveOk(t)}>{hm(t)}{leaveOk(t) ? "" : " (마감)"}</option>
                        ))}
                      </select>
                      <small className="muted">행사장으로 출발하시는 시간이에요. 이 시간 전까지 마무리해 드려요.</small>
                    </div>
                  </div>
                  {start !== null && leave !== null && (
                    <p className="num"><b>{hm(start)}</b>쯤 찾아뵙고 <b>{hm(leave)}</b> 출발 전까지 마무리하는 것으로 신청돼요.{pr.early > 0 && <> 이른 시간 할증 {won(pr.early)}이 더해져요.</>}</p>
                  )}
                  {(st.early_fees ?? []).length > 0 && (
                    <p className="note">이른 시간 할증은 인원과 관계없이 방문 1회당 붙어요.</p>
                  )}
                  {pr.weekday > 0 && <p className="note">평일 예약이라 시술 금액에서 {st.weekday_discount_pct}% 할인돼요.</p>}
                  <p className="callout">
                    적어 주신 시간은 대략적인 시간이에요. 예약 신청 후 저희가 전화를 드려, 앞뒤 일정과 이동 거리, 시술 시간을 고려해 정확한 방문 시간을 함께 맞춰 드릴게요.
                  </p>
                </>
              )}
            </>
          )}
          <div><button className="btn" disabled={!date || start === null || leave === null} onClick={() => go(3)}>다음</button></div>
        </>
      )}

      {step === 3 && (
        <>
          <h2>어디로 찾아갈까요?</h2>
          <div className="field">
            <label htmlFor="g-region">지역</label>
            <select id="g-region" value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })}>
              {st.regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} · 출장비 {r.fee == null ? "상담 후 안내" : r.fee === 0 ? "무료" : won(r.fee)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="g-detail">방문 주소</label>
            {finder !== "failed" && (
              <div className="addr-row">
                <input value={form.base ? `${form.zip ? `[${form.zip}] ` : ""}${form.base}` : ""} readOnly placeholder="주소 검색을 눌러 찾아 주세요"
                  aria-label="기본 주소" onClick={openFinder} />
                <button type="button" className="btn sm" onClick={openFinder}>{form.base ? "다시 검색" : "주소 검색"}</button>
              </div>
            )}
            {(finder === "loading" || finder === "open") && (
              <div className="finder">
                <div className="finder-bar">
                  <span className="muted">도로명, 건물 이름, 아파트 이름으로 찾아 주세요</span>
                  <button type="button" className="btn ghost sm" onClick={() => setFinder("closed")}>닫기</button>
                </div>
                <div ref={finderEl} className="finder-box">{finder === "loading" && <div className="spinner" style={{ margin: "40px auto" }} />}</div>
              </div>
            )}
            {finder === "failed" && <p className="note">주소 검색을 불러오지 못했어요. 아래 칸에 주소 전체를 적어 주세요.</p>}
            <input id="g-detail" value={form.detail} maxLength={120} onChange={(e) => setForm({ ...form, detail: e.target.value })}
              placeholder={finder === "failed" ? "예: 서울 송파구 올림픽로 300, 101동 1203호" : "상세 주소: 101동 1203호 / ○○홀 신부대기실"} autoComplete="address-line2" />
          </div>
          <div className="field">
            <label htmlFor="g-event">행사 시작 시간과 종류</label>
            <input id="g-event" value={form.event} maxLength={100} onChange={(e) => setForm({ ...form, event: e.target.value })} placeholder="예: 11:00 결혼식 (혼주), 14:00 상견례" />
          </div>
          <div className="field">
            <label htmlFor="g-name">예약자 이름</label>
            <input id="g-name" value={form.name} maxLength={20} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="홍길동" autoComplete="name" />
          </div>
          <div className="field">
            <label htmlFor="g-phone">연락처</label>
            <input id="g-phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="010-0000-0000" inputMode="tel" autoComplete="tel" />
          </div>
          <div className="field">
            <label htmlFor="g-memo">요청사항 (선택)</label>
            <textarea id="g-memo" value={form.memo} maxLength={500} onChange={(e) => setForm({ ...form, memo: e.target.value })} placeholder="한복 착용 여부, 원하는 스타일, 주차 안내 등" />
          </div>
          {refundLines.length > 0 && (
            <div className="consent">
              <label className="consent-check">
                <input type="checkbox" checked={agreeRefund} onChange={(e) => setAgreeRefund(e.target.checked)} />
                <span><b>[필수]</b> 아래 취소·환불 규정을 확인했고 동의해요</span>
              </label>
              <ul className="policy-list">{refundLines.map((l, i) => <li key={i}>{l}</li>)}</ul>
            </div>
          )}
          <div className="consent">
            <label className="consent-check">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              <span><b>[필수]</b> 예약을 위한 개인정보 수집·이용에 동의해요</span>
            </label>
            <ConsentSummary months={st.retention_months ?? 12} />
            <p className="note">
              동의하지 않으실 수 있지만, 그 경우 온라인 예약은 할 수 없어요. 자세한 내용은{" "}
              <a href="/privacy" target="_blank" rel="noopener">개인정보 처리방침</a>에서 볼 수 있어요.
            </p>
          </div>
          <Summary withTime />
          <ExtraNotice text={st.extra_notice} />
          <p className="callout">
            예약 신청 후 {st.deadline_hours}시간 안에 예약금을 입금해 주셔야 예약이 확정돼요. 시간 안에 입금이 없으면 취소될 수 있어요.
            {date && start != null && payDeadline(date, start).early && <> 방문 시간이 가까워서 이 예약은 방문 1시간 전({fmtDl(payDeadline(date, start).at)})까지 입금해 주셔야 해요.</>}
          </p>
          <div><button className="btn" disabled={saving} onClick={submit}>{saving ? "신청 중…" : "예약 신청하기"}</button></div>
        </>
      )}

      {step === 4 && made && (
        <>
          <div className="done-mark">✓</div>
          <h2>예약 신청이 접수됐어요</h2>
          {(st.promise ?? "").trim() && <p className="promise">{st.promise}</p>}
          <p className="muted">
            아직 확정 전이에요. 곧 전화로 연락드려 정확한 방문 시간을 맞춰 드릴게요. 아래 계좌로 예약금을 보내 주시면 확인 후 확정 연락을 드려요.
          </p>
          <div className="bank">
            <div className="eyebrow">예약금 입금 계좌</div>
            {st.account.trim() ? (
              <>
                <div className="acct num" id="acct">{st.bank} {st.account}</div>
                <div>예금주 {st.holder}</div>
              </>
            ) : (
              <div>입금 계좌는 확인 연락을 드릴 때 안내해 드려요.</div>
            )}
            <div className="summary">
              <div><span>입금할 금액</span><b className="num">{won(made.res.deposit)}</b></div>
              <div>
                <span>입금 기한</span>
                <b className="num">
                  {fmtDl(made.deadline)}까지
                </b>
              </div>
              <div><span>입금자명</span><b>{form.name.trim()}</b></div>
            </div>
            {(st.account.trim() || payUrl) && (
              <div className="row-actions">
                {st.account.trim() && <button className="btn sm" onClick={copyAccount}>계좌 복사</button>}
                {st.account.trim() && isMobile && <button className="btn sm toss" onClick={sendToss}>토스로 송금</button>}
                {payUrl && <a className="btn sm kakao" href={payUrl} target="_blank" rel="noopener noreferrer">카카오페이로 송금</a>}
              </div>
            )}
            {payUrl && <p className="note" style={{ margin: "6px 0 0", color: "inherit", opacity: 0.8 }}>카카오페이에서 금액 {won(made.res.deposit)}을 직접 넣고, 메모에 예약자 이름을 적어 주세요.</p>}
          </div>
          <div className="card summary">
            <div><span className="muted">예약번호</span><b className="num">{made.res.code}</b></div>
            <div><span className="muted">상태</span><span className="pill st-pending">입금 대기</span></div>
            <div><span className="muted">희망 시간</span><span className="num" style={{ textAlign: "right" }}>{dLabel(made.date)}<br />{hm(made.start)} 도착 · {hm(made.leave)} 출발</span></div>
            <div><span className="muted">방문 주소</span><span style={{ textAlign: "right" }}>{address}</span></div>
            <div><span className="muted">총 금액</span><b className="num">{won(made.res.total)}{made.res.travel_fee == null ? " + 출장비" : ""}</b></div>
            <div><span className="muted">예약금 (먼저 입금)</span><b className="num">{won(made.res.deposit)}</b></div>
            <div><span className="muted">현장 결제 금액 (당일)</span><b className="num">{won(Math.max(0, made.res.total - made.res.deposit))}{made.res.travel_fee == null ? " + 출장비" : ""}</b></div>
          </div>
          <div className="save-box">
            <b>예약 내용을 저장해 두세요</b>
            <p className="note" style={{ margin: "4px 0 10px" }}>예약번호, 희망 시간, 금액, 입금 계좌를 본인 카톡(나와의 채팅)으로 보내 둘 수 있어요.</p>
            <div className="row-actions">
              <button className="btn kakao" onClick={saveToKakao}>카톡으로 저장</button>
              <button className="btn ghost sm" onClick={copyBooking}>내용 복사</button>
            </div>
          </div>
          <p className="note">
            예약번호를 꼭 저장해 두세요. &ldquo;예약 확인&rdquo; 탭에서 예약번호와 연락처로 상태를 볼 수 있어요. 당일에는 총 금액에서 예약금을 뺀{" "}
            {won(made.res.total - made.res.deposit)}을 결제하시면 돼요.
          </p>
          <div><button className="btn ghost" onClick={onExit}>처음으로</button></div>
        </>
      )}
    </div>
  );
}
