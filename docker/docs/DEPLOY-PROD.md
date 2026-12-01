# Déploiement production avec Let's Encrypt (HTTPS)

## Prérequis

1. **Un nom de domaine** (ex: `entrepot.mondomaine.fr`) avec un **enregistrement DNS A** pointant sur l'IP publique de la machine.
2. **Ports 80 et 443 ouverts** sur le routeur/box (redirection vers la machine) — le challenge HTTP de Let's Encrypt passe par le port 80.
3. Docker + Docker Compose installés.

## Configuration

Dans le `.env` à la racine du projet, ajoute :

```env
DOMAIN=entrepot.mondomaine.fr
ACME_EMAIL=toi@mondomaine.fr   # email de contact Let's Encrypt (alertes d'expiration)
DB_PASSWORD=...                # déjà requis
SESSION_SECRET=...             # déjà requis
ADMIN_PASSWORD=...             # déjà requis
```

## Lancement

```bash
docker compose -f docker-compose.yml -f docker/docker-compose.prod.yml up -d --build
```

- **Traefik** termine le TLS (certificat Let's Encrypt, renouvellement automatique) et route `https://$DOMAIN` vers le frontend nginx (port 80 interne).
- Le frontend nginx proxy `/api/` et `/uploads/` vers le backend en HTTP interne.
- `db` et `backend` ne sont **plus exposés** du tout (pas de `ports:`).
- Le backend reçoit `CORS_ORIGIN=https://$DOMAIN` (CORS strict) et `HTTPS=true` (cookies `Secure`, HSTS).

## Vérifications

```bash
docker logs entrepot-traefik | grep -i acme          # émission du certificat
curl -I https://$DOMAIN                              # 200 + certificat valide
curl -s https://$DOMAIN/api/../health                # via proxy : health du backend
```

## Renouvellement

Automatique par Traefik (les certificats Let's Encrypt durent 90 jours, renouvelés à 30 jours de l'expiration). Le certificat est stocké dans le volume `entrepot_letsencrypt` — **ne pas supprimer ce volume**.

## Rollback

```bash
docker compose -f docker-compose.yml -f docker/docker-compose.prod.yml down
docker compose up -d --build   # retour en HTTP local (127.0.0.1:8080)
```
