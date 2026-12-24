# ERG, la mer de sable qui chante

Une expérience 3D dans le navigateur. On pilote un char à voile sur un désert posé sur une plaque qui vibre. Sept diapasons géants y dorment : passer entre leurs branches les réveille, et le sable se redessine selon leur note.

Fait avec Three.js et Vite, sans framework. Le son est entièrement synthétisé.

## Lancer

Il faut Node 20.19 ou plus récent (22.12 au minimum pour la version 22).

```
npm install
npm run dev
```

Puis ouvrir http://localhost:5191.

## Déployer

```
npm run build
```

Le dossier `dist/` contient tout le site : des fichiers statiques, sans serveur ni base de données. Il fonctionne à la racine d’un domaine comme dans un sous-dossier.

Sur un hébergeur relié à Git : commande `npm run build`, dossier de sortie `dist`.

## Commandes

| Ordinateur | Téléphone | Effet |
| --- | --- | --- |
| ZQSD ou flèches | glisser à gauche de l’écran | se déplacer |
| Espace | taper avec le doigt | sauter, frapper le sable |
| Glisser | glisser à droite de l’écran | tourner la caméra |
| Molette | | approcher, reculer |
| 1 à 7 | toucher une note | rejouer une note éveillée |
| M | toucher la carte | voir d’en haut |
| Clic | | frapper à distance |
| R | | revenir au dernier diapason |

## Modifier le code

- `src/world.js` : déroulé du jeu et messages d’aide
- `src/world/` : désert, diapasons, objets, lumière
- `src/craft/` : char à voile
- `src/core/` : caméra, commandes, effets d’image
- `src/audio/` : son

**Attention :** la hauteur du sable est écrite deux fois dans `src/world/field.js`, en GLSL pour l’image et en JS pour la physique. Toute modification doit être faite des deux côtés.
