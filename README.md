# WorkspaceBPMN Editor

Éditeur BPMN web, indépendante de WorkspaceBPMN.

## Installation sur GitHub Pages

1. Créer un dépôt GitHub nommé `bpmn-viewer`.
2. Décompresser l’archive et placer **tout son contenu à la racine du dépôt** (notamment le dossier `vendor` et le fichier caché `.nojekyll`).
3. Valider les fichiers dans la branche `main`.
4. Dans le dépôt GitHub, ouvrir **Settings → Pages**.
5. Sous **Build and deployment**, choisir **Deploy from a branch**, branche **main**, dossier **/(root)**, puis **Save**.
6. Attendre la publication. L’adresse sera généralement `https://VOTRE-COMPTE.github.io/bpmn-viewer/`.

Documentation : https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site

Aucune installation npm ni étape de compilation n’est nécessaire.

## Utilisation

- Cliquer sur Parcourir ou glisser-déposer un fichier .bpmn, .xml ou .json.
- Le JSON doit être un objet de procédure WorkspaceBPMN avec un champ `bpmnXml` et, facultativement, `name`.
- Déplacer le diagramme par glisser sur le fond, utiliser la molette ou les boutons de zoom, puis Ajuster si nécessaire.
- Modifier le graphe grâce à la palette BPMN et aux menus contextuels.
- Modifier le XML dans le champ en dessous et choisir « Actualiser le graphe » pour l’importer. Le graphe précédent est conservé si l’import échoue ; si l’import réussit, l’historique Annuler/Rétablir est réinitialisé.
- Choisir « Actualiser le XML » pour obtenir le XML du graphe. Une confirmation protège les modifications manuelles du XML ou du graphe lorsqu’elles doivent être écrasées.
- Télécharger le BPMN modifié, le SVG, ou imprimer le diagramme en PDF via le dialogue du navigateur. Si le XML a des modifications non appliquées, il faut d’abord les appliquer ou les abandonner.
- Les couleurs sont enregistrées dans le BPMN. Les événements temporels peuvent être configurés par une expression BPMN (date, durée, cycle) et un libellé, sans validation par un moteur d’exécution.
- Le bouton Nouveau crée un diagramme vierge. Aucun enregistrement automatique sur disque.

Exemple de structure JSON (le contenu de bpmnXml doit être un XML BPMN complet, avec les informations graphiques BPMN DI) :

```json
{
  "id": "procedure-1",
  "name": "Ma procédure",
  "bpmnXml": "…"
}
```

Le navigateur ne peut pas lire un chemin local ou réseau saisi en tant que texte. Il faut sélectionner le fichier via le dialogue système, ou le déposer depuis l’explorateur de fichiers. Un dossier réseau accessible dans l’explorateur peut également être utilisé.

## Confidentialité et limites

La page lit les fichiers sélectionnés avec l’API File du navigateur. Aucun fichier n’est envoyé à GitHub, aucun stockage local ni service distant n’est utilisé par le code. Les ressources de la page sont chargées depuis le même site ; la politique CSP bloque les connexions réseau initiées par les scripts. GitHub reçoit naturellement les requêtes de chargement de la page et de ses ressources. Le lien de licence bpmn.io reste visible.

Ne déposez pas de procédures confidentielles dans le dépôt GitHub : seuls les fichiers de l’éditeur doivent y figurer. La page ne constitue pas une validation de sécurité institutionnelle.

## Bibliothèque intégrée

bpmn-js 17.0.0 — distribution officielle Modeler, avec ses CSS et polices. Voir `vendor/LICENSE.txt`. Le filigrane bpmn.io est conservé. L’éditeur ne constitue pas un moteur d’exécution BPMN. Les extensions propriétaires inconnues peuvent ne pas être conservées lors de la réexportation.
