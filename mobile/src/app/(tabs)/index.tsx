// Onglet Accueil : la journée en un coup d'œil, les raccourcis, et les premiers pas d'un nouveau commerce.
import { router } from "expo-router";
import { Platform, RefreshControl, StyleSheet, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { Text } from "@/ui/text";
import { api } from "@/lib/api";
import { describeOp, formatRelative, plural, tn } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { Home } from "@/lib/types";
import { useRemote } from "@/lib/useRemote";
import { Button, DemoBanner, ErrorMessage, Loading, Notice, Row, ScrollScreen, Section, SyncStatus } from "@/ui/components";
import { QamarMark } from "@/ui/logo";
import { WalletPreview } from "@/ui/WalletPreview";
import { radius, space, type as typo, usePalette } from "@/ui/theme";
import { t } from "@/lib/i18n";

export default function HomeScreen() {
  const p = usePalette();
  const { session, ledger, logout } = useStore();
  const owner = session?.staff.role === "owner";
  const { data, error, loading, refreshing, reload } = useRemote((token) => api.home(token));
  const firstName = session?.staff.name.split(" ")[0] ?? "";
  const pastDue = session?.subscription?.status === "past_due";

  return (
    <ScrollScreen
      tabs
      title={t("Bonjour {firstName}", { firstName })}
      eyebrow={data?.merchantName ?? ledger.merchantName}
      right={<SyncStatus />}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={p.accent} />}
    >
      {session?.demo && <DemoBanner onExit={() => void logout()} />}

      {pastDue && owner && (
        <Notice tone="error" text={t("Le dernier paiement de l'abonnement a échoué. Mettez à jour votre moyen de paiement pour éviter une coupure.")} />
      )}

      <Button label={t("Scanner une carte")} icon="scan-outline" onPress={() => router.navigate("/scan")} />

      {loading ? (
        <Loading />
      ) : error || !data ? (
        <>
          <ErrorMessage error={error ?? { kind: "other", message: t("Indisponible") }} onRetry={reload} />
          {ledger.pending.length > 0 && (
            <Notice tone="info" text={tn(ledger.pending.length, "{n} passage enregistré sur ce téléphone, envoi au retour du réseau.", "{n} passages enregistrés sur ce téléphone, envoi au retour du réseau.")} />
          )}
        </>
      ) : (
        <HomeContent data={data} owner={owner} />
      )}
    </ScrollScreen>
  );
}

