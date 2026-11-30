// Langue des e-mails : celle du navigateur ou du téléphone de la personne (en-tête Accept-Language).
// Français par défaut ; anglais et espagnol comme l'appli commerçant.
export type MailLang = "fr" | "en" | "es";

const SUPPORTED: MailLang[] = ["fr", "en", "es"];

export const isMailLang = (v: unknown): v is MailLang => typeof v === "string" && (SUPPORTED as string[]).includes(v);

/** "en-GB,en;q=0.9,fr;q=0.8" → "en". La première langue proposée gagne, dans l'ordre de préférence. */
export function langFromHeader(header: string | null | undefined): MailLang {
  const ranked = (header ?? "")
    .split(",")
    .map((part, i) => {
      const [tag, ...params] = part.trim().split(";");
      const q = Number(params.find((p) => p.trim().startsWith("q="))?.split("=")[1] ?? 1);
      return { code: tag.trim().slice(0, 2).toLowerCase(), q: Number.isFinite(q) ? q : 0, i };
    })
    .filter((x) => x.code && x.q > 0)
    .sort((a, b) => b.q - a.q || a.i - b.i);
  return ranked.map((x) => x.code).find(isMailLang) ?? "fr";
}
