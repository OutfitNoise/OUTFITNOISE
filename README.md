# OUTFITNOISE

Dein Kleiderschrank als private Web-App: eigene Teile fotografieren, morgens ein fertiges Outfit sehen, ein Teil tauschen, losgehen. Läuft auf deinem eigenen Server, für dich und Menschen, die du einlädst. KI ist freiwillig, die Auswahl funktioniert ohne sie.

Gestaltung und Komponenten folgen [DESIGN.md](DESIGN.md). Technisch heißt das Projekt weiter `garderobe` (Image, Datenbank, Umgebungsvariablen), damit bestehende Installationen weiterlaufen.

## Stilprofil und Noise AI Memory

Nach dem ersten Anmelden fragt OUTFITNOISE in zehn Schritten nach Stil, Farben, Schnitt und Alltag. Bestehende Konten bekommen die Fragen einmal nach dem Update. Alles ist freiwillig, „Später“ merkt sich die Stelle. Unter **Einstellungen → Style DNA** steht das Ergebnis, jede Angabe lässt sich einzeln ändern.

- **Ohne KI** wirken Stilrichtungen, Farben, Muster, Materialien, Kleidungsstücke, Kontrast, Wärmegefühl und Weg auf die Vorschläge.
- **An den KI-Anbieter** geht das Profil nur für Beurteilungen und zusätzliche Outfit-Ideen. Größen, Alter, Geschlecht und alles zum Körper bleiben auf dem Server, bis die Person sie freigibt. Der Name geht nie mit.
- **Noise AI Memory** hält Sätze fest, auf Wunsch mit Ablaufdatum, und zeigt, was aus Feedback gelernt wurde. Alles lässt sich ausschalten, löschen und zurücksetzen.
- **Meine Daten herunterladen** (Einstellungen → Konto) liefert eine JSON-Datei ohne Fotos und ohne API-Key.

Die Fragen stehen an einer Stelle, `lib/domain/style-questions.ts`. Wizard, Prüfung, Style DNA und KI-Kontext lesen dieselbe Liste.

**Aus Bildern ableiten** (unter Style DNA) liest bis zu sechs Lieblingsoutfits, Inspirationsbilder oder Moodboards. Der Browser legt sie verkleinert und ohne Metadaten auf einen Bogen, der in einer Anfrage an deinen Anbieter geht. OUTFITNOISE speichert die Bilder nicht. Übernommen wird nur, was du markierst.

## Beurteilung und Wardrobe Check

Ein Outfit-Foto geht mit Profil, Memory, gelernten Vorlieben, Wetter, Anlass, letzten Looks und einer Auswahl freier Teile an deinen Anbieter. Zurück kommen Ersteindruck, Noten, die wirksamsten Änderungen und die Teile auf dem Foto. Der Server streicht jedes Teil, das dir nicht gehört oder gerade nicht frei ist.

- **Wardrobe Check** vergleicht die Teile mit dem Closet, nach Farbe, Art, Muster, Marke und Schnitt. Automatisch zugeordnet wird ein Teil erst, wenn du es einmal bestätigt hast und kein ähnliches daneben liegt. Sonst fragt OUTFITNOISE. Nichts landet ohne dein Speichern im Closet.
- **Eine zweite Anfrage** gibt es höchstens einmal je Beurteilung und nur bei unklaren Teilen. Sie enthält Ausschnitte aus dem Foto und Bilder ähnlicher Teile.
- **Outfit-Foto einlesen** nutzt denselben Vergleich: höchstens eine zweite Anfrage, nur wenn etwas einem Teil im Closet ähnelt. Das Ergebnis ist ein Hinweis, du entscheidest.
- **Verbrauch** steht unter Einstellungen → KI-Anbieter, gezählt in Tokens, wie der Anbieter sie meldet.

Die Schwellen (0,92 sicher, 0,70 möglich) stehen in `lib/domain/recognize.ts`. Sie sind Startwerte und noch nicht an echten Fotos geprüft.

## Mit Noise AI sprechen

