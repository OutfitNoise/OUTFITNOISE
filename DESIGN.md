# OUTFITNOISE – UI/UX & Design System Guidelines

## 1. Aufgabe

Überarbeite und erweitere das bestehende Frontend von OUTFITNOISE anhand
des folgenden verbindlichen Designsystems.

OUTFITNOISE ist ein intelligenter digitaler Kleiderschrank mit
KI-gestützter Outfitberatung, Kleidungsverwaltung, Outfitplanung und
persönlicher Stilentwicklung.

Analysiere vor der Implementierung die bestehende Projektstruktur,
Komponenten, Seiten, Funktionen und vorhandenen Design Tokens.

Integriere das Designsystem in die bestehende Anwendung.

- Bestehende Funktionalitäten vollständig erhalten.
- Bestehende APIs, Datenbankstrukturen und Business-Logik beibehalten.
- Bestehende Komponenten bevorzugt weiterentwickeln.
- Keine unnötigen Abhängigkeiten installieren.
- Keine bestehenden Features durch statische Mockups ersetzen.
- Keine grundlegende Neuentwicklung der Anwendung.
- Fehlende Funktionen nicht durch funktionslose Buttons simulieren.
- Alle Änderungen konsistent über die gesamte Anwendung ausrollen.

Die folgenden Vorgaben definieren die visuelle Identität und das
Interaktionsdesign der Anwendung.

---

## 2. Design Direction

Designstil: Dark Editorial Neo-Brutalism

Kombiniere folgende Stilrichtungen:

- Swiss International Typographic Style
- Underground Streetwear
- Neo-Brutalism
- Industrial Minimalism
- Alternative Fashion
- Editorial Fashion Design
- Punk- und Metalcore-Ästhetik

Visuelle Gewichtung:

- 80 % funktionaler Minimalismus
- 15 % Editorial Fashion
- 5 % kontrollierte visuelle Störungen

Die Anwendung soll sich hochwertig, rebellisch, selbstbewusst,
authentisch und modern anfühlen.

Sie soll wie ein eigenständiges Fashion-Produkt wirken.

Die Kleidungsstücke und Outfits stehen immer im Mittelpunkt.

Visuelle Inspiration:

- Nothing
- Carhartt WIP
- SSENSE
- Represent
- Spotify
- Underground Fashion Magazines
- Streetwear Lookbooks
- Konzertposter und Kleidungsetiketten

Keine bestehenden Designs direkt kopieren.

---

## 3. Design Tokens

Definiere sämtliche wiederkehrenden Designwerte zentral über CSS
Custom Properties und integriere diese in das bestehende Tailwind-
und Komponenten-System.

### Farben

--background: #0B0B0B;
--background-secondary: #111111;
--surface: #141414;
--surface-raised: #1C1C1C;
--surface-hover: #242424;
--surface-active: #2A2A2A;

--border-subtle: #252525;
--border-default: #303030;
--border-strong: #565656;
--border-interactive: #808080;

--foreground: #F2F0EB;
--foreground-secondary: #B5B5B5;
--foreground-muted: #969696;
--foreground-disabled: #666666;

--primary: #FF3B30;
--primary-hover: #FF5147;
--primary-active: #E63328;
--primary-foreground: #0B0B0B;

--success: #83C995;
--warning: #E8B85C;
--error: #FF6B61;
--info: #8EB8E5;

--focus-ring: #F2F0EB;

### Farbverteilung

- 75 % Schwarz und Anthrazit
- 20 % Off-White und Grautöne
- 5 % Signalrot

Signalrot ausschließlich gezielt verwenden.

Geeignete Einsatzbereiche:

- Primäre Aktionen
- Aktive Navigation
- Ausgewählte Elemente
- Wichtige Statusinformationen
- Fortschrittsanzeigen
- Kleine grafische Akzente

Keine großflächigen roten Hintergründe für normale Inhaltsbereiche.

Keine Farbverläufe.

Keine Neon- oder Glow-Effekte.

Verwende semantische Tokens statt hartcodierter Farbwerte innerhalb
einzelner Komponenten.

---

## 4. Typography

Verwende folgende Schriftarten, sofern technisch mit dem bestehenden
Projekt vereinbar.

### Anton

Verwendung:

- Hero Headlines
- Seitentitel
- Große Statements
- Editorial Headlines
- Hervorgehobene Zahlen

Eigenschaften:

- Uppercase
- Enges Letter Spacing
- Kompakte Zeilenhöhe
- Dominante visuelle Hierarchie

### Barlow Condensed

Verwendung:

- Navigation
- Buttons
- Kategorien
- Section Headlines
- Tabs
- Filter

Gewichte:

- 600
- 700
- 800

### Inter

Verwendung:

- Fließtexte
- Formulare
- Beschreibungen
- Dialoge
- Einstellungen
- Chatnachrichten

Gewichte:

- 400
- 500
- 600

### JetBrains Mono

Verwendung:

- Metadaten
- Größenangaben
- Materialangaben
- Statistiken
- Datum und Uhrzeit
- Technische Labels
- Nummerierungen

Gewichte:

- 400
- 500

Schriftarten lokal ausliefern, beispielsweise über next/font.

