"use client";
import { useEffect, useRef, useState } from "react";
import { sb } from "@/lib/supabase";
import type { Region, Settings } from "@/lib/types";
import { DEFAULT_EXTRA_NOTICE, hm } from "@/lib/time";
import type { TabProps } from "./AdminApp";
import { DEFAULT_PROMISE, DEFAULT_REFUND_POLICY } from "@/lib/pricing";
import { copyText } from "@/lib/share";

const HOURS = Array.from({ length: 33 }, (_, i) => 300 + i * 30); // 05:00 ~ 21:00

export default function SettingsTab({ data, reload, toast }: TabProps) {
  const [s, setS] = useState<Settings>(data.settings);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS({ ...s, [k]: v });
  const setRegion = (i: number, patch: Partial<Region>) => set("regions", s.regions.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const early = s.early_fees ?? [{ before: 420, fee: 30000 }, { before: 360, fee: 50000 }];
  const setEarly = (v: { before: number; fee: number }[]) => set("early_fees", v);
  const num = (v: string, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(v) || 0)));

  async function save() {
    if (s.close_min <= s.open_min) return toast("마지막 방문 가능 시간이 시작 시간보다 늦어야 해요");
    if (s.kakaopay_url && !/^https:\/\/qr\.kakaopay\.com\/\S+$/.test(s.kakaopay_url)) return toast("카카오페이 송금 링크는 https://qr.kakaopay.com/ 으로 시작해야 해요");
    if (!s.regions.length) return toast("지역을 하나 이상 남겨 주세요");
    if (s.regions.some((r) => !r.name.trim())) return toast("지역 이름을 입력해 주세요");
    setSaving(true);
    const { id: _id, closed_dates: _c, ...patch } = s;
    void _id; void _c;
    const { error } = await sb().from("settings").update({ ...patch, regions: s.regions.map((r) => ({ ...r, name: r.name.trim() })) }).eq("id", 1);
    setSaving(false);
    if (error) return toast(/confirm_days|retention_months|privacy_|extra_notice|early_fees|weekday_discount|group_|deposit_pct|refund_policy|promise|kakaopay_url/.test(error.message) ? "데이터베이스 업데이트가 필요해요. 안내받은 SQL을 먼저 실행해 주세요" : "저장하지 못했어요. 다시 시도해 주세요");
    toast("설정을 저장했어요");
    reload();
  }

  return (
    <section className="panel">
      <h2>설정</h2>
      <p className="note">바꾼 뒤 아래 &ldquo;저장&rdquo;을 눌러야 손님 화면에 반영돼요. &ldquo;행사일 며칠 전까지 확정&rdquo;을 0으로 두면 그 안내는 손님 화면에 나오지 않아요.</p>
      <h3>가게 정보</h3>
      <div className="settings">
        <div className="field"><label htmlFor="s-name">가게 이름</label><input id="s-name" value={s.shop_name} onChange={(e) => set("shop_name", e.target.value)} /></div>
        <div className="field"><label htmlFor="s-tag">첫 화면 문구</label><OneLine id="s-tag" value={s.tagline} onChange={(v) => set("tagline", v)} /></div>
      </div>
      <h3>예약금 · 계좌</h3>
      <div className="settings">
        <div className="field"><label htmlFor="s-bank">은행</label><input id="s-bank" value={s.bank} onChange={(e) => set("bank", e.target.value)} placeholder="예: 국민은행" /></div>
        <div className="field"><label htmlFor="s-acct">계좌번호</label><input id="s-acct" value={s.account} onChange={(e) => set("account", e.target.value)} /></div>
        <div className="field"><label htmlFor="s-holder">예금주</label><input id="s-holder" value={s.holder} onChange={(e) => set("holder", e.target.value)} /></div>
        <div className="field"><label htmlFor="s-kp">카카오페이 송금 링크 (선택)</label><input id="s-kp" value={s.kakaopay_url ?? ""} onChange={(e) => set("kakaopay_url", e.target.value.trim())} placeholder="https://qr.kakaopay.com/..." inputMode="url" /></div>
        <div className="field"><label htmlFor="s-dpct">예약금 비율 (총 금액의 %, 0이면 고정 금액)</label><input id="s-dpct" type="number" min={0} max={100} step={5} value={s.deposit_pct ?? 20} onChange={(e) => set("deposit_pct", num(e.target.value, 0, 100))} /></div>
        <div className="field"><label htmlFor="s-dep">{(s.deposit_pct ?? 20) > 0 ? "최소 예약금 (원)" : "예약금 (원)"}</label><input id="s-dep" type="number" min={0} step={1000} value={s.deposit} onChange={(e) => set("deposit", Math.max(0, Number(e.target.value) || 0))} /></div>
        <div className="field"><label htmlFor="s-dl">입금 기한 (시간)</label><input id="s-dl" type="number" min={1} max={72} value={s.deadline_hours} onChange={(e) => set("deadline_hours", Math.min(72, Math.max(1, Number(e.target.value) || 1)))} /></div>
        <div className="field"><label htmlFor="s-cd">행사일 며칠 전까지 확정 (일)</label><input id="s-cd" type="number" min={0} max={30} value={s.confirm_days ?? 3} onChange={(e) => set("confirm_days", Math.min(30, Math.max(0, Number(e.target.value) || 0)))} /></div>
      </div>
      <h3>할인</h3>
      <p className="note">할인은 시술 금액에만 적용돼요. 0으로 두면 꺼져요.</p>
      <div className="settings">
        <div className="field"><label htmlFor="s-wd">평일(월~금) 할인 (%)</label><input id="s-wd" type="number" min={0} max={50} value={s.weekday_discount_pct ?? 10} onChange={(e) => set("weekday_discount_pct", num(e.target.value, 0, 50))} /></div>
        <div className="field"><label htmlFor="s-gm">인원 할인 기준 (명 이상)</label><input id="s-gm" type="number" min={0} max={20} value={s.group_min ?? 4} onChange={(e) => set("group_min", num(e.target.value, 0, 20))} /></div>
        <div className="field"><label htmlFor="s-gd">인원 할인 (1인당, 원)</label><input id="s-gd" type="number" min={0} step={5000} value={s.group_discount ?? 10000} onChange={(e) => set("group_discount", num(e.target.value, 0, 1000000))} /></div>
      </div>
      <h3>이른 시간 할증</h3>
      <p className="note">정한 시각보다 일찍 시작하면 방문 1회당 붙어요. 여러 개에 해당하면 가장 큰 금액 하나만 붙어요. 이른 시간 예약을 받으려면 아래 &ldquo;가장 이른 방문&rdquo;도 앞당겨 주세요.</p>
      {early.map((t, i) => (
        <div className="price-row svc-edit" key={i}>
          <select aria-label="기준 시각" value={t.before} onChange={(e) => setEarly(early.map((x, j) => (j === i ? { ...x, before: Number(e.target.value) } : x)))}>
            {HOURS.filter((m) => m <= 600).map((m) => <option key={m} value={m}>{hm(m)} 전 시작</option>)}
          </select>
          <span className="pinput">
            <input className="num" type="number" min={0} step={5000} aria-label="할증 금액" value={t.fee} onChange={(e) => setEarly(early.map((x, j) => (j === i ? { ...x, fee: num(e.target.value, 0, 1000000) } : x)))} />
            <span className="muted">원</span>
          </span>
          <button className="btn sm danger" onClick={() => setEarly(early.filter((_, j) => j !== i))}>삭제</button>
        </div>
      ))}
      <div><button className="btn sm ghost" onClick={() => setEarly([...early, { before: 300, fee: 70000 }])}>+ 할증 추가</button></div>
      <h3>취소·환불 규정</h3>
      <p className="note">손님이 예약 신청 전에 이 규정에 [필수] 동의해요. 메뉴·가격 화면에도 보여요. 한 줄에 하나씩 적어 주세요.</p>
      <div className="field"><label htmlFor="s-refund">규정</label>
        <textarea id="s-refund" rows={7} value={s.refund_policy ?? DEFAULT_REFUND_POLICY} onChange={(e) => set("refund_policy", e.target.value)} /></div>
      <h3>약속 문구</h3>
      <p className="note">첫 화면과 예약 완료 화면에 보여요. 비우면 나오지 않아요.</p>
      <div className="field"><label htmlFor="s-promise">문구</label>
        <OneLine id="s-promise" value={s.promise ?? DEFAULT_PROMISE} onChange={(v) => set("promise", v)} /></div>
      <h3>별도 비용 안내</h3>
      <p className="note">메뉴·가격 화면과 예약 신청 화면에 보여요. 한 줄에 하나씩 적어 주세요. 비우면 안내가 나오지 않아요.</p>
      <div className="field"><label htmlFor="s-extra">안내 문구</label>
        <textarea id="s-extra" rows={3} value={s.extra_notice ?? DEFAULT_EXTRA_NOTICE} onChange={(e) => set("extra_notice", e.target.value)} /></div>
      <h3>개인정보</h3>
      <p className="note">손님 화면 아래 &ldquo;개인정보 처리방침&rdquo;에 그대로 보여요. 보관 기간이 지난 예약은 관리자 화면을 열 때 이름·연락처·주소가 자동으로 지워져요.</p>
      <div className="settings">
        <div className="field"><label htmlFor="s-ret">예약 정보 보관 기간 (행사일로부터, 개월)</label><input id="s-ret" type="number" min={1} max={60} value={s.retention_months ?? 12} onChange={(e) => set("retention_months", Math.min(60, Math.max(1, Number(e.target.value) || 1)))} /></div>
        <div className="field"><label htmlFor="s-po">개인정보 보호책임자</label><input id="s-po" value={s.privacy_officer ?? ""} onChange={(e) => set("privacy_officer", e.target.value)} placeholder="예: 대표 홍길동" /></div>
        <div className="field"><label htmlFor="s-pc">문의 연락처</label><input id="s-pc" value={s.privacy_contact ?? ""} onChange={(e) => set("privacy_contact", e.target.value)} placeholder="예: 010-0000-0000 또는 이메일" /></div>
      </div>
      <h3>방문 시간</h3>
      <div className="settings">
        <div className="field"><label htmlFor="s-open">가장 이른 방문</label>
          <select id="s-open" value={s.open_min} onChange={(e) => set("open_min", Number(e.target.value))}>{HOURS.map((m) => <option key={m} value={m}>{hm(m)}</option>)}</select></div>
        <div className="field"><label htmlFor="s-close">시술이 끝나야 하는 시간</label>
          <select id="s-close" value={s.close_min} onChange={(e) => set("close_min", Number(e.target.value))}>{HOURS.map((m) => <option key={m} value={m}>{hm(m)}</option>)}</select></div>
        <div className="field"><label htmlFor="s-buf">예약 사이 이동 시간</label>
          <select id="s-buf" value={s.buffer_min} onChange={(e) => set("buffer_min", Number(e.target.value))}>{[0, 30, 60, 90, 120].map((m) => <option key={m} value={m}>{m}분</option>)}</select></div>
      </div>
      <h3>출장 지역</h3>
      <p className="note">출장비를 비우면 손님 화면에 &ldquo;상담 후 안내&rdquo;로 보여요.</p>
      {s.regions.map((r, i) => (
        <div className="price-row svc-edit" key={r.id}>
          <input className="sname" value={r.name} aria-label="지역 이름" onChange={(e) => setRegion(i, { name: e.target.value })} />
          <span className="pinput">
            <input className="num" type="number" min={0} step={5000} aria-label={`${r.name} 출장비`} value={r.fee ?? ""} placeholder="상담"
              onChange={(e) => setRegion(i, { fee: e.target.value === "" ? null : Math.max(0, Number(e.target.value) || 0) })} />
            <span className="muted">원</span>
          </span>
          <button className="btn sm danger" onClick={() => set("regions", s.regions.filter((_, j) => j !== i))}>삭제</button>
        </div>
      ))}
      <div>
        <button className="btn sm ghost" onClick={() => set("regions", [...s.regions, { id: "r" + Date.now().toString(36), name: "", fee: 0 }])}>+ 지역 추가</button>
      </div>
      <div><button className="btn" disabled={saving} onClick={save}>{saving ? "저장 중…" : "저장"}</button></div>
      <KakaoBox toast={toast} />
      <PasswordBox toast={toast} />
    </section>
  );
}

