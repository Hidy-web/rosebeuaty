"use client";
import { useState } from "react";
import { sb } from "@/lib/supabase";
import type { ReviewCode, Service } from "@/lib/types";
import { seoulNow } from "@/lib/time";

const USES = [1, 3, 5, 10];
const DAYS = [7, 14, 30, 90];

export function codeLink(code: string) {
  return `${window.location.origin}/?rv=${encodeURIComponent(code)}`;
}

/** 쓸 수 있는 번호인지, 아니면 왜 끝났는지 */
export function codeState(c: ReviewCode, today = seoulNow().date): { live: boolean; label: string; cls: string } {
  if (c.closed) return { live: false, label: "끝냄", cls: "st-done" };
  if (c.used_count >= c.max_uses) return { live: false, label: c.max_uses > 1 ? `다 씀 (${c.used_count}번)` : "사용함", cls: "st-confirmed" };
  if (c.expires_on < today) return { live: false, label: c.used_count ? `기간 끝남 (${c.used_count}번 씀)` : "기간 끝남 · 쓰지 않음", cls: "st-canceled" };
  const left = Math.round((Date.parse(c.expires_on) - Date.parse(today)) / 86400000);
  const used = c.max_uses > 1 ? `${c.used_count}/${c.max_uses}번 씀` : "사용 전";
  return { live: true, label: `${used} · ${left === 0 ? "오늘까지" : `${left}일 남음`}`, cls: "st-pending" };
}

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

/**
 * 관리자 리뷰 탭 맨 위: 다른 방법(전화·카톡·지인 등)으로 예약받은 손님에게 줄 리뷰 작성 번호를 만들어요.
 * 번호와 링크가 함께 나와요. 손님은 링크를 누르거나 리뷰 화면에서 번호를 넣고 리뷰를 써요.
 */