### Responsive Typografie

| Element         | Mobile  | Tablet | Desktop |
|-----------------|---------|--------|---------|
| Display         | 56px    | 80px   | 112px   |
| Hero            | 44px    | 64px   | 88px    |
| H1              | 36px    | 48px   | 64px    |
| H2              | 28px    | 32px   | 40px    |
| H3              | 22px    | 24px   | 28px    |
| Body            | 16px    | 16px   | 16px    |
| Body Small      | 14px    | 14px   | 14px    |
| Button          | 18px    | 18px   | 18px    |
| Navigation      | 16px    | 18px   | 18px    |
| Metadata        | 12px    | 12px   | 13px    |
| Bottom Nav      | 12px    | 12px   | -       |

Verwende clamp() für fließende Typografie.

Headlines dürfen niemals unkontrolliert über den Viewport hinausragen.

Berücksichtige lange deutsche Begriffe und dynamische Inhalte.

Verwende Uppercase über CSS text-transform.

Fließtexte bleiben in normaler Groß- und Kleinschreibung.

---

## 5. Layout & Spacing

Mobile First ist verpflichtend.

Die Anwendung soll sich auf Smartphones wie eine hochwertige native
App bedienen lassen.

### Breakpoints

- Mobile Small: 320px
- Mobile: 375px
- Mobile Large: 430px
- Tablet: 768px
- Desktop: 1024px
- Desktop Large: 1280px
- Wide: 1536px

### Grid

- Mobile: 4 Spalten
- Tablet: 8 Spalten
- Desktop: 12 Spalten

### Spacing

Verwende ein 4px-Basisraster mit bevorzugten 8px-Abständen.

- 4px
- 8px
- 12px
- 16px
- 24px
- 32px
- 40px
- 48px
- 64px
- 80px
- 96px

### Seitenabstände

- Mobile: 16px
- Tablet: 24px
- Desktop: 32–48px
- Maximale Inhaltsbreite: 1600px

### Grundregeln

- Border-Radius grundsätzlich 0px.
- Keine abgerundeten Cards.
- Keine Pill-Buttons.
- Keine unnötig verschachtelten Container.
- Flächen durch Abstände und Linien strukturieren.
- Inhalte dürfen bewusst asymmetrisch angeordnet werden.
- Interaktive Elemente bleiben vorhersehbar positioniert.
- Keine horizontalen Scrollbars auf Seitenebene.
- Keine unnötigen Leerflächen.
- Keine übermäßige Verwendung von Cards für jeden Inhalt.

---

## 6. Mobile App Shell

Die mobile Anwendung besteht aus:

1. Kompaktem Header
2. Scrollbarem Hauptinhalt
3. Fixierter Bottom Navigation
4. Zentraler Quick-Action-Schaltfläche
5. Kontextabhängigen Bottom Sheets

Verwende 100dvh und berücksichtige mobile Browserleisten,
virtuelle Tastaturen und Safe Areas.

### Mobile Header

Höhe: 56–64px

Startseite:

Links:
- OUTFITNOISE Logo oder Wortmarke

Rechts:
- Suche
- Benachrichtigungen, sofern vorhanden
- Optional Profilbild

Unterseiten:

Links:
- Zurück-Button

Mitte oder links daneben:
- Seitentitel

Rechts:
- Kontextabhängige Aktionen
- Overflow-Menü

Eigenschaften:

- Hintergrund #0B0B0B
- Dünne untere Trennlinie
- Sticky Positionierung
- Keine Transparenz
- Kein Backdrop Blur
- Kein überdimensionierter Header

Auf sehr kleinen Displays weniger wichtige Aktionen in das
Overflow-Menü verschieben.

---

## 7. Mobile Bottom Navigation

Implementiere eine dauerhaft erreichbare Bottom Navigation für
Smartphones und kompakte Tablets unterhalb von 1024px.

Die Bottom Navigation ist das primäre mobile Navigationskonzept.

### Aufbau

| Position | Funktion     | Lucide Icon    | Label     |
|----------|--------------|----------------|-----------|
| 1        | Dashboard    | House          | Home      |
| 2        | Wardrobe     | Shirt          | Closet    |
| 3        | Quick Action | Plus           | Add       |
| 4        | Outfits      | Layers3        | Outfits   |
| 5        | AI Stylist   | AudioLines     | Noise AI  |

Bestehende Routen und tatsächliche Funktionen des Projekts verwenden.

Profil, Einstellungen und sekundäre Funktionen über den Header
oder ein bestehendes Profilmenü erreichbar machen.

Wenn die Anwendung eine andere bestehende Informationsarchitektur
besitzt, die Navigation entsprechend sinnvoll integrieren.

### Visuelles Design

- Position fixed bottom
- Volle Viewport-Breite
- Grundhöhe 68–76px
- Zusätzliche Safe Area über env(safe-area-inset-bottom)
- Hintergrund #111111
- Border-Top 1px solid #303030
- Fünf gleichmäßig verteilte Bereiche
- Keine abgerundeten Außenkanten
- Kein schwebender Pill-Container
- Keine Glassmorphism-Effekte
- Icons 22–24px
- Icon Stroke 1.75–2px
- Labels in Barlow Condensed SemiBold
- Labels sichtbar, auch bei inaktiven Elementen
- Mindest-Touchfläche 48x48px

