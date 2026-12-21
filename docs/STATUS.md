# Stand der Dinge

Stand 20.12.2026, Image `garderobe:0.1.0`, nur lokal gebaut. Jede Zeile ist **erreicht**, **verfehlt** oder **noch ungeprüft**. Alle Messungen nutzen synthetische Kleidung und einen simulierten Browser. Echte Menschen, echte Telefone, ein echter KI-Anbieter und eine echte Coolify-Instanz waren nicht beteiligt.

## Ehrgeizige Ziele

| Ziel | Stand | Beleg |
| --- | --- | --- |
| 1.000 Teile: Collage und beide Alternativen in 95 von 100 Läufen unter 1,5 s | **erreicht**, simuliert | 100 von 100, p50 770 ms, p95 980 ms, 0 Fehler, 67 verschiedene erste Looks. Vor der neuen Gestaltung waren es 573 und 673 ms; Heute lädt jetzt auch die letzten Teile und Looks. [Messwerte](evidence/performance.json), Bedingungen in `tests/perf/run.mts` |
| Kaltstart, getrennt | gemessen, kein Ziel | 5 Läufe: p50 1,8 s, höchstens 3,2 s |
| Lokale Reaktion unter 100 ms in 95 von 100 Fällen | **erreicht** für den Schuhtausch, andere Tipps ungemessen | 100 von 100, p95 39 ms |
| Tausch bis „Heute getragen“ in höchstens vier Eingaben ohne Tastatur | **erreicht** | drei Tipps, `tests/e2e` |
| Beim Tausch bewegt sich sonst nichts | **erreicht** | höchstens 1 px Abweichung erlaubt, `tests/e2e` |
| 10.000 reproduzierbare Fälle ohne fremdes, gesperrtes, doppeltes Teil, keine leere Antwort bei lösbaren Fällen | **erreicht** | 2 × 10.000 Fälle gegen vollständige Aufzählung, `tests/unit/engine-vs-oracle.test.ts` |
| Empfehlung folgt dem getauschten Stilprofil | **erreicht**, synthetisch | 100 von 100 Tagen, nie derselbe Favorit. [Messwerte](evidence/selection.json) |
| WCAG 2.2 AA | automatisch **ohne Befund**, insgesamt **noch ungeprüft** | axe auf 14 Seiten und 3 Zuständen; die App ist nur noch dunkel. VoiceOver, TalkBack und volle Tastaturprüfung fehlen |
| 9 von 10 schaffen es in 20 Sekunden | **noch ungeprüft** | [Testplan B](TESTPLAN.md) |
| 19 von 20 finden den Schuhwechsel | **noch ungeprüft** | Testplan C |
| 18 von 20 erkennen ihre Teile aus einem Meter | **noch ungeprüft** | Testplan D |
| Zwei von drei Siegen gegen einen Stylisten | **noch ungeprüft** | Testplan E |

## Stilprofil, Phase 1

| Ziel | Stand | Beleg |
| --- | --- | --- |
| Fragen einmal, pausierbar, fortsetzbar, einzeln änderbar | **erreicht** | `tests/e2e` |
| Körperdaten verlassen den Server nur nach Freigabe | **erreicht** | `tests/db/style.test.ts`, `tests/unit/style-profile.test.ts` |
| Keine Vermischung zwischen Konten, auch im Datenexport | **erreicht** | `tests/db/style.test.ts`, `tests/e2e` |
| Ein echtes KI-Modell hält sich an Profil und Memory | **noch ungeprüft** | nur gegen einen Testanbieter geprüft |
| Outfit-Bewertung nutzt Profil und Memory | **erreicht** | `tests/db/wardrobe-check.test.ts` |

Grenzen: Der Export enthält keine Fotos. Passform, Ziele, Musik und Accessoires wirken nur auf die Idee der KI, nicht auf die Auswahl ohne KI. Zeiten oben stammen von vor dem Stilprofil.

## Beurteilung und Wardrobe Check, Phase 2

| Ziel | Stand | Beleg |
| --- | --- | --- |
| Nur eigene, freie Teile in Vorschlägen | **erreicht** | `tests/unit/ai/schemas.test.ts`, `tests/db/wardrobe-check.test.ts` |
| Kein Teil ohne Bestätigung, keine Zuordnung ohne frühere Bestätigung | **erreicht** | `tests/unit/recognize.test.ts`, `tests/db`, `tests/e2e` |
| Ablehnung und „Nie wieder fragen“ wirken beim nächsten Foto | **erreicht** | `tests/db/wardrobe-check.test.ts` |
| Höchstens eine zweite Anfrage je Beurteilung | **erreicht** | `tests/db/wardrobe-check.test.ts` |
| Ähnliche Teile beim Einlesen eines Outfit-Fotos im Bild vergleichen | **erreicht** | `tests/db/wardrobe-check.test.ts`, `tests/e2e` |
| Trefferquote auf echten Fotos, Schwellen 0,92 und 0,70 | **noch ungeprüft** | nur künstliche Angaben |
| Qualität der Beurteilung und des Bildvergleichs mit einem echten Modell | **noch ungeprüft** | nur gegen einen Testanbieter |

