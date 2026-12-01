"use client";
import { useMemo, useState } from "react";
import { sb } from "@/lib/supabase";
import type { Booking } from "@/lib/types";
import { dLabel, durLabel, hm, mergeSpans, tenMinTimes, type Span } from "@/lib/time";
import type { ShopData } from "../useShopData";

const STEP = 10;

/**
 * 하루를 10분 칸으로 보여 주고, 칸을 눌러 손님이 예약할 수 없게 막아요.
 * 예: 8시 예약이 9시에 끝나면 9:00~10:00(이동 시간)을 눌러 막아 두면 일정표에서 그 시간이 비어 있지 않다는 게 보여요. (손님 예약은 막지 않아요)
 * 막은 시간은 '개인 일정(block)'으로 저장돼요.
 */
export default function BlockGrid({ data, day, rows, onClose, onSaved, toast }: {
  data: ShopData; day: string; rows: Booking[]; onClose: () => void; onSaved: () => void; toast: (m: string) => void;
}) {
  const st = data.settings;
  const dayRows = useMemo(() => rows.filter((b) => b.date === day && b.status !== "canceled" && b.status !== "done"), [rows, day]);
  const blocks = useMemo(() => dayRows.filter((b) => b.kind === "block"), [dayRows]);
  const customers = useMemo(() => dayRows.filter((b) => b.kind !== "block"), [dayRows]);

  const lo = Math.floor(Math.min(st.open_min, ...dayRows.map((b) => b.start_min)) / 60) * 60;
  const hi = Math.ceil(Math.max(st.close_min, ...dayRows.map((b) => b.start_min + b.duration_min)) / 60) * 60;

  const cellsOf = (list: Booking[]) => {
    const out = new Set<number>();
    for (const b of list) for (let t = Math.floor(b.start_min / STEP) * STEP; t < b.start_min + b.duration_min; t += STEP) out.add(t);
    return out;
  };
  const original = useMemo(() => cellsOf(blocks), [blocks]);
  const custCells = useMemo(() => {
    const m = new Map<number, Booking>();
    for (const b of customers) for (let t = Math.floor(b.start_min / STEP) * STEP; t < b.start_min + b.duration_min; t += STEP) m.set(t, b);
    return m;
  }, [customers]);

  const [sel, setSel] = useState<Set<number>>(() => new Set(original));
  const [from, setFrom] = useState(customers[0] ? customers[0].start_min + customers[0].duration_min : st.open_min);
  const [to, setTo] = useState((customers[0] ? customers[0].start_min + customers[0].duration_min : st.open_min) + 60);
  const [saving, setSaving] = useState(false);

  const toggle = (t: number) => {
    if (custCells.has(t)) return;
    const next = new Set(sel);
    if (next.has(t)) next.delete(t);
    else next.add(t);
    setSel(next);
  };
  const addRange = (a: number, b: number) => {
    if (b <= a) return toast("끝나는 시간이 시작보다 늦어야 해요");
    const next = new Set(sel);
    let skipped = false;
    for (let t = Math.floor(a / STEP) * STEP; t < b; t += STEP) {
      if (custCells.has(t)) skipped = true;
      else next.add(t);
    }
    setSel(next);
    if (skipped) toast("손님 예약이 있는 칸은 빼고 막았어요");
  };

  const spansOf = (cells: Set<number>): Span[] => mergeSpans([...cells].map((t) => [t, t + STEP] as Span));
  const nextSpans = spansOf(sel);
  const changed = sel.size !== original.size || [...sel].some((t) => !original.has(t));

  async function save() {
    if (!changed) return onClose();
    setSaving(true);
    // 원래 메모(예: 교육, 개인 일정)는 겹치는 새 구간에 이어 붙여요.
    const memoFor = ([a, e]: Span) => blocks.find((b) => b.start_min < e && b.start_min + b.duration_min > a)?.memo?.trim() || "";
    const newRows = nextSpans.map(([a, e]) => {
      const memo = memoFor([a, e]);
      return {
        kind: "block", code: "B" + day.slice(5).replace("-", "") + "-" + Math.random().toString(36).slice(2, 6).toUpperCase(),
        name: memo || "시간 막기", phone: "", items: [], region: "", region_name: "", address: "", event_note: "",
        date: day, start_min: a, duration_min: e - a, subtotal: 0, travel_fee: 0, total: 0, deposit: 0, status: "confirmed", memo,
      };
    });
    // 새 구간을 먼저 넣고, 그다음 예전 구간을 지워요. (중간에 실패해도 막힌 시간이 풀리지 않게)
    if (newRows.length) {
      const { error } = await sb().from("bookings").insert(newRows);
      if (error) {
        setSaving(false);
        return toast("저장하지 못했어요. 다시 시도해 주세요");
      }
    }
    if (blocks.length) {
      const { error } = await sb().from("bookings").delete().in("id", blocks.map((b) => b.id));
      if (error) toast("예전 막은 시간을 지우지 못했어요. 새로고침 후 확인해 주세요");
    }
    setSaving(false);
    toast(nextSpans.length ? "저장했어요. 막은 시간은 손님이 고를 수 없어요" : "막은 시간을 모두 풀었어요");
    onSaved();
  }

  const hours = tenMinTimes(lo, hi - 60).filter((t) => t % 60 === 0);
  const times = tenMinTimes(lo, hi);

  return (
    <div className="add-sched">
      <div className="panel-head">
        <h3 style={{ margin: 0 }}>시간 막기 · {dLabel(day)}</h3>
        <button className="btn sm ghost" onClick={onClose}>닫기</button>
      </div>
      <p className="note" style={{ margin: 0 }}>
        10분 칸을 눌러 막거나 풀 수 있어요. 막은 시간은 일정표에 회색으로 표시돼요. 손님 예약을 막지는 않으니, 겹쳐 들어온 예약은 다른 아티스트에게 나눠 주세요.
      </p>

      {customers.length > 0 && (
        <div className="bg-quick">
          {customers.map((b) => {
            const end = b.start_min + b.duration_min;
            return (
              <div key={b.id} className="bg-quick-row">
                <span className="num"><b>{hm(b.start_min)}–{hm(end)}</b> {b.name}</span>
                <span className="bg-quick-btns">
                  <small className="muted">끝난 뒤</small>
                  {[30, 60, 90].map((m) => (
                    <button key={m} className="chip" onClick={() => addRange(end, end + m)}>+{durLabel(m)}</button>
                  ))}
                </span>
              </div>
            );
          })}
        </div>
      )}

      <div className="bg-range">
        <select aria-label="막기 시작" value={from} onChange={(e) => setFrom(Number(e.target.value))}>{times.map((t) => <option key={t} value={t}>{hm(t)}</option>)}</select>
        <span>부터</span>
        <select aria-label="막기 끝" value={to} onChange={(e) => setTo(Number(e.target.value))}>{times.map((t) => <option key={t} value={t}>{hm(t)}</option>)}</select>
        <span>까지</span>
        <button className="btn sm" onClick={() => addRange(from, to)}>막기</button>
      </div>

      <div className="bg-legend">
        <span><i className="bg-cell cust" /> 손님 예약</span>
        <span><i className="bg-cell on" /> 막은 시간</span>
        <span><i className="bg-cell" /> 예약 가능</span>
      </div>
      <div className="bg-grid">
        {hours.map((h) => (
          <div className="bg-row" key={h}>
            <span className="bg-hour num">{String(Math.floor(h / 60)).padStart(2, "0")}시</span>
            {Array.from({ length: 6 }, (_, i) => {
              const t = h + i * STEP;
              const cust = custCells.get(t);
              const on = sel.has(t);
              const was = original.has(t);
              return (
                <button key={t} className={`bg-cell num${cust ? " cust" : on ? " on" : ""}${on !== was && !cust ? " changed" : ""}`}
                  disabled={!!cust} aria-pressed={on} onClick={() => toggle(t)}
                  aria-label={`${hm(t)}${cust ? ` ${cust.name} 예약` : on ? " 막힘" : " 예약 가능"}`}
                  title={cust ? cust.name : undefined}>
                  :{String(i * STEP).padStart(2, "0")}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      <p className="note num" style={{ margin: 0 }}>
        {nextSpans.length ? <>막을 시간: {nextSpans.map(([a, e]) => `${hm(a)}–${hm(e)}`).join(", ")}</> : "막은 시간이 없어요."}
      </p>
      <div className="row-actions">
        <button className="btn" disabled={saving || !changed} onClick={save}>{saving ? "저장 중…" : "저장"}</button>
        {changed && <button className="btn ghost sm" onClick={() => setSel(new Set(original))}>되돌리기</button>}
        {sel.size > 0 && <button className="btn ghost sm" onClick={() => setSel(new Set())}>모두 풀기</button>}
      </div>
    </div>
  );
}
