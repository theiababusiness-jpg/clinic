import type { Metadata } from "next";
import { cookies } from "next/headers";
import Script from "next/script";
import type { ReactNode } from "react";
import {
  DEFAULT_LOCALE,
  dirFor,
  isLocale,
} from "@/lib/i18n/dictionaries";
import "./globals.css";

// Locale comes from a cookie, so the root layout is request-time rendered.
export const instant = false;

export const metadata: Metadata = {
  title: "نظام إدارة العيادات",
  description:
    "نظام SaaS عام لإدارة العيادات بجميع تخصصاتها: مواعيد وسجل طبي وتذكيرات مع عزل كامل بين العيادات.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const jar = await cookies();
  const cookieLocale = jar.get("clinic-locale")?.value;
  const locale = isLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE;

  return (
    <html lang={locale} dir={dirFor(locale)} suppressHydrationWarning>
      <body>
        <Script id="theme-init" strategy="beforeInteractive">
          {`(function(){try{var t=localStorage.getItem('clinic-theme');if(t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.classList.add('dark')}}catch(e){}})()`}
        </Script>
        {children}
      </body>
    </html>
  );
}
