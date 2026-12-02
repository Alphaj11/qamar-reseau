// Abonnement des commerçants : offre, création de compte, paiement Stripe.
// Le paiement se fait sur le site (jamais dans l'appli) : l'appli iPhone/Android
// est un compagnon gratuit d'un service payé sur le web (règle App Store 3.1.3(f)).
//
// Stripe est appelé en HTTP direct (pas de SDK). Variables : STRIPE_SECRET_KEY,
// STRIPE_PRICE_ID (prix mensuel), STRIPE_PRICE_ID_YEARLY (prix annuel, optionnel), STRIPE_WEBHOOK_SECRET,
// TRIAL_DAYS (essai gratuit, 14 jours par défaut ; 0 pour le couper).
// Sans Stripe configuré, en développement, le paiement est simulé.
import "server-only";
import { isMailLang, type MailLang } from "./mail-lang";
import crypto from "crypto";
import { hashPin, load, mutate, type DevDb } from "./db";
import type { Merchant, PlanId, Program, SubscriptionStatus } from "./types";
import { hit } from "./ratelimit";
import { publicUrl } from "./wallet/config";

const rawTrial = process.env.TRIAL_DAYS;

/** Essai gratuit : carte bancaire demandée à l'inscription, premier prélèvement à la fin de l'essai. */
export const TRIAL_DAYS = rawTrial === undefined || rawTrial === "" ? 14 : Math.max(0, Math.floor(Number(rawTrial)) || 0);

export const PLANS: Record<PlanId, { id: PlanId; name: string; label: string; ttc: string; detail: string; months: number }> = {
  monthly: {
    id: "monthly",
    name: "Formule mensuelle",
    label: "25 € HT / mois",
    ttc: "soit 30 € TTC par mois",
    detail: "Sans engagement, résiliable à tout moment",
    months: 1,
  },
  yearly: {
    id: "yearly",
    name: "Formule annuelle",
    label: "250 € HT / an",
    ttc: "soit 300 € TTC par an",
    detail: "2 mois offerts, soit 20,83 € HT par mois",
    months: 12,
  },
};

/** Compatibilité : la formule de référence affichée partout (25 € HT / mois). */
export const PLAN = { ...PLANS.monthly, trialDays: TRIAL_DAYS };

export const isPlanId = (v: unknown): v is PlanId => v === "monthly" || v === "yearly";

/** Formules proposées à l'inscription : la formule annuelle n'apparaît que si son prix Stripe existe. */
export function availablePlans(): PlanId[] {
  const cfg = stripeConfig();
  return !cfg || cfg.prices.yearly ? ["monthly", "yearly"] : ["monthly"];
}

/** Statuts qui donnent accès à l'appli. "past_due" : Stripe retente le paiement, on laisse travailler. */
export function isActive(status: SubscriptionStatus) {
  return status === "active" || status === "trialing" || status === "past_due";
}

export function subscriptionView(m: Merchant) {
  const plan = PLANS[m.subscription.plan ?? "monthly"];
  return {
    status: m.subscription.status,
    active: isActive(m.subscription.status),
    currentPeriodEnd: m.subscription.currentPeriodEnd,
    trialEnd: m.subscription.status === "trialing" ? m.subscription.trialEnd : undefined,
    planId: plan.id,
    /** Nom sans prix : affichable dans les applis iPhone / Android. */
    planName: plan.name,
    /** Prix : réservé au site web. */
    plan: plan.label,
  };
}

/** Boutique de démonstration : tout est en lecture seule. */
export async function merchantIsDemo(merchantId: string) {
  return !!(await load()).merchants.find((x) => x.id === merchantId)?.demo;
}

export async function merchantIsActive(merchantId: string) {
  const m = (await load()).merchants.find((x) => x.id === merchantId);
  return !!m && isActive(m.subscription.status);
}

// ——— Création de compte ———

export class SignupError extends Error {}

function slugify(name: string) {
  return (
    name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 30) || "commerce"
  );
}

function uniqueSlug(db: DevDb, name: string) {
  const base = slugify(name);
  let slug = base;
  for (let i = 2; db.programs.some((p) => p.slug === slug); i++) slug = `${base}-${i}`;
  return slug;
}

export interface SignupInput {
  businessName: string;
  ownerName: string;
  email: string;
  pin: string;
  plan?: PlanId;
}

