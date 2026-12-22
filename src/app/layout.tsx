import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "نظام إدارة العيادات",
  description:
    "نظام SaaS عام لإدارة العيادات بجميع تخصصاتها: مواعيد وسجل طبي وتذكيرات مع عزل كامل بين العيادات.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
