# Module 6 : encodeur d'images ResNet-50

Branche optique de la fusion. ResNet-50 (pré-entraîné sur ImageNet) transforme une image en carte de caractéristiques 7 × 7, résumée ensuite pour le module 7.

Le module comporte deux volets.

## 1. Synthétique contre réel sur SPEED+ (`colab_speedplus.ipynb`, Colab)

**Question.** Un encodeur entraîné uniquement sur des images de synthèse reste-t-il fiable sur de vraies photos ?

**Méthode.** ResNet-50 apprend la pose (orientation et position) du satellite Tango sur les ~48 000 images synthétiques de SPEED+. On l'évalue ensuite sur :
- les images synthétiques de validation ;
- deux jeux de photos réelles d'une maquette : *lightbox* (6 740 photos, éclairage diffus) et *sunlamp* (2 791 photos, lampe imitant le soleil).

**Entraînement :**
- images réduites à 256 × 160 ;
- rotation en représentation continue à 6 nombres ;
- augmentations photométriques (contraste, bruit, flou), qui imitent l'écart entre rendu et photo ;
- 12 époques.

**Utilisation.** Ouvrir le notebook dans Colab, choisir un GPU T4 (ou L4), puis *Tout exécuter*. Comptez environ 1 h et 2 unités sur T4. Les images réduites et les points de sauvegarde restent sur Drive (`ASAMAAN/`) : une relance ne refait ni le téléchargement (17 Go) ni les époques déjà faites.

Lien direct : https://colab.research.google.com/github/Gnatam/Asamaan/blob/main/modules/m6_resnet/colab_speedplus.ipynb

**Vérification.** Le notebook a été exécuté de bout en bout sur ce poste, sur une mini-archive de 30 images extraites de SPEED+ avec la même arborescence (variable `ASAMAAN_TEST_LOCAL`).

**Données.** SPEED+, Park T. H., Märtens M., Lecuyer G., Izzo D., D'Amico S., *SPEED+: Next-Generation Dataset for Spacecraft Pose Estimation across Domain Gap*, IEEE Aerospace Conference 2022. Licence CC BY-NC-SA 4.0 (fichier `LICENSE.md` de l'archive) : usage académique non commercial, avec citation, sans redistribution.

## 2. Caractéristiques de la bibliothèque d'objets (sur le poste)

ResNet-50 est affiné sur la bibliothèque du module 2 (classe et taille des objets). Il exporte ensuite, pour chaque vue, la carte de caractéristiques utilisée par la fusion (module 7). Ce volet attend la fin du rendu de la bibliothèque.