/** Crée le commerce (en attente de paiement), le compte du patron et une carte par défaut (renvoie aussi le lien de la carte). */
export function createAccount(input: SignupInput) {
  return mutate((db) => {
    const email = input.email.trim().toLowerCase();
    if (db.staff.some((s) => s.email.toLowerCase() === email)) {
      throw new SignupError("Un compte existe déjà avec cet e-mail");
    }
    const now = new Date().toISOString();
    const merchant: Merchant = {
      id: crypto.randomUUID(),
      name: input.businessName,
      createdAt: now,
      subscription: { status: "pending", plan: input.plan ?? "monthly", updatedAt: now },
    };
    const program: Program = {
      id: crypto.randomUUID(),
      merchantId: merchant.id,
      slug: uniqueSlug(db, input.businessName),
      type: "stamps",
      name: "Carte fidélité",
      merchantName: input.businessName,
      rewardLabel: "1 produit offert",
      stampsRequired: 10,
      pointsRequired: 100,
      pointsPerEuro: 1,
      welcomeBonus: 1,
      bgColor: "#1f2937",
      fgColor: "#ffffff",
      accentColor: "#f59e0b",
      stampIcon: "star",
      terms: "Un tampon par passage en caisse.",
      locations: [],
    };
    db.merchants.push(merchant);
    db.programs.push(program);
    db.staff.push({
      id: crypto.randomUUID(),
      role: "owner",
      merchantId: merchant.id,
      name: input.ownerName,
      email,
      pinHash: hashPin(input.pin),
    });
    return { merchant, slug: program.slug };
  });
}

function setSubscription(match: (m: Merchant) => boolean, patch: Partial<Merchant["subscription"]>) {
  return mutate((db) => {
    const m = db.merchants.find(match);
    if (!m) return undefined;
    Object.assign(m.subscription, patch, { updatedAt: new Date().toISOString() });
    return m;
  });
}

/** Comme setSubscription, et dit si le compte vient d'être activé pour la première fois (pour l'e-mail de bienvenue). */
async function setSubscriptionTracked(
  match: (m: Merchant) => boolean,
  patch: Partial<Merchant["subscription"]> | ((current: Merchant["subscription"]) => Partial<Merchant["subscription"]>),
) {
  let wasPending = false;
  const merchant = await mutate((db) => {
    const m = db.merchants.find(match);
    if (!m) return undefined;
    wasPending = m.subscription.status === "pending";
    // Patch calculé dans la même transaction que l'écriture : pas de décision sur un état périmé
    Object.assign(m.subscription, typeof patch === "function" ? patch(m.subscription) : patch, { updatedAt: new Date().toISOString() });
    return m;
  });
  return { merchant, activated: !!merchant && wasPending && isActive(merchant.subscription.status) };
}

/** L'essai gratuit n'est accordé qu'au premier abonnement (pas après une résiliation). */
export const trialEligible = (m: Merchant) =>
  TRIAL_DAYS > 0 && m.subscription.status === "pending" && !m.subscription.stripeSubscriptionId && !m.subscription.trialEnd;

/** Développement seulement : active l'abonnement sans paiement (avec l'essai, comme Stripe le ferait). */
export async function simulatePayment(merchantId: string) {
  if (stripeConfig() || process.env.NODE_ENV === "production") throw new Error("Paiement simulé désactivé");
  const merchant = (await load()).merchants.find((m) => m.id === merchantId);
  if (!merchant) return undefined;
  if (trialEligible(merchant)) {
    const trialEnd = new Date(Date.now() + TRIAL_DAYS * 86400_000).toISOString();
    return setSubscription((m) => m.id === merchantId, { status: "trialing", trialEnd, currentPeriodEnd: trialEnd });
  }
  const months = PLANS[merchant.subscription.plan ?? "monthly"].months;
  const end = new Date(Date.now() + months * 30 * 86400_000).toISOString();
  return setSubscription((m) => m.id === merchantId, { status: "active", currentPeriodEnd: end });
}

// ——— Stripe ———

export function stripeConfig() {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  const monthly = process.env.STRIPE_PRICE_ID;
  if (!secretKey || !monthly) return undefined;
  return {
    secretKey,
    prices: { monthly, yearly: process.env.STRIPE_PRICE_ID_YEARLY || undefined } as Record<PlanId, string | undefined>,
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
  };
}

async function stripePost(path: string, params: Record<string, string>) {
  const cfg = stripeConfig();
  if (!cfg) throw new Error("Stripe non configuré");
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.secretKey}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  const json = (await res.json()) as { url?: string; error?: { message?: string } };
  if (!res.ok || !json.url) throw new Error(`Stripe ${path} : ${json.error?.message ?? res.status}`);
  return json.url;
}

