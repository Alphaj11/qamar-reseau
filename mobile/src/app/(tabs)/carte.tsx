// Onglet Carte (responsable) : le studio de la carte de fidélité.
// Apparence et offre (avec aperçu en direct), QR code d'inscription, messages aux clients, proximité.
import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { api } from "@/lib/api";
import { useStore } from "@/lib/store";
import type { ProgramSettings } from "@/lib/types";
import { toRemoteError, useRemote } from "@/lib/useRemote";
import { AppearanceSection, HEX, OfferSection, ProximitySection } from "@/features/carte/editor";
import { MessagesSection } from "@/features/carte/Messages";
import { ShareSection } from "@/features/carte/Share";
import { Button, CardPreview, Chips, ErrorMessage, Loading, Notice, OwnerOnly, ScrollScreen, Segmented } from "@/ui/components";
import { WalletPreview } from "@/ui/WalletPreview";
import { space } from "@/ui/theme";
import { t } from "@/lib/i18n";
import { tn } from "@/lib/format";

type CarteSection = "apparence" | "offre" | "qr" | "messages" | "proximite";

const SECTIONS: { value: CarteSection; label: string; icon: "color-palette-outline" | "gift-outline" | "qr-code-outline" | "chatbubble-ellipses-outline" | "location-outline" }[] = [
  { value: "apparence", label: t("Apparence"), icon: "color-palette-outline" },
  { value: "offre", label: t("Offre"), icon: "gift-outline" },
  { value: "qr", label: t("QR code"), icon: "qr-code-outline" },
  { value: "messages", label: t("Messages"), icon: "chatbubble-ellipses-outline" },
  { value: "proximite", label: t("Proximité"), icon: "location-outline" },
];

const isSection = (v: unknown): v is CarteSection => SECTIONS.some((s) => s.value === v);

export default function CarteScreen() {
  const { session } = useStore();
  if (session?.staff.role !== "owner") {
    return (
      <ScrollScreen tabs title={t("Ma carte")} eyebrow={t("Studio")}>
        <OwnerOnly what={t("Le studio de la carte")} />
      </ScrollScreen>
    );
  }
  return <Carte />;
}

function Carte() {
  const params = useLocalSearchParams<{ section?: string }>();
  const [section, setSection] = useState<CarteSection>(isSection(params.section) ? params.section : "apparence");

  // Arrivée depuis l'accueil avec une section précise (ex. « Ajouter votre boutique »)
  useEffect(() => {
    const timer = setTimeout(() => isSection(params.section) && setSection(params.section), 0);
    return () => clearTimeout(timer);
  }, [params.section]);

  return (
    <ScrollScreen tabs title={t("Ma carte")} eyebrow={t("Studio")}>
      <Chips options={SECTIONS} value={section} onChange={setSection} />
      {section === "messages" ? <MessagesSection /> : section === "qr" ? <QrPanel /> : <Editor section={section} />}
    </ScrollScreen>
  );
}

function QrPanel() {
  const { ledger } = useStore();
  const { data, error, loading, reload } = useRemote((token) => api.account(token));
  if (loading) return <Loading />;
  if (error || !data) return <ErrorMessage error={error ?? { kind: "other", message: t("Indisponible") }} onRetry={reload} />;
  return <ShareSection account={data} merchantName={ledger.merchantName} />;
}

