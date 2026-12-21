"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { imageUrl } from "@/lib/supabase";
import type { PortfolioItem } from "@/lib/types";

/** 대문에서 돌아가는 사진 수(포트폴리오 맨 앞부터). 관리자 화면에서 사진 순서를 바꾸면 대문 사진도 바뀌어요. */
export const HERO_MAX = 5;
/** 손님이 가만히 있으면 몇 초마다 다음 사진으로 넘어갈지 */
const AUTO_SEC = 4;
/** 손님이 직접 넘기거나 만지면 자동 넘김을 몇 초 쉬었다가 다시 시작할지 */
const PAUSE_SEC = 8;

/**
 * 대문(예약하기 버튼 위) 아치 사진 슬라이드.
 * 손가락으로 좌우로 넘기거나 점을 누르고, 가만히 두면 AUTO_SEC초마다 다음 사진으로 넘어가요.
 * 사진을 누르면 크게 보기가 열려요.
 */
export default function HeroSlider({
  items,
  catName,
}: {
  items: PortfolioItem[];
  catName: (id: string | null) => string;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const pauseUntil = useRef(0);
  const shown = items.slice(0, HERO_MAX);
  const n = shown.length;

  const go = useCallback((i: number) => {
    const el = rowRef.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  }, []);

  const pause = () => {
    pauseUntil.current = Date.now() + PAUSE_SEC * 1000;
  };

  // 자동 넘김: 화면이 안 보이거나, 크게 보기 중이거나, 손님이 방금 만졌으면 쉬어요.
  useEffect(() => {
    if (n < 2) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setInterval(() => {
      if (document.hidden || open !== null || Date.now() < pauseUntil.current) return;
      const el = rowRef.current;
      if (!el || !el.clientWidth) return;
      const cur = Math.round(el.scrollLeft / el.clientWidth);
      go(cur + 1 >= n ? 0 : cur + 1);
    }, AUTO_SEC * 1000);
    return () => window.clearInterval(t);
  }, [n, open, go]);

  const onScroll = () => {
    const el = rowRef.current;
    if (el && el.clientWidth) setIdx(Math.round(el.scrollLeft / el.clientWidth));
  };

  if (!n)
    return <div className="hero-photo" style={{ background: "linear-gradient(160deg,#F2DCE2,#E7C9D1)" }} />;

  return (
    <div className="hero-slider" aria-roledescription="carousel" aria-label="작업 사진">
      <div className="hero-photo" onPointerDown={pause} onMouseEnter={pause} onWheel={pause}>
        <div className="hero-row" ref={rowRef} onScroll={onScroll} onTouchStart={pause}>
          {shown.map((p, i) => (
            <button key={p.id} className="hero-slide" onClick={() => setOpen(i)}
              aria-label={`${i + 1}번째 사진${p.title ? ` ${p.title}` : ""} 크게 보기`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imageUrl(p.image_path)} alt={p.title || "대표 사진"} loading={i === 0 ? "eager" : "lazy"} decoding="async" />
            </button>
          ))}
        </div>
      </div>
      {n > 1 && (
        <div className="hero-dots" role="group" aria-label="사진 고르기">
          {shown.map((p, i) => (
            <button key={p.id} aria-label={`${i + 1}번째 사진`} aria-current={i === idx}
              onClick={() => { pause(); go(i); }} />
          ))}
        </div>
      )}
      {open !== null && <PhotoViewer items={shown} start={open} catName={catName} onClose={() => { pause(); setOpen(null); }} />}
    </div>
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