### Inaktiver Zustand

- Icon und Label in #969696
- Transparenter Hintergrund

### Aktiver Zustand

- Icon und Label in Signal Red
- Zusätzlicher 2px starker roter Indikator am oberen Rand
- aria-current="page"
- Keine übertriebenen Animationen

### Verhalten

- Navigation bleibt beim normalen Scrollen sichtbar.
- Bestehende Scrollpositionen pro Hauptbereich erhalten.
- Erneuter Tap auf aktiven Tab scrollt nach oben.
- Browser-Zurück-Navigation funktioniert erwartungsgemäß.
- Beim Wechsel zwischen Tabs keine unnötigen vollständigen Reloads.
- Bottom Navigation darf niemals Inhalte verdecken.
- Bei geöffneten Vollbildeditoren oder Kameraansichten ausblenden.
- Bei geöffneter Bildschirmtastatur Überlagerungen vermeiden.
- In modalen Dialogen keine Interaktion mit der Navigation erlauben.

Der Hauptinhalt erhält ausreichend unteren Abstand für Navigation,
Quick Action und Safe Area.

---

## 8. Zentrale Quick Action

Die mittlere Position der Bottom Navigation ist eine hervorgehobene
Quick Action.

Sie navigiert nicht direkt auf eine eigene Seite, sondern öffnet ein
Quick-Action-Menü.

### Design

- Größe 52x52px bis 56x56px
- Quadratisch
- Border-Radius 0px
- Hintergrund Signal Red
- Schwarzes Plus-Icon
- Icon-Größe 28–32px
- Leicht über die Navigation herausragend
- Optional 3px harter schwarzer Schatten
- Kein Kreis
- Kein Glow
- Kein Farbverlauf

Die Schaltfläche soll ein wiedererkennbares Markenelement sein.

### Interaktion

Beim Öffnen:

- Plus-Icon rotiert um 45 Grad.
- Quick-Action-Menü öffnet sich von unten.
- Hintergrund wird abgedunkelt.
- Animation maximal 200ms.

Beim Schließen:

- Icon kehrt in Ausgangsposition zurück.
- Fokus kehrt zur auslösenden Schaltfläche zurück.

### Quick-Action-Menü

Titel: CREATE

Optionales kleines Label: QUICK ACTIONS

Biete abhängig von tatsächlich vorhandenen Funktionen folgende
Aktionen an.

1. Kleidungsstück fotografieren
   Icon: Camera
   Beschreibung: Direkt mit der Kamera hinzufügen

2. Aus Galerie hinzufügen
   Icon: Images
   Beschreibung: Ein oder mehrere Bilder hochladen

3. Kleidungsstück manuell anlegen
   Icon: Shirt
   Beschreibung: Details selbst eingeben

4. Outfit erstellen
   Icon: Layers3
   Beschreibung: Kleidungsstücke kombinieren

5. KI-Outfit generieren
   Icon: AudioLines
   Beschreibung: Noise AI kombiniert deinen Kleiderschrank

6. Outfit planen
   Icon: CalendarPlus
   Beschreibung: Einen Look für einen Tag vormerken

7. Zufälliges Outfit
   Icon: Shuffle
   Beschreibung: Lass dich überraschen

Priorisiere die wichtigsten vier Aktionen.

Weitere vorhandene Aktionen können nachgeordnet dargestellt werden.

### Darstellung

- Kamera und Galerie als zwei dominante quadratische Aktionsflächen
  nebeneinander.
- Weitere Aktionen als kompakte vertikale Liste.
- Linksbündige Icons.
- Titel in Barlow Condensed Bold.
- Beschreibung in Inter.
- Dünne horizontale Trenner.
- Keine isolierten, abgerundeten Kacheln.
- Gut erreichbarer Schließen-Button.

### Bottom Sheet

- Volle Bildschirmbreite auf Smartphones
- Maximale Höhe 85dvh
- Eigener Scrollbereich
- Hintergrund #141414
- Border-Top 1px solid #565656
- Keine abgerundeten oberen Ecken
- Dezenter horizontaler Drag Indicator
- Berücksichtigung der Safe Area
- Schließen über Swipe Down, Escape, Close Button oder Overlay
- Hintergrundscrollen sperren
- Fokus innerhalb des Dialogs halten
- Swipe-Gesten dürfen reguläres Scrollen nicht behindern
- Native Zurück-Navigation soll zuerst das Sheet schließen

---

## 9. Desktop Navigation

Ab 1024px eine vertikale Sidebar verwenden.

### Sidebar

- Breite 240–260px
- Optional einklappbar auf 72px
- Feste Position
- Hintergrund #111111
- Rechte Border 1px solid #303030
- Logo im oberen Bereich
- Keine schwebenden Navigationselemente

### Struktur

OUTFITNOISE Logo

MAIN
- Dashboard
- Closet
- Outfits
- Noise AI
- Planner

LIBRARY
- Favorites
- Collections
- History

INSIGHTS
- Statistics
- Style Profile