/** 한 줄 문구지만 길면 줄바꿈해서 전부 보이게 하는 입력칸 (엔터는 띄어쓰기로 바꿔요) */
function OneLine({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + 2 + "px";
  }, [value]);
  return (
    <textarea ref={ref} id={id} className="oneline" rows={1} value={value}
      onChange={(e) => onChange(e.target.value.replace(/\s*\n+\s*/g, " "))}
      onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
  );
}

function PasswordBox({ toast }: { toast: (m: string) => void }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);

  async function change() {
    if (pw.length < 8) return toast("비밀번호는 8자 이상으로 해 주세요");
    if (pw !== pw2) return toast("두 칸의 비밀번호가 달라요");
    setBusy(true);
    const { error } = await sb().auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return toast(/different|same/i.test(error.message) ? "지금 비밀번호와 다른 비밀번호를 넣어 주세요" : "비밀번호를 바꾸지 못했어요. 다시 로그인한 뒤 시도해 주세요");
    setPw(""); setPw2("");
    toast("비밀번호를 바꿨어요. 다음 로그인부터 새 비밀번호를 쓰세요");
  }

  return (
    <>
      <h3>관리자 비밀번호 바꾸기</h3>
      <div className="settings">
        <div className="field"><label htmlFor="s-pw">새 비밀번호</label><input id="s-pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
        <div className="field"><label htmlFor="s-pw2">새 비밀번호 한 번 더</label><input id="s-pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></div>
      </div>
      <div><button className="btn ghost" disabled={busy || !pw} onClick={change}>{busy ? "바꾸는 중…" : "비밀번호 바꾸기"}</button></div>
    </>
  );
}

