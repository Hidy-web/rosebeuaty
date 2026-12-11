// 포트폴리오 사진에 넣는 저작권 표시(워터마크) 설정이에요.
// 문구나 모양을 바꾸고 싶으면 이 파일의 WATERMARK 값만 고치면 돼요.
export const WATERMARK = {
  /** 사진에 들어갈 문구 */
  text: "ROSE BEAUTY",
  /** 로고 그림을 쓰려면 public 폴더에 넣고 경로를 적어요. 예: "/watermark-logo.png" (비워두면 문구를 써요) */
  logoUrl: "",
  /** 사진 폭 대비 워터마크 폭 (0.24 = 24%) */
  widthRatio: 0.24,
  /** 진하기 (0 = 안 보임, 1 = 완전 진함) */
  opacity: 0.6,
  /** 구석에서 떨어진 거리 (사진 짧은 변 대비) */
  marginRatio: 0.03,
  /** 글자 색 */
  color: "#FFFFFF",
  /**
   * 손님 화면은 사진을 세로 4:5(대표 사진은 약 0.79)로 가운데만 잘라서 보여줘요.
   * 워터마크가 잘려 나가지 않도록, 이 비율로 잘렸을 때도 보이는 자리 안에 넣어요.
   */
  safeAspect: 0.79,
  /** 글꼴 (사이트에서 쓰는 영문 글꼴) */
  font: '"Cormorant Garamond", Georgia, "Times New Roman", serif',
};

function loadLogo(url: string): Promise<HTMLImageElement | null> {
  return new Promise((ok) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => ok(null); // 로고를 못 읽으면 문구로 대신해요
    im.src = url;
  });
}

/** 캔버스(이미 사진이 그려진 상태)의 오른쪽 아래(손님 화면에서 잘리지 않는 자리)에 워터마크를 그려요. */
export async function drawWatermark(c: HTMLCanvasElement): Promise<void> {
  const ctx = c.getContext("2d");
  if (!ctx) return;
  const W = WATERMARK;
  // 가운데를 safeAspect 비율로 잘랐을 때 남는 영역(손님 화면에 실제로 보이는 부분)
  let vw = c.width;
  let vh = c.height;
  if (vw / vh > W.safeAspect) vw = vh * W.safeAspect;
  else vh = vw / W.safeAspect;
  const right = (c.width + vw) / 2;
  const bottom = (c.height + vh) / 2;
  const targetW = vw * W.widthRatio;
  const margin = Math.min(vw, vh) * W.marginRatio;

  ctx.save();
  ctx.globalAlpha = W.opacity;
  // 밝은 배경·어두운 배경 모두에서 읽히도록 은은한 그림자
  ctx.shadowColor = "rgba(0,0,0,0.9)";
  ctx.shadowBlur = Math.max(2, targetW * 0.04);
  ctx.shadowOffsetY = Math.max(1, targetW * 0.006);

  const logo = W.logoUrl ? await loadLogo(W.logoUrl) : null;
  if (logo && logo.naturalWidth > 0) {
    const h = (targetW * logo.naturalHeight) / logo.naturalWidth;
    ctx.drawImage(logo, right - margin - targetW, bottom - margin - h, targetW, h);
  } else {
    // 글꼴이 아직 안 받아졌으면 잠깐 기다려요 (실패해도 기본 글꼴로 그려요)
    try {
      await document.fonts?.load(`italic 500 40px ${W.font}`, W.text);
    } catch {}
    const spacing = 0.12; // 글자 사이 간격 (글자 크기 대비)
    const measure = (px: number) => {
      ctx.font = `italic 500 ${px}px ${W.font}`;
      return ctx.measureText(W.text).width + spacing * px * (W.text.length - 1);
    };
    // 기준 크기 100px로 재서 목표 폭에 맞게 글자 크기를 정해요
    const px = Math.max(10, (100 * targetW) / measure(100));
    measure(px);
    ctx.fillStyle = W.color;
    ctx.textBaseline = "alphabetic";
    let x = right - margin - (ctx.measureText(W.text).width + spacing * px * (W.text.length - 1));
    const y = bottom - margin - px * 0.12;
    for (const ch of W.text) {
      ctx.fillText(ch, x, y);
      x += ctx.measureText(ch).width + spacing * px;
    }
  }
  ctx.restore();
}
