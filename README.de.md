# OUTFITNOISE

🌐 [English](./README.md) | **Deutsch**

## Einführung

Dein Kleiderschrank als private Web-App: eigene Teile fotografieren, morgens ein fertiges Outfit sehen, ein Teil tauschen, losgehen. Läuft auf deinem eigenen Server, für dich und Menschen, die du einlädst. KI ist freiwillig, die Auswahl funktioniert ohne sie.

Die Oberfläche spricht Englisch und Deutsch. Jede Person wählt ihre Sprache selbst, vor dem Anmelden oder später in den Einstellungen.

Technisch heißt das Projekt weiter `garderobe` (Image, Datenbank, Umgebungsvariablen), damit bestehende Installationen weiterlaufen.

## Funktionen

- **Heute:** ein Look und zwei Alternativen, passend zu Wetter, Anlass und dem, was sauber und zu Hause ist. Du tauschst ein Teil, alles andere bleibt.
- **Closet:** Fotos, Kategorien, Suche, Filter, Favoriten, Statistik.
- **Outfits:** Looks selbst zusammenstellen, speichern, morgen planen.
- **Outfit-Bewertung:** Noise AI sieht sich ein Foto von dir an und nennt die wirksamsten Änderungen.
- **Noise AI:** ein Gespräch über Looks aus deinen eigenen Teilen.
- **Style DNA und Memory:** was dir gefällt und was die App aus deinem Feedback gelernt hat. Du kannst alles sehen, ändern und löschen.
- **Produktsuche:** ein Teil aus einem Shop-Link oder einer Online-Suche ergänzen.
- **Installierbare App (PWA)** für Telefon und Desktop, mit einer Seite für die Zeit ohne Verbindung.
- **Konten nur auf Einladung**, in der Datenbank voneinander getrennt.

## Screenshots

| Heute | Closet | Noise AI | Outfit-Bewertung |
| --- | --- | --- | --- |
| ![Heute mit einem Look](tests/e2e/__screenshots__/visual-phone/heute.png) | ![Closet mit Teilen](tests/e2e/__screenshots__/visual-phone/closet.png) | ![Noise AI](tests/e2e/__screenshots__/visual-phone/noise-ai.png) | ![Outfit-Bewertung](tests/e2e/__screenshots__/visual-phone/outfitbewertung.png) |

Die Bilder stammen aus den automatischen Tests und zeigen synthetische Kleidung.

## Was die KI kann

Alles davon ist freiwillig und nutzt deinen eigenen KI-Anbieter. Antworten kommen in der Sprache, die du gewählt hast.

| Funktion | Braucht | Was passiert |
| --- | --- | --- |
| Ein Teil erkennen | Bildmodell | Schlägt Kategorie, Farbe, Muster, Material, Marke und Schriftzug vor. Du bestätigst |
| Outfit-Foto einlesen | Bildmodell | Eine Anfrage pro Foto. Bei jedem Teil entscheidest du: neu, habe ich schon oder weglassen |
| Outfit bewerten | Bildmodell | Ersteindruck, Noten, die besten Änderungen und die Teile auf dem Foto |
| Wardrobe Check | Bildmodell | Vergleicht die Teile auf einem Foto mit deinem Closet. Höchstens eine weitere Anfrage, nur bei unklaren Teilen |
| Mit Noise AI sprechen | Textmodell | Look vorschlagen, Teile tauschen, über eine Bewertung sprechen |
| Outfits für heute und morgen | Textmodell | Stellt bis zu drei Looks aus deinen freien Teilen zusammen, nach Stilprofil, Memory, Feedback, Wetter und Anlass |
| Aus Bildern ableiten | Bildmodell | Schlägt aus bis zu sechs Bildern Einträge für Style DNA vor |
| Produkte online suchen | Textmodell mit Werkzeugen, OpenAI oder OpenRouter | Findet die Produktseite zu einem Teil, das du hast |
| Hintergrund entfernen | Modell für Bilder, OpenAI oder OpenRouter | Nur wenn der Server es ohne KI nicht kann |

