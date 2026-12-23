import { cookies } from "next/headers";
import { DEFAULT_LOCALE, isLocale } from "@/lib/i18n/dictionaries";
import LoginForm from "./login-form";

export default async function LoginPage() {
  const jar = await cookies();
  const cookieLocale = jar.get("clinic-locale")?.value;
  const locale = isLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE;
  return <LoginForm locale={locale} />;
}