## Gespräch mit Noise AI, Phase 3

| Ziel | Stand | Beleg |
| --- | --- | --- |
| Fixierte Teile bleiben, ein Tausch ändert nur ein Teil | **erreicht** | `tests/unit/chat.test.ts`, `tests/db/chat.test.ts`, `tests/e2e` |
| Nur eigene und tragbare Teile, auch wenn sich der Closet während der Antwort ändert | **erreicht** | `tests/db/chat.test.ts` |
| Kein Memory-Eintrag und keine Marke ohne Zustimmung | **erreicht** | `tests/db/chat.test.ts`, `tests/e2e` |
| Eine wiederholte Anfrage kostet nichts, ein Fehler lässt keine halbe Unterhaltung zurück | **erreicht** | `tests/db/chat.test.ts`, `tests/e2e` |
| Qualität der Antworten mit einem echten Modell | **noch ungeprüft** | nur gegen einen Testanbieter |
| Virtuelle Tastatur auf echten Telefonen | **noch ungeprüft** | nur im Browser mit Telefonmaßen |

## Inspirationsbilder, Phase 4

| Ziel | Stand | Beleg |
| --- | --- | --- |
| Bis zu sechs Bilder in einer Anfrage, keines gespeichert | **erreicht** | `tests/e2e` |
| Nur Antworten, die das Stilprofil kennt, und nur nach Zustimmung | **erreicht** | `tests/unit/inspiration.test.ts`, `tests/db/style.test.ts`, `tests/e2e` |
| Was das Profil ablehnt, wird nicht stillschweigend überschrieben | **erreicht** | `tests/unit/inspiration.test.ts` |
| Trefferquote mit einem echten Modell und echten Bildern | **noch ungeprüft** | nur gegen einen Testanbieter |

## Auswahlverfahren im Vergleich

Gleicher synthetischer Schrank, dieselben 100 Tage. „Treffer“: Einer der drei Vorschläge gefällt einer simulierten Person, die Ton in Ton und drei Lieblingsfarben mag. Das Profil kennt beide Wünsche. Die Zahl zeigt also, dass Vorlieben ankommen, nicht dass der Stil gut ist. Trageverlauf war leer.

| Verfahren | Teile | Treffer | Tauschaktionen je Tag | Vielfalt (Positionen) | p95 |
| --- | --- | --- | --- | --- | --- |
| Nur Regeln | 20 | 14 | 4,25 | 4,35 | 8 ms |
| Personalisiert | 20 | 100 | 0 | **3,71** | 19 ms |
| Nur Regeln | 200 | 84 | 0,71 | 4,82 | 128 ms |
| Personalisiert | 200 | 100 | 0 | 5,00 | 153 ms |
| Nur Regeln | 1.000 | 99 | 0,05 | 5,00 | 362 ms |
| Personalisiert | 1.000 | 100 | 0 | 5,00 | 393 ms |

**Gewählt: personalisiert. Gegenbeispiel:** Im kleinen Schrank werden die drei Vorschläge einander ähnlicher. Bei 200 Teilen landen in 100 Tagen nur 30 statt 37 verschiedene Teile im Favoriten. Wer Abwechslung sucht, ist dort mit reinen Regeln besser bedient.

**KI-Neusortierung:** Technik geprüft (neue Idee kommt dazu, erfundene IDs fliegen raus, Schweigen verzögert nichts). Qualität und Kosten sind **noch ungeprüft**, dafür braucht es einen echten Anbieter.

## Derselbe Morgen zweimal

- [Alles funktioniert](evidence/morgen-1-alles-funktioniert.jpg)
- [KI schweigt, Wetterdienst tot, Schuhe verliehen](evidence/morgen-2-alles-faellt-aus.jpg)
- [Ungeschnittene Aufnahme](evidence/zwei-morgen.webm)

Beim zweiten Mal steht der Look nach 0,4 s. Das Wetter ist drei Stunden alt und nennt seinen Stand. Die verliehenen Schuhe werden nicht eingetragen, die App bietet Ersatz an, und erst dein Tipp trägt ihn ein. Wetter und KI sind hier Nachbauten.

## Weitere Prüfungen

| Bereich | Ergebnis | Befehl |
| --- | --- | --- |
| Unit und Datenbank | 188 bestanden | `pnpm test`, `pnpm test:db` |
| Abläufe im Browser gegen das fertige Image | 25 bestanden, darunter 9 Seiten in 10 Bildschirmgrößen | `pnpm test:e2e` |
| Betriebsprobe | 9 Schritte bestanden | `pnpm test:ops` |

## Gefunden und behoben