- **Outfits für heute und morgen** brauchen eine Anfrage pro Tag, und eine weitere nach einer Änderung von Anlass, Wetter, Notiz oder gesetztem Teil oder mit **Neue Vorschläge**. Die App behält die Looks für den Tag. Antwortet der Anbieter nicht, siehst du den Grund und kannst einen Look ohne KI verlangen. An- und ausschalten lässt sich das unter Einstellungen → KI-Anbieter. Ohne sie wählen die Regeln der App die Looks.
- Tauschst du ein einzelnes Teil, bietet die App die Alternativen selbst an, ohne Anfrage.
- Der Server streicht jedes vorgeschlagene Teil, das dir nicht gehört, das es nicht gibt oder das gerade nicht frei ist.
- **Behalten** fixiert ein Teil im Gespräch. Der Server lehnt jeden Vorschlag ab, der es weglässt.
- Memory-Vorschläge und Marken aus einem Gespräch zählen erst, wenn du zustimmst.
- Eine ungültige Antwort wird einmal mit einer zweiten Anfrage nachgebessert. Die App behält die letzten 200 Nachrichten. **Neu beginnen** löscht das Gespräch. Möglich sind 60 Nachrichten pro Stunde und 250 pro Tag.
- Der Verbrauch steht unter Einstellungen → KI-Anbieter, gezählt in Tokens, wie der Anbieter sie meldet.
- Die Schwellen des Wardrobe Check (0,92 sicher, 0,70 möglich) stehen in `lib/domain/recognize.ts`. Sie sind Startwerte und noch nicht an echten Fotos geprüft.

Die Qualität der Antworten mit einem echten Modell ist noch nicht systematisch geprüft. Siehe [docs/STATUS.md](docs/STATUS.md) (Englisch).

## Unterstützte KI-Anbieter

Jeder Anbieter mit einer OpenAI-kompatiblen Schnittstelle. Die Einstellungen bieten die Adressen dieser Anbieter an:

| Anbieter | Adresse | Online-Suche und Freistellen mit KI |
| --- | --- | --- |
| OpenAI | `https://api.openai.com/v1` | Ja |
| OpenRouter | `https://openrouter.ai/api/v1` | Ja |
| Groq | `https://api.groq.com/openai/v1` | Nein |
| Mistral | `https://api.mistral.ai/v1` | Nein |
| Ollama | `http://ollama:11434/v1` | Nein |
| LM Studio | `http://lmstudio:1234/v1` | Nein |

Welche Funktionen gehen, hängt vom Modell ab. Beim Anbieter können Kosten entstehen.

## Eigener API-Key

Jede Person trägt unter Einstellungen → KI-Anbieter ihren eigenen Anbieter, Key und ihre Modelle ein. **Modelle laden** holt die Liste des Anbieters, und du wählst die Modelle aus einer Liste oder trägst einen anderen Namen ein. Der Key wird verschlüsselt und an Person **und** Adresse gebunden. Eine neue Adresse verwirft ihn. Der Browser bekommt den Key nie zurück, nur die letzten vier Zeichen.

Für einen KI-Server im eigenen Netz gibt der Betreiber die Adresse mit `AI_ALLOWED_PRIVATE_HOSTS=host:port` frei. Sonst sind nur öffentliche HTTPS-Adressen möglich. Der Betreiber kann auch allen einen Anbieter anbieten (`DEFAULT_AI_*`). Jede Person schaltet ihn selbst ein und sieht, wohin ihre Daten gehen.

## Anmeldung nur mit Einladung

Eine offene Registrierung gibt es nicht. Das erste Konto braucht den Einrichtungscode der Installation. Danach:

Einstellungen → Einladungen → Sprache der Einladung wählen → **Link erstellen**. Der Link gilt sieben Tage, einmal, und ist nur direkt nach dem Erstellen sichtbar. Eingeladene sehen nichts von dir.

## Persönliches Stilprofil

Nach dem ersten Anmelden fragt eine kurze Einrichtung nach der Sprache, dem Design und dem eigenen KI-Anbieter (freiwillig). Danach fragt OUTFITNOISE in zehn Schritten nach Stil, Farben, Schnitt und Alltag. Jeder Schritt sagt, was er verändert, und jede Frage, ob eine oder mehrere Antworten zählen. Die Passform oben und unten sind getrennte Fragen. Alles ist freiwillig, **Später** merkt sich die Stelle. Das Ergebnis steht unter **Einstellungen → Style DNA**, jede Angabe lässt sich ändern.

