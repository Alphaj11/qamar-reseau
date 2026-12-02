// E-mail de bienvenue envoyé au patron quand son premier paiement est validé par Stripe.
// Après le paiement et non à l'inscription : on ne peut pas faire envoyer ce message à l'adresse
// de quelqu'un d'autre juste en remplissant le formulaire, et il n'arrive pas si le paiement échoue.
// Il ne contient jamais le code (seule son empreinte est gardée) ni de lien de connexion directe.
// Langue : celle du navigateur à l'inscription (gardée dans la session Stripe), français par défaut.
import "server-only";
import { after } from "next/server";
import { BRAND } from "./brand";
import { load } from "./db";
import type { Merchant } from "./types";
import { escapeHtml, sendMail } from "./mail";
import type { MailLang } from "./mail-lang";
import { publicUrl } from "./wallet/config";

type Input = { email: string; ownerName: string; businessName: string; slug: string; lang?: MailLang };

function texts(lang: MailLang, i: Input) {
  const brand = BRAND.name;
  return {
    fr: {
      subject: `Bienvenue sur ${brand}, ${i.businessName} !`,
      hello: `Bonjour ${i.ownerName},`,
      active: (b: string) => `Votre abonnement pour ${b} est actif : vous pouvez commencer dès maintenant.`,
      steps: [
        "Connectez-vous à l'appli commerçant avec cet e-mail et le code choisi à l'inscription.",
        "Personnalisez votre carte dans l'onglet Carte : logo, couleurs, récompense.",
        "Ajoutez l'adresse de votre boutique (Carte › Proximité) : la carte s'affichera sur le téléphone de vos clients quand ils passent devant.",
        "Affichez votre QR code en caisse pour que vos clients ajoutent la carte en quelques secondes.",
      ],
      signup: "Page d'inscription de vos clients :",
      help: "Besoin d'aide ?",
      helpText: "Aide :",
      keep: "Gardez votre code pour vous : personne chez nous ne vous le demandera.",
      bye: "À très vite,",
    },
    en: {
      subject: `Welcome to ${brand}, ${i.businessName}!`,
      hello: `Hello ${i.ownerName},`,
      active: (b: string) => `Your subscription for ${b} is active: you can start right away.`,
      steps: [
        "Log in to the merchant app with this email and the code you chose at sign-up.",
        "Customise your card in the Card tab: logo, colours, reward.",
        "Add your shop's address (Card › Nearby): the card will show up on your customers' phones when they walk past.",
        "Display your QR code at the till so your customers can add the card in seconds.",
      ],
      signup: "Your customers' sign-up page:",
      help: "Need help?",
      helpText: "Help:",
      keep: "Keep your code to yourself: no one from our team will ever ask for it.",
      bye: "See you soon,",
    },
    es: {
      subject: `¡Bienvenido a ${brand}, ${i.businessName}!`,
      hello: `Hola, ${i.ownerName}:`,
      active: (b: string) => `Tu suscripción para ${b} está activa: puedes empezar ahora mismo.`,
      steps: [
        "Inicia sesión en la app para comercios con este correo y el código que elegiste al registrarte.",
        "Personaliza tu tarjeta en la pestaña Tarjeta: logo, colores, recompensa.",
        "Añade la dirección de tu tienda (Tarjeta › Proximidad): la tarjeta aparecerá en el teléfono de tus clientes cuando pasen por delante.",
        "Pon tu código QR en la caja para que tus clientes añadan la tarjeta en unos segundos.",
      ],
      signup: "Página de registro de tus clientes:",
      help: "¿Necesitas ayuda?",
      helpText: "Ayuda:",
      keep: "Guarda tu código para ti: nadie de nuestro equipo te lo pedirá nunca.",
      bye: "¡Hasta pronto!",
    },
  }[lang];
}

export function sendWelcomeMail(input: Input) {
  const base = publicUrl();
  const signupPage = `${base}/c/${input.slug}`;
  const help = `${base}/aide`;
  const T = texts(input.lang ?? "fr", input);
  return sendMail({
    to: input.email,
    subject: T.subject,
    text: [
      T.hello,
      "",
      T.active(input.businessName),
      ...T.steps.map((s, i) => `${i + 1}. ${s}`),
      "",
      `${T.signup} ${signupPage}`,
      `${T.helpText} ${help}`,
      "",
      T.keep,
      "",
      `${T.bye}\n${BRAND.name}`,
    ].join("\n"),
    html: `<p>${escapeHtml(T.hello)}</p>
<p>${escapeHtml(T.active("\u0000")).replace("\u0000", `<strong>${escapeHtml(input.businessName)}</strong>`)}</p>
<ol>${T.steps.map((s) => `<li style="margin-bottom:6px">${escapeHtml(s)}</li>`).join("")}</ol>
<p>${escapeHtml(T.signup)} <a href="${escapeHtml(signupPage)}">${escapeHtml(signupPage)}</a><br>${escapeHtml(T.help)} <a href="${escapeHtml(help)}">${escapeHtml(help)}</a></p>
<p>${escapeHtml(T.keep)}</p>
<p>${escapeHtml(T.bye)}<br>${escapeHtml(BRAND.name)}</p>`,
  });
}

/** Un commerce de moins de 7 jours : c'est sa première souscription (pas un réabonnement plus tard). */
const NEW_ACCOUNT_MS = 7 * 86400_000;

/** Après l'activation d'un compte (webhook ou vérification auprès de Stripe) : bienvenue envoyée une fois, sans faire attendre. */
export function welcomeIfActivated(r: { merchant?: Merchant; activated: boolean }, lang: MailLang = "fr") {
  if (!r.activated || !r.merchant) return;
  const merchant = r.merchant;
  after(() => welcomeAfterPayment(merchant, lang).catch((e) => console.error("[bienvenue]", e)));
}

/** Après un paiement Stripe réussi : envoie la bienvenue au patron d'un commerce tout juste créé. */
export async function welcomeAfterPayment(merchant: Merchant, lang: MailLang = "fr") {
  if (merchant.demo || Date.now() - Date.parse(merchant.createdAt) > NEW_ACCOUNT_MS) return;
  const db = await load();
  const owner = db.staff.find((s) => s.merchantId === merchant.id && s.role === "owner");
  const program = db.programs.find((p) => p.merchantId === merchant.id);
  if (!owner || !program) return;
  await sendWelcomeMail({ email: owner.email, ownerName: owner.name, businessName: merchant.name, slug: program.slug, lang });
}