const KAKAO_RESULT: Record<string, string> = {
  ok: "카카오톡 연결이 끝났어요. 나와의 채팅에 시험 알림이 왔는지 확인해 보세요",
  denied: "카카오 로그인에서 동의를 하지 않아 연결되지 않았어요",
  expired: "연결 시간이 지났어요. '카카오톡 연결하기'를 다시 눌러 주세요",
  token_failed: "카카오 연결에 실패했어요. REST API 키와 리다이렉트 URI, 클라이언트 시크릿을 확인해 주세요",
  no_consent: "연결은 됐지만 '카카오톡 메시지 전송' 동의가 없어요. 동의항목을 켠 뒤 다시 연결해 주세요",
  send_failed: "연결은 됐지만 시험 알림을 보내지 못했어요. '시험 알림 보내기'를 눌러 보세요",
  error: "카카오 연결에 실패했어요. 다시 시도해 주세요",
};

const KAKAO_ERROR: Record<string, string> = {
  reconnect_needed: "카카오 연결이 만료됐어요. '다시 연결하기'를 눌러 주세요",
  no_message_consent: "'카카오톡 메시지 전송' 동의가 없어요. 동의항목을 켠 뒤 다시 연결해 주세요",
  not_connected: "아직 카카오톡이 연결되지 않았어요",
  bad_slot: "다시 시도해 주세요",
  token_KOE010: "클라이언트 시크릿이 틀렸어요. 카카오 REST API 키 화면의 클라이언트 시크릿을 Vercel KAKAO_CLIENT_SECRET에 다시 넣고 Redeploy 해 주세요",
  token_invalid_client: "클라이언트 시크릿이 틀렸어요. 카카오 REST API 키 화면의 클라이언트 시크릿을 Vercel KAKAO_CLIENT_SECRET에 다시 넣고 Redeploy 해 주세요",
  token_KOE101: "REST API 키가 틀렸어요. 카카오 '플랫폼 키 > REST API 키' 값을 Vercel KAKAO_REST_API_KEY에 다시 넣고 Redeploy 해 주세요",
  token_KOE006: "리다이렉트 URI가 안 맞아요. 카카오 REST API 키 화면에 https://rosebeuaty.vercel.app/api/kakao/callback 을 그대로 넣어 주세요",
  token_KOE320: "로그인 확인 코드가 만료됐어요. 다시 연결해 주세요",
  auth_access_denied: "카카오 로그인에서 동의하지 않았어요. 다시 연결해서 동의해 주세요",
  db_update_needed: "데이터베이스 업데이트가 필요해요. 안내받은 SQL을 먼저 실행해 주세요",
};