- **Ohne KI-Anbieter**, oder wenn seine Outfits ausgeschaltet sind, wirken Stilrichtungen, Farben, Muster, Materialien, Kleidungsstücke, Kontrast, Wärmegefühl und dein Weg zur Arbeit auf die Vorschläge.
- **An den KI-Anbieter** geht das Profil nur für Bewertungen, Gespräche und die Outfits für heute und morgen. Größen, Alter, Geschlecht und alles zum Körper bleiben auf dem Server, bis die Person sie freigibt. Der Name geht nie mit.
- **Noise AI Memory** hält Sätze fest, auf Wunsch mit Ablaufdatum, und zeigt, was die App aus Feedback gelernt hat. Alles lässt sich ausschalten, löschen und zurücksetzen. Einmal gegebenes Feedback zählt halb und verblasst mit einer Halbwertszeit von einem halben Jahr, bis du es bestätigst.
- **Aus Bildern ableiten** (unter Style DNA) liest bis zu sechs Lieblingsoutfits, Inspirationsbilder oder Moodboards. Der Browser legt sie verkleinert und ohne Metadaten auf einen Bogen, der in einer Anfrage an deinen Anbieter geht. OUTFITNOISE speichert die Bilder nicht. Übernommen wird nur, was du markierst.

Die Fragen stehen an einer Stelle, `lib/domain/style-questions.ts`.

## Kleiderschrank verwalten

- **Neu → Foto:** Für ein Teil reichen ein Foto und die Kategorie.
- **Neu → Alle Teile aus einem Outfit-Foto:** Vor deinem Speichern wird nichts abgelegt, danach nur der Ausschnitt mit dem Teil.
- **Vor dem Speichern und danach** kannst du alles ändern, was die KI gelesen hat: Name, Kategorie, Art, Marke, Größe, Passform, Material, Muster, Stichworte und Notizen. Die Grundfarbe des Stoffs, weitere Stofffarben und die Farben im Aufdruck sind getrennt, jeweils mit Liste und freier Farbwahl. Deine Notizen bleiben in der App und gehen nie an die KI. Bei einem einzelnen Foto öffnet **Erst Angaben machen** dieselben Felder vor dem Hochladen.
- **Hintergrund entfernen:** Einen einfarbigen Hintergrund, etwa auf Shopbildern, entfernt der Server selbst, ohne KI und ohne Kosten. Bei anderen Fotos kann ein Bildmodell deines Anbieters helfen. Dafür trägst du ein „Modell zum Freistellen“ ein, das transparente Bilder erzeugt. Ein solches Bild kostet deutlich mehr als eine Analyse und kann zwei Minuten dauern. Möglich sind 15 pro Stunde und 40 pro Tag.
- Du siehst vorher und nachher nebeneinander, gespeichert wird erst mit deinem Ja. Eine KI kann Einzelheiten verändern, deshalb sind solche Bilder gekennzeichnet. Dein Foto bleibt: **Originalfoto zeigen** holt es zurück.

## Outfits bewerten

Du wählst einen Anlass oder beschreibst einen eigenen, zum Beispiel „Metalcore-Konzert“, und kannst ergänzen, was sonst wichtig ist, etwa Leute, Ort oder Dresscode. Ein Outfit-Foto geht mit Profil, Memory, gelernten Vorlieben, Wetter, Anlass, letzten Looks und einer Auswahl freier Teile an deinen Anbieter. Zurück kommen Ersteindruck, Noten, die wirksamsten Änderungen und die Teile auf dem Foto.

Der **Wardrobe Check** vergleicht diese Teile mit dem Closet, nach Farbe, Art, Muster, Marke und Schnitt. Automatisch zugeordnet wird ein Teil erst, wenn du es einmal bestätigt hast und kein ähnliches daneben liegt. Sonst fragt OUTFITNOISE. Nichts landet ohne dein Speichern im Closet.

## Produkte finden

**Aus einem Shop-Link** (Neu → „Teil aus einem Shop-Link“, oder an einem Teil „Daten vom Shop holen“). Geht ohne KI und kostet nichts. OUTFITNOISE liest Name, Marke, Material, Farbe, Artikelnummer, den Preis in Euro und bis zu sieben Bilder von der Produktseite. Gibt es mehrere Farben, wählst du deine. An einem vorhandenen Teil füllt der Shop nur Lücken. Liegt das Produkt schon im Closet, sagt die App es vor dem Speichern.