function HomeContent({ data, owner }: { data: Home; owner: boolean }) {
  const diff = data.today.visits - data.yesterday.visits;
  const vsYesterday = diff === 0 ? t("comme hier") : t("{v}{v2} par rapport à hier", { v: diff > 0 ? "+" : "−", v2: Math.abs(diff) });
  const steps = [
    { done: data.onboarding.customized, title: t("Personnaliser la carte"), subtitle: t("Couleurs, nom, récompense"), section: "apparence" },
    { done: data.onboarding.location, title: t("Ajouter l'adresse de la boutique"), subtitle: t("La carte s'affiche quand un client passe à côté"), section: "proximite" },
    { done: data.onboarding.firstCustomer, title: t("Inscrire un premier client"), subtitle: t("Imprimez le QR code et posez-le en caisse"), section: "qr" },
    { done: data.onboarding.firstVisit, title: t("Faire un premier passage"), subtitle: t("Scannez la carte d'un client"), section: undefined },
  ];
  const todo = steps.filter((s) => !s.done).length;
  // Tant qu'aucun passage n'a eu lieu, des compteurs à zéro ne disent rien : on montre plutôt la carte prête à l'emploi.
  const launching = owner && !data.onboarding.firstVisit;

  return (
    <>
      {launching ? (
        <LaunchCard customers={data.customers} />
      ) : (
      <TodayCard
        visits={data.today.visits}
        vsYesterday={vsYesterday}
        newCustomers={data.today.newCustomers}
        customers={data.customers}
        rewards={data.today.rewardsRedeemed}
        rewardsPending={data.rewardsPending}
      />
      )}

      {owner && todo > 0 && (
        <Section title={t("Premiers pas · {v}/{length}", { v: steps.length - todo, length: steps.length })}>
          {steps.map((s, i) => (
            <Row
              key={s.title}
              icon={s.done ? "checkmark-circle" : "ellipse-outline"}
              title={s.title}
              subtitle={s.done ? t("Fait") : s.subtitle}
              onPress={
                s.done
                  ? undefined
                  : () => (s.section ? router.navigate({ pathname: "/carte", params: { section: s.section } }) : router.navigate("/scan"))
              }
              last={i === steps.length - 1}
            />
          ))}
        </Section>
      )}

      <Section title={t("Raccourcis")}>
        <Row icon="people-outline" title={t("Clients")} subtitle={t("Rechercher, voir l'historique")} onPress={() => router.push("/clients")} last={!owner} />
        {owner && (
          <>
            <Row
              icon="chatbubble-ellipses-outline"
              title={t("Envoyer un message")}
              subtitle={t("Une promo, une nouveauté")}
              onPress={() => router.navigate({ pathname: "/carte", params: { section: "messages" } })}
            />
            <Row
              icon="qr-code-outline"
              title={t("QR code d'inscription")}
              subtitle={t("Afficher, imprimer, partager")}
              onPress={() => router.navigate({ pathname: "/carte", params: { section: "qr" } })}
              last
            />
          </>
        )}
      </Section>

      <Section title={t("Activité récente")}>
        {data.recent.length === 0 ? (
          <Row title={t("Aucun passage pour le moment")} last />
        ) : (
          data.recent.map((r, i) => (
            <Row
              key={r.id}
              icon={r.kind === "reward" ? "gift-outline" : "checkmark-circle-outline"}
              title={`${r.firstName} · ${describeOp(r.kind, r.amount)}`}
              subtitle={`${formatRelative(r.occurredAt)} · ${r.by}`}
              onPress={() => router.push({ pathname: "/customer/[serial]", params: { serial: r.serial } })}
              last={i === data.recent.length - 1}
            />
          ))
        )}
      </Section>
    </>
  );
}

/** Nouveau commerce : la carte telle que les clients la verront, et comment démarrer en 3 gestes. */
function LaunchCard({ customers }: { customers: number }) {
  const p = usePalette();
  const { ledger } = useStore();
  const program = ledger.programs[0];
  const steps = [
    { n: "1", title: t("Le client scanne votre QR code"), text: t("Posé en caisse ou en vitrine. Aucune appli à installer.") },
    { n: "2", title: t("Sa carte arrive dans son téléphone"), text: t("Apple Wallet ou Google Wallet, en 20 secondes.") },
    { n: "3", title: t("Vous scannez sa carte à chaque achat"), text: t("Les tampons s'ajoutent et sa carte se met à jour toute seule.") },
  ];
  return (
    <Animated.View entering={FadeInDown.duration(500).delay(80)} style={[styles.today, { backgroundColor: p.night, gap: space.xl }]}>
      <View style={{ gap: 6 }}>
        <Text style={[typo.label, { color: p.accentLight }]}>{customers > 0 ? t("Premiers clients inscrits") : t("Votre carte est prête")}</Text>
        <Text style={{ color: p.onInverse, fontSize: 26, fontWeight: "700", letterSpacing: -0.8, lineHeight: 30 }}>
          {t("Voici ce que vos clients verront dans leur téléphone.")}
        </Text>
      </View>
      {program ? (
        <WalletPreview
          kind={Platform.OS === "android" ? "google" : "apple"}
          merchantName={program.merchantName}
          title={program.name}
          type={program.type}
          value={program.type === "stamps" ? Math.max(1, Math.ceil(program.stampsRequired / 3)) : Math.round(program.pointsRequired / 3)}
          goal={program.type === "stamps" ? program.stampsRequired : program.pointsRequired}
          rewardLabel={program.rewardLabel}
          bgColor={program.bgColor}
          fgColor={program.fgColor}
          accentColor={program.accentColor}
          labelColor={program.labelColor}
          stampIcon={program.stampIcon}
          pattern={program.pattern}
          logo={program.logo}
          banner={program.banner}
        />
      ) : null}
      <View style={{ gap: space.lg }}>
        {steps.map((s) => (
          <View key={s.n} style={{ flexDirection: "row", gap: space.md }}>
            <View style={[styles.stepNum, { backgroundColor: p.accent }]}>
              <Text style={{ color: "#fff", fontWeight: "700" }}>{s.n}</Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: p.onInverse, fontWeight: "600", fontSize: 15 }}>{s.title}</Text>
              <Text style={{ color: p.nightMuted, fontSize: 13, lineHeight: 18 }}>{s.text}</Text>
            </View>
          </View>
        ))}
      </View>
      <View style={{ gap: space.sm }}>
        <Button label={t("Afficher mon QR code")} icon="qr-code-outline" onPress={() => router.navigate({ pathname: "/carte", params: { section: "qr" } })} />
        <Button label={t("Personnaliser ma carte")} icon="color-palette-outline" variant="secondary" onPress={() => router.navigate({ pathname: "/carte", params: { section: "apparence" } })} />
      </View>
    </Animated.View>
  );
}