| Problem | Lösung |
| --- | --- |
| Auswahl mit 1.000 Teilen dauerte 1,2 s | Bewertungen werden gemerkt, gleiche Ergebnisse in 0,2 s |
| Pullover ohne Hemd galt als unvollständig | Eigene Vorlage „Hose, Pullover, Schuhe“ |
| Ein toter Shop-Link führte zur Kategorieseite, das Shop-Logo wäre Vorschaubild geworden | Nur Seiten, die sich als Produkt ausweisen |
| Teile ohne Angaben galten beim Outfit-Foto nie als „schon vorhanden“ | Sie werden als mögliche Treffer gezeigt |
| Geschlossenes Fenster verwarf das bezahlte Ergebnis eines Outfit-Fotos | Es wartet im Closet, bis du speicherst oder verwirfst |
| Bei 320 px verdeckte „Für heute eingetragen“ in zwei Zeilen das Seitenende | Text bricht um, Knopf bleibt daneben |
| Navigation und Kopfzeile liefen bei 200 % Schrift aus dem Bild | Beschriftung wächst nur bis zur Breite ihres Feldes |
| Nach „ist verliehen“ half nur Neuladen | Knopf „Ersatz ansehen“ |
| Bei 200 % Schrift lief die Seite aus dem Bild | Zeilen brechen um |
| Zu wenig Kontrast im Dunkelmodus | Hellerer Nebentext |
| Lange Meldung schob Beschriftungen unter die Leiste | Kürzerer Text |
| Querformat am Telefon: zwei Leisten verdeckten die Hälfte | Aktionsleiste scrollt dort mit |

## Smart Product Discovery, Phase 1

Grundlage: `PRODUCT_DISCOVERY.md`. Migration `0008_products`.

| Ziel | Stand |
| --- | --- |
| Schriftzug und (auch beim Einzelfoto) Marke werden gelesen und im Abgleich genutzt | erreicht mit nachgebauter KI, mit echtem Modell **noch ungeprüft** |
| Shop-Link als eigener Weg, auch für vorhandene Teile | erreicht |
| Mehrere Bilder, Farbvarianten ohne vermischte Angaben, Artikelnummer, GTIN | erreicht für Seiten mit Schema.org-Daten |
| Shop-Preis wird nicht Kaufpreis | erreicht. Vorher gespeicherte Preise lassen sich nicht unterscheiden und blieben stehen |
| Hinweis auf vorhandenes Produkt | erreicht: gleiche Seite, GTIN oder Artikelnummer im selben Shop, nie bei anderer Farbe |
| Kaufdatum | nicht gebaut, keine Funktion nutzt es |

## Smart Product Discovery, Phase 2

Migration `0009_product_search`.

| Ziel | Stand |
| --- | --- |
| Online-Suche über `/responses` von OpenAI und OpenRouter | erreicht nach Anbieterdoku gegen einen Nachbau. Mit echtem Key, echten Kosten und echter Trefferqualität **noch ungeprüft** |
| Keine erfundenen Produkte | erreicht: Der Server liest jede Seite selbst; gesperrte Seiten zählen nur, wenn das Suchwerkzeug sie nennt |
| Kein Foto in der Suche, Worte vorher sichtbar | erreicht |
| Bildvergleich in Worten statt Prozenten, keine automatische Auswahl | erreicht, Treffsicherheit **noch ungeprüft** |
| Kosten begrenzen | erreicht: höchstens 3 Suchen pro Klick, Limit pro Stunde und Tag, dieselbe Suche eine Woche gespeichert, Zähler |
| „Keiner davon“ | erreicht: abgelehnte Seiten kommen für das Teil nicht wieder |

## Smart Product Discovery, Phase 3

Migration `0010_cutouts`.

| Ziel | Stand |
| --- | --- |
| Alle neuen Teile eines Outfit-Fotos mit einer Aktion suchen | erreicht: Zahl und Höchstkosten vorher, eigener Stand je Teil, anhaltbar, läuft bei geschlossenem Blatt weiter |
| Freistellen ohne KI bei einfarbigem Hintergrund | erreicht. Weiße Teile vor Weiß gelingen nicht sicher; die Vorschau zeigt es |
| Freistellen mit KI | erreicht nach Anbieterdoku gegen einen Nachbau. Mit echtem Modell, Kosten und Bildtreue **noch ungeprüft** |
| Vorher-Nachher, Original bleibt, KI-Bild gekennzeichnet | erreicht |
| Freistellen schon beim Import | nicht gebaut, geht danach am gespeicherten Teil |
| Fehler behoben: Die Prüfung auf Transparenz las den Rotkanal | erreicht, mit Test |
| Limit greift vor dem Laden fremder Bilder | erreicht (Hinweis aus der Sicherheitsprüfung) |

## Offen

- `querformat.png` und `konzepte.jpg` zeigen noch die alte Gestaltung
- Echte Coolify-Instanz, besonders `exclude_from_hc`, und `arm64`
- iPhone, Android, installierte App
- Versand über einen echten SMTP-Server
- Erkennungsqualität echter Fotos, auch wie genau die Ausschnitte bei Outfit-Fotos sitzen: bisher nur mit nachgebauter KI geprüft
- Nicht jeder Shop gibt seine Produktseite heraus. Zwei echte Produktseiten wurden gelesen, eine Shop-Seite antwortete nicht
- `BG_REMOVAL_URL`: eigener Freistelldienst nicht gebaut, laut Vorgabe optional
- Bei 320 px Breite verdeckt das Tauschfeld einen Teil der Schuhe
- Alte Fotos werden beim Schlüsselwechsel nicht umgeschlüsselt
