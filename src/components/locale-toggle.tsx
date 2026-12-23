"use client";

import { useSyncExternalStore } from "react";

function subscribeLang(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["lang"],
  });
  return () => observer.disconnect();
}

function getLang(): string {
  return document.documentElement.lang || "ar";
}

function getServerLang(): string {
  return "ar";
}

export default function LocaleToggle() {
  const lang = useSyncExternalStore(subscribeLang, getLang, getServerLang);
  const next = lang === "ar" ? "en" : "ar";

  function toggle() {
    document.cookie = `clinic-locale=${next}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
    try {
      localStorage.setItem("clinic-locale", next);
    } catch {
      /* private mode */
    }
    const { pathname, search } = window.location;
    const segments = pathname.split("/").filter(Boolean);
    const hasLocalePrefix = segments[0] === "ar" || segments[0] === "en";
    const rest = hasLocalePrefix ? segments.slice(1) : segments;
    const target = `/${next}${rest.length ? `/${rest.join("/")}` : ""}${search}`;
    // Full reload: the root layout renders lang/dir from the cookie.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- locale switch needs a document reload
    window.location.assign(target);
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={next === "en" ? "Switch to English" : "التبديل للعربية"}
      className="rounded-full bg-white/70 px-3 py-1.5 text-sm font-medium text-slate-700 ring-1 ring-slate-200 backdrop-blur hover:bg-white dark:bg-slate-800/70 dark:text-slate-200 dark:ring-slate-700 dark:hover:bg-slate-800"
    >
      <span dir="ltr">{lang === "ar" ? "EN" : "عربي"}</span>
    </button>
  );
}
