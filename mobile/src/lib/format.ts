// Formats d'affichage (dates, nombres) dans la langue de l'appli.
import { locale, t } from "./i18n";

const dateFmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" });
const dateTimeFmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const numberFmt = new Intl.NumberFormat(locale);

// Le français utilise une espace fine insécable (U+202F) que la police Geist ne dessine pas :
// les chiffres se collaient (« 1222 » au lieu de « 1 222 »). On la remplace par une espace insécable classique.
const spaces = (s: string) => s.replace(/[  ]/g, " ");

export const formatNumber = (n: number) => spaces(numberFmt.format(n));
export const formatDate = (iso: string) => spaces(dateFmt.format(new Date(iso)));
export const formatDateTime = (iso: string) => spaces(dateTimeFmt.format(new Date(iso)));

/** "aujourd'hui", "hier", "il y a 3 j", sinon la date. */
export function formatRelative(iso: string | undefined, now = new Date()) {
  if (!iso) return t("jamais");
  const d = new Date(iso);
  const days = Math.floor((startOfDay(now) - startOfDay(d)) / 86400_000);
  if (days <= 0) return t("aujourd'hui");
  if (days === 1) return t("hier");
  if (days < 7) return t("il y a {days} j", { days });
  return formatDate(iso);
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/**
 * "3 tampons". Les mots passés sont en français et traduits ici :
 * plural(n, "tampon") ou plural(n, "passage est gardé", "passages sont gardés").
 */
export const plural = (n: number, one: string, many = `${one}s`) => `${formatNumber(n)} ${t(n > 1 ? many : one)}`;

export function describeOp(kind: "stamp" | "points" | "reward", amount: number) {
  if (kind === "reward") return t("Récompense utilisée");
  if (kind === "stamp") return `+${plural(amount, "tampon")}`;
  return `+${plural(amount, "point")}`;
}

/** "03-12" → "12 mars" (ou "12 March", "12 de marzo") */
export function formatBirthday(mmdd: string) {
  const [m, d] = mmdd.split("-").map(Number);
  if (!m || !d) return "";
  const text = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2000, m - 1, d)));
  return locale.startsWith("fr") && d === 1 ? text.replace(/^1 /, "1er ") : text;
}

/**
 * Phrase au singulier ou au pluriel selon n, avec {n} remplacé par le nombre :
 * tn(n, "{n} client recevra le message", "{n} clients recevront le message").
 */
export const tn = (n: number, one: string, many: string, vars?: Record<string, string | number | null | undefined>) =>
  t(n > 1 ? many : one, { ...vars, n: formatNumber(n) });
