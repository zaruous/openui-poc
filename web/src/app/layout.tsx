import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Confluence Insight · OpenUI",
  description: "Confluence 자료를 agy가 조사하고 OpenUI로 대시보드를 그리는 PoC",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
