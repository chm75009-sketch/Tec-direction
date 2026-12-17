# Passation : version multi-clients

Mis à jour le 17 décembre 2026. Le chantier a quitté le dépôt JURISPRUDENCE :
il vit maintenant ici, branche `multi-clients` du dépôt Tec-direction, dossier
`multi/`. Rien n'est en ligne. Le site de T.E.C (branche `main`) et ses
données n'ont pas été touchés.

## La demande de l'utilisatrice

Une seule application en ligne pour tous les clients, un compte par personne
avec son rôle (gérant, cabinet, chef de parc), au lieu d'une copie par client
avec des mots de passe partagés. Sécurité et RGPD irréprochables. T.E.C ne
bascule qu'après validation, en parallèle, sans rien effacer.

## Ce qui est fait (dossier `multi/`)

- `assembler.py` fabrique `site/` à partir des pages de la racine de ce dépôt
  (source unique depuis le 17 décembre 2026), sans rien y écrire et sans rien
  emporter de T.E.C : ni son dossier chiffré, ni sa porte, ni sa marque (celle
  de l'application, relevée dans `marque-application.json`). Toute page
  inconnue arrête l'assemblage. Il calcule aussi les empreintes des scripts
  de chaque page (`csp-pages.js`, que le serveur lit).
- `worker.js` : le serveur. Annuaire et un coffre par entreprise (Durable
  Objects, zone UE), documents dans R2 (UE).
- `propres/` : les pages et scripts propres à cette version.

### Les comptes et la sécurité

- Mot de passe jamais envoyé (PBKDF2 600 000 tours sur l'appareil), preuve
  repassée côté serveur avec POIVRE.
- Double authentification (TOTP, application du téléphone) obligatoire pour
  le gérant et le cabinet, dix codes de secours, un code ne sert qu'une fois.
- Paire de clés ECDH par compte. Retirer une personne renouvelle la clé de
  l'entreprise (`rotation.js`) : tout est relu, rechiffré, vérifié au nom et à
  la taille près, dans un espace neuf (une « époque ») ; l'ancien reste intact
  trente et un jours. Les autres appareils sont renvoyés à la porte, leurs
  modifications non envoyées repartent ensuite, leurs documents gardés sur
  l'appareil sont rechiffrés grâce au trousseau.
- Clé de récupération par entreprise (mot de passe oublié du gérant ou du
  cabinet), remplacée après chaque usage, suivie par le renouvellement.
- Changement de mot de passe dans l'application (`mon-compte.html`),
  déconnexion, « déconnecter et effacer cet appareil », fin de séance après
  quinze minutes sans geste.
- Séance de personne : gérer l'équipe demande la clé ET la séance d'un
  gérant ou du cabinet ; une clé copiée seule ne gère rien.
- Politique de sécurité du contenu par empreintes (un script injecté ne
  s'exécute pas), en-têtes de sécurité sur toutes les réponses, essais
  limités sur le code d'administration.
- Journal de l'équipe, chaîné par empreintes, vérifié sur l'appareil, gardé
  un an, sans contenu RH (`journal-equipe.html`).

### Les données

- Le partage (`propres/synchro.js`, repris de T.E.C) avec deux corrections :
  une valeur par défaut écrite avant le premier partage ne recouvre plus la
  vraie donnée ; le nom de la personne connectée ne voyage plus d'un
  appareil à l'autre. La marque de retrait d'un document garde son nom, pour
  que la restauration le retrouve.
- Fiche des salariés et du gérant pour toutes les entreprises : le lien porte
  l'entreprise, la page montre l'identité publiée par l'employeur
  (`acces.html`), plus rien de T.E.C.
- Export complet en ZIP (`export.html`) : données en JSON, documents dans leur
  format d'origine.
- Fin du contrat (`admin.html`, « Clore ») : clés, accès, invitations et
  comptes devenus inutiles effacés tout de suite ; données, documents,
  sauvegardes et corbeille effacés dans la minute. Vérifié dans le stockage.

## Les essais (`essais/`, Playwright, en local)

parcours-complet, partage-gerant-cabinet, deux-entreprises,
appareil-en-retard, retrait, journal, restauration, fiche, pages, lecture,
secours, fin-contrat. Tous passent. `outils.js` fait la porte, la double
authentification comprise.

    cd multi && python3 assembler.py
    printf 'ADMIN_CODE=essai-local-123\nPOIVRE=%s\n' "$(python3 -c 'import secrets;print(secrets.token_hex(32))')" > .dev.vars
    npx wrangler@4 dev --port 8788 --ip 127.0.0.1
    SECRETS_ESSAI=/tmp/secrets.json node essais/parcours-complet.js   (puis les autres, dans l'ordre ci-dessus)

## Fait aussi le 17 décembre 2026

- Durées de conservation (référentiel CNIL du 2 avril 2026, mis à jour le
  20 mai 2026, articles relus à la source) : `conservation.html` montre les
  durées et ce qui les a dépassées (salariés partis depuis plus de cinq ans,
  heures de plus d'un an, forfait en jours de plus de trois ans, tachygraphe
  de plus d'un an, contraventions de plus de douze mois) et l'efface sur
  confirmation, noté au journal.
- Revenir à une date passée (`restaurer.html`) : d'après une copie du serveur,
  ce qui manque aujourd'hui revient, rien n'est enlevé ; une donnée d'un seul
  bloc ne se remplace que cochée ; les documents se reprennent dans la
  corbeille.
- Le contrôle URSSAF de T.E.C, son adresse réelle donnée en exemple et son nom
  dans un modèle de lettre ne partent plus chez les autres entreprises
  (`assembler.py`, « ce qui n'appartient qu'à T.E.C »).
- Fin de séance après quinze minutes sans geste (choix de l'utilisatrice).

## Reste à faire

1. Projet Cloudflare de test (l'utilisatrice le crée sur son compte :
   répertoire racine `multi`, construction `python3 assembler.py`, secrets
   POIVRE et ADMIN_CODE, compartiment R2 « multi-clients-documents » en zone
   UE), puis audit extérieur, puis bascule de T.E.C en parallèle.
2. Points juridiques du cahier des charges, section 8 (qualification,
   contrat de sous-traitance, registre, analyse d'impact) : à faire valider
   par un juriste.
