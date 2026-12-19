# OUTFITNOISE Logo

## Auftrag für die Entwicklung

Integriere die OUTFITNOISE-Bildmarke und den Schriftzug konsistent in die bestehende Anwendung. Lies vor Änderungen am Markenauftritt diese Datei und die vorhandene `DESIGN.md`. Für das Logo gelten die unten definierten Varianten. Für Layout, Navigation und UI-Typografie gilt das Designsystem.

## 1. Eine Bildmarke, drei Darstellungen

Verwende als einzige Logo-Datei `./OUTFITNOISE.svg` im Projektstamm. Sie enthält den Kleiderbügel mit Soundwelle. Binde sie über die Asset-Verarbeitung des Projekts ein. Der Pfad im Projektstamm ist keine öffentliche Browser-URL.

Erweitere die bestehende Logo-Komponente oder erstelle eine zentrale `BrandLogo`-Komponente. Kombiniere darin die Bildmarke mit dem Text `OUTFITNOISE`. Für die Anordnungen sind keine weiteren SVG-Dateien erforderlich. Behalte Routing, Authentifizierung und Navigation bei.

| Variante | Aufbau | Verwendung |
| --- | --- | --- |
| `horizontal` | Bildmarke links, Schriftzug rechts | Header und ausgeklappte Sidebar |
| `stacked` | Bildmarke oben, Schriftzug darunter | Login, Registrierung und Splashscreen |
| `mark` | Nur die Bildmarke | Kompakte Navigation, eingeklappte Sidebar und App-Icons |

## 2. Bildmarke und Schriftzug

Die Bildmarke zeigt einen Kleiderbügel, dessen untere Strebe in eine Soundwelle übergeht. Das Logo und der Markenname **OUTFITNOISE** bleiben in allen Sprachen unverändert.

Rendere den Schriftzug als untrennbaren Text in **Exo 2 Black Italic** mit Gewicht 900 und `letter-spacing: -0.016em`. Verwende die bestehende Schriftverwaltung. Falls dieser Schnitt fehlt, binde ihn lokal ein. Nutze den echten Kursivschnitt und vermeide künstliche Schrägstellung.

### Horizontale Kombination

Die sichtbare Versalhöhe des Schriftzugs ist die Bezugsgröße H.

| Element | Zielmaß | Beispiel bei H = 24 px |
| --- | --- | --- |
| Höhe der sichtbaren Bildmarke | 1,35 × H | 32,4 px |
| Abstand zwischen Bildmarke und Wortmarke | 0,35 × H | 8,4 px |
| Ausrichtung | Optisch vertikal zentriert | Bildmarke links |

### Gestapelte Kombination

Die sichtbare Breite der Wortmarke ist die Bezugsgröße W.

| Element | Zielmaß | Beispiel bei W = 300 px |
| --- | --- | --- |
| Breite der sichtbaren Bildmarke | 0,70 × W | 210 px |
| Abstand zwischen Bildmarke und Wortmarke | 0,05 × W | 15 px |
| Ausrichtung | Gemeinsame Mittelachse | Bildmarke oben |

Setze die Proportionen im Layout der Komponente um. Prüfe die sichtbaren Kanten nach dem Laden der Schrift. Berücksichtige dabei den transparenten Rand der Bildmarke und den Leerraum der Textzeile.

## 3. Farben und Hintergründe

| Token | Wert | Verwendung |
| --- | --- | --- |
| `--brand-primary` | `#FF3B30` | Signal Red für die Bildmarke |
| `--brand-foreground` | `#F2F0EB` | Bone White für den Schriftzug |
| `--brand-background` | `#0B0B0B` | Noise Black für dunkle Flächen |

- **Standard auf dunklem Grund** – Signal Red und Bone White. Der Hintergrund der Komponente bleibt transparent.
- **Auf hellem oder signalrotem Grund** – beide Teile einheitlich Noise Black.
- **Einfarbig auf dunklem Grund** – beide Teile Bone White.
- **Auf Fotos** – platziere das Logo auf einer ruhigen, einfarbigen Fläche mit ausreichend Kontrast.

Verwende die Bildmarke inline mit `currentColor` oder als CSS-Maske mit `background-color: currentColor`. Erhalte den Originalpfad und die `viewBox`. Bei einem externen `<img>` erreicht die CSS-Textfarbe den SVG-Pfad nicht.

Vermeide Filter, Farbverläufe, Konturen, Schatten, Verzerrung, Rotation und Glitch-Effekte am Logo. Spiegle das Logo nicht.

## 4. Größen und Platzierung

Die folgenden Breiten sind Richtwerte in CSS-Pixeln für das gesamte Logo. Wähle die Variante nach dem tatsächlich verfügbaren Platz.

| Einsatz | Variante | Zielbreite |
| --- | --- | --- |
| Mobiler Header | Horizontal | 150–175 px |
| Sehr schmaler Header | Bildmarke | 36–40 px |
| Desktop-Sidebar | Horizontal | 190–210 px |
| Eingeklappte Sidebar | Bildmarke | 36–40 px |
| Desktop-Header | Horizontal | 220–260 px |
| Login und Registrierung | Gestapelt | 240–320 px |
| Splashscreen | Gestapelt | 260–360 px |

