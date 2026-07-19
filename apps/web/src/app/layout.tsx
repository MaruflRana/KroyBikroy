import type { Metadata } from "next";
import type { ReactNode } from "react";

import "./globals.css";

export const metadata: Metadata = {
  title: { default: "KroyBikroy", template: "%s · KroyBikroy" },
  description: "A bilingual public marketplace foundation for Bangladesh.",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html data-scroll-behavior="smooth" lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