Unter **Noise AI** fragst du nach einem Look, tauschst einzelne Teile oder sprichst über eine Beurteilung. Dafür brauchst du ein Text-Modell. Je Nachricht geht eine Anfrage an deinen Anbieter, mit Stilprofil, Memory, Wetter, den letzten zehn Nachrichten und den Angaben zu passenden Teilen, aber ohne Fotos. Ungültige Antworten werden einmal nachgebessert.

- **Behalten** fixiert ein Teil. Der Server streicht jeden Vorschlag, der es weglässt, ein fremdes oder erfundenes Teil enthält oder gerade nicht tragbar ist.
- **Memory-Vorschläge** aus dem Gespräch zählen erst, wenn du zustimmst. Dasselbe gilt für Marken.
- **Feedback** gibt es zu Looks, einzelnen Teilen und Antworten. Einmal Gesagtes zählt halb und verblasst mit einer Halbwertszeit von einem halben Jahr, bis du es bestätigst.
- Gespeichert werden die letzten 200 Nachrichten. „Neu beginnen“ löscht das Gespräch. Höchstens 60 Nachrichten je Stunde und 250 am Tag.

## Auf Coolify starten

> `compose.coolify.yaml` ist eine **Vorlage**. Baue zuerst ein Image und lege es in eine Registry, die dein Coolify erreicht (siehe [Image bauen](#image-bauen)).

1. **Services → Docker Compose Empty** wählen und den Inhalt von `compose.coolify.yaml` einfügen.
2. `GARDEROBE_IMAGE` auf dein Image mit Version oder Digest setzen.
3. Nur dem Dienst `garderobe` eine HTTPS-Domain geben. Die Datenbank bekommt keinen Port.
4. **Deploy**. Der Job `migrate` richtet Rollen und Tabellen ein und beendet sich. Danach wird `garderobe` grün.
5. Unter den Umgebungsvariablen `SERVICE_PASSWORD_64_SETUP` ansehen, die Domain öffnen und damit das erste Konto anlegen. Der Code gilt einmal.
6. **Jetzt gleich** `SERVICE_REALBASE64_32_AIKEY` und `SERVICE_REALBASE64_32_MEDIAKEY` in deinen Passwortmanager kopieren. Ohne sie sind Fotos und API-Keys auch mit Backup verloren.

Stimmen Links in Einladungen oder Passwort-Mails nicht, prüfe `BETTER_AUTH_URL` in der laufenden App. Dort muss genau die Adresse aus dem Browser stehen, ohne `:3000`, zum Beispiel `https://kleider.example.org`. Coolify leitet den Wert aus der Domain ab; trag ihn in der Compose-Datei notfalls fest ein.

`exclude_from_hc: true` beim Job `migrate` stammt aus der mitgelieferten Vorlage. In der Coolify-Dokumentation haben wir die Option nicht gefunden. Zeigt Coolify den Dienst trotz laufender App als ungesund, ist das der erste Verdächtige. Auf einer echten Coolify-Instanz ist diese Datei noch nicht geprüft.

## Image bauen

**Automatisch mit GitHub Actions:** Jeder Push auf `master` baut das Image neu und legt es in die Registry von GitHub (`.github/workflows/image.yml`). Es ist so privat wie das Repository. Für Coolify:

1. `GARDEROBE_IMAGE` auf `ghcr.io/<konto>/<repository>:sha-<commit>` setzen, alles kleingeschrieben. Für eine feste Version einen Git-Tag wie `v0.1.0` pushen, dann gibt es auch `:0.1.0`.
2. Auf dem Server einmal `docker login ghcr.io` ausführen, mit einem GitHub-Token, das nur `read:packages` darf. Sonst darf Coolify das private Image nicht laden.

`:latest` zeigt immer auf den neuesten Stand. Nimm für den Betrieb lieber eine feste Version, damit ein Neustart nichts unbemerkt ändert.

**Von Hand:**

```sh
docker build -t garderobe:0.1.0 .
docker image inspect garderobe:0.1.0 --format '{{.Id}}'
```

Es braucht keine Build-Argumente und enthält keine Secrets. Beim Bauen lädt Next.js die fünf Schriften einmal von Google Fonts; ohne Internet bricht der Build ab. Die fertige App liefert sie selbst aus. In eine Registry kommt es so (veröffentlicht das Image, also bewusst ausführen):

```sh
docker tag garderobe:0.1.0 registry.example.org/garderobe:0.1.0
docker login registry.example.org
docker push registry.example.org/garderobe:0.1.0
```

Server mit anderer Architektur: `docker buildx build --platform linux/amd64,linux/arm64 -t … --push .` Geprüft ist bisher nur `linux/amd64`.

## Lokal entwickeln

Braucht Node 24 oder neuer, pnpm 11 und Docker.

```sh
pnpm install
pnpm dev:env      # .env.local mit zufälligen Testschlüsseln
pnpm dev:db       # PostgreSQL, nur auf diesem Rechner erreichbar
pnpm migrate
pnpm seed         # 60 synthetische Teile, Passwort in .data/demo/login.txt
pnpm dev          # http://localhost:3200
```

| Befehl | Prüft |
| --- | --- |
| `pnpm lint`, `pnpm typecheck` | Stil und Typen |
| `pnpm test` | Regeln, Auswahl gegen vollständige Aufzählung (2 × 10.000 Fälle), KI-Schicht, SSRF |
| `pnpm test:db` | RLS, Registrierung, Tragen, Fotos, Schlüssel gegen echtes PostgreSQL in einem Wegwerf-Container |
| `pnpm test:e2e` | 18 Abläufe im Browser gegen das fertige Image und die Coolify-Datei |
| `pnpm test:ops` | Containertausch, Migration, Backup, Wiederherstellung, falsche Schlüssel |
| `pnpm test:perf` | Tempo mit 1.000 Teilen. Vorher `pnpm seed --items 1000 --email perf@garderobe.test` |
| `pnpm test:compare` | Auswahlverfahren im Vergleich |
| `pnpm demo` | derselbe Morgen zweimal, Bilder in `docs/evidence` |
| `node ops/stack.mjs up` | Coolify-Datei lokal auf http://localhost:3300, mit `down` wieder weg |

Die Tests ab `test:e2e` brauchen das gebaute Image `garderobe:0.1.0`.

## Menschen einladen

Einstellungen → Einladungen → **Link erstellen**. Der Link gilt sieben Tage, einmal, und ist nur direkt nach dem Erstellen sichtbar. Eine offene Registrierung gibt es nicht. Eingeladene sehen nichts von dir.

## E-Mail und vergessene Passwörter

Mit `SMTP_URL` (`smtps://nutzer:passwort@mail.example.org:465`) und `MAIL_FROM` schickt die App einen Link zum Zurücksetzen. Ohne SMTP setzt du das Passwort auf dem Server:

```sh
docker exec -it <web-container> node /app/scripts/reset-password.mjs person@example.org
```

Die Eingabe bleibt unsichtbar, alle Geräte der Person werden abgemeldet.

## Sichern und wiederherstellen

Auf dem Docker-Host. Die App steht für die Kopie kurz still.

```sh
ops/backup.sh <web-container> <postgres-container> /sicherung/2026-12-19
```

Das ergibt `database.dump`, `media.tar` und Prüfsummen. Kopiere den Ordner **auf einen anderen Host**: Volumes überstehen ein Redeploy, aber nicht den Verlust des Servers. Die beiden Schlüssel und ihre Versionsnummern liegen absichtlich nicht im Backup. Bewahre sie getrennt auf.

Wiederherstellen auf einem neuen Server:

1. Neuen Dienst anlegen und `SERVICE_REALBASE64_32_AIKEY`, `SERVICE_REALBASE64_32_MEDIAKEY` sowie die Versionsvariablen auf die **alten Werte** setzen. Datenbankpasswörter dürfen neu sein.
2. Einmal starten, bis `garderobe` gesund ist.
3. `ops/restore.sh <web-container> <postgres-container> /sicherung/2026-12-19`
4. Anmelden und ein Foto öffnen.

Mit einem falschen Fotoschlüssel läuft die App, zeigt aber keine Bilder. Sie erzeugt nie still einen neuen Schlüssel und ändert keine Datei. Trage den richtigen ein und starte neu.

## Aktualisieren und zurück

1. Sichern.
2. `GARDEROBE_IMAGE` auf die neue Version setzen, **Redeploy**. `migrate` läuft vor der App, jede Migration in einer eigenen Transaktion. Scheitert eine, beendet sich der Job mit Fehler und die Datenbank bleibt auf dem letzten guten Stand.
3. Zurück: alte Version eintragen und neu deployen. Hat die neue Version das Schema geändert, stelle zusätzlich das Backup von Schritt 1 wieder her.

Eine angewendete Migration wird nie nachträglich bearbeitet (Prüfsumme). Neue Änderungen bekommen die nächste Nummer in `db/migrations`.

## Schlüssel wechseln

1. Alten Wert notieren, zum Beispiel Version 1.
2. Neuen Wert erzeugen (`openssl rand -base64 32`) und bei `SERVICE_REALBASE64_32_AIKEY` eintragen, dazu `ENCRYPTION_KEY_VERSION=2` und `ENCRYPTION_KEY_PREVIOUS=1:<alter Wert>`.
3. Redeploy. API-Keys werden beim nächsten Benutzen umgeschlüsselt.

Für Fotos gilt dasselbe mit `SERVICE_REALBASE64_32_MEDIAKEY` und `MEDIA_ENCRYPTION_KEY_*`. Alte Fotos werden **nicht** umgeschlüsselt: Lass den alten Fotoschlüssel eingetragen, solange es alte Fotos gibt. Es kann immer nur ein vorheriger Schlüssel aktiv sein.

## Eigene KI

Jede Person trägt unter Einstellungen einen OpenAI-kompatiblen Anbieter ein. Der Key wird an Person **und** Adresse gebunden verschlüsselt. Eine neue Adresse verwirft ihn. Für einen KI-Server im eigenen Netz gibt der Betreiber ihn mit `AI_ALLOWED_PRIVATE_HOSTS=host:port` frei, sonst sind nur öffentliche HTTPS-Adressen erlaubt. Beim Provider können Kosten entstehen.

## Teile aus einem Outfit-Foto

Closet → Hinzufügen → „Alle Teile aus einem Outfit-Foto“. Braucht einen KI-Anbieter mit Bildmodell und kostet dort eine Anfrage pro Foto. Bei jedem Teil entscheidest du: neu, habe ich schon oder weglassen. Vorher wird nichts gespeichert, danach nur der Ausschnitt mit dem Teil.

## Teile aus einem Shop-Link

Neu → „Teil aus einem Shop-Link“, oder an einem vorhandenen Teil „Daten vom Shop holen“. Geht ohne KI-Anbieter und kostet nichts. OUTFITNOISE liest Name, Marke, Material, Farbe, Artikelnummer, den Preis in Euro und bis zu sieben Bilder von der Produktseite. Gibt es das Produkt in mehreren Farben, wählst du deine. An einem vorhandenen Teil füllt der Shop nur Lücken; was du eingetragen oder bestätigt hast, bleibt. Liegt das Produkt schon im Closet, sagt die App es vor dem Speichern.

Der Preis im Shop steht mit Datum beim Teil. Als Kaufpreis zählt nur, was du selbst einträgst. Auch deine Größe trägst du selbst ein. Größe und Shopdaten gehen an keinen KI-Anbieter. Nur die Suchworte der Online-Suche können Schriftzug und Artikelnummer enthalten; du siehst sie vorher.

Manche Shops sperren den Abruf; dann bleibt der Link und du wählst selbst ein Bild. Shopbilder sind meist urheberrechtlich geschützt: Sie liegen nur in deinem Closet, gib sie nicht weiter.

## Produkte online suchen

Findet die Produktseite zu einem Teil, das du schon hast: unter Neu, an einem vorhandenen Teil und beim Erkennen eines Outfit-Fotos. Geht mit OpenAI (`https://api.openai.com/v1`) und OpenRouter (`https://openrouter.ai/api/v1`) und einem Textmodell, das Werkzeuge nutzen kann. Bei anderen Anbietern bleibt der Shop-Link.

- Jede Suche startest du selbst. In die Suche gehen nur die Worte im Suchfeld, kein Foto.
- Dein Server öffnet jede gefundene Seite selbst. Was es nicht gibt, fällt weg. Sperrt ein Shop den Abruf, bleibt der Treffer nur, wenn das Suchwerkzeug die Seite genannt hat.
- Gibt es ein Foto, vergleicht dein Bildmodell danach bis zu fünf Shopbilder damit. Das ist eine zweite Anfrage. Ausgewählt wird nichts von allein.
- Kosten: bis zu drei Web-Suchen pro Klick. Sie kommen zu den Tokens dazu. Preise: [OpenAI](https://developers.openai.com/api/docs/pricing), [OpenRouter](https://openrouter.ai/docs/guides/features/server-tools/web-search). Dieselbe Suche zeigt eine Woche lang das gespeicherte Ergebnis. OUTFITNOISE erlaubt 20 Suchen pro Stunde und 60 pro Tag; die Zahl der letzten 30 Tage steht in den Einstellungen.
- Eine Suche kann über eine Minute dauern. Ein Proxy vor dem Server sollte mindestens 180 Sekunden warten.

Beim Outfit-Foto sucht „… neue Teile online suchen“ alle neuen Teile nacheinander, höchstens zwei zugleich. Vorher steht dort, wie viele Teile es sind und wie viele Web-Suchen es höchstens werden. Du kannst die Suche anhalten und schon speichern.

Suchworte und Treffer liegen 90 Tage in deiner Datenbank, sind im Export enthalten und verschwinden mit dem Teil oder dem Konto. Abschalten: Einstellungen → „Online-Suche anbieten“.

## Hintergrund entfernen

An einem Teil mit Foto: „Hintergrund entfernen“. Einen einfarbigen Hintergrund, etwa auf Shopbildern, entfernt dein Server selbst, ohne KI und ohne Kosten. Bei anderen Fotos kann ein Bildmodell deines Anbieters helfen. Dafür trägst du in den Einstellungen ein „Modell zum Freistellen“ ein, das transparente Bilder erzeugt (nur OpenAI und OpenRouter). Ein solches Bild kostet deutlich mehr als eine Analyse und kann zwei Minuten dauern. OUTFITNOISE erlaubt 15 pro Stunde und 40 pro Tag.

Du siehst vorher und nachher nebeneinander, gespeichert wird erst mit deinem Ja. Eine KI kann Einzelheiten verändern, deshalb sind solche Bilder gekennzeichnet. Dein Foto bleibt erhalten: „Originalfoto zeigen“ holt es zurück.

## Was dein Server verlassen kann

| Empfänger | Was | Wann |
| --- | --- | --- |
| Open-Meteo | Koordinaten auf etwa 1 km gerundet, Suchtext der Ortssuche | nur mit gewähltem Ort |
| Dein KI-Anbieter | Foto eines Teils (auch zum Freistellen, wenn du es verlangst), Outfit-Foto, Bewertungsfoto, Beschreibung freier Teile und Anlass, Suchworte und Region der Online-Suche. Nie Name, E-Mail oder Ort | nur wenn du ihn einrichtest |
| Ein Shop | Abruf der Seite und des Bildes, deren Link du einträgst oder die eine Online-Suche gefunden hat. Der Shop sieht die Adresse deines Servers, nicht dich | nur wenn du die Seite lesen lässt oder online suchst |
| Dein Mailserver | Adresse und Link | nur mit SMTP |

## Grenzen des Schutzes

- **RLS** fängt ab, wenn eine Abfrage den Besitzer vergisst. Den Nutzerkontext setzt aber der Webserver. Wer ihn vollständig übernimmt, kann auch den Kontext setzen.
- **Verschlüsselte Fotos und Keys** schützen kopierte Volumes und Backups. Sie schützen nicht vor jemandem mit Zugriff auf den laufenden Server, denn dort liegen die Schlüssel.
- **Als Betreiber** siehst du in der App keine fremden Schränke. Technisch hast du den Server.

## Nachweise

- [docs/STATUS.md](docs/STATUS.md): was erreicht, verfehlt oder ungeprüft ist, mit Beleg
- [docs/TESTPLAN.md](docs/TESTPLAN.md): fertige Skripte für Tests mit Menschen und Geräten
