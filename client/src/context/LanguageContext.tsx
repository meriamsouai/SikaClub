import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { translations, type Locale, type Messages } from "../i18n/translations";

type LanguageContextValue = {
  locale: Locale;
  messages: Messages;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    document.documentElement.lang = "fr";
    document.title = translations.meta.title;
  }, []);

  const value = useMemo<LanguageContextValue>(
    () => ({
      locale: "fr",
      messages: translations,
    }),
    [],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error("useLanguage must be used within LanguageProvider");
  }
  return context;
}
