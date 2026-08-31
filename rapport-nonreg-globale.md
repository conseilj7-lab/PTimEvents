# Tim Event — Non-régression globale et correctifs

Exécuté le 31/08/2026 · banc d'essai Node (mini-DOM, aucun appel réseau) · 2,4 s

| | Scénarios | Assertions | Réussis | Échoués |
|---|---|---|---|---|
| **Avant correctifs** (`index.html` d'origine) | 65 | 218 | 58 | **7** |
| **Après correctifs** | 65 | 218 | **65** | **0** |

---

## 1. Le bug signalé : « Imprimer / PDF » renvoie au tableau de bord

### Ce qui se passait

```js
const printWin = window.open('','_blank','width=900,height=700');
```

`printPDF()` ouvrait une fenêtre vide et y réécrivait le document avec un second jeu de styles.
Trois situations cassaient ce mécanisme :

1. **iPhone, application ajoutée à l'écran d'accueil** (mode `standalone`) : iOS n'ouvre pas
   d'onglet, il **recharge l'application dans la fenêtre courante**. L'app redémarre, `init()`
   affiche la page par défaut — le tableau de bord. C'est exactement le symptôme constaté.
2. **Pop-ups bloquées** (navigation privée, réglage Safari) : `window.open` renvoie `null`,
   l'impression échouait avec un simple message.
3. **Hors ligne** : le document réécrit chargeait les polices depuis `fonts.googleapis.com`.

Les trois chemins d'impression étaient touchés : devis / facture, feuille de route de tournée,
bon de livraison ou de reprise signé.

### Le correctif

L'impression se fait désormais **dans le document courant**, sans aucune fenêtre :

- une feuille `@media print` masque l'application et ne laisse passer que `.pdf-page`
  (barre d'outils exclue, format A4, marges 10 mm, couleurs conservées, lignes de tableau
  non coupées entre deux pages) ;
- `printPDF()` pose la classe `printing`, appelle `window.print()`, puis nettoie sur
  `afterprint` avec un filet de sécurité de 500 ms (Safari iOS n'émet pas toujours l'événement) ;
- le titre de l'onglet devient celui du document le temps de l'impression — c'est lui que
  Safari propose comme nom de fichier PDF — puis il est restauré ;
- imprimer sans document ouvert ne fait plus rien plutôt que d'ouvrir une page blanche.

Effet secondaire agréable : le second jeu de styles (≈ 3 000 caractères dupliqués) disparaît,
et l'impression fonctionne hors ligne puisqu'elle n'appelle plus les polices distantes.

---

## 2. Les autres corrections

| # | Constat | Correction |
|---|---|---|
| 2 | L'assistant demandait *« Article ambigu : chaises napoléoniennes »* alors que la correspondance est parfaite (score 1,00) : « Housse de chaise blanche » (0,90) entrait dans la fenêtre de tolérance de 0,12. Sur votre exemple type, il fallait répondre à une question inutile avant d'ouvrir le devis. | Dans `matchArticle`, une correspondance **nette** (score ≥ 0,95 **et** détachée du suivant d'au moins 0,05) ne propose plus d'options. La vraie ambiguïté « nappages » (0,875 contre 0,833) reste posée, comme prévu. |
| 3 | `showPDF()` remettait à zéro le défilement de `#pdf-wrap` au lieu de `.pdf-scroll` : un second document long s'ouvrait à la position de lecture du précédent. | Le défilement de la bonne zone est remis en haut à chaque ouverture. |
| 4 | La touche **Échap** fermait le document *et* le modal en même temps : un modal ouvert par-dessus un bon signé emportait le bon avec lui. | Échap ferme la couche du dessus seulement (modal d'abord, document ensuite). |
| 5 | Le marqueur `ASSIST-NLU-END` annoncé au §11 de `phase3-assistant.md` était absent du fichier, ce qui casse `build/splice.py`. | Marqueur rétabli autour du moteur de compréhension. |

> À reporter dans `build/nlu.js` si vous régénérez `index.html` par le script d'assemblage :
> la correction n° 2 se trouve dans la fonction `matchArticle`, entre les marqueurs
> `ASSIST-NLU-START` / `ASSIST-NLU-END`.

---

## 3. Ce que couvre la non-régression

### A · Démarrage, navigation, intégrité
- ✅ A1 — l'application démarre sans erreur JavaScript _(4 assertions)_
- ✅ A2 — les 16 écrans s'ouvrent et se rendent sans erreur _(16 assertions)_
- ✅ A3 — base corrompue (tableaux remplacés par du texte) : l'app démarre quand même _(7 assertions)_
- ✅ A4 — base illisible (JSON cassé) : repli sur la base par défaut _(2 assertions)_

### B · Impression et PDF
- ✅ B1 — l'aperçu s'ouvre et contient le document _(4 assertions)_
- ✅ B2 — aucune fenêtre ni onglet ouvert à l'impression _(2 assertions)_
- ✅ B3 — impression possible même quand les pop-ups sont bloquées _(2 assertions)_
- ✅ B4 — après impression, l'application reste sur la page en cours _(4 assertions)_
- ✅ B5 — le mode impression est retiré après coup _(2 assertions)_
- ✅ B6 — feuille de route et bon signé passent par la même visionneuse _(3 assertions)_
- ✅ B7 — la fermeture de la visionneuse ne casse pas l'écran _(3 assertions)_
- ✅ B8 — la feuille d'impression masque l'application et ne garde que le document _(4 assertions)_
- ✅ B9 — imprimer sans document ouvert ne provoque rien _(2 assertions)_
- ✅ B10 — le titre du document est restauré après impression _(1 assertion)_
- ✅ B11 — un second document s'ouvre en haut de page _(2 assertions)_
- ✅ B12 — Échap ferme la couche du dessus, pas les deux _(3 assertions)_

### C · Moteur de livraison (Phase 2)
- ✅ C1 — retrait : aucun montant, aucun supplément _(4 assertions)_
- ✅ C2 — livraison : prix = arrondi(coût × marge), marge cohérente _(4 assertions)_
- ✅ C3 — aller-retour : 4 trajets _(2 assertions)_
- ✅ C4 — prix négocié prioritaire sur le calcul _(2 assertions)_
- ✅ C5 — hors zone sans prix négocié : aucun montant automatique _(3 assertions)_
- ✅ C6 — seuil de livraison offerte : bornes 899,99 / 900 _(4 assertions)_
- ✅ C7 — marge négative détectée uniquement quand elle est subie _(2 assertions)_
- ✅ C8 — 6 saisies aberrantes : aucun NaN, aucun montant négatif _(12 assertions)_
- ✅ C9 — fonction pure : déterministe, sans effet de bord _(2 assertions)_

### D · Devis, factures, chaîne documentaire
- ✅ D1 — totaux : remises ligne et remise globale _(3 assertions)_
- ✅ D2 — création d'un devis complet depuis le formulaire _(5 assertions)_
- ✅ D3 — deux devis : numérotation et montants indépendants _(3 assertions)_
- ✅ D4 — devis → facture : lignes et montants repris _(4 assertions)_
- ✅ D5 — encaissement : partiel puis soldé _(3 assertions)_
- ✅ D6 — export Factur-X : XML bien formé, montants présents _(4 assertions)_
- ✅ D7 — export / import JSON : aller-retour intégral _(3 assertions)_
- ✅ D8 — client hostile : aucune injection possible _(3 assertions)_

### E · Assistant de saisie (Phase 3)
- ✅ E1 — nature de l'acte reconnue sur 6 formulations _(6 assertions)_
- ✅ E2 — dates, heures, nombres en toutes lettres, montants _(4 assertions)_
- ✅ E3 — catalogue : pluriels, synonymes, fautes de dictée, article inconnu _(8 assertions)_
- ✅ E3b — correspondance nette : plus de question inutile, vraie ambiguïté conservée _(4 assertions)_
- ✅ E4 — article inconnu jamais remplacé en silence _(1 assertion)_
- ✅ E5 — fonction pure : déterministe, aucune écriture en base _(2 assertions)_
- ✅ E6 — 60 dictées aberrantes : aucune exception, aucun montant négatif _(2 assertions)_
- ✅ E7 — devis pré-rempli : rien n'est enregistré sans validation _(5 assertions)_
- ✅ E8 — assistant désactivable depuis les Paramètres _(2 assertions)_

### F · Messagerie (Phase 4)
- ✅ F1 — qualification d'un message entrant _(5 assertions)_
- ✅ F2 — réponse de premier niveau : reformule, questionne, signe _(4 assertions)_
- ✅ F3 — fenêtre de 24 h : ouverte puis fermée, envoi libre bloqué _(3 assertions)_
- ✅ F4 — fiche de synthèse : coordonnées, besoin, estimation _(4 assertions)_
- ✅ F5 — conversion en devis depuis une conversation _(2 assertions)_
- ✅ F6 — message hostile : aucune injection, aucun plantage _(3 assertions)_
- ✅ F7 — synchronisation simulée : import sans doublon
- ✅ F8 — aucun appel réseau hors connecteur déclaré _(1 assertion)_

### G · Contrôle et bons signés (Phase 5)
- ✅ G1 — le contrôle part de l'arrêt, avec le matériel du devis _(4 assertions)_
- ✅ G2 — comptage : écarts chiffrés en direct _(2 assertions)_
- ✅ G3 — impossible de valider sans signature _(2 assertions)_
- ✅ G4 — double signature : bon numéroté, arrêt fait, audit _(4 assertions)_
- ✅ G5 — document imprimable : quantités, écart, deux signatures dessinées _(4 assertions)_
- ✅ G6 — mission livreur : ni devis ni montant dans le lien _(4 assertions)_
- ✅ G7 — un bon importé deux fois ne crée pas de doublon _(1 assertion)_
- ✅ G8 — reprise : référence = quantités livrées et signées _(2 assertions)_
- ✅ G9 — mode livreur : base vide, aucune donnée de l'entreprise _(4 assertions)_

### H · Robustesse générale
- ✅ H1 — aucun appel réseau spontané au démarrage _(1 assertion)_
- ✅ H2 — sans session valide, l'écran de code s'affiche _(2 assertions)_
- ✅ H3 — stock : entrée et sortie, aucun NaN _(3 assertions)_
- ✅ H4 — tableau de bord et comptabilité : pas de double comptage de la livraison _(2 assertions)_
- ✅ H5 — alerte de sauvegarde calculable _(2 assertions)_
- ✅ H6 — aucun identifiant HTML dupliqué _(1 assertion)_

---

## 4. Contrôles statiques effectués en plus

- **541 fonctions** définies, confrontées à **tous les gestionnaires** `onclick` / `onchange` /
  `oninput`… du HTML statique **et** de ceux générés dans les chaînes de caractères :
  aucune fonction appelée mais absente.
- Aucun doublon de définition au premier niveau.
- Aucun identifiant dupliqué dans le HTML de base.
- Syntaxe du script vérifiée (`node --check`).
- Un seul point réseau : le connecteur déclaré. Aucun `window.open`, aucun appel de police
  distante à l'impression.

---

## 5. Rejouer les tests

Aucune dépendance à installer, pas de navigateur, pas de réseau :

```bash
node tests/nonreg-globale.js              # sur index.html
node tests/nonreg-globale.js autre.html   # sur une autre version
```

Le banc d'essai (`harness/dom.js`, `harness/load.js`) charge le vrai `index.html` dans un
mini-DOM et exécute le vrai code de l'application : navigation, formulaires, modals,
signatures, impression. Il complète les suites Playwright existantes (`nonreg.js`,
`assistant.js`, `messagerie.js`, `controle.js`), qui restent la référence pour le rendu visuel.

---

## 6. Points restants, non bloquants

- **`sw.js` absent** : l'enregistrement du service worker échoue en silence (l'erreur est
  attrapée). L'application fonctionne, mais la mise en cache hors ligne promise par le mode
  PWA n'est pas active tant que ce fichier n'est pas déposé à côté de `index.html`.
- **Sauvegarde** : la base vit toujours sur un seul appareil. L'alerte hebdomadaire existe ;
  la sauvegarde chiffrée automatique vers le connecteur reste à faire.
- **Impression sur iPhone** : Safari propose « Imprimer » puis, dans l'aperçu, un partage
  vers *Enregistrer dans Fichiers* pour obtenir le PDF. C'est le parcours normal iOS, il n'y a
  pas d'API permettant de générer le fichier directement sans bibliothèque tierce.