type KakaoPerson = { slot: number; label: string; connected: boolean; connected_at: string | null; last_sent_at: string | null; last_error: string };
type KakaoStatus = { people: KakaoPerson[]; missing: string[] };

function KakaoBox({ toast }: { toast: (m: string) => void }) {
  const [st, setSt] = useState<KakaoStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");

  async function call(path: string, body?: object) {
    const { data } = await sb().auth.getSession();
    const r = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
      body: JSON.stringify(body ?? {}),
    });
    return r.json().catch(() => ({ error: "error" }));
  }

  async function load(body?: object) {
    setBusy(true);
    const j = await call("/api/kakao/admin", body ?? {});
    setBusy(false);
    if (Array.isArray(j.people)) setSt({ people: j.people, missing: j.missing ?? [] });
    return j;
  }

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("kakao");
    if (q) {
      toast(KAKAO_RESULT[q] ?? KAKAO_RESULT.error);
      window.history.replaceState(null, "", window.location.pathname);
    }
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const people = st?.people ?? [];
  const used = new Set(people.map((p) => p.slot));
  const nextSlot = [1, 2, 3, 4, 5].find((n) => !used.has(n));

  async function start(slot: number, mode: "self" | "invite", label?: string) {
    setBusy(true);
    const j = await call("/api/kakao/connect", { slot, mode, label });
    setBusy(false);
    if (!j.url) {
      return toast(j.error === "missing_env" ? "Vercel 환경 변수가 아직 없어요. 안내대로 먼저 넣어 주세요" : KAKAO_ERROR[j.error] ?? "연결을 시작하지 못했어요. 다시 시도해 주세요");
    }
    if (mode === "self") return void (window.location.href = j.url);
    const who = label || "알림 받는 분";
    const text = `[${who}] 예약 알림을 카카오톡으로 받으려면 아래 링크를 열고 카카오 로그인 후 '카카오톡 메시지 전송'에 동의해 주세요. (오늘 하루만 쓸 수 있어요)\n${j.url}`;
    if (await copyText(text)) toast("초대 링크를 복사했어요. 카톡으로 그분께 보내 주세요");
    else toast("링크를 복사하지 못했어요. 다시 시도해 주세요");
    setName("");
    load();
  }

  async function add(mode: "self" | "invite") {
    const label = name.trim() || (mode === "self" ? "나" : "");
    if (mode === "invite" && !label) return toast("초대할 분의 이름을 먼저 적어 주세요");
    // 같은 이름으로 아직 연결 전인 줄이 있으면 새 줄을 만들지 않고 그 줄을 다시 써요.
    const same = people.find((p) => !p.connected && p.label === label);
    const slot = same?.slot ?? nextSlot;
    if (!slot) return toast("알림은 5명까지 받을 수 있어요. 안 쓰는 줄을 지워 주세요");
    await start(slot, mode, label);
  }

  async function test(p: KakaoPerson) {
    const j = await load({ action: "test", slot: p.slot });
    toast(j.ok ? `${p.label || "이 분"}께 시험 알림을 보냈어요` : KAKAO_ERROR[j.error] ?? "시험 알림을 보내지 못했어요");
  }

  async function remove(p: KakaoPerson) {
    if (!window.confirm(`${p.label || "이 분"}의 카카오톡 알림을 끊을까요?`)) return;
    const j = await load({ action: "disconnect", slot: p.slot });
    if (j.ok) toast("알림을 끊었어요");
  }

  const when = (s: string | null) => (s ? new Date(s).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }) : "");

  return (
    <>
      <h3>카카오톡 예약 알림</h3>
      <p className="note">손님이 예약하면 알림 받는 분들의 카카오톡 &lsquo;나와의 채팅&rsquo;으로 예약 내용을 보내 드려요. 무료예요. 다른 분은 &lsquo;초대 링크 복사&rsquo;로 링크를 보내 그분 휴대폰에서 연결하게 하면 돼요.</p>
      {!st ? (
        <p className="muted">확인 중…</p>
      ) : st.missing.length ? (
        <p className="muted">아직 준비가 안 됐어요. Vercel 환경 변수(KAKAO_REST_API_KEY, SUPABASE_SECRET_KEY)를 먼저 넣어 주세요.</p>
      ) : (
        <>
          {people.length === 0 && <p className="muted">아직 연결된 사람이 없어요.</p>}
          {people.map((p) => (
            <div key={p.slot} style={{ borderTop: "1px solid rgba(0,0,0,.08)", padding: "10px 0" }}>
              <p>
                <b>{p.label || `알림 ${p.slot}`}</b> ·{" "}
                {p.connected ? `연결됨${p.last_sent_at ? ` · 마지막 알림 ${when(p.last_sent_at)}` : p.connected_at ? ` · ${when(p.connected_at)} 연결` : ""}` : "아직 연결 전"}
              </p>
              {p.last_error && (
                <p className="note">⚠️ {KAKAO_ERROR[p.last_error] ?? (p.connected ? `최근 알림을 보내지 못했어요 (${p.last_error})` : `카카오 연결에 실패했어요 (${p.last_error})`)}</p>
              )}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {p.connected && <button className="btn sm ghost" disabled={busy} onClick={() => test(p)}>시험 알림</button>}
                {(!p.connected || p.last_error) && (
                  <button className="btn sm ghost" disabled={busy} onClick={() => start(p.slot, "invite", p.label)}>초대 링크 다시 복사</button>
                )}
                {(!p.connected || p.last_error) && (
                  <button className="btn sm ghost" disabled={busy} onClick={() => start(p.slot, "self", p.label)}>이 휴대폰에서 다시 연결</button>
                )}
                <button className="btn sm ghost" disabled={busy} onClick={() => remove(p)}>{p.connected ? "알림 끊기" : "초대 취소"}</button>
              </div>
            </div>
          ))}
          {nextSlot && (
            <div style={{ borderTop: "1px solid rgba(0,0,0,.08)", paddingTop: 10 }}>
              <div className="field">
                <label htmlFor="k-name">알림 받을 사람 추가 · 이름</label>
                <input id="k-name" value={name} maxLength={20} placeholder={people.length ? "예: 실장님" : "예: 마크"} onChange={(e) => setName(e.target.value)} />
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button className="btn" disabled={busy} onClick={() => add("self")}>이 휴대폰에서 연결</button>
                <button className="btn ghost" disabled={busy} onClick={() => add("invite")}>초대 링크 복사</button>
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
