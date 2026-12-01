import type { Metadata } from "next";
import GuestApp from "@/components/GuestApp";
import Shell from "@/components/Shell";
import { AREA, BRAND, SEO_DESCRIPTION, SITE_URL } from "@/lib/seo";

export const metadata: Metadata = { alternates: { canonical: "/" } };

// 검색 로봇이 읽는 가게 정보(구조화 데이터). 매장 없이 찾아가는 출장 서비스라 주소 대신 다니는 지역만 적어요.
const jsonLd = {
  "@context": "https://schema.org",
  "@type": "BeautySalon",
  name: BRAND,
  description: SEO_DESCRIPTION,
  url: SITE_URL,
  image: `${SITE_URL}/og.png`,
  areaServed: AREA,
  priceRange: "₩₩",
  makesOffer: ["출장 혼주 메이크업", "혼주 헤어 스타일링", "하객 헤어메이크업", "상견례·돌잔치·촬영 메이크업"].map((name) => ({
    "@type": "Offer",
    itemOffered: { "@type": "Service", name, areaServed: AREA },
  })),
};

export default function Home() {
  return (
    <Shell active="guest">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <GuestApp />
      {/* 예약 화면은 휴대폰에서 그려지기 때문에, 검색 로봇도 바로 읽을 수 있게 소개 글을 여기 따로 둬요. */}
      <section className="seo-about" aria-labelledby="about-title">
        <h2 id="about-title">{AREA} 출장 혼주 메이크업, 로즈</h2>
        <p>
          신랑·신부 어머님의 혼주 메이크업과 한복·예복에 어울리는 행사용 헤어 스타일링을 전문으로 해요.
          매장으로 오실 필요 없이 댁이나 예식장, 행사장 등 원하시는 곳으로 직접 찾아가요.
        </p>
        <p>
          하객 메이크업, 상견례 메이크업, 돌잔치·촬영 등 행사 헤어메이크업도 함께 예약하실 수 있어요.
          여러 분이 함께 준비하셔도 한 번에 예약돼요.
        </p>
      </section>
    </Shell>
  );
}