- Reserviere im mobilen Header zuerst Platz für die sichtbaren Bedienelemente. Bleiben weniger als 150 px für das horizontale Logo, verwende die Bildmarke. Halte die Klickfläche mindestens 44 × 44 px groß.
- Halte als Richtwert mindestens 8 px Abstand zu benachbarten Elementen, auf großzügigen Flächen mindestens die halbe Versalhöhe. Nutze den größeren Wert.
- Auf Unterseiten mit Zurück-Button und Seitentitel kann das Logo entfallen. Die mittlere Aktion der Bottom Navigation behält ihr Plus-Symbol.
- Für Favicons und App-Icons zentriere die Bildmarke proportional auf einer quadratischen Fläche. Prüfe bei 16 und 32 px, ob Haken und Welle erkennbar bleiben. Beachte bei maskierbaren Icons den sicheren Innenbereich.
- Setze bei der Bildmarke nur eine Dimension fest. Die zweite folgt dem intrinsischen Seitenverhältnis. Reserviere den Platz schon vor dem Laden.

## 5. Implementierung

Verwende eine zentrale Komponente, beispielsweise `BrandLogo`. Passe die API an die vorhandenen Projektkonventionen an. Trenne die Darstellung vom Linkziel, damit auch auf Login und Splashscreen eine statische Variante möglich ist.

~~~tsx
type BrandLogoProps = {
  variant: 'horizontal' | 'stacked' | 'mark'
  tone?: 'brand' | 'light' | 'dark'
  decorative?: boolean
  className?: string
}
~~~

`brand` verwendet die Originalfarben oder bei der einzelnen Bildmarke Signal Red. `light` und `dark` färben das gesamte Logo einfarbig. Nutze die bestehenden Design Tokens, sofern sie dieselben Farbwerte haben.

Lege die Schrift am gemeinsamen Container fest, damit `cap` auf die Versalhöhe von Exo 2 verweist. Verwende für die gestapelte Variante einen Container in der Breite des Schriftzugs. Die folgenden Werte dienen als Ausgangspunkt für die optische Feinabstimmung.

~~~css
.brand-logo {
  display: inline-flex;
  align-items: center;
  inline-size: max-content;
  font-family: var(--font-exo-2, "Exo 2"), sans-serif;
  font-weight: 900;
  font-style: italic;
  line-height: 1;
  white-space: nowrap;
  color: var(--brand-foreground, #F2F0EB);
}
.brand-logo__word { letter-spacing: -0.016em; }
.brand-logo__mark {
  display: block;
  flex: none;
  color: var(--brand-primary, #FF3B30);
}
.brand-logo--horizontal { gap: 0.35cap; }
.brand-logo--horizontal .brand-logo__mark { height: 1.35cap; width: auto; }
.brand-logo--stacked { flex-direction: column; }
.brand-logo--stacked .brand-logo__mark { width: 70%; height: auto; margin-bottom: 5%; }
.brand-logo--mark .brand-logo__mark { width: 40px; height: auto; }
.brand-logo--light { color: var(--brand-foreground, #F2F0EB); }
.brand-logo--dark { color: var(--brand-background, #0B0B0B); }
.brand-logo:is(.brand-logo--light, .brand-logo--dark) .brand-logo__mark {
  color: inherit;
}
~~~

Das Beispiel setzt ein Inline-SVG voraus. Entferne bei der Einbindung feste Breiten- und Höhenattribute aus der gerenderten SVG-Komponente, damit die Bildmarke die gestapelte Anordnung nicht verbreitert. Steuere die Gesamtgröße der Kombination über die Schriftgröße am Container. Rendere bei `mark` nur die Bildmarke.

Im Header kann ein Container Query anhand der verbleibenden Breite zwischen Bildmarke und horizontalem Logo wechseln. Stelle sicher, dass immer nur eine Variante sichtbar und für assistive Technik zugänglich ist.

## 6. Barrierefreiheit

- **Logo als Link** – gib dem Link einen zugänglichen Namen, der Marke und Ziel beschreibt. Blende die enthaltene Logo-Komponente dann mit `aria-hidden="true"` für Screenreader aus.
- **Eigenständiges Logo** – lass den sichtbaren Schriftzug vorlesen und setze am zugehörigen SVG `aria-hidden="true"`. Bei der alleinstehenden Bildmarke nutze `role="img"` und `aria-label="OUTFITNOISE"`.

- **Dekorative Wiederholung** – blende sie für Screenreader aus. Vermeide doppelte Ansagen und zusätzliche Tabstopps.
- **Tastatur** – der Link benötigt einen gut sichtbaren Fokusrahmen. Stelle sicher, dass kein übergeordneter Container ihn abschneidet.

## 7. Prüfung und Abschluss

Prüfe die tatsächlichen Einsatzorte mit den vorhandenen Browser- und Playwright-Tests. Ergänze bei Bedarf gezielte Tests.

- [ ] Header bei 320, 390 und 430 px sowie Sidebar bei 1024 und 1440 px prüfen.
- [ ] Ausgeklappte und eingeklappte Navigation sowie Login und Splashscreen prüfen, sofern vorhanden.
- [ ] Bei 200 % Zoom überlagert das Logo weder Seitentitel noch Aktionen.
- [ ] Der Link ist per Tastatur erreichbar und hat genau einen passenden zugänglichen Namen.
- [ ] Bildmarke und Exo 2 Black Italic laden ohne Fehler. Schriftzug und Welle bleiben vollständig sichtbar und unverzerrt.
- [ ] Farben und Proportionen anhand der Tabellen visuell vergleichen.
- [ ] Vorhandene Lint-, Typ- und Build-Prüfungen ausführen. Änderungen, geprüfte Ansichten und offene Punkte kurz dokumentieren.

## Verweis für DESIGN.md oder AGENTS.md

> Lies vor Änderungen am Logo, an Header, Sidebar, Authentifizierungsseiten oder App-Icons die Datei `LOGO.md`. Verwende die dort beschriebene Logo-Komponente und prüfe Platzbedarf, Kontrast und zugängliche Linknamen.
