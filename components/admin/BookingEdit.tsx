"use client";
import { useState } from "react";
import { sb } from "@/lib/supabase";
import { STATUS_LABEL, type Booking } from "@/lib/types";
import { hm, stepTimes } from "@/lib/time";

/**
 * 예약·일정을 고치는 칸이에요. 날짜, 시간, 이름, 연락처, 주소, 메모, 상태를 바꿀 수 있어요.
 * 금액(총액·예약금)은 바꾸지 않아요.
 */
export default function BookingEdit({ b, rows, toast, onClose, onSaved }: {
  b: Booking; rows: Booking[]; toast: (m: string) => void; onClose: () => void; onSaved: () => void;
}) {
  const block = b.kind === "block";
  const [date, setDate] = useState(b.date);
  const [start, setStart] = useState(b.start_min);
  const [end, setEnd] = useState(b.start_min + b.duration_min);
  const [name, setName] = useState(b.name);
  const [phone, setPhone] = useState(b.phone ?? "");
  const [address, setAddress] = useState(b.address ?? "");
  const [eventNote, setEventNote] = useState(b.event_note ?? "");
  const [memo, setMemo] = useState(b.memo ?? "");
  const [status, setStatus] = useState<Booking["status"]>(b.status);
  const [saving, setSaving] = useState(false);

  // 5분 단위 (손님이 5분 단위로 적은 시간도 그대로 보이게), 04:00 ~ 23:00
  const times = stepTimes(240, 1380, 5);
  const opts = (cur: number) => (times.includes(cur) ? times : [...times, cur].sort((x, y) => x - y));
  const clash = rows.filter((x) => x.id !== b.id && x.date === date && x.status !== "canceled" && start < x.start_min + x.duration_min && end > x.start_min);

  async function save() {
    if (!date) return toast("날짜를 골라 주세요");
    if (end <= start) return toast("끝나는 시간이 시작보다 늦어야 해요");
    if (!name.trim()) return toast(block ? "일정 이름을 적어 주세요" : "이름을 적어 주세요");
    const timeChanged = date !== b.date || start !== b.start_min || end !== b.start_min + b.duration_min;
    const patch: Partial<Booking> = { date, start_min: start, duration_min: end - start, name: name.trim(), memo: memo.trim() };
    if (!block) Object.assign(patch, { phone: phone.trim(), address: address.trim(), event_note: eventNote.trim(), status });
    if (!block && timeChanged) patch.time_fixed = true;
    setSaving(true);
    const { data: done, error } = await sb().from("bookings").update(patch).eq("id", b.id).select("id");
    setSaving(false);
    if (error || !done?.length) return toast("저장하지 못했어요. 다시 시도해 주세요");
    toast("고친 내용을 저장했어요");
    onSaved();
  }

  return (
    <div className="time-edit">
      <b>{block ? "일정 수정" : "예약 수정"}</b>
      <Field label="날짜">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <div className="bg-range">
        <select aria-label="시작 시간" value={start} onChange={(e) => setStart(Number(e.target.value))}>{opts(start).map((t) => <option key={t} value={t}>{hm(t)}</option>)}</select>
        <span>{block ? "부터 ~" : "도착 ~"}</span>
        <select aria-label="끝나는 시간" value={end} onChange={(e) => setEnd(Number(e.target.value))}>{opts(end).map((t) => <option key={t} value={t}>{hm(t)}</option>)}</select>
        <span>{block ? "까지" : "마무리"}</span>
      </div>
      {clash.length > 0 && <p className="err" style={{ margin: 0 }}>겹치는 일정: {clash.map((x) => `${hm(x.start_min)} ${x.name}`).join(", ")}. 그래도 저장할 수 있어요.</p>}
      <Field label={block ? "일정 이름" : "이름"}>
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      {!block && (
        <>
          <Field label="연락처">
            <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </Field>
          <Field label="주소">
            <input value={address} onChange={(e) => setAddress(e.target.value)} />
          </Field>
          <Field label="행사">
            <input value={eventNote} onChange={(e) => setEventNote(e.target.value)} placeholder="예: 12시 예식" />
          </Field>
          <Field label="상태">
            <select value={status} onChange={(e) => setStatus(e.target.value as Booking["status"])}>
              {(Object.keys(STATUS_LABEL) as Booking["status"][]).map((k) => <option key={k} value={k}>{STATUS_LABEL[k]}</option>)}
            </select>
          </Field>
        </>
      )}
      <Field label="메모">
        <input value={memo} onChange={(e) => setMemo(e.target.value)} />
      </Field>
      {!block && <p className="note" style={{ margin: 0 }}>금액(총액·예약금)은 여기서 바뀌지 않아요.</p>}
      <div className="row-actions">
        <button className="btn sm" disabled={saving} onClick={save}>{saving ? "저장 중…" : "저장"}</button>
        <button className="btn sm ghost" onClick={onClose}>닫기</button>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="field"><label style={{ display: "grid", gap: 4 }}>{label}{children}</label></div>;
}
