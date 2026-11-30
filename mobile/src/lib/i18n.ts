// Langues de l'appli : français (langue d'origine), anglais, espagnol.
// Le texte français sert de clé : t("Bonjour") renvoie la traduction dans la langue choisie,
// ou le français si une phrase n'est pas encore traduite. Les variables s'écrivent {nom} :
// t("Bonjour {name}", { name: "Léa" }).
//
// La langue est connue dès le chargement (langue du téléphone, ou celle choisie dans Profil,
// lue de façon synchrone) : on peut donc appeler t() partout, même hors d'un composant.
// Changer de langue enregistre le choix puis relance l'appli.
import { getLocales } from "expo-localization";
import * as SecureStore from "expo-secure-store";
import { DevSettings, Platform } from "react-native";
import { en } from "./i18n/en";
import { es } from "./i18n/es";

export type Lang = "fr" | "en" | "es";
export const LANGS: { code: Lang; label: string }[] = [
  { code: "fr", label: "Français" },
  { code: "en", label: "English" },
  { code: "es", label: "Español" },
];

const STORAGE_KEY = "fidelite.lang";
const DICTS: Record<Lang, Record<string, string>> = { fr: {}, en, es };
const LOCALES: Record<Lang, string> = { fr: "fr-FR", en: "en-GB", es: "es-ES" };

const isLang = (v: unknown): v is Lang => v === "fr" || v === "en" || v === "es";

function readChoice(): Lang | undefined {
  try {
    const v = Platform.OS === "web" ? globalThis.localStorage?.getItem(STORAGE_KEY) : SecureStore.getItem(STORAGE_KEY);
    return isLang(v) ? v : undefined;
  } catch {
    return undefined;
  }
}

function deviceLang(): Lang {
  try {
    for (const l of getLocales()) {
      const code = l.languageCode?.toLowerCase();
      if (isLang(code)) return code;
    }
  } catch {
    // pas de module natif (tests) : français
  }
  return "fr";
}

/** Langue choisie dans Profil, sinon celle du téléphone si elle est proposée, sinon le français. */
export const lang: Lang = readChoice() ?? deviceLang();
/** Code de langue pour Intl (dates, nombres). */
export const locale = LOCALES[lang];

export function t(fr: string, vars?: Record<string, string | number | null | undefined>): string {
  const text = DICTS[lang][fr] ?? fr;
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k] ?? "") : m));
}

/** Enregistre la langue choisie et relance l'appli pour l'appliquer partout. */
export async function setLang(next: Lang) {
  if (next === lang) return;
  if (Platform.OS === "web") {
    globalThis.localStorage?.setItem(STORAGE_KEY, next);
    globalThis.location?.reload();
    return;
  }
  SecureStore.setItem(STORAGE_KEY, next);
  if (__DEV__) {
    DevSettings.reload();
    return;
  }
  const Updates = await import("expo-updates");
  await Updates.reloadAsync();
}
