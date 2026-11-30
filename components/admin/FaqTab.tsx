"use client";
import { useEffect, useRef, useState } from "react";
import { sb } from "@/lib/supabase";
import { faqList, type Faq } from "@/lib/faq";
import type { TabProps } from "./AdminApp";

export default function FaqTab({ data, reload, toast }: TabProps) {
  const [list, setList] = useState<Faq[]>(() => faqList(data.settings.faq).map((f) => ({ ...f })));
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const change = (next: Faq[]) => { setList(next); setDirty(true); };
  const edit = (i: number, patch: Partial<Faq>) => change(list.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    change(next);
  };

  async function save() {
    const clean = list.map((f) => ({ q: f.q.trim(), a: f.a.trim() })).filter((f) => f.q);
    if (clean.some((f) => !f.a)) return toast("답이 비어 있는 질문이 있어요");
    setSaving(true);
    const { error } = await sb().from("settings").update({ faq: clean }).eq("id", 1);
    setSaving(false);
    if (error) return toast(/faq/.test(error.message) ? "데이터베이스 업데이트가 필요해요. 안내받은 SQL을 먼저 실행해 주세요" : "저장하지 못했어요. 다시 시도해 주세요");
    setDirty(false);
    toast("자주 묻는 질문을 저장했어요");
    reload();
  }

  return (
    <section className="panel">
      <h2>자주 묻는 질문</h2>
      <p className="note">손님 첫 화면 아래에 접었다 펴는 목록으로 보여요. ↑↓로 순서를 바꾸고 × 로 지워요. 고친 뒤 &ldquo;저장&rdquo;을 눌러야 손님 화면에 반영돼요.</p>
      {list.length === 0 && <p className="muted">질문이 없어요. 질문이 없으면 손님 화면에 이 칸이 나오지 않아요.</p>}
      {list.map((f, i) => (
        <div className="qa" key={i}>
          <div className="field">
            <label htmlFor={`faq-q-${i}`}>질문 {i + 1}</label>
            <input id={`faq-q-${i}`} value={f.q} maxLength={80} onChange={(e) => edit(i, { q: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor={`faq-a-${i}`}>답</label>
            <AutoText id={`faq-a-${i}`} value={f.a} onChange={(v) => edit(i, { a: v })} />
          </div>
          <div className="qa-ctl">
            <button className="icon-btn" aria-label={`질문 ${i + 1} 위로`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
            <button className="icon-btn" aria-label={`질문 ${i + 1} 아래로`} disabled={i === list.length - 1} onClick={() => move(i, 1)}>↓</button>
            <button className="icon-btn minus" aria-label={`질문 ${i + 1} 지우기`} onClick={() => change(list.filter((_, j) => j !== i))}>×</button>
          </div>
        </div>
      ))}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="btn ghost" onClick={() => change([...list, { q: "", a: "" }])}>+ 질문 추가</button>
        <button className="btn" disabled={saving || !dirty} onClick={save}>{saving ? "저장 중…" : dirty ? "저장" : "저장됨"}</button>
      </div>
    </section>
  );
}

/** 답이 길어도 전부 보이도록 글 길이에 맞춰 높이가 늘어나는 칸 */
function AutoText({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + 2 + "px";
  }, [value]);
  return <textarea ref={ref} id={id} rows={2} value={value} maxLength={600} style={{ resize: "none", overflow: "hidden" }} onChange={(e) => onChange(e.target.value)} />;
}
