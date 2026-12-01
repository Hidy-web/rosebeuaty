import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

// 검색 로봇에게 "손님 화면은 모아 가고, 관리자·서버 주소는 빼 주세요"라고 알려요.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/api/"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
