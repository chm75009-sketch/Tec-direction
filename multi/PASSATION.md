# Passation : version multi-clients

Écrit le 17 décembre 2026 par la session Nomos, qui a commencé ce chantier
par erreur : il appartient à l'application Jurisprudence. Tout est ici, sur la
branche `multi-clients` du dépôt JURISPRUDENCE. Rien n'est en ligne. Le site
de T.E.C (dépôt Tec-direction) et ses données n'ont pas été touchés.

## La demande de l'utilisatrice

Une seule application en ligne pour tous les clients, un compte par personne
avec son rôle (gérant, cabinet, chef de parc), au lieu d'une copie par client
avec des mots de passe partagés. Sécurité et RGPD irréprochables. T.E.C ne
bascule qu'après validation, en parallèle, sans rien effacer.

## Ce qui est fait (dossier `multi/`)

- `worker.js` : le serveur. Annuaire (entreprises, comptes, accès,
  invitations) et un coffre par entreprise, deux Durable Objects SQLite en
  zone UE ; documents et photos dans R2 (UE) ; partage et fiches au même
  protocole que le site de T.E.C ; l'entreprise est reconnue au jeton du
  partage.
- `propres/` : la porte (`entrer.html`, connexion et invitation),
  l'administration (`admin.html`, créer une entreprise, code ADMIN_CODE),
  les accès de l'équipe (`acces.html`), le chiffrement des comptes
  (`compte.js`), et `synchro.js`, `verrou.js`, `sans-cache.js`, `sw-min.js`
  repris de Tec-direction (le verrou laisse passer `admin.html`).
- `assembler.py` : fabrique `site/` depuis `../docs` sans jamais écrire dans
  `docs`, pose les lignes du verrou et du partage, une retouche (le nom de la
  personne connectée signe la validation d'une fiche), et les suffixes ?v=.
- `wrangler.toml` : projet Cloudflare « multi-clients », à créer à part.
- `CAHIER-DES-CHARGES.md` : les exigences sécurité et RGPD, d'après deux
  relectures extérieures. À lire en premier.
- `essais/` : les scripts Playwright des essais locaux.

## Essayé en local (wrangler dev + Playwright), avant le dernier changement

Création d'une entreprise, invitations gérant et cabinet, lien à usage
unique, mauvais mot de passe refusé, partage gérant vers cabinet (registre),
isolation de deux entreprises, choix de l'entreprise pour un compte qui en a
deux, page des accès, chef de parc confiné au parc, page fermée sans séance.

## Pas encore essayé

Le dernier changement : la preuve du mot de passe repassée côté serveur dans
PBKDF2 (100 000 tours) avec le secret POIVRE (worker.js, « la preuve,
repassée »). Relancer `essais/parcours-complet.js` après avoir vidé
`.wrangler/state` (les anciens comptes de test ont l'ancien hachage), avec
dans `.dev.vars` : `ADMIN_CODE=essai-local-123` et `POIVRE=` 64 caractères
hexadécimaux.

## Reste à faire, dans l'ordre

1. Révocation : paire de clés ECDH par compte, renouvellement de la clé de
   l'entreprise à chaque retrait (cahier, section 3).
2. Clé de récupération, changement de mot de passe dans l'appli, double
   authentification par application avec codes de secours.
3. En-têtes de sécurité (CSP stricte, interdiction d'affichage dans un autre
   site), fin de séance après inactivité, « Se déconnecter », lien « Accès de
   l'équipe » dans le menu.
4. Journal des actions sensibles (cahier, section 7).
5. Fiche des salariés (fiche-chauffeur, propre à Tec-direction) : le lien doit
   porter `?e=ENTREPRISE` ; `fiches-recues.js` appelle `/fiches/cle` sans
   jeton (répond 400 en multi-clients).
6. Export, effacement en fin de contrat, durées de conservation réglables.
7. Vérifier quels documents sont rangés dans la rubrique « flotte » (lisibles
   avec la clé du parc).
8. Essais sur deux appareils dont l'un en retard, restauration réelle d'une
   sauvegarde.
9. Projet Cloudflare de test (l'utilisatrice le crée sur son compte), puis
   audit extérieur, puis bascule de T.E.C en parallèle.

## Lancer les essais en local

    cd multi && python3 assembler.py
    npx wrangler@4 dev --port 8788 --ip 127.0.0.1
    node essais/parcours-complet.js