export default function ReviewCodes({ codes, services, shopName, onChanged, toast }: {
  codes: ReviewCode[] | null;
  services: Service[];
  shopName: string;
  onChanged: () => void;
  toast: (m: string) => void;
}) {
  const [memo, setMemo] = useState("");
  const [label, setLabel] = useState("");
  const [uses, setUses] = useState(1);
  const [days, setDays] = useState(14);
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState<ReviewCode | null>(null);
  const [showOld, setShowOld] = useState(false);
  const [delId, setDelId] = useState<string | null>(null);

  const today = seoulNow().date;
  const list = codes ?? [];
  const live = list.filter((c) => codeState(c, today).live);
  const old = list.filter((c) => !codeState(c, today).live);
  const names = Array.from(new Set(services.filter((s) => !s.deleted).map((s) => s.name)));

  async function create() {
    setBusy(true);
    const { data, error } = await sb().rpc("create_review_code", { p_memo: memo, p_label: label, p_max_uses: uses, p_days: days });
    setBusy(false);
    if (error) return toast(/create_review_code|review_codes/.test(error.message) ? "데이터베이스 업데이트가 필요해요. 안내받은 SQL을 먼저 실행해 주세요" : "번호를 만들지 못했어요. 다시 시도해 주세요");
    setFresh(data as ReviewCode);
    setMemo("");
    setLabel("");
    toast("리뷰 번호를 만들었어요. 링크를 복사해서 보내 주세요");
    onChanged();
  }

  async function copy(text: string, msg: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast(msg);
    } catch {
      window.prompt("아래 내용을 복사해 주세요", text);
    }
  }
  function copyLink(c: ReviewCode) {
    const text = `안녕하세요, ${shopName || "저희"}예요. 이용해 주셔서 감사해요.\n아래 링크를 눌러 짧은 후기를 남겨 주시면 큰 힘이 돼요.\n${codeLink(c.code)}\n(링크가 안 열리면 사이트 리뷰 화면에서 번호 ${c.code} 를 넣어 주세요)`;
    copy(text, "리뷰 요청 문구와 링크를 복사했어요. 문자나 카톡에 붙여넣어 보내 주세요");
  }

  async function close(c: ReviewCode) {
    const { error } = await sb().from("review_codes").update({ closed: true }).eq("id", c.id);
    if (error) return toast("저장하지 못했어요");
    if (fresh?.id === c.id) setFresh(null);
    toast("번호를 끝냈어요. 이제 이 번호로는 리뷰를 쓸 수 없어요");
    onChanged();
  }
  async function del(c: ReviewCode) {
    setDelId(null);
    const { error } = await sb().from("review_codes").delete().eq("id", c.id);
    if (error) return toast("삭제하지 못했어요");
    if (fresh?.id === c.id) setFresh(null);
    toast("번호를 지웠어요. 이 번호로 쓴 리뷰는 그대로 남아요");
    onChanged();
  }

  function row(c: ReviewCode) {
    const s = codeState(c, today);
    return (
      <div className="review" key={c.id}>
        <div className="head">
          <span>
            <b className="num">{c.code}</b> <span className={`pill ${s.cls}`}>{s.label}</span>
          </span>
          <span className="muted num">{md(c.expires_on)}까지</span>
        </div>
        <p className="muted" style={{ margin: "4px 0" }}>
          {c.memo || "메모 없음"}
          {c.service_label && ` · ${c.service_label}`}
          {c.max_uses > 1 && ` · ${c.max_uses}번까지`}
        </p>
        <div className="row-actions">
          {s.live && <button className="btn sm" onClick={() => copyLink(c)}>링크 복사</button>}
          {s.live && <button className="btn sm ghost" onClick={() => copy(c.code, "번호를 복사했어요")}>번호 복사</button>}
          {s.live && <button className="btn sm ghost" onClick={() => close(c)}>끝내기</button>}
          {delId === c.id ? (
            <button className="btn sm danger" onClick={() => del(c)}>정말 지우기</button>
          ) : (
            <button className="btn sm danger" onClick={() => setDelId(c.id)}>지우기</button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="qa">
      <h3 style={{ margin: 0 }}>리뷰 작성 번호 만들기</h3>
      <p className="note" style={{ margin: 0 }}>
        전화·카톡 등 사이트 밖에서 예약받은 손님께 드리는 번호예요. 손님은 링크를 누르거나 리뷰 화면에서 번호를 넣고 리뷰를 써요.
        번호로 쓴 리뷰는 <b>승인</b>을 눌러야 손님 화면에 보이고, 손님 화면에서는 다른 리뷰와 똑같이 보여요.
      </p>
      {codes === null ? (
        <p className="note" style={{ margin: 0 }}>번호 목록을 불러오지 못했어요. 데이터베이스 업데이트(안내받은 SQL)를 먼저 실행해 주세요.</p>
      ) : (
        <>
          <div className="settings">
            <div className="field">
              <label htmlFor="rc-memo">누구에게 주나요 (나만 보는 메모)</label>
              <input id="rc-memo" value={memo} maxLength={60} onChange={(e) => setMemo(e.target.value)} placeholder="예: 김OO님 · 12/7 혼주 메이크업" />
            </div>
            <div className="field">
              <label htmlFor="rc-label">받은 시술 (리뷰에 보여요, 선택)</label>
              <input id="rc-label" value={label} maxLength={60} list="rc-svc" onChange={(e) => setLabel(e.target.value)} placeholder="예: 혼주 메이크업+헤어" />
              <datalist id="rc-svc">{names.map((n) => <option key={n} value={n} />)}</datalist>
            </div>
          </div>
          <div className="field">
            <label>몇 번 쓸 수 있나요</label>
            <div className="filters">
              {USES.map((n) => (
                <button key={n} className="chip" aria-pressed={uses === n} onClick={() => setUses(n)}>{n === 1 ? "1번 (추천)" : `${n}번`}</button>
              ))}
            </div>
            {uses > 1 && <p className="note" style={{ margin: "4px 0 0" }}>여러 번 쓰는 번호는 단체 손님처럼 한 번호를 여러 분께 드릴 때만 써 주세요. 번호가 퍼지면 모르는 사람도 쓸 수 있어요.</p>}
          </div>
          <div className="field">
            <label>쓸 수 있는 기간</label>
            <div className="filters">
              {DAYS.map((n) => (
                <button key={n} className="chip" aria-pressed={days === n} onClick={() => setDays(n)}>{n === 14 ? "14일 (추천)" : `${n}일`}</button>
              ))}
            </div>
          </div>
          <div><button className="btn" disabled={busy} onClick={create}>{busy ? "만드는 중…" : "번호 만들기"}</button></div>

          {fresh && (
            <div className="callout" style={{ margin: 0, display: "grid", gap: 8 }}>
              <div>방금 만든 번호 · {md(fresh.expires_on)}까지{fresh.max_uses > 1 && ` · ${fresh.max_uses}번`}</div>
              <div className="num" style={{ fontSize: "1.4rem", fontWeight: 700, letterSpacing: ".05em" }}>{fresh.code}</div>
              <div className="row-actions">
                <button className="btn sm" onClick={() => copyLink(fresh)}>링크 복사</button>
                <button className="btn sm ghost" onClick={() => copy(fresh.code, "번호를 복사했어요")}>번호 복사</button>
              </div>
              <div className="note" style={{ margin: 0 }}>링크를 카톡으로 보내면 손님은 누르기만 하면 돼요. 번호는 링크가 안 열릴 때 쓰는 예비용이에요.</div>
            </div>
          )}

          <div>
            <h4 style={{ margin: "8px 0 4px" }}>쓸 수 있는 번호 {live.length}개</h4>
            {live.length === 0 && <div className="note">아직 없어요.</div>}
            {live.map(row)}
            {old.length > 0 && (
              <button className="btn sm ghost" style={{ marginTop: 8 }} onClick={() => setShowOld(!showOld)}>
                {showOld ? "끝난 번호 접기" : `끝난 번호 ${old.length}개 보기`}
              </button>
            )}
            {showOld && old.map(row)}
          </div>
        </>
      )}
    </div>
  );
}
