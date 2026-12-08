<img src="assets/icon.svg" width="64" height="64" alt="">

# Gardes SAU 9h-21h, seniors des étages

Désidératas et planning des gardes des samedis, dimanches et jours fériés, de janvier à novembre 2027.

Site réservé : il ne s'ouvre qu'avec le lien secret (`?cle=…`), puis après validation de la responsable.

- `data/calendrier.js` : dates, jours fériés et périodes (commun au site et au serveur).
- `assets/` : le site. `assets/repartir.js` propose le planning.
- `backend/` : serveur Google Apps Script, rattaché à une Google Sheet privée. `python3 outils/deployer.py` l'envoie.
- Essais : `node --test tests/*.test.js` ; site complet avec des noms inventés : `node outils/serveur_local.js` puis `http://localhost:8931/?cle=cle-essai`.

Ce dépôt est public : **aucun nom de médecin, aucune absence, aucun code ici**. Tout cela vit uniquement dans la Google Sheet.
À chaque mise à jour du site, monter `?v=` dans `index.html`, `VERSION` dans `assets/app.js` et `CACHE` dans `sw.js`.