/** Apparence, offre et proximité partagent le même brouillon et le même bouton Enregistrer. */
function Editor({ section }: { section: "apparence" | "offre" | "proximite" }) {
  const { session, ledger, syncNow } = useStore();
  const { data, error, loading, reload, setData } = useRemote((token) => api.settings(token));
  const [draft, setDraft] = useState<ProgramSettings>();
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string }>();
  // Par défaut on montre la carte dans un iPhone : c'est ce que verra le client
  const [view, setView] = useState<"apple" | "google" | "card">("apple");

  // Le brouillon repart des réglages serveur à chaque chargement
  useEffect(() => {
    const timer = setTimeout(() => setDraft(data?.settings), 0);
    return () => clearTimeout(timer);
  }, [data]);

  if (loading || (!draft && !error)) return <Loading />;
  if (error || !draft || !data) {
    return <ErrorMessage error={error ?? { kind: "other", message: t("Réglages indisponibles") }} onRetry={reload} />;
  }

  const set = <K extends keyof ProgramSettings>(key: K, value: ProgramSettings[K]) => {
    setDraft((d) => (d ? { ...d, [key]: value } : d));
    setNotice(undefined);
  };

  // Seuls les champs modifiés sont envoyés
  const changes = (Object.keys(draft) as (keyof ProgramSettings)[]).filter(
    (k) => k !== "slug" && k !== "logo" && k !== "banner" && JSON.stringify(draft[k]) !== JSON.stringify(data.settings[k]),
  );
  const colorError = (["bgColor", "fgColor", "accentColor"] as const).some((k) => !HEX.test(draft[k])) || (draft.labelColor !== undefined && !HEX.test(draft.labelColor));

  async function save() {
    if (!session || !draft) return;
    setSaving(true);
    setNotice(undefined);
    try {
      const patch = Object.fromEntries(changes.map((k) => [k, draft[k]])) as Partial<ProgramSettings>;
      const res = await api.updateSettings(session.token, patch);
      setData({ settings: res.settings });
      const updated = t("Carte mise à jour. Les cartes de vos clients se mettent à jour automatiquement.");
      // Objectif abaissé : les clients qui l'atteignaient déjà ont reçu leur récompense
      const rewarded = res.rewarded
        ? " " + tn(res.rewarded, "{n} client avait déjà assez de tampons : sa récompense l'attend sur sa carte.", "{n} clients avaient déjà assez de tampons : leur récompense les attend sur leur carte.")
        : "";
      setNotice({ tone: "ok", text: updated + rewarded });
      void syncNow(); // rafraîchit le cache de la caisse (couleurs, récompense…)
    } catch (e) {
      setNotice({ tone: "error", text: toRemoteError(e).message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {section !== "proximite" && <Preview draft={draft} fallback={data.settings} view={view} onView={setView} />}

      {section === "apparence" && (
        <AppearanceSection
          draft={draft}
          set={set}
          onBanner={(banner) => {
            setDraft((d) => (d ? { ...d, banner } : d));
            setData((d) => (d ? { ...d, settings: { ...d.settings, banner } } : d));
          }}
          onLogo={(logo) => {
            // Le logo est enregistré tout de suite : on l'applique au brouillon et à la référence serveur
            setDraft((d) => (d ? { ...d, logo } : d));
            setData((d) => (d ? { ...d, settings: { ...d.settings, logo } } : d));
          }}
        />
      )}
      {section === "offre" && <OfferSection draft={draft} set={set} hasCustomers={Object.keys(ledger.confirmed).length > 0} />}
      {section === "proximite" && <ProximitySection locations={draft.locations} onChange={(v) => set("locations", v)} />}

      <View style={{ gap: space.sm }}>
        {notice && <Notice tone={notice.tone} text={notice.text} />}
        <Button
          label={changes.length ? tn(changes.length, "Enregistrer ({n} modification)", "Enregistrer ({n} modifications)") : t("Aucune modification")}
          icon="save-outline"
          onPress={save}
          loading={saving}
          disabled={!changes.length || colorError}
        />
        {changes.length > 0 && <Button label={t("Annuler les modifications")} variant="secondary" onPress={() => setDraft(data.settings)} />}
      </View>
    </>
  );
}

/** Aperçu en direct : dans un iPhone (Apple Wallet), un Android (Google Wallet) ou la carte seule. */
function Preview({
  draft,
  fallback,
  view,
  onView,
}: {
  draft: ProgramSettings;
  fallback: ProgramSettings;
  view: "apple" | "google" | "card";
  onView: (v: "apple" | "google" | "card") => void;
}) {
  const stamps = draft.type === "stamps";
  const color = (v: string | undefined, f: string) => (v && HEX.test(v) ? v : f);
  const common = {
    merchantName: draft.merchantName,
    title: draft.name,
    type: draft.type,
    value: stamps ? Math.ceil(draft.stampsRequired / 2) : Math.round(draft.pointsRequired / 2),
    goal: stamps ? draft.stampsRequired : draft.pointsRequired,
    rewardLabel: draft.rewardLabel,
    bgColor: color(draft.bgColor, fallback.bgColor),
    fgColor: color(draft.fgColor, fallback.fgColor),
    accentColor: color(draft.accentColor, fallback.accentColor),
    labelColor: draft.labelColor && HEX.test(draft.labelColor) ? draft.labelColor : undefined,
    stampIcon: draft.stampIcon,
    pattern: draft.pattern,
    logo: draft.logo,
    banner: draft.banner,
  };
  return (
    <View style={{ gap: space.md }}>
      <Segmented
        options={[
          { value: "apple", label: "iPhone" },
          { value: "google", label: t("Android") },
          { value: "card", label: t("Carte seule") },
        ]}
        value={view}
        onChange={onView}
      />
      {view === "card" ? <CardPreview {...common} footer={t("Aperçu de la carte")} /> : <WalletPreview kind={view} {...common} />}
    </View>
  );
}
