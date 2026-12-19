# Testplan für alles, was echte Menschen braucht

Stand: Kein Test mit Menschen hat stattgefunden. Alle Ziele auf dieser Seite sind **noch ungeprüft**. Es gibt weder Testpersonen noch Stylisten noch Messwerte von Menschen.

Vor jedem Test: Einwilligung einholen, nur eigene oder synthetische Fotos zeigen, Rohdaten nach der Auswertung löschen.

## A. Drei Bedienkonzepte

| Punkt | Festlegung |
| --- | --- |
| Material | `prototypes/konzepte.html`, Adresse mit `?person=1`, `?person=2` … Das ergibt automatisch alle sechs Reihenfolgen. |
| Konzepte | A: großer Favorit mit zwei Alternativen. B: drei gleichwertige Looks. C: Aufbau um ein festes Teil. |
| Teilnehmer | Mindestens 12, also jede Reihenfolge zweimal. Keine Vorkenntnis. |
| Aufgabe | Der Text auf der Startseite. Keine Hilfe, keine weiteren Worte. |
| Messung | Sekunden bis zur Wahl, Fehltipps, Rücksprünge, Sicherheit von 1 bis 5. Die Seite zeigt die Werte am Ende als JSON. |
| Entscheidung | Das Konzept mit der kürzesten mittleren Zeit gewinnt, wenn seine Sicherheit höchstens 0,5 Punkte unter der besten liegt. Bei Gleichstand gewinnt das mit weniger Elementen. |

Die App setzt vorläufig Konzept A um. Das ist eine Designentscheidung, kein Testergebnis.

## B. 20 Sekunden am Morgen

- **Ziel:** Mindestens 9 von 10 neuen Personen wählen, tauschen ein Paar Schuhe und tippen „Heute getragen“ in 20 Sekunden.
- **Ablauf:** Profil und Schrank sind eingerichtet, die App ist offen. Satz an die Person: „Du willst gleich los. Nimm andere Schuhe und bestätige dein Outfit.“
- **Uhr:** vom letzten Wort des Satzes bis zur Anzeige „Für heute eingetragen“. Bildschirm aufnehmen, nicht von Hand stoppen.

## C. Einstieg zum Schuhwechsel ohne Erklärung

- **Ziel:** 19 von 20 finden ihn beim ersten Versuch, je zehn mit der linken und der rechten Hand.
- **Fehlversuch:** erster Tipp außerhalb von Schuhbild und „Teil tauschen“.

## D. Blick in den Spiegel

- **Ziel:** 18 von 20 Besitzern erkennen nach drei Sekunden aus einem Meter Entfernung Jacke und Hose unter ähnlichen eigenen Teilen.
- **Ablauf:** eigenes Smartphone, eigene Fotos, danach vier ähnliche Teile zur Auswahl legen.

## E. Verdeckter Vergleich mit einem Stylisten

1. Mindestens 20 Besitzer, je fünf bisher ungesehene Situationen aus Wetter, Anlass und Verfügbarkeit.
2. App und Stylist bekommen dieselben freien Teile, Vorlieben, Referenzlooks, Wetterdaten und Anlässe. Beide liefern genau einen Favoriten.
3. Beide Looks erscheinen in derselben Collage, in zufälliger Reihenfolge, ohne Herkunft. Wer die Bilder zeigt, kennt die Zuordnung nicht.
4. Antworten: links, rechts, gleich gut, keines. **Gleich gut** und **keines** zählen nicht als Sieg.
5. Auswertung pro Person und insgesamt. **Ziel:** Die App gewinnt in mindestens zwei von drei Fällen aller gezeigten Paare.
6. Getrennt erfassen: Was wurde wirklich getragen? Würde die Person es abends wieder wählen?

| Person | Situation | Links ist (versiegelt) | Wahl | Getragen | Abends wieder |
| --- | --- | --- | --- | --- | --- |
| | | | | | |

## F. Was erkennt das Foto wirklich?

Braucht einen echten Anbieter und echte Fotos. Beides kostet Geld und übergibt Daten, deshalb erst nach deiner Freigabe.

- 50 eigene Teile fotografieren und die Merkmale vorher von Hand festhalten.
- Pro Merkmal zählen: richtig, falsch, als unbekannt markiert, Zahl der Korrekturen.
- 10 Outfit-Fotos: gefundene, übersehene und erfundene Teile zählen, dazu Ausschnitte, die du nachstellen musst, und falsche Marken.
- Eine falsche Angabe mit „erkannt“ wiegt doppelt so schwer wie „unbekannt“.

## G. Geräte

| Gerät | Zu prüfen | Stand |
| --- | --- | --- |
| iPhone, Safari und installierte App | sichere Ränder, Tastatur, Kamera, VoiceOver | ungeprüft |
| Android, Chrome und installierte App | Kamera, Zurück-Geste, TalkBack | ungeprüft |
| Tablet, Querformat | Anordnung, Fokus | nur simuliert |

Ablauf für den Screenreader: Look anhören, Schuhe ersetzen, rückgängig machen, Tragen bestätigen. Angesagt werden darf nur die geänderte Auswahl. Nach dem Schließen liegt der Fokus wieder auf den Schuhen.
