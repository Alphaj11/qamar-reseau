// Onglets : Accueil · Analyse · Scanner · Carte · Profil, dans la barre flottante Qamar.
// Les 5 onglets sont toujours là ; pour un vendeur, Analyse et Carte affichent « réservé au responsable ».
import { Redirect } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { useStore } from "@/lib/store";
import { QamarTabBar, type TabSpec } from "@/ui/TabBar";
import { usePalette } from "@/ui/theme";
import { t } from "@/lib/i18n";

export default function TabsLayout() {
  const { session, ledger } = useStore();
  const p = usePalette();
  if (!session) return <Redirect href="/login" />;
  if (session.subscription?.active === false) return <Redirect href="/abonnement" />;
  const pending = ledger.pending.length;

  const specs: Record<string, TabSpec> = {
    index: { icon: "home-outline", activeIcon: "home", label: t("Accueil") },
    analyse: { icon: "stats-chart-outline", activeIcon: "stats-chart", label: t("Analyse") },
    scan: { icon: "scan-outline", activeIcon: "scan", label: t("Scanner"), badge: pending || undefined },
    carte: { icon: "card-outline", activeIcon: "card", label: t("Carte") },
    profil: { icon: "person-outline", activeIcon: "person", label: t("Profil") },
  };

  return (
    <Tabs
      tabBar={(props) => <QamarTabBar {...props} specs={specs} />}
      screenOptions={{
        headerShown: false,
        animation: "shift",
        sceneStyle: { backgroundColor: p.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t("Accueil") }} />
      <Tabs.Screen name="analyse" options={{ title: t("Analyse") }} />
      <Tabs.Screen name="scan" options={{ title: t("Scanner") }} />
      <Tabs.Screen name="carte" options={{ title: t("Ma carte") }} />
      <Tabs.Screen name="profil" options={{ title: t("Profil") }} />
    </Tabs>
  );
}
