"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { sb, reviewPhotoUrl } from "@/lib/supabase";
import type { Review, ReviewCode } from "@/lib/types";
import type { TabProps } from "./AdminApp";
import ReviewCodes from "./ReviewCodes";

export default function ReviewsTab({ data, reload, toast }: TabProps) {
  const reviews = [...data.reviews].sort((a, b) => Number(!!b.pending) - Number(!!a.pending));
  const pendingCount = reviews.filter((r) => r.pending).length;
  const [photoDel, setPhotoDel] = useState<string | null>(null);
  const [replyId, setReplyId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [delId, setDelId] = useState<string | null>(null);
  // 리뷰 작성 번호 (관리자만 볼 수 있어요). 아직 SQL을 실행하지 않았으면 null
  const [codes, setCodes] = useState<ReviewCode[] | null>([]);
  const loadCodes = useCallback(async () => {
    const { data: rows, error } = await sb().from("review_codes").select("*").order("created_at", { ascending: false });
    setCodes(error ? null : ((rows ?? []) as ReviewCode[]));
  }, []);
  useEffect(() => {
    loadCodes();
  }, [loadCodes, data.reviews]);
  const codeOf = (id: string) => codes?.find((c) => c.review_ids?.includes(id));

  async function update(r: Review, patch: Partial<Review>, msg: string) {
    const { error } = await sb().from("reviews").update(patch).eq("id", r.id);
    if (error) return toast("저장하지 못했어요");
    toast(msg);
    reload();
  }
  async function removePhotos(paths: string[]) {
    if (!paths.length) return true;
    const { error } = await sb().storage.from("review-photos").remove(paths);
    return !error;
  }
  async function delPhoto(r: Review, path: string) {
    setPhotoDel(null);
    if (!(await removePhotos([path]))) return toast("사진을 지우지 못했어요. 다시 시도해 주세요");
    update(r, { photos: (r.photos ?? []).filter((p) => p !== path) }, "사진을 삭제했어요");
  }
  async function del(r: Review) {
    setDelId(null);
    await removePhotos(r.photos ?? []);
    const { error } = await sb().from("reviews").delete().eq("id", r.id);
    if (error) return toast("삭제하지 못했어요");
    toast("리뷰를 삭제했어요");
    reload();
  }

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>리뷰 관리</h2>
        <span className="muted num">전체 {reviews.length}개 · 숨김 {reviews.filter((r) => r.hidden && !r.pending).length}개{pendingCount > 0 && <> · <b>승인 대기 {pendingCount}개</b></>}</span>
      </div>
      <ReviewCodes codes={codes} services={data.services} shopName={data.settings.shop_name} onChanged={loadCodes} toast={toast} />
      <NoticeBox initial={data.settings.review_notice ?? ""} reload={reload} toast={toast} />
      <p className="note">번호로 쓴 리뷰는 관리자 화면에만 <b>번호 리뷰</b> 표시가 붙고, 손님 화면에서는 다른 리뷰와 똑같이 보여요. 숨긴 리뷰는 손님 화면에 보이지 않고 평점 계산에서도 빠져요. 답글을 달면 리뷰 아래에 &ldquo;사장님 답글&rdquo;로 보여요. 사진이 있는 리뷰와 번호로 쓴 리뷰는 <b>승인</b>을 눌러야 손님 화면에 보여요. 사진 오른쪽 위 ×로 사진만 지울 수 있어요.</p>
      <div>
        {reviews.length === 0 && <div className="empty">아직 리뷰가 없어요.</div>}
        {reviews.map((r) => (
          <div key={r.id} className={`review ${r.hidden ? "is-hidden" : ""}`}>
            <div className="head">
              <span>
                <span className="stars">{"★".repeat(r.rating)}<span style={{ color: "var(--line)" }}>{"★".repeat(5 - r.rating)}</span></span>
                {r.service_label && ` · ${r.service_label}`}
                {codeOf(r.id) && <> <span className="pill st-done" title={codeOf(r.id)!.memo}>번호 리뷰 {codeOf(r.id)!.code}{codeOf(r.id)!.memo && ` · ${codeOf(r.id)!.memo}`}</span></>}
                {r.pending ? <> <span className="pill st-pending">승인 대기</span></> : r.hidden && <> <span className="pill st-canceled">숨김</span></>}
              </span>
              <span className="muted num">{r.name} · {r.created_at.slice(5, 10).replace("-", ".")}</span>
            </div>
            <p>{r.body}</p>
            {!!r.photos?.length && (
              <div className="rv-pick">
                {r.photos.map((p, i) => (
                  <div className="rv-thumb" key={p}>
                    <a href={reviewPhotoUrl(p)} target="_blank" rel="noreferrer"><img src={reviewPhotoUrl(p)} alt={`리뷰 사진 ${i + 1}`} loading="lazy" /></a>
                    {photoDel === p ? (
                      <button className="rv-confirm" aria-label="사진 정말 삭제" onClick={() => delPhoto(r, p)}>삭제</button>
                    ) : (
                      <button aria-label={`사진 ${i + 1} 삭제`} title="사진 삭제" onClick={() => setPhotoDel(p)}>×</button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {replyId === r.id ? (
              <>
                <div className="field">
                  <label htmlFor="rp-text">사장님 답글</label>
                  <textarea id="rp-text" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} autoFocus />
                </div>
                <div className="row-actions">
                  <button className="btn sm" onClick={() => { setReplyId(null); update(r, { reply: text.trim() }, text.trim() ? "답글을 저장했어요" : "답글을 지웠어요"); }}>답글 저장</button>
                  <button className="btn sm ghost" onClick={() => setReplyId(null)}>닫기</button>
                </div>
              </>
            ) : (
              <>
                {r.reply && <div className="reply"><b>사장님 답글</b><p>{r.reply}</p></div>}
                <div className="row-actions">
                  {r.pending && <button className="btn sm" onClick={() => update(r, { hidden: false, pending: false }, "리뷰를 승인했어요. 이제 손님 화면에 보여요")}>승인 (공개하기)</button>}
                  <button className="btn sm ghost" onClick={() => { setReplyId(r.id); setText(r.reply); setDelId(null); }}>{r.reply ? "답글 수정" : "답글 달기"}</button>
                  {!r.pending && <button className="btn sm ghost" onClick={() => update(r, { hidden: !r.hidden }, r.hidden ? "리뷰를 다시 보이게 했어요" : "리뷰를 숨겼어요")}>{r.hidden ? "다시 보이기" : "숨기기"}</button>}
                  {delId === r.id ? (
                    <button className="btn sm danger" onClick={() => del(r)}>정말 삭제</button>
                  ) : (
                    <button className="btn sm danger" onClick={() => setDelId(r.id)}>삭제</button>
                  )}
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

/** 손님 리뷰 탭 맨 위에 보이는 안내 문구. 비우면 나오지 않아요. */
function NoticeBox({ initial, reload, toast }: { initial: string; reload: () => Promise<void>; toast: (m: string) => void }) {
  const [v, setV] = useState(initial);
  const [saving, setSaving] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + 2 + "px";
  }, [v]);
  async function save() {
    setSaving(true);
    const { error } = await sb().from("settings").update({ review_notice: v.trim() }).eq("id", 1);
    setSaving(false);
    if (error) return toast(/review_notice/.test(error.message) ? "데이터베이스 업데이트가 필요해요. 안내받은 SQL을 먼저 실행해 주세요" : "저장하지 못했어요. 다시 시도해 주세요");
    toast(v.trim() ? "리뷰 안내 문구를 저장했어요" : "안내 문구를 지웠어요. 손님 화면에 나오지 않아요");
    reload();
  }
  return (
    <div className="qa">
      <div className="field">
        <label htmlFor="rv-notice">손님 리뷰 화면 안내 문구</label>
        <textarea ref={ref} id="rv-notice" rows={2} value={v} maxLength={300} style={{ resize: "none", overflow: "hidden" }}
          placeholder="예: 소중한 후기는 큰 힘이 돼요. 사진 후기를 남겨 주시면 더 감사해요!" onChange={(e) => setV(e.target.value)} />
      </div>
      <p className="note" style={{ margin: 0 }}>손님 리뷰 탭 맨 위에 보여요. 비우고 저장하면 나오지 않아요.</p>
      <div><button className="btn sm" disabled={saving || v === initial} onClick={save}>{saving ? "저장 중…" : "저장"}</button></div>
    </div>
  );
}