SYSTEM
- Settings
- Profile

Nur tatsächlich vorhandene Funktionen anzeigen.

### Desktop Quick Action

Prominenter roter Button:

+ CREATE

Position unterhalb des Logos oder oberhalb der Hauptnavigation.

Öffnet ein zentriertes Quick-Action-Dialogfenster oder ein
kontextbezogenes Menü mit denselben Aktionen wie auf Mobile.

### Sidebar Footer

- Profilbild
- Benutzername
- Einstellungen
- Optional bestehende Accountinformationen

### Aktiver Navigationspunkt

- Roter vertikaler Indikator
- Helle Schrift
- Dezenter dunkler Hintergrund
- Keine abgerundete Highlight-Fläche

---

## 10. Dashboard / Home

Das Dashboard soll wie ein personalisiertes Fashion-Magazin wirken.

Vermeide eine typische SaaS-Ansicht mit zahlreichen KPI-Karten.

### Mobile Reihenfolge

1. Personalisierte Begrüßung
2. Wetter und Tageskontext, sofern vorhanden
3. Outfit of the Day
4. Kontextabhängige Quick Actions
5. Zuletzt hinzugefügte Kleidungsstücke
6. Zuletzt getragene Outfits
7. Empfehlungen und Insights

### Outfit of the Day

Das empfohlene Outfit ist das visuelle Hauptelement.

- Große Darstellung der Kleidungsstücke
- Freigestellte Produktbilder
- Bewusst arrangierte Outfit-Collage
- Editorial Layout
- Minimaler Hintergrund
- Kleine technische Metadaten
- Wetterinformationen
- Optional Anlass und Stilrichtung

Mögliche Aktionen:

- Heute tragen
- Neu kombinieren
- Speichern
- Outfit bearbeiten
- Alternativen anzeigen

Eine visuell dominante Primäraktion.

Sekundäre Aktionen als dezente Icon-Buttons oder Textaktionen.

### Dashboard Quick Actions

Kompakte, maximal vier kontextbezogene Aktionen:

- Shuffle
- Scan
- Create
- Ask AI

Die Aktionen sollen auf bestehende Funktionen verweisen.

Redundante Quick Actions vermeiden, wenn die Funktion bereits
unmittelbar im sichtbaren Bereich erreichbar ist.

### Horizontale Inhaltsbereiche

Für zuletzt verwendete Inhalte:

- Horizontales Scrollen
- CSS Scroll Snap
- Angeschnittene nächste Elemente als Scrollhinweis
- Sichtbare Überschrift
- Alle anzeigen
- Keine automatischen Karussells

---

## 11. Digital Closet

Der Kleiderschrank ist eine der wichtigsten Ansichten.

Die Darstellung orientiert sich an hochwertigen Fashion-Onlineshops
und digitalen Produktarchiven.

### Header

- Große Überschrift CLOSET
- Anzahl der Kleidungsstücke in Monospace
- Suche
- Filter
- Sortierung
- Ansicht wechseln

### Kategorien

Horizontal scrollbare Kategorien auf Mobile.

Beispielsweise:

- All
- Tops
- Bottoms
- Outerwear
- Shoes
- Accessories

Kategorien aus den bestehenden Daten verwenden.

Aktive Kategorie mit roter Unterstreichung markieren.

### Produktgrid

- Mobile: 2 Spalten
- Tablet: 3–4 Spalten
- Desktop: 4–6 Spalten
- Gap Mobile: 8–12px
- Gap Desktop: 16–24px

Optional kompakte Rasteransicht mit weiteren Spalten.

### Clothing Card

- Bildverhältnis 4:5 oder 1:1
- Einheitliche Bildflächen
- Objekt vollständig sichtbar über object-fit: contain
- Freigestellte Kleidungsstücke
- Neutraler kontrastierender Hintergrund
- Keine unnötigen Schatten
- Keine abgerundeten Ecken
- Favoritenaktion oben rechts
- Optional Status unten links
- Markenname
- Kleidungsbezeichnung
- Größe und Farbe als Metadaten

Schwarze Kleidungsstücke müssen sich klar vom Hintergrund abheben.

Verwende bei Bedarf helle Produktflächen in Bone White oder
neutralem Grau.

Die Produktbilder erhalten optisch mehr Gewicht als die UI.

### Interaktionen

- Tap öffnet Details.
- Favoritenbutton reagiert direkt.
- Long Press aktiviert optional Mehrfachauswahl.
- Mehrfachauswahl muss auch ohne Long Press erreichbar sein.
- Hover auf Desktop mit dezenter Bildvergrößerung.
- Keine ausschließlich per Hover erreichbaren Funktionen.

### Filter

Mobile:
- Bottom Sheet mit Kategorien, Farben, Marken und weiteren
  tatsächlich vorhandenen Filtern.

Desktop:
- Inline-Filter, Popover oder Filter-Sidebar.

Aktive Filter sichtbar darstellen.

Filterzustände beim Öffnen und Schließen von Detailseiten erhalten.

Funktionen:

- Alle zurücksetzen
- Ergebnisse anzeigen
- Einzelne Filter entfernen

---

## 12. Clothing Detail

