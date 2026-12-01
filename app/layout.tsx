import type { Metadata, Viewport } from "next";
import "./globals.css";
import { BRAND, SEO_DESCRIPTION, SEO_KEYWORDS, SEO_TITLE, SITE_URL } from "@/lib/seo";

// 구글·네이버 '사이트 소유 확인' 코드. Vercel 환경변수에 넣으면 이 자리에 들어가요.
// <meta ... content="코드"> 를 통째로 붙여 넣어도 content 값만 골라 써요.
function verifyCode(v?: string) {
  const t = (v ?? "").trim();
  return t.match(/content=["']([^"']+)["']/)?.[1] ?? t;
}
const googleCode = verifyCode(process.env.GOOGLE_SITE_VERIFICATION);
const naverCode = verifyCode(process.env.NAVER_SITE_VERIFICATION);

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: SEO_TITLE,
  description: SEO_DESCRIPTION,
  keywords: SEO_KEYWORDS,
  applicationName: BRAND,
  openGraph: {
    type: "website",
    locale: "ko_KR",
    siteName: BRAND,
    title: SEO_TITLE,
    description: SEO_DESCRIPTION,
    url: "/",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: `${BRAND} · 혼주 메이크업` }],
  },
  twitter: { card: "summary_large_image", title: SEO_TITLE, description: SEO_DESCRIPTION, images: ["/og.png"] },
  verification: {
    ...(googleCode ? { google: googleCode } : {}),
    ...(naverCode ? { other: { "naver-site-verification": naverCode } } : {}),
  },
  formatDetection: { telephone: false },
  appleWebApp: { capable: true, title: "로즈 예약", statusBarStyle: "default" },
  icons: { icon: "/icon.svg", apple: "/icon-192.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#FBF7F2",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Gowun+Batang:wght@400;700&family=Noto+Sans+KR:wght@400;500;700&family=Cormorant+Garamond:ital,wght@1,500&display=swap"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
