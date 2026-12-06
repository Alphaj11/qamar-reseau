// Configuration Apple Wallet / Google Wallet, lue dans les variables d'environnement (.env.local).
// Tant qu'un côté n'est pas configuré, ses boutons restent désactivés et ses envois sont ignorés.
import "server-only";
import { readFileSync } from "fs";
import path from "path";

/** Adresse publique du site (https en production) : utilisée dans les cartes pour les mises à jour. */
export function publicUrl() {
  return (process.env.PUBLIC_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/** Vrai si l'adresse publique est en https (obligatoire pour le service web Apple). */
export const publicUrlIsHttps = () => /^https:\/\//i.test(publicUrl());

const unescapeNewlines = (pem: string) => pem.replace(/(?:\\r)?\\n/g, "\n");

/**
 * Lit un certificat / une clé / un JSON depuis une variable d'environnement. Accepte :
 * - le contenu collé tel quel (PEM sur plusieurs lignes, ou JSON) ;
 * - le contenu collé sur une seule ligne avec des « \n » (cas fréquent sur Render) ;
 * - le contenu encodé en base64 (une seule ligne, sans risque de copier-coller) ;
 * - un chemin vers un fichier (ex. /etc/secrets/pass.pem avec les « Secret Files » de Render).
 */
export function readMaybeFile(value: string | undefined): string | undefined {
  if (!value?.trim()) return undefined;
  const v = value.trim().replace(/^["']|["']$/g, "");
  if (v.startsWith("{")) return v; // JSON (compte Google) : laissé tel quel
  if (v.includes("-----BEGIN")) return unescapeNewlines(v);
  if (/^[A-Za-z0-9+/=\s]{40,}$/.test(v)) {
    const decoded = Buffer.from(v.replace(/\s/g, ""), "base64").toString("utf8");
    if (decoded.trim().startsWith("{")) return decoded;
    if (decoded.includes("-----BEGIN")) return unescapeNewlines(decoded);
  }
  try {
    return readFileSync(path.resolve(process.cwd(), v), "utf8");
  } catch {
    return undefined;
  }
}

/** Variables Apple manquantes ou illisibles (pour comprendre pourquoi le bouton reste grisé). */
export function appleConfigProblems(): string[] {
  const problems: string[] = [];
  if (!process.env.APPLE_PASS_TYPE_ID?.trim()) problems.push("APPLE_PASS_TYPE_ID manquant");
  if (!process.env.APPLE_TEAM_ID?.trim()) problems.push("APPLE_TEAM_ID manquant");
  for (const name of ["APPLE_PASS_CERT", "APPLE_PASS_KEY", "APPLE_WWDR_CERT"] as const) {
    const raw = process.env[name];
    if (!raw?.trim()) problems.push(`${name} manquant`);
    else if (!readMaybeFile(raw)?.includes("-----BEGIN")) problems.push(`${name} illisible (ni PEM, ni base64, ni fichier trouvé)`);
  }
  if (!publicUrlIsHttps()) problems.push("PUBLIC_URL n'est pas en https (les mises à jour des cartes seront désactivées)");
  return problems;
}

let appleWarned = false;

export interface AppleConfig {
  passTypeId: string; // ex. pass.com.qamar.fidelite
  teamId: string; // identifiant d'équipe Apple Developer (10 caractères)
  signerCert: string; // certificat "Pass Type ID" (PEM)
  signerKey: string; // clé privée associée (PEM)
  signerKeyPassphrase?: string;
  wwdr: string; // certificat intermédiaire Apple WWDR G4 (PEM)
  /** false en local : n'envoie pas réellement de notifications APNs. */
  pushEnabled: boolean;
}

export function appleConfig(): AppleConfig | undefined {
  const passTypeId = process.env.APPLE_PASS_TYPE_ID?.trim();
  const teamId = process.env.APPLE_TEAM_ID?.trim();
  const signerCert = readMaybeFile(process.env.APPLE_PASS_CERT);
  const signerKey = readMaybeFile(process.env.APPLE_PASS_KEY);
  const wwdr = readMaybeFile(process.env.APPLE_WWDR_CERT);
  if (!passTypeId || !teamId || !signerCert || !signerKey || !wwdr) {
    if (!appleWarned) {
      appleWarned = true;
      console.warn("[wallet] Apple Wallet désactivé :", appleConfigProblems().join(" ; "));
    }
    return undefined;
  }
  if (!appleWarned && !publicUrlIsHttps()) {
    appleWarned = true;
    console.warn("[wallet] Apple Wallet actif, mais PUBLIC_URL n'est pas en https : cartes sans mises à jour.");
  }
  return {
    passTypeId,
    teamId,
    signerCert,
    signerKey,
    signerKeyPassphrase: process.env.APPLE_PASS_KEY_PASSPHRASE || undefined,
    wwdr,
    pushEnabled: process.env.APPLE_PUSH_ENABLED !== "false",
  };
}

export interface GoogleConfig {
  issuerId: string; // identifiant émetteur Google Pay & Wallet Console
  clientEmail: string; // compte de service Google Cloud
  privateKey: string;
  /** false en local : n'appelle pas l'API Google. */
  apiEnabled: boolean;
}

export function googleConfig(): GoogleConfig | undefined {
  const issuerId = process.env.GOOGLE_WALLET_ISSUER_ID;
  const raw = readMaybeFile(process.env.GOOGLE_SERVICE_ACCOUNT);
  if (!issuerId || !raw) return undefined;
  try {
    const sa = JSON.parse(raw) as { client_email?: string; private_key?: string };
    if (!sa.client_email || !sa.private_key) return undefined;
    return {
      issuerId,
      clientEmail: sa.client_email,
      privateKey: sa.private_key,
      apiEnabled: process.env.GOOGLE_WALLET_API_ENABLED !== "false",
    };
  } catch {
    return undefined;
  }
}

export const walletStatus = () => ({ apple: !!appleConfig(), google: !!googleConfig() });
