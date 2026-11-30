// POST /api/stripe/webhook → évènements Stripe (paiement, renouvellement, résiliation).
// À déclarer dans le tableau de bord Stripe avec les évènements :
// checkout.session.completed, customer.subscription.updated, customer.subscription.deleted, invoice.payment_failed
import { after } from "next/server";
import { applyStripeEvent, verifyStripeSignature } from "@/lib/subscription";
import { welcomeAfterPayment } from "@/lib/welcome-mail";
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
    const merchant = await applyStripeEvent(event);
    // Premier paiement validé : e-mail de bienvenue (après la réponse, Stripe n'attend pas l'envoi)
    if (merchant && event.type === "checkout.session.completed") {
      const lang = event.data?.object?.metadata?.lang;
      after(() => welcomeAfterPayment(merchant, isMailLang(lang) ? lang : "fr").catch((e) => console.error("[bienvenue]", e)));
    }
  } catch (e) {
    console.error("[stripe]", e);
    return new Response("Erreur", { status: 500 });
  }
  return new Response("ok");
}
