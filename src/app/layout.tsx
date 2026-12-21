import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./studio.css";
import { LearnOSProvider } from "@/components/providers/learnos-provider";
import { AppShell } from "@/components/layout/app-shell";

export const metadata: Metadata = {
  title: "LearnOS · 个人学习与执行监督系统",
  description:
    "以长期成长目标为导向、学习计划为基础、主动监督为手段、成果验收为标准的 PC 与手机互通个人学习管理系统",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "LearnOS",
  },
  other: {
    "mobile-web-app-capable": "yes",
    "apple-mobile-web-app-capable": "yes",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f6fb" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b0e" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <LearnOSProvider>
          <AppShell>{children}</AppShell>
        </LearnOSProvider>
      </body>
    </html>
  );
}
