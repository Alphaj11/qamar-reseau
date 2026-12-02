import { Redirect } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, View } from "react-native";
import { Text } from "@/ui/text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { API_URL, OfflineError } from "@/lib/api";
import { BRAND } from "@/lib/brand";
import { useStore } from "@/lib/store";
import { Button, Field, Screen } from "@/ui/components";
import { QamarLogo } from "@/ui/logo";
import { type as typo, usePalette } from "@/ui/theme";
import { lang, LANGS, setLang, t } from "@/lib/i18n";

// Adresse de la page d'inscription commerçant (web/src/app/inscription), écrite en clair et
// tirée du serveur configuré (en production : app.qamar-conception.fr/inscription).
const SIGNUP_SITE = `${API_URL.replace(/^https?:\/\//, "")}/inscription`;

export default function Login() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { session, login, startDemo } = useStore();
  const [demoLoading, setDemoLoading] = useState(false);
  const [email, setEmail] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);

  if (session) return <Redirect href="/" />;

  async function submit() {
    setError(undefined);
    if (!email.trim() || !/^\d{4,8}$/.test(pin)) {
      setError(t("Saisissez votre e-mail et votre code (4 à 8 chiffres)."));
      return;
    }
    setLoading(true);
    try {
      await login(email, pin);
    } catch (e) {
      setError(e instanceof OfflineError ? t("Pas de connexion. La première connexion nécessite Internet.") : (e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function discover() {
    setError(undefined);
    setDemoLoading(true);
    try {
      await startDemo();
    } catch (e) {
      setError(e instanceof OfflineError ? t("Pas de connexion. La démo nécessite Internet.") : (e as Error).message);
    } finally {
      setDemoLoading(false);
    }
  }

  return (
    <Screen>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24, paddingTop: insets.top + 24, gap: 28 }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ gap: 28 }}>
            <QamarLogo size={44} />
            <View style={{ gap: 10 }}>
              <Text style={typo.display} accessibilityLabel={t("{appName}, la fidélité de votre boutique", { appName: BRAND.appName })}>
                {t("La fidélité,")}{"\n"}{t("à la manière ")}<Text style={[typo.display, { color: p.accent }]}>{t("Qamar.")}</Text>
              </Text>
              <Text style={{ color: p.muted, fontSize: 16, lineHeight: 22 }}>{t("Connectez-vous avec le compte de votre boutique.")}</Text>
            </View>
          </View>
          <View style={{ gap: 16 }}>
            <Field
              label={t("E-mail")}
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="username"
            />
            <Field
              label={t("Code")}
              value={pin}
              onChangeText={(v) => setPin(v.replace(/\D/g, "").slice(0, 8))}
              keyboardType="number-pad"
              secureTextEntry
              textContentType="password"
              onSubmitEditing={submit}
            />
            {error ? <Text style={{ color: p.danger, fontSize: 14 }}>{error}</Text> : null}
            <Button label={t("Se connecter")} onPress={submit} loading={loading} />
            <Button label={t("Code oublié ?")} variant="secondary" onPress={() => void Linking.openURL(`${API_URL}/code-oublie`)} />
          </View>
          <View style={{ gap: 10, borderTopWidth: 1, borderTopColor: p.line, paddingTop: 22 }}>
            <Button label={t("Découvrir l'appli")} variant="secondary" icon="sparkles-outline" onPress={() => void discover()} loading={demoLoading} />
            <Text style={{ color: p.muted, fontSize: 13, lineHeight: 18, textAlign: "center" }}>
              {t("Une boulangerie fictive pour tout essayer : caisse, studio de carte, statistiques. Rien n'est enregistré.")}
            </Text>
          </View>
          {/* Sur iPhone / Android : simple mention de l'adresse d'inscription, en texte (ni lien,
              ni bouton, ni prix, ni formule qui pousse à acheter), pour rester dans la règle App Store 3.1.1. */}
          {Platform.OS !== "web" && (
            <View style={{ gap: 6, borderTopWidth: 1, borderTopColor: p.line, paddingTop: 20, alignItems: "center" }}>
              <Text style={{ color: p.muted, fontSize: 14, fontWeight: "600", textAlign: "center" }}>{t("Pas encore de compte ?")}</Text>
              <Text style={{ color: p.muted, fontSize: 13, lineHeight: 18, textAlign: "center" }}>
                {t("Les comptes boutique se créent sur {site}", { site: SIGNUP_SITE })}
              </Text>
            </View>
          )}
          <View style={{ flexDirection: "row", justifyContent: "center", gap: 8 }} accessibilityLabel={t("Langue")}>
            {LANGS.map((l) => (
              <Pressable
                key={l.code}
                onPress={() => void setLang(l.code)}
                accessibilityRole="button"
                accessibilityState={{ selected: l.code === lang }}
                style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: l.code === lang ? p.accent : p.line }}
              >
                <Text style={{ fontSize: 13, color: l.code === lang ? p.accent : p.muted, fontWeight: l.code === lang ? "600" : "400" }}>{l.label}</Text>
              </Pressable>
            ))}
          </View>
          {/* Offre et inscription : seulement sur le web. Les applis iPhone / Android ne renvoient
              vers aucun achat (règles App Store 3.1.3(f) et Google Play). */}
          {Platform.OS === "web" && (
            <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: p.line, paddingTop: 20 }}>
              <Text style={typo.titleS}>{t("Pas encore de compte ?")}</Text>
              <Text style={{ color: p.muted }}>{t("Créez la carte de fidélité de votre commerce : 25 € HT / mois, sans engagement.")}</Text>
              <Button label={t("Créer ma carte commerçant")} variant="secondary" onPress={() => void Linking.openURL(`${API_URL}/inscription`)} />
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
