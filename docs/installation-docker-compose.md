# Installation mit Docker Compose

Für einen eigenen Server ohne Coolify. Grundlage ist `docker-compose.yml`. Coolify-Nutzer lesen [installation-coolify.md](installation-coolify.md). Beide Dateien beschreiben dieselbe Installation mit demselben Image; `ci/compose-check.mjs` prüft das bei jeder Änderung.

## Was du brauchst

- Docker mit Compose v2 (`docker compose version`).
- Ein Image von OUTFITNOISE mit fester Version oder Digest, zum Beispiel `ghcr.io/<konto>/outfitnoise:1.2.3`. Wie ein Image entsteht: [ci.md](ci.md#veröffentlichen).
- Für ein privates Image einmal `docker login ghcr.io` mit einem Token, das nur `read:packages` darf.

## Erste Einrichtung

Im Ordner mit `docker-compose.yml`:

```sh
sh scripts/setup.sh --image ghcr.io/<konto>/outfitnoise:1.2.3 --url https://kleider.example.org
docker compose up -d --wait
```

Unter Windows (PowerShell 5.1 oder 7):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Image ghcr.io/<konto>/outfitnoise:1.2.3 -Url https://kleider.example.org
docker compose up -d --wait
```

Das Skript legt `.env` an und nur dann, wenn es noch keine gibt:

- Jedes Geheimnis kommt aus dem Zufallsgenerator des Systems: 32 Byte, als 64 Hex-Zeichen oder als Base64 für die beiden Schlüssel. Es gibt keine Standardpasswörter.
- Die Datei ist nur für dich lesbar (Linux und macOS: Modus 600, Windows: nur du, SYSTEM und Administratoren).
- Es gibt keinen Wert auf dem Bildschirm aus.
- Gibt es `.env` schon, ändert es nichts. Fehlt darin ein Pflichtwert, bricht es ab und ändert ebenfalls nichts.
- Gibt es schon Volumes dieser Installation, aber keine `.env`, bricht es ab. Dann fehlen die alten Schlüssel; stelle `.env` aus der Sicherung wieder her (siehe unten).

Es erzeugt nie neue Schlüssel oder Datenbankpasswörter für eine bestehende Installation, auch nicht bei einem zweiten Lauf.

| Angabe | Standard | Bedeutung |
| --- | --- | --- |
| `--image` / `-Image` | Pflicht | Image mit Version oder Digest |
| `--url` / `-Url` | `http://localhost:<Port>` | Adresse, unter der Menschen die App öffnen, ohne Pfad |
| `--port` / `-Port` | `3000` | Port auf dem Host |
| `--dir` / `-Dir` | Ordner über `scripts` | Ort von `.env` |

## Erstes Konto

1. Die Adresse aus `--url` öffnen.
2. Den Einrichtungscode aus `.env` (Zeile `SETUP_TOKEN`) eingeben. Er gilt genau einmal.
3. Weitere Menschen lädst du unter Einstellungen → Einladungen ein. Eine offene Registrierung gibt es nicht.

**Sofort danach:** `ENCRYPTION_KEY` und `MEDIA_ENCRYPTION_KEY` aus `.env` in deinen Passwortmanager kopieren. Ohne sie sind API-Keys und Fotos auch mit Backup verloren.

## Variablen in `.env`

| Name | Pflicht | Inhalt |
| --- | --- | --- |
| `GARDEROBE_IMAGE` | ja | Image mit Version oder Digest |
| `BETTER_AUTH_URL` | ja | Öffentliche Adresse, genau wie im Browser |
| `BETTER_AUTH_SECRET` | ja | Signiert Sitzungen |
| `SETUP_TOKEN` | ja | Einmalcode für das erste Konto |
| `ENCRYPTION_KEY`, `MEDIA_ENCRYPTION_KEY` | ja | Base64 für 32 Byte. Getrennt von den Volumes sichern |
| `DB_PASSWORD`, `AUTH_DB_PASSWORD` | ja | Passwörter der App-Rolle und der Konto-Rolle |
| `POSTGRES_USER`, `POSTGRES_PASSWORD` | ja | Verwaltungskonto der Datenbank. Nur Datenbank und Migrationsjob bekommen es, nie die App |
| `GARDEROBE_BIND` | nein, `127.0.0.1` | Adresse auf dem Host. `0.0.0.0` macht die App im Netz erreichbar |
| `GARDEROBE_PORT` | nein, `3000` | Port auf dem Host |
| `*_KEY_VERSION`, `*_KEY_PREVIOUS` | nein | Nur beim Schlüsselwechsel, siehe README |
| `SMTP_URL`, `MAIL_FROM`, `AI_ALLOWED_PRIVATE_HOSTS`, `DEFAULT_AI_*`, `WEATHER_URL`, `GEOCODING_URL`, `MEDIA_QUOTA_MB` | nein | Wie in `.env.example` beschrieben |

Fehlt ein Pflichtwert oder ist er leer, startet Compose keinen Container und nennt den Namen.

## Hinter einem Reverse Proxy

Die App hört standardmäßig nur auf `127.0.0.1:3000`. Leite deinen Proxy (Caddy, nginx, Traefik) mit HTTPS dorthin und setze `BETTER_AUTH_URL` auf die HTTPS-Adresse. Die Datenbank bekommt nie einen Port auf dem Host.

Im Heimnetz ohne Proxy: `GARDEROBE_BIND=0.0.0.0` und `BETTER_AUTH_URL=http://<IP>:3000`. Ohne HTTPS laufen Kamera und Installation als App in vielen Browsern nicht.

## Sichern

Auf dem Docker-Host, die App steht für die Kopie kurz still:

```sh
ops/backup.sh "$(docker compose ps -q garderobe)" "$(docker compose ps -q postgresql)" /sicherung/2026-12-22
```

Das ergibt `database.dump`, `media.tar` und Prüfsummen. Kopiere den Ordner und **getrennt davon** `.env` auf einen anderen Rechner. Die Schlüssel liegen absichtlich nicht im Backup.

## Wiederherstellen

1. `docker-compose.yml` und die gesicherte `.env` in einen leeren Ordner legen. Nicht `setup.sh` laufen lassen: Es würde neue Schlüssel erzeugen, mit denen die alten Fotos nicht lesbar sind.
2. `docker compose up -d --wait`.
3. `ops/restore.sh "$(docker compose ps -q garderobe)" "$(docker compose ps -q postgresql)" /sicherung/2026-12-22`
4. Anmelden und ein Foto öffnen.

Mit einem falschen Fotoschlüssel läuft die App, zeigt aber keine Bilder und ändert keine Datei.

## Aktualisieren

1. Sichern.
2. In `.env` `GARDEROBE_IMAGE` auf die neue Version setzen.
3. `docker compose up -d --wait`. Der Job `migrate` läuft vor der App, jede Migration in einer eigenen Transaktion. Scheitert eine, endet der Job mit Fehler, die App startet nicht neu und die Datenbank bleibt auf dem letzten guten Stand.

## Zurück zur alten Version

1. Alte Version in `GARDEROBE_IMAGE` eintragen, `docker compose up -d --wait`.
2. Hat die neue Version das Schema geändert, zusätzlich das Backup aus Schritt 1 wiederherstellen. Migrationen laufen nur vorwärts.

## Fehler finden

| Zeichen | Ursache und Lösung |
| --- | --- |
| `required variable … is missing a value: fehlt in .env` | Ein Pflichtwert fehlt. `.env` aus der Sicherung nehmen, nichts neu erzeugen |
| `migrate` endet mit Fehler | `docker compose logs migrate`. Die Datenbank ist zurückgerollt. Alte Version eintragen oder die Ursache beheben |
| `garderobe` bleibt ungesund | `docker compose logs garderobe`. Häufig: falsches Format eines Schlüssels (die Meldung nennt den Namen, nie den Wert) |
| Links in Einladungen zeigen auf die falsche Adresse | `BETTER_AUTH_URL` muss genau die Adresse aus dem Browser sein |
| Keine Fotos sichtbar | Falscher `MEDIA_ENCRYPTION_KEY`. Den alten aus dem Passwortmanager eintragen und neu starten |
| `setup.sh` bricht wegen vorhandener Volumes ab | Es lief schon eine Installation. `.env` wiederherstellen, statt eine neue zu erzeugen |
