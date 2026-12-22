# Installation mit Coolify

Grundlage ist `docker-compose.coolify.yml` als **Services → Docker Compose Empty**. Ohne Coolify nimmst du [installation-docker-compose.md](installation-docker-compose.md). Beide Dateien beschreiben dieselbe Installation mit demselben Image; `ci/compose-check.mjs` prüft das bei jeder Änderung.

## Erste Einrichtung

1. In Coolify **Services → Docker Compose Empty** wählen und den Inhalt von `docker-compose.coolify.yml` einfügen.
2. `GARDEROBE_IMAGE` auf dein Image mit Version oder Digest setzen, zum Beispiel `ghcr.io/<konto>/outfitnoise:1.2.3` oder `ghcr.io/<konto>/outfitnoise@sha256:…`. Für ein privates Image auf dem Server einmal `docker login ghcr.io` mit einem Token, das nur `read:packages` darf.
3. Nur dem Dienst `garderobe` eine HTTPS-Domain geben. Die Datenbank bekommt keinen Port.
4. **Deploy**. Der Job `migrate` richtet Rollen und Tabellen ein und beendet sich. Danach wird `garderobe` gesund.
5. Unter den Umgebungsvariablen `SERVICE_PASSWORD_64_SETUP` ansehen, die Domain öffnen und damit das erste Konto anlegen. Der Code gilt einmal.
6. **Sofort** `SERVICE_REALBASE64_32_AIKEY` und `SERVICE_REALBASE64_32_MEDIAKEY` in deinen Passwortmanager kopieren. Ohne sie sind API-Keys und Fotos auch mit Backup verloren.

## Variablen

Alle Geheimnisse erzeugt Coolify beim ersten Deploy selbst (Magic Variables) und behält sie bei jedem weiteren Deploy. Du trägst nur `GARDEROBE_IMAGE` ein.

| Coolify | In der App | Inhalt |
| --- | --- | --- |
| `SERVICE_URL_GARDEROBE_3000` | `BETTER_AUTH_URL` | Adresse aus der Domain |
| `SERVICE_PASSWORD_64_AUTHSECRET` | `BETTER_AUTH_SECRET` | Signiert Sitzungen |
| `SERVICE_PASSWORD_64_SETUP` | `SETUP_TOKEN` | Einmalcode für das erste Konto |
| `SERVICE_REALBASE64_32_AIKEY` | `ENCRYPTION_KEY` | Schlüssel für API-Keys |
| `SERVICE_REALBASE64_32_MEDIAKEY` | `MEDIA_ENCRYPTION_KEY` | Schlüssel für Fotos |
| `SERVICE_PASSWORD_64_APPDB`, `SERVICE_PASSWORD_64_AUTHDB` | `DB_PASSWORD`, `AUTH_DB_PASSWORD` | Rollen der App |
| `SERVICE_USER_POSTGRES`, `SERVICE_PASSWORD_64_PGADMIN` | `POSTGRES_USER`, `POSTGRES_PASSWORD` | Verwaltungskonto, nur Datenbank und Migrationsjob |

Die verbindliche Zuordnung steht in `ci/compose-check.mjs` (`CONTRACT`). Optionale Werte wie `SMTP_URL` oder `AI_ALLOWED_PRIVATE_HOSTS` trägst du in Coolify bei den Umgebungsvariablen ein, wie in `.env.example` beschrieben.

## Umbenennung der Datei

Die Vorlage hieß bis Dezember 2026 `compose.coolify.yaml`, jetzt `docker-compose.coolify.yml`. Der Inhalt ist gleich: dieselben Dienste, Volumes, Rollen und Variablen.

- **Inhalt eingefügt (Docker Compose Empty):** Nichts tun. Coolify kennt den Dateinamen nicht.
- **Coolify liest die Datei aus dem Git-Repository:** Den Pfad in den Einstellungen des Dienstes auf `docker-compose.coolify.yml` ändern. Projekt, Volumes und Variablen bleiben; es entstehen keine neuen Schlüssel.

## Sichern und wiederherstellen

Wie in der README, Abschnitt „Sichern und wiederherstellen“, mit den Containernamen aus Coolify. Bei einer Wiederherstellung auf einem neuen Server setzt du `SERVICE_REALBASE64_32_AIKEY`, `SERVICE_REALBASE64_32_MEDIAKEY` und die Versionsvariablen vor dem ersten Start auf die **alten Werte**. Datenbankpasswörter dürfen neu sein.

## Aktualisieren und zurück

1. Sichern.
2. `GARDEROBE_IMAGE` auf die neue Version setzen, am sichersten mit Digest. **Redeploy**. `migrate` läuft vor der App; scheitert eine Migration, bleibt die Datenbank auf dem letzten guten Stand und die neue App startet nicht.
3. Zurück: alte Referenz eintragen, Redeploy. Hat die neue Version das Schema geändert, zusätzlich das Backup wiederherstellen.

Ein Release kann diesen Schritt automatisch machen, wenn du es in GitHub einschaltest, siehe [ci.md](ci.md#ausliefern-an-coolify). Ohne diese Einstellung ändert die Pipeline an deinem Coolify nichts. Schalte die automatische Bereitstellung von Coolify bei Git-Pushes für diesen Dienst aus, sonst startet Coolify ungeprüfte Stände.

## `exclude_from_hc`

`exclude_from_hc: true` beim Job `migrate` stammt aus der Vorlage von Coolify. Der Job beendet sich nach den Migrationen und soll die Gesundheit des Dienstes nicht bestimmen. In der Coolify-Dokumentation haben wir die Option nicht gefunden. Zeigt Coolify den Dienst trotz laufender App als ungesund, ist das der erste Verdächtige. Die Standard-Compose-Datei braucht die Option nicht.

## Fehler finden

| Zeichen | Ursache und Lösung |
| --- | --- |
| Links in Einladungen oder Mails stimmen nicht | `BETTER_AUTH_URL` in der laufenden App prüfen: genau die Adresse aus dem Browser, ohne `:3000`. Coolify leitet sie aus der Domain ab |
| `migrate` endet mit Fehler | Logs des Jobs in Coolify. Die Datenbank ist zurückgerollt. Alte Version eintragen |
| Keine Fotos sichtbar | Falscher Fotoschlüssel. Den alten Wert aus dem Passwortmanager eintragen, Redeploy |
| Image lässt sich nicht laden | Auf dem Server `docker login ghcr.io` mit einem Token mit `read:packages` |

Auf einer echten Coolify-Instanz ist diese Datei noch nicht geprüft. Lokal prüft der Smoke-Test eine Kopie ohne Coolify (siehe [ci.md](ci.md)).