Mobile Detailansichten erhalten einen bildorientierten Aufbau.

Reihenfolge:

1. Großes Kleidungsbild
2. Bildgalerie, sofern vorhanden
3. Marke und Name
4. Kategorie und Farbe
5. Primäre Aktionen
6. Eigenschaften
7. Kombinierbare Kleidungsstücke
8. Zugehörige Outfits
9. Tragehistorie und Statistiken

Eigenschaften im Stil eines Kleidungsetiketts darstellen.

Beispiel:

BRAND       CARHARTT WIP
SIZE        XL
COLOR       WASHED BLACK
FIT         RELAXED
MATERIAL    COTTON

Technische Labels in JetBrains Mono.

Wichtige Aktionen:

- Zu Outfit hinzufügen
- Bearbeiten
- Favorisieren
- Als getragen markieren

Destruktive Aktionen ausschließlich über ein separates Menü und
mit angemessener Bestätigung.

---

## 13. Outfit Builder

Der Outfit Builder soll wie ein kreativer Arbeitsbereich wirken.

### Desktop

- Linke Seitenleiste mit Kleidungsstücken
- Zentraler Outfit-Canvas
- Rechte Seitenleiste mit Einstellungen und Details
- Drag and Drop, sofern vorhanden
- Alternative Bedienung über Auswahl und Buttons

### Mobile

- Outfit-Canvas im oberen Bereich
- Kleidungsbibliothek als erweiterbares Bottom Sheet
- Horizontale Kategorien
- Schneller Wechsel zwischen Kleidungsstücken
- Gut erreichbare Speichern-Aktion
- Keine konkurrierenden fixierten Navigationselemente

### Canvas

- Neutraler Hintergrund
- Optional dezentes Raster
- Kleidungsstücke mit ausreichend Freiraum
- Klare Auswahlmarkierung
- Keine unnötige Werkzeugleisten-Überladung

Unterstütze bestehende Funktionen wie:

- Austauschen
- Entfernen
- Verschieben
- Skalieren
- Rückgängig
- Wiederholen
- KI-Alternativen
- Speichern

Bei ungespeicherten Änderungen vor unbeabsichtigtem Verlassen warnen.

---

## 14. Noise AI

Der KI-Assistent erhält eine eigene visuelle Identität innerhalb
des Designsystems.

Keine typische KI-Oberfläche mit violetten Verläufen, Sternen oder
generischen Roboter-Avataren.

### Branding

- Name: NOISE AI
- Icon: AudioLines oder vereinfachte Soundwelle aus dem Logo
- Akzentfarbe: Signal Red
- Technische Statusanzeigen in JetBrains Mono

### Einstieg

Große Headline, beispielsweise:

WHAT'S THE
VIBE TODAY?

Darunter kontextbezogene Vorschläge:

- Was soll ich heute anziehen?
- Bewerte mein Outfit.
- Kombiniere meine schwarze Cargo.
- Was passt zum aktuellen Wetter?
- Was fehlt in meinem Kleiderschrank?

Vorschläge entsprechend der verfügbaren Daten und Funktionen
personalisieren.

### Chat

- Ruhige, gut lesbare Konversation
- Keine überdimensionierten Chatblasen
- Klare Trennung zwischen Benutzer und KI
- Benutzertexte in dezent abgesetzten Flächen
- KI-Antworten mit großzügigem Textlayout
- Visuelle Outfit-Cards direkt innerhalb der Antworten
- Interaktive Kleidungsstücke
- Möglichkeit zum Speichern vorgeschlagener Outfits

### Eingabebereich

- Sticky am unteren Bildschirmrand
- Automatisch mitwachsendes Textfeld
- Bild hinzufügen, sofern verfügbar
- Kamera, sofern verfügbar
- Roter Send-Button
- Berücksichtigung der virtuellen Tastatur
- Ausreichend Abstand zur Bottom Navigation

### Ladezustand

Verwende eine dezente animierte Soundwelle.

Keine künstlichen Wartezeiten oder vorgetäuschten Analysephasen.

---

## 15. Upload & Kamera

Der Upload soll möglichst reibungslos funktionieren.

### Mobile Ablauf

1. Kamera oder Galerie auswählen.
2. Bildvorschau anzeigen.
3. Bestehende Bilderkennung starten.
4. Erkannte Informationen anzeigen.
5. Korrekturen ermöglichen.
6. Kleidungsstück speichern.
7. Optional direkt weiteres Kleidungsstück hinzufügen.

### UX-Regeln

- Große Touchflächen.
- Kamerazugriff erst nach bewusster Benutzeraktion.
- Bei verweigerten Berechtigungen alternative Auswahl anbieten.
- Uploadfortschritt sichtbar anzeigen.
- Abbruch und erneuter Versuch ermöglichen.
- Mehrfach-Uploads übersichtlich darstellen.
- Fehler pro Bild behandeln.
- Erkannte KI-Daten vor dem Speichern korrigierbar machen.
- Bereits eingegebene Daten bei Fehlern erhalten.

Keine Kamera- oder Bilddaten an zusätzliche externe Dienste senden.

---

## 16. Komponenten

Erstelle oder erweitere wiederverwendbare Komponenten.

### Buttons

