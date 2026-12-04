# Publier l'appli sur Google Play

Visuels prêts dans le dossier `google-play/` des fichiers du projet Claude (ils ne sont pas dans ce dépôt) : icône 512 × 512, bannière 1024 × 500, 4 captures téléphone.

## 1. Créer l'appli dans la Play Console

Play Console › **Créer une application** : nom `MyQamar Fidelity`, langue par défaut Français (France), **Application**, **Gratuite**. Cocher les déclarations.

## 2. Fabriquer le fichier Android (depuis `mobile`)

```
npx eas-cli@latest build --platform android --profile production
```

- À la question sur la clé (« Generate a new Android Keystore? ») : répondre **Oui**. EAS la garde pour vous.
- À la fin, EAS donne un lien : téléchargez le fichier **.aab**.

## 3. Premier envoi : à la main (obligatoire la première fois)

Play Console › **Tester › Test interne** › onglet Testeurs : créer une liste avec votre adresse Gmail.
Puis **Créer une release** › accepter la **signature d'application par Google Play** › déposer le fichier .aab › nom de version `1.0.0` › Enregistrer › Vérifier › **Lancer le déploiement en test interne**.

Sans téléphone Android : quelques heures après l'envoi, la Console publie un **rapport de pré-lancement** (Tester › Rapport de pré-lancement). Google y installe l'appli sur de vrais téléphones et montre des captures, les plantages et les problèmes d'affichage. Pour que le robot aille plus loin que l'écran de connexion, renseignez le compte de test (le même que pour Apple) dans Rapport de pré-lancement › Paramètres › Identifiants de connexion.

## 4. Remplir « Contenu de l'application » (Règles › Contenu de l'application)

- **Règles de confidentialité** : `https://app.qamar-conception.fr/confidentialite`
- **Accès aux applications** : « Tout ou partie des fonctionnalités sont restreintes ». Ajouter le compte de test utilisé pour Apple (e-mail et code), avec la note : « Application professionnelle pour commerçants. Sans compte : bouton "Découvrir l'appli" sur l'écran de connexion (boutique de démonstration). »
- **Annonces** : Non.
- **Classification du contenu** : questionnaire, catégorie « Utilitaires, productivité… », répondre Non partout.
- **Public cible** : 18 ans et plus.
- **Sécurité des données** :
  - Données collectées : oui. Chiffrées en transit : oui. Suppression possible : oui.
  - Infos personnelles : **Nom** (obligatoire), **Adresse e-mail** (obligatoire pour le commerçant, facultative pour ses clients), **Numéro de téléphone** (facultatif, clients). Objet : fonctionnement de l'appli, gestion du compte. Non partagées.
  - Infos personnelles › **ID utilisateur** (obligatoire) : identifiants des comptes commerçant et vendeur, et numéro de carte des clients. Objet : fonctionnement de l'appli, gestion du compte. Non partagés.
  - Infos personnelles › **Autres infos** : date d'anniversaire des clients (facultative).
  - Activité dans l'appli › **Autres actions** : historique des passages et récompenses des clients.
  - Position : **Position précise**, facultative (adresse de la boutique pour le Wallet).
  - Photos : **Photos**, facultatives (logo de la carte).
  - Lien de suppression du compte : `https://app.qamar-conception.fr/confidentialite` (section « Vos droits » : suppression dans l'appli, ou par e-mail sans l'appli)
- **Applis gouvernementales / financières / santé** : Non.

## 5. Fiche du Play Store (Croissance › Fiche principale)

- **Nom** : MyQamar Fidelity
- **Description courte** (80 caractères max) : `Cartes de fidélité Wallet pour votre boutique : scannez, fidélisez, suivez.`
- **Description complète** :
  > MyQamar Fidelity remplace la carte de fidélité en carton par une carte dans Google Wallet et Apple Wallet.
  > Vos clients scannent votre QR code et ajoutent la carte en deux gestes, sans application à installer.
  > En caisse, scannez la carte : le tampon s'ajoute et la carte du client se met à jour toute seule. Ça marche même sans réseau.
  > Créez une carte à votre image dans le studio : modèles par métier (boulangerie, café, coiffeur, pizzeria…), logo, couleurs, pictogrammes.
  > Suivez vos visites, vos nouveaux clients et les récompenses, envoyez un message à vos clients et faites revenir ceux qui ne passent plus.
  > Application réservée aux commerçants ayant un compte MyQamar Fidelity.
- **Icône** : `icone-512.png` · **Bannière** : `banniere-1024x500.png` · **Captures téléphone** : les 4 `capture-*.png`
- **Catégorie** : Entreprise · **E-mail de contact** : celui du support · **Site web** : `https://app.qamar-conception.fr`

Paiements : comme sur iPhone, l'appli Android ne montre ni prix, ni bouton d'abonnement, ni lien vers un paiement (seulement l'adresse du site en texte simple).

## 6. Passer en production

Quand le test interne est bon : **Production › Créer une release** › « Ajouter depuis la bibliothèque » (reprendre le même fichier) › Lancer. Google relit l'appli (de quelques heures à quelques jours pour un nouveau compte).

## Ensuite

- Les corrections de texte et d'écrans passent par `npx eas-cli@latest update --channel production` (iPhone et Android en même temps).
- Pour envoyer les prochaines versions Android sans passer par la Console : créer une clé de compte de service Google (fichier JSON), l'ajouter avec `npx eas-cli@latest credentials`, puis fabriquer et envoyer en une fois : `npx eas-cli@latest build --platform android --profile production --auto-submit` (envoie bien le .aab de production, jamais un .apk de test). Le réglage d'envoi (test interne, en brouillon) est déjà dans `eas.json`.

## En attendant Google Play : l'APK sur qamar-conception.fr/fidelite

Le profil `apk` de `eas.json` reprend exactement le profil `production` (même adresse de serveur, canal `production` pour les mises à jour EAS Update, même clé de signature gardée par EAS), mais fabrique un fichier `.apk` installable directement au lieu du `.aab` réservé à Google Play.

1. Depuis `mobile/` : `npx eas-cli@latest build --platform android --profile apk`
2. À la fin, télécharger le `.apk` depuis la page du build sur expo.dev et le renommer `myqamar-fidelity.apk`.
3. Cloudflare > R2 > bucket `qamar-telechargements` > Upload : déposer le fichier (il remplace l'ancien s'il existe).
4. Le site le sert à l'adresse fixe https://qamar-conception.fr/telechargement/myqamar-fidelity.apk (bouton « Android (APK) » de la page fidélité).

Les corrections publiées avec `npx eas-cli@latest update --channel production` arrivent aussi sur cet APK. Un nouvel APK n'est nécessaire que si `app.json` ou les modules natifs changent.

Signature : l'APK est signé avec la clé EAS. Sur Google Play, Google re-signe l'appli avec sa propre clé (Play App Signing), sauf si, avant le premier envoi d'un `.aab`, on choisit dans la Console « Intégrité de l'appli > Signature de l'appli > utiliser une autre clé » et qu'on y importe la clé EAS (récupérable avec `npx eas-cli@latest credentials`). Sans ce choix, les personnes qui ont l'APK devront le désinstaller avant d'installer la version Google Play, puis se reconnecter. Avant de désinstaller, ouvrir l'appli connectée à Internet pour que les passages enregistrés hors ligne soient envoyés : ceux encore en attente sur le téléphone seraient perdus. Tout le reste est sur le serveur.
