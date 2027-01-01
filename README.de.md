<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/branding/mark-dark.svg">
  <img src="docs/assets/branding/mark-light.svg" alt="Logo von OUTFITNOISE: ein Kleiderbügel, der in eine Schallwelle übergeht" width="180">
</picture>

# OUTFITNOISE

**Dein Kleiderschrank. Dein Stil. Deine Regeln.**

Eine private Web-App, die deine Kleidung kennt, Outfits für heute vorschlägt und deinen Look bewertet, mit einem KI-Anbieter deiner Wahl oder ganz ohne KI.

**[outfitnoise.app](https://outfitnoise.app)** · **[📖 Dokumentation](https://docs.outfitnoise.app/de)** · **[🗺️ Roadmap](https://github.com/orgs/OutfitNoise/projects/1)**

[![Neueste Version](https://img.shields.io/github/v/release/OutfitNoise/OUTFITNOISE?label=release&color=c9231a)](https://github.com/OutfitNoise/OUTFITNOISE/releases/latest)
[![CI](https://github.com/OutfitNoise/OUTFITNOISE/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/OutfitNoise/OUTFITNOISE/actions/workflows/ci.yml)
[![Lizenz: GNU AGPLv3](https://img.shields.io/badge/licence-AGPL--3.0-0b0b0b)](LICENSE)

🌐 [English](./README.md) | **Deutsch**

</div>

![Heute: ein Outfit aus deinen eigenen Teilen mit dem Wetter des Tages](docs/assets/screenshots/de/today-desktop.webp)

## Über OUTFITNOISE

Der Schrank ist voll, und trotzdem ist nichts zum Anziehen da. OUTFITNOISE bewahrt deine Kleidung als Fotos auf deinem eigenen Server auf und beantwortet die Frage am Morgen: **Was ziehe ich heute an?** Dafür schaut die App auf das, was du hast, was sauber ist, auf Wetter, Anlass und deinen Geschmack.

- **Für wen:** für Menschen, die Kleidung mögen, mehr von dem tragen wollen, was sie schon haben, und die Fotos ihres Kleiderschranks keinem Shop und keiner Plattform geben möchten. Für dich allein, deinen Haushalt oder ein paar Freunde.
- **Was die KI macht:** Sie erkennt Teile auf Fotos, stellt Looks zusammen, bewertet ein Outfit und spricht mit dir über Stil. Sie arbeitet mit deinen eigenen Teilen und sagt, was du ändern kannst.
- **KI ist deine Entscheidung:** Du wählst den Anbieter und trägst deinen eigenen Key ein, meldest dich mit OpenRouter oder deinem ChatGPT Plus oder Pro an oder nutzt ein Modell im eigenen Netz. Closet, Planung, Statistik und einfache Vorschläge gehen auch ohne KI.
- **Warum ein eigener Server:** Fotos, Stilprofil und Feedback liegen in deiner Datenbank. Es gibt keine Werbung und kein Tracking.
- **Was mit deinen Daten passiert:** Deine Vorlieben und Teile prägen nur deine eigenen Vorschläge. Ein KI-Anbieter bekommt nur, was eine Funktion braucht, und erst, wenn du einen einrichtest. Dein Name, deine E-Mail-Adresse und dein Ort gehen nie an ihn. Unter [Datenschutz](docs/security/data-protection.md) steht jeder Empfänger.

## Funktionen

| | |
| --- | --- |
| 👕 **Digitaler Kleiderschrank** | Fotos, Kategorien, Suche, Filter, Favoriten und Statistik. Schuhe, Taschen, Schmuck und andere Accessoires gehören dazu |
| 📸 **Kleidung erkennen** | Ein Foto genügt. Die KI schlägt Art, Farben, Muster, Material und Marke vor, du bestätigst |
| 🧍 **Outfit-Scan** | Aus einem Foto eines ganzen Outfits werden einzelne Teile für den Closet |
| ☀️ **Outfits für heute und morgen** | Bis zu vier Looks aus Teilen, die du hast und die gerade frei sind, passend zu Wetter und Anlass |
| 🗓️ **Wochenplaner** | Ein Look für jeden der nächsten sieben Tage, nach Anlass und Wetter des Tages. Kein Look und kein Oberteil kommt doppelt. Tage tauschen, behalten, was gefällt |
| 🧳 **Koffer packen** | Wenige Teile, aus denen viele Looks werden, für das Wetter am Ziel und die Größe deiner Tasche, mit einer Packliste zum Abhaken |
| 💌 **Look für ein Datum** | Reserviere Monate vorher einen Look, zum Beispiel für eine Hochzeit oder ein Konzert. Die App erinnert dich rechtzeitig, wenn ein Teil in der Wäsche oder verliehen ist |
| 🪞 **Look nachbauen** | Gib der App ein Bild von einem Look, der dir gefällt. Sie baut ihn aus deinen eigenen Teilen nach und nennt, was fehlt |
| 🔥 **Outfit-Bewertung** | Ersteindruck, Noten und die wirksamsten Änderungen, abgestimmt auf Anlass und Stil |
| 💬 **Noise AI** | Ein Gespräch über Looks, das deinen Closet kennt. Teile, die du nicht hast, werden gestrichen |
| 🧬 **Style DNA** | Ein persönliches Stilprofil und ein Gedächtnis. Du kannst alles sehen, ändern und löschen |
| 🔎 **Produktdaten** | Ein Teil aus einem Shop-Link oder einer Online-Suche ergänzen |
| 🚀 **Persönlicher Start** | Erst Sprache, Design und KI, dann ein paar Fragen zu deinem Stil. Alles lässt sich überspringen |
| 🎨 **Sechs Designs** | Jedes in Hell, Dunkel oder wie das Gerät |
| 🌍 **Englisch und Deutsch** | Jede Person wählt ihre eigene Sprache |
| 📱 **Fürs Telefon gemacht** | Als App installierbar und auf dem Desktop vollständig |
| ✉️ **Nur auf Einladung** | Keine offene Registrierung. Die Daten jeder Person sind in der Datenbank getrennt |
| 🔑 **Dein KI-Anbieter** | OpenAI, OpenRouter, Mistral, Groq, Ollama, LM Studio oder eine andere OpenAI-kompatible Adresse. Oder per Anmeldung: mit deinem eigenen ChatGPT Plus oder Pro ohne API-Key, oder bei OpenRouter, ohne einen zu kopieren |
| 🏠 **Selbst gehostet** | Ein Container-Image und PostgreSQL, mit Docker Compose oder Coolify |

Was gemessen und was noch nicht geprüft ist, steht im [Status](docs/development/status.md) (Englisch). Wie gut die Antworten sind, hängt vom Modell ab, das du wählst.

## Screenshots

Alle Bilder zeigen die echte App mit einem gezeichneten Demo-Kleiderschrank. Die Antworten der KI darin stammen von einem Testanbieter.

| Closet | Ein Teil und seine Angaben |
| --- | --- |
| ![Closet mit Teilen und Filtern](docs/assets/screenshots/de/closet-desktop.webp) | ![Angaben zu einem Teil](docs/assets/screenshots/de/item-desktop.webp) |

| Outfit-Bewertung | Noise AI |
| --- | --- |
| ![Bewertung eines Outfit-Fotos](docs/assets/screenshots/de/rating-desktop.webp) | ![Gespräch mit Noise AI und ein vorgeschlagener Look](docs/assets/screenshots/de/noise-ai-desktop.webp) |

| Outfit-Scan | Style DNA |
| --- | --- |
| ![Gefundene Teile auf einem Outfit-Foto](docs/assets/screenshots/de/scan-desktop.webp) | ![Persönliches Stilprofil](docs/assets/screenshots/de/style-dna-desktop.webp) |

| Heute | Woche | Reise | Closet | Persönlicher Start | Auswahl des Designs |
| --- | --- | --- | --- | --- | --- |
| ![Heute auf dem Telefon mit der Navigation am unteren Rand](docs/assets/screenshots/de/today-mobile.webp) | ![Die geplante Woche auf dem Telefon](docs/assets/screenshots/de/week-mobile.webp) | ![Die Packliste einer Reise auf dem Telefon](docs/assets/screenshots/de/packing-list-mobile.webp) | ![Closet auf dem Telefon](docs/assets/screenshots/de/closet-mobile.webp) | ![Erste Einrichtung auf dem Telefon](docs/assets/screenshots/de/setup-mobile.webp) | ![Auswahl des Designs auf dem Telefon](docs/assets/screenshots/de/appearance-mobile.webp) |

## Die Designs

Sechs Gesichter für dieselbe App. Jede Person wählt ihr eigenes Design und einen von drei Modi: hell, dunkel oder wie das Gerät. Die Farben unten sind Hintergrund, Text und Akzent.

### NOISE · Das Original

Schwarz, Signalrot und laute, schmale Schrift. Keine runden Ecken. Das ist die Voreinstellung, in Dunkel.

| Hell: `#f2f0eb` `#0b0b0b` `#c9231a` | Dunkel: `#0b0b0b` `#f2f0eb` `#ff3b30` |
| --- | --- |
| ![NOISE, Hell](docs/assets/themes/de/noise-light-desktop.webp) | ![NOISE, Dunkel](docs/assets/themes/de/noise-dark-desktop.webp) |

### BLUSH · Sanft & verspielt

Rosé, runde Formen und eine romantische Serifenschrift.

| Hell: `#fff7fa` `#402832` `#ba376b` | Dunkel: `#1c1218` `#fff2f7` `#ff99bf` |
| --- | --- |
| ![BLUSH, Hell](docs/assets/themes/de/blush-light-desktop.webp) | ![BLUSH, Dunkel](docs/assets/themes/de/blush-dark-desktop.webp) |

### VOGUE · Leiser Luxus

Papier, Tinte, feine Linien und etwas Gold, wie in einem Modemagazin.

| Hell: `#f8f6f2` `#191816` `#715832` | Dunkel: `#141310` `#f8f4eb` `#d4b886` |
| --- | --- |
| ![VOGUE, Hell](docs/assets/themes/de/vogue-light-desktop.webp) | ![VOGUE, Dunkel](docs/assets/themes/de/vogue-dark-desktop.webp) |

### PURE · Klar & einfach

Neutrale Flächen ohne Verzierung. Farbe hat nur deine Kleidung.

| Hell: `#f7f8fa` `#171717` `#282828` | Dunkel: `#111214` `#f5f6f8` `#f1f3f5` |
| --- | --- |
| ![PURE, Hell](docs/assets/themes/de/pure-light-desktop.webp) | ![PURE, Dunkel](docs/assets/themes/de/pure-dark-desktop.webp) |

### EARTH · Natürlich du

Leinen, Moos und Ton. Warm und ruhig.

| Hell: `#f5f1e8` `#34382d` `#506348` | Dunkel: `#171b15` `#f3eedf` `#a6bb91` |
| --- | --- |
| ![EARTH, Hell](docs/assets/themes/de/earth-light-desktop.webp) | ![EARTH, Dunkel](docs/assets/themes/de/earth-dark-desktop.webp) |

### CHROME · Digitale Identität

Violette Nacht, Kanten in Cyan und ein feines Raster.

| Hell: `#f3f2fc` `#18172b` `#6343bd` | Dunkel: `#101019` `#f1f1ff` `#b6a0ff` |
| --- | --- |
| ![CHROME, Hell](docs/assets/themes/de/chrome-light-desktop.webp) | ![CHROME, Dunkel](docs/assets/themes/de/chrome-dark-desktop.webp) |

Du möchtest ein eigenes bauen? Wie das geht, zeigt die [Anleitung für Designs](docs/design/themes.md) (Englisch).

## Loslegen

Du brauchst einen Server mit `linux/amd64` und Docker oder Coolify, dazu eine Domain mit HTTPS. Ein KI-Anbieter ist freiwillig. Die Dateien unten sind auf Englisch.

**Dokumentation:** jeder Schritt mit Bildern, auf Deutsch und Englisch, unter **[docs.outfitnoise.app](https://docs.outfitnoise.app/de)**. Fang mit dem [Schnellstart](https://docs.outfitnoise.app/de/getting-started/quick-start) an, [verbinde eine KI](https://docs.outfitnoise.app/de/ai/connect) oder [löse ein Problem](https://docs.outfitnoise.app/de/troubleshooting).

1. **Weg wählen:** Die [Installation](docs/getting-started/installation.md) vergleicht [Docker Compose](docs/deployment/docker-compose.md) und [Coolify](docs/deployment/coolify.md).
2. **Werte setzen:** Die [Umgebungsvariablen](docs/configuration/environment-variables.md) sind dort einzeln erklärt.
3. **Erstes Konto anlegen:** [Erste Einrichtung](docs/getting-started/first-setup.md).
4. **KI verbinden, wenn du willst:** [KI-Anbieter](docs/configuration/ai-providers.md).
5. **Backup machen:** [Backups](docs/administration/backups.md), auch von deinen Schlüsseln.

Die Dateien in [docs/](docs/README.md) gehören zu diesem Stand des Codes. Was neu ist, zeigt das [Änderungsprotokoll](CHANGELOG.md).

## Community & Mitmachen

OUTFITNOISE ist ein unabhängiges Projekt. Eine Person pflegt es, und alle, die es besser machen möchten, sind willkommen. Programmieren musst du dafür nicht:

- 🐛 [Einen Fehler melden](https://github.com/OutfitNoise/OUTFITNOISE/issues/new?template=bug-report.yml)
- 🗳️ [Für eine Idee auf der Roadmap abstimmen](https://github.com/OutfitNoise/OUTFITNOISE/issues/35), mit einem 👍
- 💡 [Eine Funktion oder Idee vorschlagen](https://github.com/OutfitNoise/OUTFITNOISE/issues/new?template=feature-request.yml)
- 📖 [Die Dokumentation verbessern](https://github.com/OutfitNoise/OUTFITNOISE/issues/new?template=documentation.yml)
- 🌍 [Eine Übersetzung korrigieren oder eine Sprache ergänzen](docs/development/internationalization.md)
- ♿ [Die Barrierefreiheit testen](docs/development/test-plan.md), zum Beispiel mit einem Screenreader
- 🎨 [Ein Design entwerfen](docs/design/themes.md)
- 🔧 Einen Pull Request öffnen

[CONTRIBUTING.md](CONTRIBUTING.md) zeigt den Weg von der Idee zum Pull Request, und für alle gilt der [Verhaltenskodex](CODE_OF_CONDUCT.md). Du kannst auf Deutsch oder Englisch schreiben. Sicherheitslücken meldest du bitte nicht öffentlich, sondern so, wie es in [SECURITY.md](SECURITY.md) steht.

## Lizenz

Copyright 2026 [panic-Patrick](https://github.com/panic-Patrick). OUTFITNOISE ist **Open Source** unter der [GNU Affero General Public License, Version 3](LICENSE) (`AGPL-3.0-only`).

- **Du darfst** es nutzen, hosten, verändern, weitergeben und verkaufen, privat und kommerziell.
- **Du musst** die Hinweise zu Copyright und Lizenz erhalten und den Quelltext unter derselben Lizenz weitergeben. Wenn du die App veränderst und andere sie über ein Netzwerk nutzen lässt, biete ihnen den Quelltext deiner Version an.
- Es gibt keine Gewährleistung.

Das ist nur eine kurze Zusammenfassung, verbindlich ist allein der Text in [LICENSE](LICENSE). Schriften und Pakete anderer behalten ihre eigenen Lizenzen.