Primary:
- Signal Red Background
- Noise Black Text
- Barlow Condensed Bold
- Uppercase
- 48px Mindesthöhe
- 0px Radius
- Optional Lucide Icon

Secondary:
- Transparenter Hintergrund
- Sichtbare Border
- Bone White Text

Ghost:
- Keine Border
- Dezenter Hover-Hintergrund

Destructive:
- Eindeutige Beschriftung
- Separate Darstellung
- Fehlerfarbe

Icon Button:
- 44–48px Touchfläche
- Icon 20–24px
- Zugängliches Label

### Inputs

- Mindesthöhe 48px
- Hintergrund #141414
- 1px Border mit ausreichendem Kontrast
- 0px Radius
- Textgröße mindestens 16px auf Mobile
- Sichtbares Label
- Eindeutiger Focus State
- Fehlermeldung unterhalb des Felds
- Keine Placeholder als alleinige Beschriftung

### Badges

- Rechteckig
- Kleine Monospace-Schrift
- Kompakt
- Klare Statuskennzeichnung
- Keine Pill-Form

### Tabs

- Textbasiert
- Aktive Unterstreichung in Signal Red
- Keine abgerundeten Container
- Auf Mobile horizontal scrollbar

### Dialoge

Mobile:
- Bottom Sheets für kompakte Interaktionen
- Vollbildansichten für komplexe Formulare

Desktop:
- Zentrierte Dialoge oder Side Panels
- Klarer Titel
- Eindeutige Aktionen
- Sichtbarer Close Button

### Toasts

- Rechteckig
- Farbiger Statusindikator
- Klare kurze Texte
- Optional Undo-Aktion
- Mobile oberhalb der Bottom Navigation
- Desktop unten rechts
- Keine kritischen Informationen ausschließlich als Toast darstellen

---

## 17. Icons

Verwende ein konsistentes Icon-System mit Lucide React, sofern bereits
vorhanden oder mit dem Projekt vereinbar.

Standardgrößen:

- Small: 16px
- Default: 20px
- Navigation: 24px
- Large: 28px
- Feature: 32px

Stroke Width: 1.75–2

Geeignete Icons:

- House
- Shirt
- Layers3
- AudioLines
- Camera
- Images
- Shuffle
- Heart
- Search
- SlidersHorizontal
- CalendarDays
- Plus
- Ellipsis
- Settings
- UserRound
- ScanLine
- History
- ChartNoAxesCombined
- Bookmark
- RotateCcw

Keine Emojis als funktionale UI-Icons.

Das bestehende OUTFITNOISE SVG als Markensymbol verwenden.

Das Logo mit currentColor integrieren, sofern es inline gerendert wird.

---

## 18. Motion & Microinteractions

Animationen kurz, direkt und funktional halten.

### Timing

- Button Feedback: 80–120ms
- Hover: 120–150ms
- Dropdown: 150ms
- Bottom Sheet: 180–220ms
- Dialog: 180–220ms
- Seitenwechsel: maximal 200ms

### Easing

cubic-bezier(0.22, 1, 0.36, 1)

### Erlaubte Animationen

- Dezente Translation
- Opacity
- Scale zwischen 0.98 und 1.03
- Rotierendes Plus-Icon
- Animierte Soundwelle
- Kleine Statusübergänge
- Aktive Navigationsindikatoren

### Vermeiden

- Übertriebene Spring-Animationen
- Dauerhaft bewegte Hintergründe
- Parallax-Effekte
- Lange Seitenübergänge
- Dauerhafte Glitches
- Blinkende Elemente
- Animationen, die Benutzeraktionen verzögern

prefers-reduced-motion vollständig berücksichtigen.

---

## 19. Brand Details

Nutze sparsam wiederkehrende grafische Elemente.

- Soundwellen aus dem Logo
- Barcode-Elemente
- Technische Nummerierungen
- Editorial-Trennlinien
- Kleidungsetiketten
- Kleine diagonale Markierungen
- Dezente Noise-Texturen
- Stickerartige Labels
- Übergroße typografische Zahlen

Beispiele:

01 / 06
ITEM_024
DAILY ROTATION
IN YOUR CLOSET
RECENTLY WORN
STYLE PROFILE
ON REPEAT

Dekorative Elemente dürfen weder Lesbarkeit noch Bedienbarkeit
beeinträchtigen.

Keine zufälligen technischen Texte ohne inhaltlichen Zusammenhang.

Grain-Texturen nur auf ausgewählten dekorativen Flächen einsetzen.

---

## 20. Sprache und Microcopy

Die Anwendung soll selbstbewusst, direkt und menschlich kommunizieren.

Bestehende Lokalisierung erhalten.

Keine unkontrollierte Mischung aus Deutsch und Englisch.

Kurze englische Markennamen und Navigationsbegriffe sind möglich,
wenn diese als Teil der Produktidentität konsistent eingesetzt werden.

Beispiele für deutsche Texte:

- Dein Look für heute
- Neu kombinieren
- Heute tragen
- In den Closet
- Outfit speichern
- Was passt dazu?
- Zeig mir Alternativen
- Noch nichts im Schrank?
- Zeit für deinen ersten Look.
- Lass uns etwas Neues kombinieren.

