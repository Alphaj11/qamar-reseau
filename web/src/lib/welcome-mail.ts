// E-mail de bienvenue envoyé au patron quand son premier paiement est validé par Stripe.
// Après le paiement et non à l'inscription : on ne peut pas faire envoyer ce message à l'adresse
// de quelqu'un d'autre juste en remplissant le formulaire, et il n'arrive pas si le paiement échoue.
// Il ne contient jamais le code (seule son empreinte est gardée) ni de lien de connexion directe.
import "server-only";
import { BRAND } from "./brand";
import { load } from "./db";
import type { Merchant } from "./types";
import { escapeHtml, sendMail } from "./mail";
import { publicUrl } from "./wallet/config";

export function sendWelcomeMail(input: { email: string; ownerName: string; businessName: string; slug: string }) {
  const base = publicUrl();
  const signupPage = `${base}/c/${input.slug}`;
  const help = `${base}/aide`;
  const steps = [
    "Connectez-vous à l'appli commerçant avec cet e-mail et le code choisi à l'inscription.",
    "Personnalisez votre carte dans l'onglet Carte : logo, couleurs, récompense.",
    "Ajoutez l'adresse de votre boutique (Carte › Proximité) : la carte s'affichera sur le téléphone de vos clients quand ils passent devant.",
    "Affichez votre QR code en caisse pour que vos clients ajoutent la carte en quelques secondes.",
  ];
  return sendMail({
    to: input.email,
    subject: `Bienvenue sur ${BRAND.name}, ${input.businessName} !`,
    text: [
      `Bonjour ${input.ownerName},`,
      "",
      `Votre abonnement pour ${input.businessName} est actif : vous pouvez commencer dès maintenant.`,
      ...steps.map((s, i) => `${i + 1}. ${s}`),
      "",
      `Page d'inscription de vos clients : ${signupPage}`,
      `Aide : ${help}`,
      "",
      "Gardez votre code pour vous : personne chez nous ne vous le demandera.",
      "",
      `À très vite,\n${BRAND.name}`,
    ].join("\n"),
    html: `<p>Bonjour ${escapeHtml(input.ownerName)},</p>
<p>Votre abonnement pour <strong>${escapeHtml(input.businessName)}</strong> est actif : vous pouvez commencer dès maintenant.</p>
<ol>${steps.map((s) => `<li style="margin-bottom:6px">${escapeHtml(s)}</li>`).join("")}</ol>
<p>Page d'inscription de vos clients : <a href="${escapeHtml(signupPage)}">${escapeHtml(signupPage)}</a><br>Besoin d'aide ? <a href="${escapeHtml(help)}">${escapeHtml(help)}</a></p>
<p>Gardez votre code pour vous : personne chez nous ne vous le demandera.</p>
<p>À très vite,<br>${escapeHtml(BRAND.name)}</p>`,
  });
}

/** Un commerce de moins de 7 jours : c'est sa première souscription (pas un réabonnement plus tard). */
const NEW_ACCOUNT_MS = 7 * 86400_000;

/** Après un paiement Stripe réussi : envoie la bienvenue au patron d'un commerce tout juste créé. */
export async function welcomeAfterPayment(merchant: Merchant) {
  if (merchant.demo || Date.now() - Date.parse(merchant.createdAt) > NEW_ACCOUNT_MS) return;
  const db = await load();
  const owner = db.staff.find((s) => s.merchantId === merchant.id && s.role === "owner");
  const program = db.programs.find((p) => p.merchantId === merchant.id);
  if (!owner || !program) return;
  await sendWelcomeMail({ email: owner.email, ownerName: owner.name, businessName: merchant.name, slug: program.slug });
}