Der Preis im Shop steht mit Datum beim Teil. Als Kaufpreis zählt nur, was du selbst einträgst, und auch deine Größe trägst du selbst ein. Größe und Shopdaten gehen an keinen KI-Anbieter. Nur die Suchworte der Online-Suche können Schriftzug und Artikelnummer enthalten, und du siehst sie vorher. Manche Shops sperren den Abruf. Dann bleibt der Link und du wählst selbst ein Bild. Shopbilder sind meist urheberrechtlich geschützt: Behalte sie in deinem Closet und gib sie nicht weiter.

**Die Online-Suche** findet die Produktseite zu einem Teil, das du schon hast.

- Jede Suche startest du selbst. Gesendet werden nur die Worte im Suchfeld, kein Foto.
- Dein Server öffnet jede Seite selbst, und Treffer, die es nicht gibt, fallen weg. Sperrt ein Shop den Abruf, bleibt der Treffer nur, wenn das Suchwerkzeug die Seite genannt hat.
- Gibt es ein Foto, vergleicht dein Bildmodell danach bis zu fünf Shopbilder damit. Das ist eine zweite Anfrage. Ausgewählt wird nichts von allein.
- Kosten: bis zu drei Web-Suchen pro Klick, zusätzlich zu den Tokens. Preise: [OpenAI](https://developers.openai.com/api/docs/pricing), [OpenRouter](https://openrouter.ai/docs/guides/features/server-tools/web-search). Dieselbe Suche zeigt eine Woche lang das gespeicherte Ergebnis. Möglich sind 20 Suchen pro Stunde und 60 pro Tag.
- Eine Suche kann über eine Minute dauern. Ein Proxy vor dem Server sollte mindestens 180 Sekunden warten.
- Bei einem Outfit-Foto sucht eine Aktion alle neuen Teile, höchstens zwei zugleich. Die App zeigt vorher die Zahl der Teile und die Höchstzahl der Suchen. Du kannst sie anhalten.

Suchworte und Treffer liegen 90 Tage in deiner Datenbank, sind im Export enthalten und verschwinden mit dem Teil oder dem Konto. Abschalten: Einstellungen → „Online-Suche anbieten“.

## Datenschutz und Umgang mit Daten

Was deinen Server verlassen kann:

| Empfänger | Was | Wann |
| --- | --- | --- |
| Open-Meteo | Koordinaten auf etwa 1 km gerundet, Suchtext der Ortssuche | Nur mit gewähltem Ort |
| Dein KI-Anbieter | Foto eines Teils (auch zum Freistellen, wenn du es verlangst), Outfit-Foto, Bewertungsfoto mit deinen Worten zum Anlass, Bogen mit Inspirationsbildern, Beschreibung freier Teile, Anlass, Notiz und Wetter, Stilprofil, Memory, Feedback und zuletzt getragene Looks, Chatnachrichten, Suchworte und Region der Online-Suche, deine Sprache. Nie Name, E-Mail-Adresse oder Ort | Nur wenn du ihn einrichtest |
| Ein Shop | Abruf der Seite und des Bildes, deren Link du einträgst oder die eine Online-Suche gefunden hat. Der Shop sieht die Adresse deines Servers, nicht dich | Nur wenn du die Seite lesen lässt oder online suchst |
| Dein Mailserver | Adresse und Link | Nur mit SMTP |

- **Meine Daten herunterladen** (Einstellungen → Konto) liefert eine JSON-Datei ohne Fotos und ohne API-Key.
- Fotos und API-Keys liegen verschlüsselt auf der Festplatte.
- Die App hat kein Tracking und lädt keine Schriften oder Skripte von anderen Servern.
- Was du schreibst, und frühere Antworten von Noise AI behalten ihre Sprache. OUTFITNOISE schickt nichts an einen Übersetzungsdienst.

## Selbst betreiben

Zwei gleichwertige Wege mit demselben Image:

| Weg | Datei | Anleitung (Englisch) |
| --- | --- | --- |
| Docker Compose ohne Plattform | `docker-compose.yml` | [docs/installation-docker-compose.md](docs/installation-docker-compose.md) |
| Coolify | `docker-compose.coolify.yml` | [docs/installation-coolify.md](docs/installation-coolify.md) |

Beide starten drei Dienste: `postgresql` (PostgreSQL 16, nur intern), `migrate` (läuft einmal und beendet sich) und `garderobe` (die App). Images erscheinen als `ghcr.io/<konto>/<repository>:1.2.3` mit Digest. Nimm im Betrieb eine feste Version oder den Digest, nicht `:latest`. Wie ein Image entsteht und veröffentlicht wird: [docs/ci.md](docs/ci.md).

Ein Image von Hand bauen (nur zum Ausprobieren, nicht von der Pipeline geprüft):

```sh
docker build -t garderobe:0.1.0 .
```

Es braucht keine Build-Argumente und enthält keine Secrets. Alle Schriften gehören zum Projekt, der Build lädt also keine aus dem Internet.

## Voraussetzungen

- Ein Server mit Docker und Compose v2 oder mit Coolify.
- `linux/amd64`. Andere Plattformen, zum Beispiel `arm64`, sind nicht geprüft und werden nicht veröffentlicht.
- HTTPS für die öffentliche Adresse. Ohne HTTPS laufen Kamera und Installation als App in vielen Browsern nicht.
- Für ein privates Image einmal `docker login ghcr.io` mit einem Token, das nur `read:packages` darf.

## Installation mit Docker Compose

Im Ordner mit `docker-compose.yml`:

```sh
sh scripts/setup.sh --image ghcr.io/<account>/outfitnoise:1.2.3 --url https://clothes.example.org
docker compose up -d --wait
```

Unter Windows:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Image ghcr.io/<account>/outfitnoise:1.2.3 -Url https://clothes.example.org
docker compose up -d --wait
```

Das Skript legt `.env` einmal mit zufälligen Geheimnissen an. Es überschreibt nie eine vorhandene Datei und erzeugt nie neue Schlüssel für eine bestehende Installation. Die App hört standardmäßig nur auf `127.0.0.1:3000`, für einen Reverse Proxy mit HTTPS. Alle Optionen, der Proxy und der Betrieb im Heimnetz: [docs/installation-docker-compose.md](docs/installation-docker-compose.md).

## Installation mit Coolify

1. **Services → Docker Compose Empty** wählen und den Inhalt von `docker-compose.coolify.yml` einfügen.
2. `GARDEROBE_IMAGE` auf dein Image mit Version oder Digest setzen.
3. Nur dem Dienst `garderobe` eine HTTPS-Domain geben.
4. **Deploy**. Coolify erzeugt alle Geheimnisse selbst (`SERVICE_*`) und behält sie bei weiteren Deployments.

Einzelheiten und die Zuordnung aller Variablen: [docs/installation-coolify.md](docs/installation-coolify.md).

## Erstes Konto einrichten

1. Die Adresse der Installation öffnen und die Sprache wählen.
2. Den Einrichtungscode eingeben. Docker Compose: `SETUP_TOKEN` in `.env`. Coolify: `SERVICE_PASSWORD_64_SETUP`. Er gilt genau einmal.
3. **Sofort danach** die beiden Schlüssel in deinen Passwortmanager kopieren. Ohne sie sind API-Keys und Fotos auch mit Backup verloren.

| Schlüssel für | Docker Compose | Coolify |
| --- | --- | --- |
| API-Keys | `ENCRYPTION_KEY` | `SERVICE_REALBASE64_32_AIKEY` |
| Fotos | `MEDIA_ENCRYPTION_KEY` | `SERVICE_REALBASE64_32_MEDIAKEY` |

## Umgebungsvariablen

| Name | Pflicht | Inhalt |
| --- | --- | --- |
| `GARDEROBE_IMAGE` | ja | Image mit Version oder Digest |
| `BETTER_AUTH_URL` | ja | Öffentliche Adresse, genau wie im Browser |
| `BETTER_AUTH_SECRET` | ja | Signiert Sitzungen |
| `SETUP_TOKEN` | ja | Einmalcode für das erste Konto |
| `ENCRYPTION_KEY`, `MEDIA_ENCRYPTION_KEY` | ja | Je Base64 für 32 Byte |
| `DB_PASSWORD`, `AUTH_DB_PASSWORD` | ja | Passwörter der beiden Datenbankrollen der App |
| `POSTGRES_USER`, `POSTGRES_PASSWORD` | ja | Verwaltung der Datenbank, nur für Datenbank und Migration |
| `GARDEROBE_BIND`, `GARDEROBE_PORT` | nein | Adresse und Port auf dem Host, nur Docker Compose |
| `ENCRYPTION_KEY_VERSION`, `ENCRYPTION_KEY_PREVIOUS` | nein | Nur beim Schlüsselwechsel |
| `MEDIA_ENCRYPTION_KEY_VERSION`, `MEDIA_ENCRYPTION_KEY_PREVIOUS` | nein | Nur beim Schlüsselwechsel |
| `SMTP_URL`, `MAIL_FROM` | nein | Mailserver für Passwort-Links |
| `AI_ALLOWED_PRIVATE_HOSTS` | nein | Erlaubte KI-Server im eigenen Netz, `host:port` |
| `DEFAULT_AI_ENABLED`, `DEFAULT_AI_BASE_URL`, `DEFAULT_AI_API_KEY`, `DEFAULT_AI_VISION_MODEL`, `DEFAULT_AI_TEXT_MODEL` | nein | Anbieter, den der Betreiber allen anbietet |
| `WEATHER_URL`, `GEOCODING_URL` | nein | Andere Wetterquelle mit der Schnittstelle von Open-Meteo |
| `MEDIA_QUOTA_MB` | nein | Speichergrenze pro Person |

Mit Coolify trägst du nur `GARDEROBE_IMAGE` ein, alle anderen Pflichtwerte kommen von Coolify. `.env.example` beschreibt jeden Wert.

## Einstellungen

**Sprache und Formate.** Jede Person stellt unter Einstellungen Sprache, Region, Zeitzone, Maße, Temperatur, Datum und Uhrzeit ein. Preise sind immer in Euro und werden nie umgerechnet. Wie Übersetzungen funktionieren und wie eine Sprache dazukommt: [docs/INTERNATIONALIZATION.md](docs/INTERNATIONALIZATION.md).

**Erscheinungsbild.** Jede Person wählt eines von sechs Designs (NOISE, BLUSH, VOGUE, PURE, EARTH, CHROME), hell, dunkel oder wie das Gerät, beim Einrichten oder später unter Einstellungen → Erscheinungsbild. Auf Empfehlungen hat die Wahl keinen Einfluss. Wie Designs funktionieren und wie eines dazukommt: [THEMES.md](THEMES.md).

**E-Mail.** Mit `SMTP_URL` (`smtps://nutzer:passwort@mail.example.org:465`) und `MAIL_FROM` schickt die App einen Link zum Zurücksetzen des Passworts, in der Sprache der Person. Ohne SMTP setzt du das Passwort auf dem Server:

```sh
docker exec -it <web-container> node /app/scripts/reset-password.mjs person@example.org
```

Die Eingabe bleibt unsichtbar, alle Geräte der Person werden abgemeldet.

**Schlüssel wechseln.**

1. Alten Wert notieren, zum Beispiel Version 1.
2. Neuen Wert erzeugen (`openssl rand -base64 32`) und als `ENCRYPTION_KEY` eintragen (Coolify: `SERVICE_REALBASE64_32_AIKEY`), dazu `ENCRYPTION_KEY_VERSION=2` und `ENCRYPTION_KEY_PREVIOUS=1:<alter Wert>`.
3. Neu deployen. API-Keys werden beim nächsten Benutzen umgeschlüsselt.

Für Fotos gilt dasselbe mit `MEDIA_ENCRYPTION_KEY` (Coolify: `SERVICE_REALBASE64_32_MEDIAKEY`) und `MEDIA_ENCRYPTION_KEY_*`. Alte Fotos werden **nicht** umgeschlüsselt: Lass den alten Fotoschlüssel eingetragen, solange es alte Fotos gibt. Es kann immer nur ein vorheriger Schlüssel aktiv sein.

## Sichern und wiederherstellen

Auf dem Docker-Host. Die App steht für die Kopie kurz still.

```sh
ops/backup.sh <web-container> <postgres-container> /backup/2026-12-19
```

Das ergibt `database.dump`, `media.tar` und Prüfsummen. Kopiere den Ordner **auf einen anderen Host**: Volumes überstehen ein neues Deployment, aber nicht den Verlust des Servers. Die beiden Schlüssel und ihre Versionsnummern liegen absichtlich nicht im Backup. Bewahre sie getrennt auf.

Wiederherstellen auf einem neuen Server:

1. Neuen Dienst anlegen und die beiden Schlüssel sowie die Versionsvariablen auf die **alten Werte** setzen. Docker Compose: die gesicherte `.env` verwenden, nicht `setup.sh`. In Coolify dürfen Datenbankpasswörter neu sein.
2. Einmal starten, bis `garderobe` gesund ist.
3. Die Wiederherstellung starten:

   ```sh
   ops/restore.sh <web-container> <postgres-container> /backup/2026-12-19
   ```

4. Anmelden und ein Foto öffnen.

Mit einem falschen Fotoschlüssel läuft die App, zeigt aber keine Bilder. Sie erzeugt nie still einen neuen Schlüssel und ändert keine Datei. Trage den richtigen ein und starte neu.

## Aktualisieren

1. Sichern.
2. `GARDEROBE_IMAGE` auf die neue Version setzen und neu deployen. `migrate` läuft vor der App, jede Migration in einer eigenen Transaktion. Scheitert eine, beendet sich der Job mit Fehler und die Datenbank bleibt auf dem letzten guten Stand.
3. Zurück: alte Version eintragen und neu deployen. Hat die neue Version die Datenbank geändert, stelle zusätzlich das Backup aus Schritt 1 wieder her.

**Von 0.4.0 oder älter:** Die Migration `0015_real_world_details` teilt die Antwort zur Passform in oben und unten und macht aus einigen Antworten des Stilprofils Listen. Nichts geht verloren. Für den Weg zurück zu 0.4.0 brauchst du die Sicherung.

**Von 0.2.1 oder älter:** Die Migration `0011_languages` ändert gespeicherte Wörter wie Farben und Materialien von Deutsch in sprachunabhängige Werte. Bestehende Konten bleiben auf Deutsch. Für den Weg zurück zu 0.2.1 brauchst du das Backup.

**Von 0.3.1 oder älter:** Die Migration `0012_appearance` ergänzt drei Spalten für das Design. Bestehende Konten behalten ihr gewohntes Aussehen und sehen einen Hinweis auf die neuen Designs.

Eine angewendete Migration wird nie nachträglich bearbeitet (Prüfsumme). Neue Änderungen bekommen die nächste Nummer in `db/migrations`.

## Fehler finden

| Zeichen | Ursache und Lösung |
| --- | --- |
| Compose bricht mit `is missing a value` ab | In `.env` fehlt ein Pflichtwert. Nimm ihn aus der Sicherung, erzeuge keine neuen Schlüssel |
| `migrate` endet mit Fehler | Das Log lesen. Die Datenbank ist zurückgerollt. Alte Version eintragen oder die Ursache beheben |
| `garderobe` bleibt ungesund | Das Log lesen. Oft hat ein Schlüssel das falsche Format. Die Meldung nennt den Namen, nie den Wert |
| Links in Einladungen oder Mails stimmen nicht | `BETTER_AUTH_URL` muss genau die Adresse aus dem Browser sein |
| Keine Fotos sichtbar | Falscher Fotoschlüssel. Den alten aus dem Passwortmanager eintragen und neu starten |
| Die Kamera öffnet sich nicht | Die Adresse hat kein HTTPS |
| Das Image lässt sich nicht laden | Auf dem Server `docker login ghcr.io` mit einem Token mit `read:packages` |
| Die Online-Suche bricht ab | Der Proxy muss mindestens 180 Sekunden warten |

## Entwickeln

Braucht Node 24 oder neuer, pnpm 11 und Docker.

```sh
pnpm install
pnpm dev:env      # .env.local mit zufälligen Testschlüsseln
pnpm dev:db       # PostgreSQL, nur auf diesem Rechner erreichbar
pnpm migrate
pnpm seed         # 60 synthetische Teile, Passwort in .data/demo/login.txt
pnpm dev          # http://localhost:3200
```

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, PostgreSQL 16 mit Row Level Security, Drizzle, Better Auth.

Vor einer Änderung lesen (alles Englisch): [AGENTS.md](AGENTS.md) (Regeln), [DESIGN.md](DESIGN.md) (Oberfläche), [THEMES.md](THEMES.md) (Designs), [LOGO.md](LOGO.md) (Marke), [CI.md](CI.md) (Vorgabe für die Pipeline).

## Testen

| Befehl | Prüft |
| --- | --- |
| `pnpm lint`, `pnpm typecheck` | Stil und Typen |
| `pnpm test` | Regeln, Auswahl gegen vollständige Aufzählung (2 × 10.000 Fälle), KI-Schicht, SSRF, Sprachen |
| `pnpm test:db` | Row Level Security, Registrierung, Tragen, Fotos, Schlüssel gegen echtes PostgreSQL in einem Wegwerf-Container |
| `pnpm test:integration` | API-Verträge, beide Installationen, Setup-Skripte |
| `pnpm test:e2e` | Abläufe im Browser gegen das fertige Image und die Coolify-Datei |
| `pnpm test:smoke` | Beide Compose-Dateien mit einem fertigen Image (`GARDEROBE_IMAGE`) |
| `pnpm test:ops` | Containertausch, Migration, Backup, Wiederherstellung, falsche Schlüssel |
| `pnpm test:perf` | Tempo mit 1.000 Teilen. Vorher `pnpm seed --items 1000 --email perf@garderobe.test` |
| `pnpm test:compare` | Auswahlverfahren im Vergleich |
| `pnpm i18n:check` | Beide Sprachen vollständig, kein fester Text in der Oberfläche |
| `pnpm themes:validate`, `pnpm themes:contrast` | Jedes Design vollständig und lesbar, hell und dunkel |
| `pnpm docs:check` | Links, Sprache der Dokumente, beide READMEs gleich |
| `pnpm demo` | Derselbe Morgen zweimal, Bilder in `docs/evidence` |
| `pnpm ci:quick` | Schnelle Prüfung der eigenen Änderung vor einem Push |
| `pnpm ci:full` | Alle 15 Jobs der Pipeline wie in GitHub, siehe [docs/ci.md](docs/ci.md) |

`node ops/stack.mjs up` startet die Coolify-Datei lokal auf `http://localhost:3300`, `down` entfernt sie wieder. `test:e2e`, `test:ops` und `test:perf` brauchen das Image `garderobe:0.1.0`.

Was erreicht, verfehlt oder noch ungeprüft ist, mit Beleg: [docs/STATUS.md](docs/STATUS.md). Skripte für Tests mit Menschen und Geräten: [docs/TESTPLAN.md](docs/TESTPLAN.md).

## Mitarbeiten

1. Arbeite auf einem Branch und halte die Änderung klein.
2. Jeder sichtbare Text braucht eine englische und eine deutsche Fassung, siehe [docs/INTERNATIONALIZATION.md](docs/INTERNATIONALIZATION.md).
3. Ändere `README.md` und `README.de.md` gemeinsam.
4. Lass `pnpm ci:quick` laufen, öffne einen Pull Request mit einem Titel als Conventional Commit und fülle die Vorlage aus.

## Sicherheit

- **Row Level Security** fängt ab, wenn eine Abfrage den Besitzer vergisst. Den Nutzerkontext setzt aber der Webserver. Wer ihn vollständig übernimmt, kann auch den Kontext setzen.
- **Verschlüsselte Fotos und Keys** schützen kopierte Volumes und Backups. Sie schützen nicht vor jemandem mit Zugriff auf den laufenden Server, denn dort liegen die Schlüssel.
- **Als Betreiber** siehst du in der App keine fremden Schränke. Technisch hast du den Server.
- Adressen von Personen und Shops werden vor jedem Abruf geprüft. Adressen im internen Netz werden abgelehnt.
- Die Anmeldegrenze zählt jede Internetadresse einzeln. Nimm ein langes, einmaliges Passwort.

Melde eine Schwachstelle vertraulich dem Besitzer des Repositories, nicht in einem öffentlichen Issue.

## Lizenz

Das Repository enthält keine Lizenzdatei. Rechte zum Nutzen, Kopieren oder Weitergeben des Codes werden über das Gesetz hinaus nicht eingeräumt. Frag vorher den Besitzer.
