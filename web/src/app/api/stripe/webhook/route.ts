// POST /api/stripe/webhook → évènements Stripe (paiement, renouvellement, résiliation).
// À déclarer dans le tableau de bord Stripe avec les évènements :
// checkout.session.completed, customer.subscription.created, customer.subscription.updated,
// customer.subscription.deleted, invoice.payment_failed
import { applyStripeEvent, verifyStripeSignature } from "@/lib/subscription";
import { welcomeIfActivated } from "@/lib/welcome-mail";
import { isMailLang } from "@/lib/mail-lang";

export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return new Response("Stripe non configuré", { status: 503 });
  const payload = await request.text();
  if (!verifyStripeSignature(payload, request.headers.get("stripe-signature"), secret)) {
    return new Response("Signature invalide", { status: 400 });
  }
  try {
    const event = JSON.parse(payload);
    const result = await applyStripeEvent(event);
    // Compte activé (paiement ou essai gratuit à 0 €) : e-mail de bienvenue, une seule fois,
    // quel que soit l'évènement arrivé en premier (après la réponse, Stripe n'attend pas l'envoi)
    const lang = event.data?.object?.metadata?.lang;
    welcomeIfActivated(result, isMailLang(lang) ? lang : "fr");
  } catch (e) {
    console.error("[stripe]", e);
    return new Response("Erreur", { status: 500 });
  }
  return new Response("ok");
}
