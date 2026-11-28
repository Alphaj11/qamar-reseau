// E-mail de bienvenue envoyé au patron juste après son inscription.
// Il ne contient jamais le code (seul son empreinte est gardée) ni de lien de connexion directe.
import "server-only";
import { BRAND } from "./brand";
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
      `Le compte de ${input.businessName} est créé. Dès que votre abonnement est actif, vous pouvez commencer :`,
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
<p>Le compte de <strong>${escapeHtml(input.businessName)}</strong> est créé. Dès que votre abonnement est actif, vous pouvez commencer :</p>
<ol>${steps.map((s) => `<li style="margin-bottom:6px">${escapeHtml(s)}</li>`).join("")}</ol>
<p>Page d'inscription de vos clients : <a href="${escapeHtml(signupPage)}">${escapeHtml(signupPage)}</a><br>Besoin d'aide ? <a href="${escapeHtml(help)}">${escapeHtml(help)}</a></p>
<p>Gardez votre code pour vous : personne chez nous ne vous le demandera.</p>
<p>À très vite,<br>${escapeHtml(BRAND.name)}</p>`,
  });
}
