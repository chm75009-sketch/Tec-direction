# Version multi-clients : cahier des charges sécurité et RGPD

Rédigé le 17 décembre 2026, d'après deux relectures extérieures. Rien ne
reçoit de données réelles de salariés avant que chaque point « à tester » soit
passé et que l'audit extérieur soit fait.

## 1. Les clés, où elles vivent

- La clé de l'entreprise (32 octets au hasard) naît sur l'appareil qui crée
  l'entreprise. Le serveur ne la voit jamais.
- Elle chiffre (AES-256-GCM) l'état de l'application, les sauvegardes, les
  documents et les photos, avant tout envoi.
- Elle voyage seulement dans des enveloppes fermées : celle de chaque compte,
  celle d'une invitation (fermée par le code du lien, jamais envoyé au
  serveur), celle de la clé de récupération.
- Sur l'appareil, elle vit dans la séance (sessionStorage), jamais dans le
  stockage durable.
- La clé du parc se tire de celle de l'entreprise (HMAC) ; le chef de parc ne
  reçoit qu'elle. Réserve : les fiches conducteurs passent dans l'espace du
  parc quand l'entreprise les rend visibles au chef de parc, et les documents
  de la rubrique « flotte » y sont toujours. À vérifier : ce qui est rangé là.

## 2. L'authentification

- Le mot de passe ne quitte pas l'appareil : PBKDF2-SHA256, 600 000 tours,
  sel propre au compte. Première moitié : la preuve ; seconde : la clé
  d'enveloppe.
- Le serveur ne garde pas la preuve : il la repasse dans PBKDF2 (100 000
  tours), avec le sel du compte et un secret propre au serveur (POIVRE,
  variable secrète de Cloudflare). Une base volée sans ce secret ne permet
  aucun essai hors ligne ; avec lui, chaque essai coûte 700 000 tours.
- Dix essais manqués : un quart d'heure d'attente.
- Double authentification par application (code à 6 chiffres), obligatoire
  pour le gérant et le cabinet, avec dix codes de secours. Elle protège le
  compte ; elle ne remplace pas le chiffrement. Pas de SMS.
- À faire valider par l'audit : le protocole (preuve fixe, sans défi unique,
  protégée par TLS en transit).

## 3. La révocation

- Retirer une personne efface son enveloppe sur le serveur, et ne suffit pas :
  elle a pu garder la clé. Chaque retrait déclenche donc un renouvellement :
  nouvelle clé, tout est rechiffré par l'appareil du gérant ou du cabinet, les
  anciens jetons sont refusés par le serveur, la nouvelle clé est remise aux
  seules personnes restantes.
- Pour la remettre sans connaître leur mot de passe, chaque compte a une paire
  de clés (ECDH P-256) : la clé publique est sur le serveur, la clé privée
  dans une enveloppe fermée par le mot de passe. La clé de l'entreprise est
  enveloppée pour chaque clé publique.
- Ce qui reste hors de portée et doit être dit au client : les données déjà
  copiées sur l'appareil de la personne partie avant son retrait.

## 4. Le secours

- Clé de récupération : tirée au hasard, affichée une seule fois au gérant à
  la création, jamais gardée par le serveur, remplacée après chaque usage.
  Quiconque l'obtient peut ouvrir les données : elle se conserve comme un
  titre de propriété.
- À tester pour de vrai avant la bascule : mot de passe oublié avec la clé de
  récupération, changement de gérant, nouvel appareil, restauration complète
  depuis une sauvegarde.

## 5. Le code livré au navigateur

- Aucun script extérieur aujourd'hui : à garder.
- Politique de sécurité du contenu (CSP) stricte, interdiction d'affichage
  dans un autre site, et en-têtes de sécurité sur toutes les réponses.
- 278 endroits écrivent du HTML par code, en général avec échappement : c'est
  la première cible de l'audit (injection de script).

## 6. La séance

- Fin de séance après inactivité : la clé est retirée de la séance ; les
  données restent chiffrées sur le serveur, mais celles déjà écrites sur
  l'appareil y restent lisibles. « Se déconnecter » le dit, et propose aussi
  « effacer les données de cet appareil ».

## 7. Le journal

- Connexions, invitations, retraits, renouvellements de clé, validations :
  qui, quand, quoi, jamais de contenu RH ni de secret.
- Lisible par le gérant et le cabinet de l'entreprise, gardé un an, chaque
  ligne enchaînée à la précédente (empreinte) pour qu'une modification se
  voie.

## 8. Les données personnelles

- Localisation : coffres et documents en zone Union européenne. À vérifier
  aussi pour les journaux et pour chaque sous-traitant.
- Effacement à la fin du contrat : destruction des enveloppes et des jetons
  (effacement cryptographique, immédiat), puis des données, documents,
  sauvegardes et corbeille sous 31 jours au plus. À tester.
- Conservation : durée réglable par catégorie de données, avec les exceptions
  écrites, pas une durée unique.
- Export complet des données d'une entreprise.
- Information des salariés sur la page où ils remplissent leur fiche.
- À faire valider par un juriste : la qualification (sous-traitant pour les
  données RH des clients, responsable pour la facturation et certains
  journaux), le contrat de sous-traitance, l'accord avec Cloudflare, le
  registre des traitements, la procédure de fuite, la nécessité d'une analyse
  d'impact (à examiner, pas automatique).

## 9. Avant les données réelles

Audit de sécurité extérieur du code et du protocole, puis bascule de T.E.C en
parallèle, sans rien effacer de son site actuel.
