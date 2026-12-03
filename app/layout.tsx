import type { Metadata } from "next";
import { PUBLIC_SITE_ORIGIN } from "./site-origin";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const origin = PUBLIC_SITE_ORIGIN;
  const title = "阿德小厨房";
  const description = "今晚不讲客套，只讲火候。点进来挑今晚想吃的菜。";
  // Bump the query version so WeChat refreshes its cached share card immediately.
  const shareImage = `${origin}/wechat-share.jpg?v=20261203-warm-bowl`;
  const shareImageMetadata = {
    url: shareImage,
    ...(shareImage.startsWith("https://") ? { secureUrl: shareImage } : {}),
    type: "image/jpeg",
    width: 800,
    height: 800,
    alt: "阿德小厨房 · 深炭暖碗木箸封面",
  };
  return {
    metadataBase: new URL(origin),
    title,
    description,
    manifest: "/manifest.webmanifest",
    icons: {
      icon: [{ url: "/icon.png?v=20261204-warm-bowl", type: "image/png", sizes: "512x512" }],
      apple: [{ url: "/apple-icon.png?v=20261204-warm-bowl", type: "image/png", sizes: "180x180" }],
    },
    appleWebApp: { capable: true, title: "阿德小厨房", statusBarStyle: "black-translucent" },
    alternates: { canonical: origin },
    openGraph: {
      title,
      description,
      type: "website",
      siteName: "阿德小厨房",
      locale: "zh_CN",
      url: origin,
      images: [shareImageMetadata],
    },
    twitter: { card: "summary_large_image", title, description, images: [{ url: shareImage, alt: "阿德小厨房私房菜单" }] },
    other: { image: shareImage },
  };
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-CN"><body>{children}</body></html>;
}
