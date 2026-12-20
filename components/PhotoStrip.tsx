"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { imageUrl } from "@/lib/supabase";
import type { PortfolioItem } from "@/lib/types";

/** 첫 화면에 보여 줄 사진 수. 나머지는 '포트폴리오 전체 보기'에서 봐요. */
const STRIP_MAX = 10;

/**
 * 첫 화면 사진 줄: 손가락으로 좌우로 넘기고, PC에서는 화살표 버튼으로 넘겨요.
 * 사진을 누르면 크게 보기가 열리고, 맨 끝 칸은 포트폴리오 탭으로 이동해요.
 */
export default function PhotoStrip({
  items,
  catName,
  onSeeAll,
}: {
  items: PortfolioItem[];
  catName: (id: string | null) => string;
  onSeeAll: () => void;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const shown = items.slice(0, STRIP_MAX);

  const update = useCallback(() => {
    const el = rowRef.current;
    if (!el) return;
    setAtStart(el.scrollLeft <= 4);
    setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [update, shown.length]);

  if (!shown.length) return null;

  const move = (dir: 1 | -1) => {
    const el = rowRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: "smooth" });
  };

  return (
    <section className="strip" aria-label="작업 사진">
      <div className="strip-head">
        <div>
          <p className="strip-en">Portfolio</p>
          <h2>작업 사진</h2>
        </div>
        <button className="strip-all" onClick={onSeeAll}>
          전체 보기 →
        </button>
      </div>
      <div className="strip-wrap">
        <div className="strip-row" ref={rowRef} onScroll={update}>
          {shown.map((p, i) => (
            <button key={p.id} className="strip-card" onClick={() => setOpen(i)} aria-label={`${p.title || "작업 사진"} 크게 보기`}>
              <span className="strip-photo">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={imageUrl(p.image_path)} alt={p.title} loading="lazy" decoding="async" />
              </span>
              {catName(p.category_id) && <span className="strip-tag">{catName(p.category_id)}</span>}
            </button>
          ))}
          <button className="strip-card strip-more" onClick={onSeeAll}>
            <span className="strip-photo">
              <span className="en">More</span>
              <span className="t">포트폴리오
                <br />
                전체 보기 →</span>
            </span>
          </button>
        </div>
        <button className="strip-arrow prev" onClick={() => move(-1)} disabled={atStart} aria-label="이전 사진">
          ‹
        </button>
        <button className="strip-arrow next" onClick={() => move(1)} disabled={atEnd} aria-label="다음 사진">
          ›
        </button>
      </div>
      {open !== null && <PhotoViewer items={shown} start={open} catName={catName} onClose={() => setOpen(null)} />}
    </section>
  );
}

/** 사진 크게 보기: 좌우로 밀거나 화살표(키보드 ←→)로 넘기고, ✕나 Esc로 닫아요. */
export function PhotoViewer({
  items,
  start,
  catName,
  onClose,
}: {
  items: PortfolioItem[];
  start: number;
  catName: (id: string | null) => string;
  onClose: () => void;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(start);

  const go = useCallback((i: number) => {
    const el = rowRef.current;
    if (!el) return;
    const n = Math.max(0, Math.min(items.length - 1, i));
    el.scrollTo({ left: n * el.clientWidth, behavior: "smooth" });
  }, [items.length]);

  useEffect(() => {
    const el = rowRef.current;
    if (el) el.scrollLeft = start * el.clientWidth;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [start]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") go(idx + 1);
      else if (e.key === "ArrowLeft") go(idx - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [idx, go, onClose]);

  const onScroll = () => {
    const el = rowRef.current;
    if (el && el.clientWidth) setIdx(Math.round(el.scrollLeft / el.clientWidth));
  };
  const cur = items[idx];

  return createPortal(
    <div className="viewer" role="dialog" aria-modal="true" aria-label="사진 크게 보기">
      <div className="viewer-top">
        <span className="num">
          {idx + 1} / {items.length}
        </span>
        <button className="viewer-close" onClick={onClose} aria-label="닫기" autoFocus>
          ✕
        </button>
      </div>
      <div className="viewer-row" ref={rowRef} onScroll={onScroll}>
        {items.map((p, i) => (
          <div className="viewer-slide" key={p.id} onClick={(e) => e.target === e.currentTarget && onClose()}>
            {/* 지금 사진과 바로 옆 사진만 불러와서 가볍게 */}
            {Math.abs(i - idx) <= 1 && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={imageUrl(p.image_path)} alt={p.title} decoding="async" />
            )}
          </div>
        ))}
      </div>
      {cur && (cur.title || catName(cur.category_id)) && (
        <p className="viewer-cap">
          {catName(cur.category_id) && <span>{catName(cur.category_id)}</span>}
          {cur.title}
        </p>
      )}
      <button className="strip-arrow prev viewer-arrow" onClick={() => go(idx - 1)} disabled={idx === 0} aria-label="이전 사진">
        ‹
      </button>
      <button className="strip-arrow next viewer-arrow" onClick={() => go(idx + 1)} disabled={idx === items.length - 1} aria-label="다음 사진">
        ›
      </button>
    </div>,
    document.body,
  );
}