/** Carte « Aujourd'hui » : le bloc nuit de Qamar, avec le passage du jour en grand. */
function TodayCard(props: { visits: number; vsYesterday: string; newCustomers: number; customers: number; rewards: number; rewardsPending: number }) {
  const p = usePalette();
  return (
    <Animated.View entering={FadeInDown.duration(500).delay(80)} style={[styles.today, { backgroundColor: p.night }]}>
      <View style={styles.todayHead}>
        <Text style={[typo.label, { color: p.nightMuted }]}>{t("Aujourd'hui")}</Text>
        <QamarMark width={34} plate={p.night2} />
      </View>
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 10 }}>
        <Text style={{ color: p.onInverse, fontSize: 64, fontWeight: "700", letterSpacing: -2.5, lineHeight: 66, fontVariant: ["tabular-nums"] }}>
          {props.visits}
        </Text>
        <View style={{ paddingBottom: 10, gap: 2 }}>
          <Text style={{ color: p.onInverse, fontSize: 16, fontWeight: "600" }}>{props.visits > 1 ? t("passages") : t("passage")}</Text>
          <Text style={{ color: p.accentLight, fontSize: 12, fontFamily: "mono" }}>{props.vsYesterday}</Text>
        </View>
      </View>
      <View style={[styles.todayRow, { borderTopColor: p.nightLine }]}>
        <TodayFigure label={t("Nouveaux clients")} value={props.newCustomers} hint={t("{v} au total", { v: plural(props.customers, "client") })} />
        <View style={{ width: 1, backgroundColor: p.nightLine }} />
        <TodayFigure label={t("Récompenses")} value={props.rewards} hint={t("{rewardsPending} en attente", { rewardsPending: props.rewardsPending })} />
      </View>
    </Animated.View>
  );
}

function TodayFigure({ label, value, hint }: { label: string; value: number; hint: string }) {
  const p = usePalette();
  return (
    <View style={{ flex: 1, gap: 4 }} accessibilityLabel={`${label} : ${value}, ${hint}`}>
      <Text style={[typo.label, { color: p.nightMuted }]}>{label}</Text>
      <Text style={{ color: p.onInverse, fontSize: 26, fontWeight: "600", letterSpacing: -0.6 }}>{value}</Text>
      <Text style={{ color: p.nightMuted, fontSize: 12 }}>{hint}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  today: { borderRadius: radius.xl, padding: space.xl, gap: space.lg, overflow: "hidden" },
  todayHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  stepNum: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  todayRow: { flexDirection: "row", gap: space.lg, borderTopWidth: 1, paddingTop: space.lg },
});
