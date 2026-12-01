// 검색(구글·네이버)과 카톡 공유 미리보기에 쓰는 글자들을 한곳에 모았어요.
// 활동 지역이 바뀌면 AREA 만 고치면 제목·설명·소개 글에 함께 바뀌어요.

/** 사이트 주소. 내 도메인을 사면 Vercel 환경변수 NEXT_PUBLIC_SITE_URL 에 새 주소를 넣어요. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://rosebeuaty.vercel.app").replace(/\/+$/, "");

export const BRAND = "로즈 출장 헤어·메이크업";

/** 주로 다니는 지역. 손님이 "○○ 출장 메이크업"처럼 검색할 때 쓰는 말이에요. */
export const AREA = "서울";

export const SEO_TITLE = `${AREA} 출장 혼주 메이크업 · 하객 헤어메이크업 | 로즈`;

export const SEO_DESCRIPTION =
  `${AREA} 출장 혼주 메이크업 전문. 신랑·신부 어머님 혼주 메이크업과 행사용 헤어 스타일링, ` +
  `하객·상견례·돌잔치·촬영 메이크업까지 원하는 곳으로 찾아가요. 날짜·시간을 고르고 바로 예약하세요.`;

export const SEO_KEYWORDS = [
  "출장 혼주 메이크업",
  `${AREA} 혼주 메이크업`,
  "혼주 헤어메이크업",
  "혼주 메이크업 출장",
  "신부 어머님 메이크업",
  "신랑 어머님 메이크업",
  "출장 헤어메이크업",
  "하객 메이크업",
  "상견례 메이크업",
  "돌잔치 메이크업",
  "행사 헤어 스타일링",
  "방문 메이크업",
];
