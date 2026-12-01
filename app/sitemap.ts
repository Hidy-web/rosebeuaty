import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

// 구글 서치콘솔·네이버 서치어드바이저에 "사이트맵"으로 제출하는 목록이에요. 주소: /sitemap.xml
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/privacy`, changeFrequency: "yearly", priority: 0.2 },
  ];
}