/** Page de paiement Stripe pour un commerce en attente. */
export function createCheckout(merchant: Merchant, email: string, lang: MailLang = "fr") {
  const cfg = stripeConfig()!;
  const price = cfg.prices[merchant.subscription.plan ?? "monthly"] ?? cfg.prices.monthly!;
  const params: Record<string, string> = {
    mode: "subscription",
    "line_items[0][price]": price,
    "line_items[0][quantity]": "1",
    client_reference_id: merchant.id,
    customer_email: email,
    locale: lang,
    // Langue retenue pour l'e-mail de bienvenue (lue par le webhook checkout.session.completed)
    "metadata[lang]": lang,
    "subscription_data[metadata][lang]": lang,
    allow_promotion_codes: "true",
    billing_address_collection: "required",
    "tax_id_collection[enabled]": "true",
    "subscription_data[metadata][merchantId]": merchant.id,
    success_url: `${publicUrl()}/inscription/merci?m=${merchant.id}&s={CHECKOUT_SESSION_ID}`,
    cancel_url: `${publicUrl()}/inscription/merci?m=${merchant.id}&annule=1`,
  };
  if (trialEligible(merchant)) {
    params["subscription_data[trial_period_days]"] = String(TRIAL_DAYS);
    // Carte bancaire obligatoire même pendant l'essai : pas de coupure à la fin
    params.payment_method_collection = "always";
    params["subscription_data[trial_settings][end_behavior][missing_payment_method]"] = "cancel";
  }
  return stripePost("checkout/sessions", params);
}

/** Espace client Stripe : factures, carte bancaire, résiliation. */
export function createPortal(merchant: Merchant) {
  if (!merchant.subscription.stripeCustomerId) throw new Error("Aucun client Stripe");
  return stripePost("billing_portal/sessions", {
    customer: merchant.subscription.stripeCustomerId,
    return_url: `${publicUrl()}/inscription/merci?m=${merchant.id}`,
  });
}