Keine übertriebene Jugendsprache.
Keine erzwungenen Anglizismen.
Keine unnötigen Emojis.
Keine generischen KI-Marketingtexte.

---

## 21. Loading, Empty & Error States

Jede datenabhängige Ansicht benötigt definierte Zustände.

### Loading

- Skeletons passend zum späteren Layout
- Dezente Animation
- Keine Layout Shifts
- Bestehende Inhalte bei Hintergrundaktualisierungen erhalten

### Empty

- Kurze aussagekräftige Headline
- Kleine Illustration oder passendes Icon
- Konkrete nächste Aktion
- Keine leeren weißen Flächen

Beispiel:

EMPTY CLOSET

Dein erster Look beginnt mit deinem ersten Kleidungsstück.

[ Kleidungsstück hinzufügen ]

### Error

- Verständliche Fehlermeldung
- Erneut versuchen
- Vorhandene Eingaben erhalten
- Keine technischen Stacktraces im Frontend

### Offline

- Verbindungsprobleme eindeutig kommunizieren
- Bereits verfügbare Daten weiterhin anzeigen, sofern möglich
- Wiederholen ermöglichen
- Keine erfolgreiche Speicherung vortäuschen

---

## 22. Accessibility

Orientiere dich an WCAG 2.2 AA.

- Ausreichende Farbkontraste prüfen.
- Mindestens 4.5:1 für normalen Text.
- Mindestens 3:1 für große Schrift.
- Ausreichender Kontrast für relevante UI-Grenzen und Icons.
- Touchflächen bevorzugt mindestens 44x44px.
- Sichtbare Focus-Ringe.
- Vollständige Tastaturbedienbarkeit.
- Semantisches HTML.
- Sinnvolle ARIA-Attribute.
- Screenreader-Unterstützung.
- Keine ausschließlich farbbasierten Statusmeldungen.
- Keine ausschließlich gestenbasierten Aktionen.
- Keine ausschließlich hoverbasierten Aktionen.
- Fokusmanagement in Dialogen und Bottom Sheets.
- Reduced Motion berücksichtigen.
- Zoom und Textvergrößerung ermöglichen.
- Aussagekräftige Alternativtexte für Kleidungsbilder.
- Dekorative Elemente für Screenreader ausblenden.

Passe Farbwerte an, falls die vorgesehenen Kombinationen die
erforderlichen Kontraste nicht erreichen.

---

## 23. Responsive & Performance

- Mobile First entwickeln.
- Bestehende Server- und Client-Component-Struktur respektieren.
- Keine unnötigen Client Components.
- Bilder responsiv ausliefern.
- Lazy Loading für nicht sichtbare Produktbilder.
- Bildgrößen und Seitenverhältnisse reservieren.
- Keine unnötigen Re-Renders.
- Große Bibliotheken effizient rendern.
- Pagination oder Virtualisierung bei Bedarf.
- Animationen bevorzugt über transform und opacity.
- Keine externen Font-Requests zur Laufzeit.
- Keine zusätzlichen Tracking-Dienste.
- Keine unnötigen Netzwerkrequests.

Bei bestehender PWA-Unterstützung zusätzlich berücksichtigen:

- Standalone Display Mode
- App Icons
- Theme Color
- Safe Areas
- Status Bar
- Navigation ohne Browser-Chrome
- Bestehende Offline-Funktionalität

Keine neue PWA-Infrastruktur ohne funktionalen Bedarf einführen.

---

## 24. Empfohlene Komponentenstruktur

Orientiere dich an der bestehenden Projektarchitektur.

Folgende logische Aufteilung ist anzustreben:

components/
  layout/
    app-shell
    mobile-header
    bottom-navigation
    desktop-sidebar
    page-header
    page-container

  navigation/
    quick-action-trigger
    quick-action-menu
    profile-menu

  ui/
    button
    icon-button
    input
    badge
    tabs
    bottom-sheet
    dialog
    toast
    skeleton
    empty-state
    error-state

  wardrobe/
    clothing-card
    clothing-grid
    clothing-detail
    clothing-filters
    category-navigation
    clothing-uploader

  outfits/
    outfit-card
    outfit-preview
    outfit-canvas
    outfit-actions
    outfit-builder

  ai/
    noise-chat
    noise-input
    noise-message
    noise-waveform
    outfit-recommendation

  brand/
    outfitnoise-logo
    noise-pattern
    editorial-label

Vorhandene Komponenten wiederverwenden und keine parallelen
Komponentensysteme aufbauen.

---

## 25. Verbotene Designentscheidungen

Folgende Muster ausdrücklich vermeiden:

- Glassmorphism
- Neumorphism
- Bunte Farbverläufe
- Lila KI-Ästhetik
- Übermäßige Glow-Effekte
- Runde Floating Action Buttons
- Pill-förmige Navigation
- Große Border-Radien
- Übermäßige Card-Verschachtelung
- Generische SaaS-Dashboards
- Unnötige KPI-Kacheln
- Zufällige Illustrationen
- Emojis als Navigation
- Überladene Grunge-Texturen
- Dauerhafte Glitch-Effekte
- Übertriebene Animationen
- Funktionslose UI-Elemente
- Fake-Daten in produktiven Ansichten
- Desktop-Layouts, die lediglich auf Mobile verkleinert werden
- Horizontales Überlaufen der Anwendung
- Unnötige Bestätigungsdialoge
- Mehrere konkurrierende primäre Aktionen

