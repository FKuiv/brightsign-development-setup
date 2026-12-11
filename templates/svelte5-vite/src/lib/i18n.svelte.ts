import et from "../locales/et.json";
import en from "../locales/en.json";

const messages = { et, en } as const;

export type Locale = keyof typeof messages;
export type TranslationDict = typeof et;

let currentLocale = $state<Locale>("et");

export const i18n = {
  get locale(): Locale {
    return currentLocale;
  },
  setLocale(next: Locale) {
    currentLocale = next;
  },
  get t(): TranslationDict {
    return messages[currentLocale];
  },
};
