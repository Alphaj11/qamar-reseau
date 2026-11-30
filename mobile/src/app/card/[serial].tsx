// Passage en caisse : ajouter des tampons / points, utiliser une récompense. Fonctionne hors ligne.
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { canUseUnknownCard, displayedCard, programOf, unknownCard } from "@/lib/ledger";
import { pointsForAmount } from "@/lib/rules";
import { useStore } from "@/lib/store";
import type { CardView, OpKind } from "@/lib/types";
import { plural, tn } from "@/lib/format";
import { Button, CardPreview, Field, Loading, Message, Notice, ScrollScreen, Section, Stepper, SyncStatus } from "@/ui/components";
import { space } from "@/ui/theme";
import { t } from "@/lib/i18n";

export default function CardScreen() {
  const { serial } = useLocalSearchParams<{ serial: string }>();
  const { session, ledger, online, lookup, record } = useStore();
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [qty, setQty] = useState(1);
  const [euros, setEuros] = useState("");
  const [feedback, setFeedback] = useState<{ tone: "ok" | "error"; text: string }>();

  useEffect(() => {
    let alive = true;
    void lookup(serial).then((c) => {
      if (!alive) return;
      setNotFound(!c);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [serial, lookup]);

  // Hors ligne, une carte créée depuis la dernière synchro n'est pas encore dans le cache :
  // on l'accepte comme "Nouveau client" (le serveur vérifiera à la synchro).
  const card: CardView | undefined =
    displayedCard(ledger, serial) ??
    (notFound && !online && canUseUnknownCard(ledger) ? unknownCard(ledger, serial) : undefined);
  const program = card ? programOf(ledger, card) : undefined;

  if (loading) return <Loading />;

  if (!card || !program) {
    return (
      <ScrollScreen>
        <Message
          icon="help-circle-outline"
          title={t("Carte introuvable")}
          text={t("Cette carte n'appartient pas à votre boutique, ou elle vient d'être créée et votre téléphone est hors ligne.")}
          action={<Button label={t("Scanner une autre carte")} onPress={() => router.back()} />}
        />
      </ScrollScreen>
    );
  }

  const isStamps = program.type === "stamps";
  const pts = pointsForAmount(Number.parseFloat(euros.replace(",", ".")) || 0, program.pointsPerEuro);
  const goal = isStamps ? program.stampsRequired : program.pointsRequired;
  const value = isStamps ? card.stamps : card.points;
  const pendingHere = ledger.pending.filter((o) => o.serial === serial).length;

  function act(kind: OpKind, amount: number, success: string) {
    const r = record(serial, kind, amount);
    setFeedback(r.error ? { tone: "error", text: t(r.error) } : { tone: "ok", text: success });
    if (!r.error) {
      setQty(1);
      setEuros("");
    }
  }

  return (
    <ScrollScreen>
      <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
        <SyncStatus />
      </View>

      <CardPreview
        merchantName={program.merchantName}
        title={card.firstName === "Nouveau client" ? t("Nouveau client") : card.firstName}
        type={program.type}
        value={value}
        goal={goal}
        rewardLabel={`${isStamps ? t("{value}/{goal} tampons", { value, goal }) : t("Encore {v} pts", { v: goal - value })} · ${program.rewardLabel}`}
        bgColor={program.bgColor}
        fgColor={program.fgColor}
        accentColor={program.accentColor}
        stampIcon={program.stampIcon}
        pattern={program.pattern}
        logo={program.logo}
        banner={program.banner}
        labelColor={program.labelColor}
        footer={pendingHere ? tn(pendingHere, "{n} passage pas encore envoyé", "{n} passages pas encore envoyés") : undefined}
      />

      {feedback && <Notice tone={feedback.tone} text={feedback.text} />}

      {card.rewardsAvailable > 0 && (
        <Section title={`${plural(card.rewardsAvailable, "récompense disponible", "récompenses disponibles")}`}>
          <View style={{ padding: space.md, gap: space.md }}>
            <Notice tone="info" text={program.rewardLabel} />
            <Button
              label={t("Utiliser une récompense")}
              icon="gift-outline"
              onPress={() => act("reward", 1, t("Récompense utilisée"))}
              color={program.accentColor}
              textColor={program.bgColor}
            />
          </View>
        </Section>
      )}

      {isStamps ? (
        <Section title={t("Ajouter des tampons")}>
          <View style={{ padding: space.md, gap: space.md }}>
            <Stepper value={qty} onChange={setQty} min={1} max={goal} label={t("Tampons")} />
            <Button label={t("Ajouter {v}", { v: plural(qty, "tampon") })} onPress={() => act("stamp", qty, `+${plural(qty, "tampon")}`)} />
          </View>
        </Section>
      ) : (
        <Section title={t("Ajouter des points")}>
          <View style={{ padding: space.md, gap: space.md }}>
            <Field
              label={t("Montant de l'achat (€)")}
              value={euros}
              onChangeText={(v) => setEuros(v.replace(/[^\d.,]/g, ""))}
              keyboardType="decimal-pad"
              placeholder="0,00"
              hint={t("{pointsPerEuro} point(s) par euro", { pointsPerEuro: program.pointsPerEuro })}
            />
            <Button
              label={pts > 0 ? t("Ajouter {v}", { v: plural(pts, "point") }) : t("Ajouter des points")}
              onPress={() => act("points", pts, `+${plural(pts, "point")}`)}
              disabled={pts < 1}
            />
          </View>
        </Section>
      )}

      {session?.staff && (
        <Button
          label={t("Voir la fiche client")}
          variant="secondary"
          icon="person-outline"
          onPress={() => router.push({ pathname: "/customer/[serial]", params: { serial } })}
        />
      )}
      <Button label={t("Scanner un autre client")} variant="secondary" icon="qr-code-outline" onPress={() => router.back()} />
    </ScrollScreen>
  );
}