---

## 26. Implementierungsreihenfolge

Arbeite schrittweise und prüfe jede Phase auf Regressionen.

Phase 1 – Bestandsaufnahme
- Projektstruktur analysieren.
- Bestehende Komponenten erfassen.
- Routen und Funktionen identifizieren.
- Bestehende Designentscheidungen prüfen.

Phase 2 – Foundation
- Design Tokens
- Farben
- Typografie
- Spacing
- Globale Styles
- Basiskomponenten

Phase 3 – App Shell
- Mobile Header
- Bottom Navigation
- Quick Actions
- Desktop Sidebar
- Responsive Seitenstruktur

Phase 4 – Core Features
- Dashboard
- Closet
- Clothing Details
- Upload
- Outfits
- Outfit Builder
- Noise AI

Phase 5 – Secondary Features
- Profil
- Einstellungen
- Statistiken
- Kalender
- Weitere bestehende Seiten

Phase 6 – Polish
- Microinteractions
- Loading States
- Empty States
- Error States
- Accessibility
- Performance

Phase 7 – Testing
- Funktionstests
- Responsive Tests
- Visuelle Prüfung
- Regressionstests

Führe die Implementierung eigenständig durch.

Nicht nach jeder Phase auf eine Bestätigung warten.

---

## 27. Qualitätssicherung mit Playwright

Verwende vorhandene Playwright-Tests und den Playwright MCP,
sofern verfügbar.

Prüfe die tatsächliche Anwendung im Browser.

### Viewports

- 320x568
- 375x812
- 390x844
- 412x915
- 430x932
- 768x1024
- 1024x768
- 1280x800
- 1440x900
- 1920x1080

### Prüfszenarien

- Bottom Navigation auf allen Hauptseiten
- Aktive Navigationszustände
- Quick-Action-Menü öffnen und schließen
- Navigation über alle vorhandenen Routen
- Scrollpositionen
- Suche
- Filter
- Sortierung
- Kleidungsstück hinzufügen
- Kleidungsstück bearbeiten
- Outfit erstellen
- Outfit speichern
- KI-Chat
- Mobile Eingabefelder und Tastaturverhalten
- Lange deutsche Texte
- Leere Zustände
- Ladezustände
- Fehlerzustände
- Dialoge und Bottom Sheets
- Mehrfachauswahl
- Tastaturnavigation
- Fokusmanagement
- Browser-Zurück-Navigation
- Horizontales Überlaufen
- Überlappende oder verdeckte Elemente
- Sehr kleine Displays
- Mobile Landscape

Verwende für schreibende Tests isolierte Testdaten und keine
produktiven Benutzerdaten.

Erstelle Screenshots der wichtigsten Ansichten auf Mobile und Desktop.

Bewerte die Screenshots visuell und korrigiere festgestellte
Designfehler eigenständig.

Nutze bestehende Test-, Lint-, Typecheck- und Build-Befehle.

Keine Tests entfernen oder abschwächen, um Fehler zu umgehen.

Dokumentiere nicht ausführbare Tests und verbleibende Probleme
transparent.

---

## 28. Definition of Done

Die Umsetzung ist abgeschlossen, wenn:

- Alle bestehenden Funktionen weiterhin funktionieren.
- Alle Seiten das gemeinsame Designsystem verwenden.
- Die mobile Bedienung vollständig umgesetzt ist.
- Die Bottom Navigation zuverlässig funktioniert.
- Quick Actions mit echten Funktionen verbunden sind.
- Keine Inhalte von fixierten Elementen verdeckt werden.
- Alle relevanten Zustände berücksichtigt wurden.
- Keine unbeabsichtigten horizontalen Scrollbars existieren.
- Die Anwendung auf kleinen und großen Displays funktioniert.
- Keine neuen TypeScript- oder Build-Fehler vorhanden sind.
- Die verfügbaren automatisierten Tests erfolgreich sind.
- Die wichtigsten Ansichten visuell geprüft wurden.
- Das Ergebnis einen konsistenten Markenauftritt besitzt.

Erstelle abschließend eine kurze Zusammenfassung der Änderungen,
der geprüften Funktionen und eventuell verbleibender Einschränkungen.

---

## 29. Übergeordnete Designphilosophie

OUTFITNOISE ist eine Fashion-App mit eigener Persönlichkeit.

Die Bedienung muss intuitiv, schnell und unkompliziert bleiben.

Die visuelle Identität darf laut sein.
Die Benutzerführung muss ruhig bleiben.

Jede Designentscheidung soll mindestens einem dieser Ziele dienen:

- Bessere Bedienbarkeit
- Klarere Informationshierarchie
- Stärkere Markenidentität
- Bessere Präsentation der Kleidung
- Schnellere Erreichbarkeit wichtiger Funktionen

OUTFITNOISE

YOUR CLOSET.
YOUR RULES.