/** Vérifie l'en-tête Stripe-Signature (HMAC SHA-256, tolérance 5 min). */
export function verifyStripeSignature(payload: string, header: string | null, secret: string, now = Date.now()) {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=") as [string, string]));
  const t = Number(parts.t);
  const signatures = header
    .split(",")
    .filter((p) => p.startsWith("v1="))
    .map((p) => p.slice(3));
  if (!t || !signatures.length || Math.abs(now / 1000 - t) > 300) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${t}.${payload}`).digest();
  return signatures.some((s) => {
    const given = Buffer.from(s, "hex");
    return given.length === expected.length && crypto.timingSafeEqual(given, expected);
  });
}

function mapStatus(stripeStatus: string): SubscriptionStatus {
  switch (stripeStatus) {
    case "active":
      return "active";
    case "trialing":
      return "trialing";
    case "past_due":
      return "past_due";
    case "incomplete":
      return "pending";
    default:
      return "canceled"; // canceled, unpaid, incomplete_expired, paused
  }
}

/** Champs de l'abonnement d'un commerce, d'après un objet « subscription » de Stripe. */
function subscriptionPatch(o: Record<string, unknown>, deleted = false): Partial<Merchant["subscription"]> {
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  // Selon la version de l'API Stripe, la fin de période est sur l'abonnement ou sur ses lignes
  const items = (o.items as { data?: { current_period_end?: number; price?: { id?: string; recurring?: { interval?: string } } }[] } | undefined)?.data;
  const end = (o.current_period_end as number | undefined) ?? items?.[0]?.current_period_end;
  const trialEnd = o.trial_end as number | undefined;
  const interval = items?.[0]?.price?.recurring?.interval;
  const priceId = items?.[0]?.price?.id;
  const cfg = stripeConfig();
  const plan: PlanId | undefined =
    interval === "year" || (priceId && priceId === cfg?.prices.yearly) ? "yearly" : interval === "month" || priceId ? "monthly" : undefined;
  return {
    status: deleted ? "canceled" : mapStatus(String(o.status)),
    stripeSubscriptionId: str(o.id),
    stripeCustomerId: str(o.customer),
    ...(end ? { currentPeriodEnd: new Date(end * 1000).toISOString() } : {}),
    ...(trialEnd ? { trialEnd: new Date(trialEnd * 1000).toISOString() } : {}),
    ...(plan ? { plan } : {}),
  };
}

interface StripeEvent {
  type: string;
  data: { object: Record<string, unknown> };
}

/**
 * Met à jour l'abonnement d'après un évènement Stripe. Renvoie le commerce modifié, s'il est connu,
 * et `activated` quand il passe de « en attente » à un statut qui ouvre l'appli (essai compris) :
 * c'est le moment d'envoyer l'e-mail de bienvenue, une seule fois, quel que soit l'évènement arrivé en premier.
 */
export async function applyStripeEvent(event: StripeEvent): Promise<{ merchant?: Merchant; activated: boolean }> {
  const o = event.data.object;
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);

  if (event.type === "checkout.session.completed") {
    const merchantId = str(o.client_reference_id);
    if (!merchantId) return { activated: false };
    return setSubscriptionTracked(
      (m) => m.id === merchantId,
      // L'évènement « abonnement » peut arriver avant : on ne remplace pas un essai en cours par « actif »
      (current) => ({
        ...(current.status === "trialing" || current.status === "active" ? {} : { status: "active" as const }),
        stripeCustomerId: str(o.customer),
        stripeSubscriptionId: str(o.subscription),
      }),
    );
  }

  if (event.type.startsWith("customer.subscription.")) {
    const subId = str(o.id);
    const metaId = str((o.metadata as Record<string, unknown> | undefined)?.merchantId);
    return setSubscriptionTracked(
      (m) => m.id === metaId || (!!subId && m.subscription.stripeSubscriptionId === subId),
      subscriptionPatch(o, event.type === "customer.subscription.deleted"),
    );
  }

  if (event.type === "invoice.payment_failed") {
    const customer = str(o.customer);
    if (!customer) return { activated: false };
    return setSubscriptionTracked((m) => m.subscription.stripeCustomerId === customer, { status: "past_due" });
  }
  return { activated: false };
}

/**
 * Filet de sécurité si le webhook Stripe n'est pas arrivé (mauvais secret, évènement non coché,
 * panne) : pour un commerce encore « en attente », on demande directement à Stripe s'il a un
 * abonnement qui ouvre l'appli (essai compris) et on l'applique. Appelé à la connexion, par
 * « Vérifier à nouveau » dans l'appli et au retour du paiement (avec l'identifiant de la session
 * de paiement : lecture directe, sans attendre l'index de recherche de Stripe).
 * Ne fait rien sans Stripe, si le compte n'est plus « en attente », ou plus de 6 fois par minute
 * et par commerce (la page de retour est publique). Renvoie `lang` : langue choisie à l'inscription.
 */
export async function syncFromStripe(
  merchantId: string,
  checkoutSessionId?: string,
): Promise<{ merchant?: Merchant; activated: boolean; lang?: MailLang }> {
  const none = { activated: false };
  const cfg = stripeConfig();
  if (!cfg) return none;
  try {
    const merchant = (await load()).merchants.find((m) => m.id === merchantId);
    if (!merchant || merchant.demo || merchant.subscription.status !== "pending") return none;
    if (await hit(`stripe-sync:${merchantId}`, 6, 60_000)) return none;
    const get = async (path: string) => {
      const res = await fetch(`https://api.stripe.com/v1/${path}`, {
        headers: { Authorization: `Bearer ${cfg.secretKey}` },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`Stripe ${path.split("?")[0]} : ${res.status}`);
      return (await res.json()) as Record<string, unknown>;
    };

    let subs: Record<string, unknown>[] = [];
    if (checkoutSessionId && /^cs_[A-Za-z0-9_]+$/.test(checkoutSessionId)) {
      const session = await get(`checkout/sessions/${checkoutSessionId}?expand[]=subscription`);
      // La session doit bien être celle de ce commerce
      if (session.client_reference_id === merchantId && session.subscription && typeof session.subscription === "object") {
        subs = [session.subscription as Record<string, unknown>];
      }
    }
    if (!subs.length) {
      const query = `metadata['merchantId']:'${merchantId.replace(/[^a-zA-Z0-9-]/g, "")}'`;
      subs = ((await get(`subscriptions/search?query=${encodeURIComponent(query)}&limit=100`)).data as Record<string, unknown>[]) ?? [];
    }
    // Seuls un essai en cours ou un abonnement payé activent le compte (un paiement inachevé ou en échec le laisse « en attente »)
    const sub = subs
      .filter((x) => x.status === "trialing" || x.status === "active")
      .sort((x, y) => Number(y.created ?? 0) - Number(x.created ?? 0))[0];
    if (!sub) return none;
    const lang = (sub.metadata as Record<string, unknown> | undefined)?.lang;
    // Appliqué seulement si le compte est toujours « en attente » : un webhook arrivé entre-temps a priorité
    const result = await setSubscriptionTracked((m) => m.id === merchantId && m.subscription.status === "pending", subscriptionPatch(sub));
    return { ...result, lang: isMailLang(lang) ? lang : undefined };
  } catch (e) {
    console.error("[stripe] synchronisation de l'abonnement", e);
    return none;
  }
}

/** Résilie immédiatement un abonnement Stripe (suppression du compte). Sans Stripe configuré : rien à faire. */
export async function cancelStripeSubscription(subscriptionId: string) {
  const cfg = stripeConfig();
  if (!cfg) return;
  const res = await fetch(`https://api.stripe.com/v1/subscriptions/${encodeURIComponent(subscriptionId)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${cfg.secretKey}` },
  });
  // 404 : déjà résilié ou supprimé côté Stripe
  if (!res.ok && res.status !== 404) throw new Error(`Stripe résiliation : ${res.status}`);
}
