# OUTFITNOISE · CI/CD und Merge-Regeln

## Auftrag an den Entwicklungsagenten

Implementiere diese Vorgaben im bestehenden Repository. Liefere ausführbare Workflows, Tests, lokale Befehle und die dazugehörige Dokumentation. Beginne mit einer Bestandsaufnahme und arbeite die Schritte anschließend eigenständig ab. Erhalte bestehende strengere Prüfungen. Die folgenden Job-IDs sind ein Zielbild. Passe interne Namen an das Repository an und halte Abhängigkeiten und Statusprüfungen synchron.

**Freigaberegel** — Erst müssen statische Prüfungen und alle Tests bestehen, die ohne Produktionsbuild laufen können. Anschließend wird die Anwendung einmal gebaut und genau dieser Build im Browser geprüft. Erst danach wird das auslieferbare Container-Image gebaut und getestet. Nur das geprüfte Artefakt des freigegebenen Commits darf veröffentlicht werden.

Trenne die Implementierung von einer echten Veröffentlichung. Veröffentliche während der Einrichtung keine Images oder Releases, ändere keine produktiven Deployments und aktiviere keine Repository-Regeln ohne entsprechende Berechtigung und Beauftragung.

## 1. Bestandsaufnahme und Einführung

1. Lies vorhandene Projektregeln, insbesondere AGENTS.md, DESIGN.md, LOGO.md und PRODUCT_DISCOVERY.md, sofern vorhanden. Erfasse Workspaces, Lockfile, Node-Version, Buildskripte, Datenbank, Testframeworks, Dockerfiles und sämtliche bisherigen Workflows.
2. Ermittle Default-Branch, aktive Rulesets, exakte Checknamen, Deployment-Trigger, unterstützte Plattformen und verfügbaren GitHub-Funktionsumfang, soweit einsehbar. Kennzeichne Unbekanntes. Erfinde keine Branches, Secrets, Accounts oder vorhandenen Features.
3. Führe die vorhandenen Prüfungen unverändert aus. Protokolliere Ausgangswerte für Fehler, Testanzahl, Coverage, Dauer und Bundlegröße. Trenne bereits bestehende Fehler von Regressionen. Behebe Ursachen, soweit sie zum Auftrag gehören.
4. Übernimm bestehende Tools und den Paketmanager aus dem Lockfile. Pinne Runtime und Paketmanager passend zum Projekt. Installiere mit unveränderlichem Lockfile. Kein zusätzlicher lokaler KI-Dienst, kein kostenpflichtiger Drittanbieter als CI-Pflicht.
5. Baue zuerst die komplette, uneingeschränkte PR-Pipeline. Aktiviere die Merge-Regel erst nach einem erfolgreichen und einem bewusst fehlschlagenden Test-PR, sofern solche GitHub-Tests autorisiert sind. Andernfalls dokumentiere die noch offene Live-Abnahme. Alte Pflichtchecks bis zur nachgewiesenen Ablösung erhalten.

## 2. Verbindlicher Jobgraph

Orchestriere die Pflichtjobs zentral in `.github/workflows/ci.yml`. Nutze bei Bedarf aufgerufene wiederverwendbare Workflows. Jeder Eintrag der Tabelle ist ein direkter Vorgänger von `merge_gate`. Die mittlere Spalte beschreibt zusätzlich die Abhängigkeiten zwischen den Fachjobs.

| Job-ID | Direkte Vorgänger | Abnahmekriterium |
| --- | --- | --- |
| validate | keine | Repository, Workflows, Lockfile und Testkonfiguration gültig |
| quality | validate | Format, Lint, Typen, Architektur, Design und i18n bestanden |
| security | validate | Secrets, Abhängigkeiten und verpflichtende statische Sicherheitsanalyse geprüft |
| unit | quality, security | Unit- und Komponententests bestanden |
| database | quality, security | Migration, Rechte und Benutzerisolation bestanden |
| integration | quality, security | API, Auth, Storage und KI-Verträge bestanden |
| coverage | unit, database, integration | Vorgesehene Reports vollständig, Schwellen erreicht |
| build | unit, database, integration, coverage | Produktionsbuild erfolgreich, Artefakt und Manifest vorhanden |
| e2e | build | Kritische Nutzerwege gegen Produktionsbuild bestanden |
| visual | build | Screenshots und Layoutprüfungen bestanden |
| a11y | build | Automatisierte Barrierefreiheitsprüfungen bestanden |
| performance | build | Verbindliche Budgets eingehalten, Messberichte vorhanden |
| image | e2e, visual, a11y, performance | Auslieferbares Image lokal gebaut, ohne Push |
| smoke | image | Genau dieses Image startet und besteht Smoke-Tests |
| scan | image | Genau dieses Image gescannt, SBOM vorhanden |
| merge_gate | alle 15 Fachjobs | Jeder erwartete Pflichtjob meldet success |

- Verwende reguläre Erfolgsbedingungen für alle Fachjobs. Reserviere `always()` für Auswertung und sichere Diagnose. Ein separater Fehlerbericht darf keinen Build oder Publish starten.
- Tests dürfen isolierte Datenbank- und Mock-Container vor dem Produktionsbuild starten. Typgenerierung und Testtranspilierung gehören zur Testvorbereitung.
- Je Stage unabhängige Jobs parallelisieren. Begrenze die Parallelität anhand gemessener Laufzeit und Ressourcen. Startwerte für Timeouts sind 10 Minuten für statische Prüfungen, 20 für Test- und Buildjobs, 30 für Browser- und Imagejobs. Passe sie anhand dokumentierter Messungen an.
- Keine stillen Ausnahmen. Kein `continue-on-error`, `|| true`, `--passWithNoTests`, automatisch aktualisierter Snapshot oder abgesenktes Limit für einen grünen Status. Stelle bei Shell-Pipelines die Weitergabe von Fehlercodes sicher.
- Verpflichtende Jobs mit Tests müssen mindestens einen erwarteten Test und einen gültigen Ergebnisbericht nachweisen. Leere Dateien, fehlende Suites und unvollständige Shards sind Fehler. Prüfe je Matrix die erwarteten Kombinationen gegen die tatsächlichen Reports. Verwende eindeutige Artefaktnamen pro Job und Shard.

## 3. Ereignisse und Merge Gate

- Starte die vollständige CI für PRs gegen geschützte Zielbranches, einschließlich neuer Commits, Wiedereröffnung, Wechsel aus dem Entwurf und geändertem Zielbranch. Prüfe auch Pushes auf geschützte Branches, manuelle Läufe und bei aktiver Merge Queue `merge_group: checks_requested`.
- Verwende bei PRs den vorgesehenen Test-Merge-Commit und bei Merge-Gruppen deren gemeinsamen Commit. Halte die tatsächlich ausgecheckte SHA im Manifest fest. Keine Freigabe über einen früheren grünen Branchstand.
- Keine globalen Pfadfilter oder bedingten Pflichtjobs. Auch reine Dokumentationsänderungen durchlaufen anfangs den vollständigen Graphen. Ein späterer Schnellpfad braucht eigene getestete Entscheidungsregeln und eine explizite Gate-Policy.
- Gruppiere ersetzbare PR-Läufe je Workflow und PR-Nummer. Breche nur veraltete PR-Läufe ab. Trenne Merge-Gruppen, geschützte Pushes, Releases und Deployments. Verhindere, dass ein alter Lauf einen neueren Release überschreibt.
- Setze im Ruleset den von GitHub tatsächlich gemeldeten eindeutigen Checknamen und nach Möglichkeit die erwartete GitHub App. Vermeide gleichnamige Jobs in anderen Workflows.

### Referenz für den letzten Job unter jobs

Der Job braucht keinen Checkout, keine Netzwerkabfrage und keine Secrets. `needs` enthält nur direkte Abhängigkeiten. Die separate Soll-Liste erkennt auch versehentlich entfernte Einträge. Der folgende Schritt wertet nur die Ergebnisse aus, erhält aber auch die Outputs der Fachjobs.

```yaml
merge_gate:
  name: OUTFITNOISE Merge Gate
  if: ${{ always() }}
  runs-on: ubuntu-latest
  timeout-minutes: 2
  permissions: {}
  needs: [validate, quality, security, unit, database, integration, coverage, build, e2e, visual, a11y, performance, image, smoke, scan]
  steps:
    - name: Vollständigkeit und Erfolg prüfen
      env:
        JOBS: ${{ toJSON(needs) }}
      run: |
        node <<'NODE'
        const fs = require('node:fs')
        const expected = 'validate quality security unit database integration coverage build e2e visual a11y performance image smoke scan'.split(' ')
        const jobs = JSON.parse(process.env.JOBS)
        const extra = Object.keys(jobs).filter(id => !expected.includes(id))
        const rows = expected.map(id => [id, jobs[id]?.result ?? 'missing'])
        const failed = rows.filter(([,status]) => status !== 'success')
        const summary = ['## OUTFITNOISE Merge Gate', '', '| Job | Ergebnis |', '|---|---|',
          ...rows.map(([id,status]) => `| ${id} | ${status} |`)]
        if (extra.length) summary.push('', 'Ungeplante Jobs ' + extra.join(', '))
        fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary.join('\n') + '\n')
        if (failed.length || extra.length) process.exitCode = 1
        NODE
```

Wenn vorgelagerte Jobs Outputs benötigen, beschränke sie auf kurze, nicht vertrauliche Metadaten wie Digests. Gib das vollständige `needs`-Objekt nie aus. Prüfe per Workflow-Test, dass die Soll-Liste, die direkten Abhängigkeiten und alle verpflichtenden Job-IDs übereinstimmen. Ein vollständig abgebrochener Workflow kann auch den Auswertungsjob verlieren. Der Branchschutz muss einen fehlenden aktuellen Erfolg dann weiterhin blockieren.

## 4. Qualität und Sicherheit

### Quellcode und Repository

- Prüfe YAML, GitHub Actions mit actionlint, Shellskripte mit ShellCheck, Dockerfiles und Compose-Konfiguration mit Testwerten. Erkenne Konfliktmarker, versehentliche Buildartefakte und ungültige Manifeste.
- Nutze bestehende Formatter im Check-Modus, ESLint mit null neuen Warnungen, eigenständigen Typecheck einschließlich nötiger Next.js-Typgenerierung, Prüfungen auf verwaiste Imports, Abhängigkeiten und verbotene Client-Server-Übergänge.
- Prüfe Design Tokens und zentrale UI-Komponenten über geeignete Lintregeln. Bewerte sichtbare Proportionen im Browser. Verwende für BrandLogo die Bildmarke aus `./OUTFITNOISE.svg` und den Schriftzug aus Exo 2 Black Italic. Keine weiteren Logodateien voraussetzen.
- Prüfe alle Sprachdateien auf Schlüsselparität, leere Werte, Platzhalter und gültige Pluralformen der jeweiligen Sprache. Berücksichtige dynamische Schlüssel und zugängliche Namen. Marken- und Produktnamen bleiben unverändert.

### Vertrauensgrenzen

- Standardmäßig `contents: read`, ohne Schreibrechte oder Produktionsgeheimnisse. Setze bei Checkout ohne späteren Git-Schreibbedarf `persist-credentials: false`. Pinne Actions und wiederverwendbare externe Workflows auf geprüfte vollständige Commit-SHAs mit Versionskommentar.
- PRs, Forks und Dependabot erhalten denselben funktionsfähigen, geheimnisfreien Testpfad. Nutze isolierte kurzlebige Runner. Führe ungeprüften PR-Code nie mit Release-Rechten aus. Trenne Caches und Artefakte nach Vertrauensbereich. Kein Zugriff von PR-Jobs auf Coolify, Produktionsnetz oder private Runner mit gemeinsamem Docker-Socket.
- Ein PR kann seine eigene CI verändern. Schütze Workflowdateien, Tests, Gate-Skripte, Baselines, Lockfiles und Ausnahmelisten durch Review. Nutze bei entsprechender Verfügbarkeit organisationsweit erzwungene Workflows oder Rulesets. Prüfe die tatsächliche Wirkung. CODEOWNERS allein ist kein Freigabemechanismus.
- Scanne den relevanten Commitbereich auf Secrets und den Stand der Abhängigkeiten auf bekannte Schwachstellen. Prüfe direkte und transitive Pakete, Runtime-Image und Lizenzänderungen. Blockiere Critical und High sowie echte Geheimnisse. Melde Moderate und Low sichtbar. Wenn ein Pflicht-Scanner ausfällt, gilt die Prüfung als unvollständig.
- Verwende eine lokal auswertbare statische Sicherheitsanalyse als Pflichtjob oder integriere CodeQL mit tatsächlich blockierender Auswertung. Bei separatem GitHub-Code-Scanning die Merge Protection zusätzlich aktivieren oder als Einrichtungsschritt dokumentieren. Ein SARIF-Upload allein belegt keine Befundfreiheit.
- Ausnahmen brauchen eine eng begrenzte Regel- oder Advisory-ID, betroffene Komponente, Begründung, zuständige Person, Ticket und Ablaufdatum. Abgelaufene oder pauschale Ausnahmen blockieren. Keine Secrets oder Rohdaten aus privaten Anfragen in Logs oder Artefakten.

## 5. OUTFITNOISE-Testvertrag

Nutze vorhandene Unit- und Komponentenframeworks, echte temporäre Datenbanken, kontrollierte Storage-Testinstanzen und lokale HTTP-Fixtures. Blockiere unerwartete Provider-Aufrufe während der Tests. Lege für Zeit, Zeitzone, Zufallswerte und Seed-Daten reproduzierbare Werte fest. Isoliere jeden parallelen Worker. Führe vor Reset oder Migration eine technische Prüfung des isolierten Testziels durch.

| Bereich | Positiver Fall | Negativer oder konkurrierender Fall |
| --- | --- | --- |
| Einladungen | Admin lädt ein, Konto entsteht genau einmal | Abgelaufen, gesperrt, öffentliche Anmeldung, zwei gleichzeitige Einlösungen |
| KI vor Onboarding | Verbindung mit Text- und Bildanalyse geprüft, Wizard startet | Fehlender Schlüssel, ungeeignetes Modell, direkter Routenaufruf oder API-Aufruf ohne Freigabe |
| Stilprofil | Pausieren, Fortsetzen, Abschließen, später Bearbeiten | Nach Abschluss kein erzwungener Neustart, keine doppelten Datensätze |
| Benutzerisolation | A liest und ändert eigene Kleidung | B erhält weder Bilder noch API-Schlüssel, Erinnerungen, Artikel oder Exportdaten von A |
| Kleiderschrank | Upload, Bildorientierung, Kategorien, Suche, Favoriten | Defekte Bilder, Duplikate, Übergröße, parallele Änderungen, verwaiste Dateien |
| Outfitbewertung | Bewertung nutzt Profil, Bestand, Gürtel und Ketten | Fremde, erfundene, gelöschte oder gesperrte Artikel werden verworfen |
| KI-Gedächtnis | Bestätigtes Feedback beeinflusst Folgeantworten | Temporäre Wünsche bleiben temporär, gelöschte Erinnerungen verschwinden auch aus Caches |
| Produktsuche | Bestand zuerst, dann freigegebene Suche und bestätigter Import | Bei vorhandenem Treffer oder deaktivierter Suche exakt null Suchaufrufe |
| Produktvergleich | Richtiger Print und Farbvariante, Korrektur speicherbar | Gleiches Bandlogo bei anderem Motiv ist kein sicherer Treffer |
| Produktimport | Strukturierte Produktseite, Variante, Vorschau, Bestätigung | Fehlende Rechte, falsche URL, unzulässige Zieladresse, Timeout, beschädigte Datei |
| Bildbearbeitung | Original erhalten, nur gewählte Bearbeitung ausführen | Bereits brauchbares Bild löst keine unnötigen Kosten aus |
| Provider | Text, Vision, Tools und strukturierte Antworten über Fixtures | Ungültiges JSON, Stream-Abbruch, 401, 429, 5xx, fehlende Fähigkeit, abgelaufenes Guthaben |
| Löschen und Export | Eigene Datensätze einschließlich verknüpfter Medien berücksichtigt | Keine fremden Daten, Wiederholung bleibt sicher, Fehler hinterlassen konsistenten Zustand |

Ergänze Tests für tatsächlich vorhandene Funktionen. Markiere geplante, noch nicht implementierte Produktfunktionen ausdrücklich als offene Akzeptanzfälle. Keine grünen Platzhaltertests, keine Produktneuentwicklung im CI-Auftrag.

### Datenbank und Migrationen

Teste eine vollständige Neuinstallation und das Upgrade vom letzten unterstützten, eindeutig festgelegten Schema mit repräsentativen Altdaten. Nutze bei der ersten Veröffentlichung einen dokumentierten Ausgangsstand. Prüfe Constraints, Fremdschlüssel, Transaktionen, Trigger, generierte Typen und die Weiterverwendbarkeit vorhandener Daten.

Bei Supabase prüfe RLS und private Storage-Buckets mit echten Testrollen für anonym, A, B, Admin und deaktiviertes Konto. Privilegierte Verbindungen sind nur für Setup und Bereinigung vorgesehen. Erkenne rückwirkend veränderte veröffentlichte Migrationen. Destruktive Änderungen benötigen eine dokumentierte Datenübernahme, Wiederherstellung und Prüfung der Versionskompatibilität.

### Coverage

| Messung | Ziel |
| --- | --- |
| Statements, Lines und Functions | je 85 % |
| Branches | 80 % |
| Geänderte ausführbare Zeilen | 90 % |
| Auth, Autorisierung, Schlüsselverwaltung, Benutzerisolation und kritische Validierung | je 95 % Lines |
| Validierung von KI-Antworten | 90 % Lines |

Führe Rohdaten mit konsistenten Quellpfaden zusammen. Addiere keine Prozentwerte. Prüfe den Diff gegen den passenden Merge-Base-Commit mit ausreichender Git-Historie. Bei fehlender Vergleichsbasis muss der Job eine verwertbare Fehlermeldung liefern. Bei null geänderten ausführbaren Zeilen dokumentiere den Grund und prüfe trotzdem die Gesamtwerte.

Liegt der Bestand unter den Zielen, friere die gemessenen Ausgangswerte je Metrik als Untergrenze ein. Erzwinge die Diff-Grenze sofort und dokumentiere den Ausbau. Keine Verschlechterung durch geänderte Ausschlüsse oder Rundung. Prüfe Ausnahmen für generierte Dateien im Review.

## 6. Build und Browserabnahme

Baue aus einem sauberen Checkout im Produktionsmodus. Verwende lokale Testwerte und die echte Framework-Konfiguration. Prüfe, dass weder Testschlüssel noch private Variablen im auslieferbaren Client landen. Packe die vollständige Laufzeitumgebung inklusive statischer Assets, benötigter versteckter Framework-Verzeichnisse und Dateirechte in ein definiertes Archiv. Schließe lokale .env-Dateien, Caches und Testdaten aus. Hinterlege SHA, Lockfile-Hash, Runtime, Zielplattform und Archivprüfsumme im Manifest.

Jeder Browserjob lädt das zugehörige Artefakt aus demselben Lauf, prüft Manifest und Prüfsumme, startet die Anwendung im Produktionsmodus und wartet mit begrenzter Frist auf Readiness. Kein eigenständiger Neubuild pro Browser. Stelle bei Bedarf den Provider-Mock über eine strikt isolierte Testumgebung bereit. Liefere keinen öffentlichen Schalter für eine Umgehung von Authentifizierung oder Berechtigungen aus.

| Lauf | Browser und Größen | Umfang |
| --- | --- | --- |
| PR und Merge-Gruppe | Chromium 390×844 und 1440×900 | Vollständige kritische Wege |
| PR und Merge-Gruppe | Firefox 1440×900 und WebKit 390×844 | Login, KI-Konfiguration, Upload, Bewertung und Import |
| PR und Merge-Gruppe | Chromium 320×568, 768×1024, 1024×768 | Layoutgrenzen, Menüs und Dialoge |
| Nachts und vor Release | Chromium, Firefox, WebKit | Erweiterte Suite mit 375×812, 412×915, 430×932, 1280×800, 1920×1080 und Querformat |

- **Playwright** — Verwende Rollen, Labels und Web-first Assertions. Keine festen Wartezeiten, kein exklusives `only`, keine unbegründeten Skips. Erlaube höchstens einen diagnostischen Retry im PR. Behandle erst beim Retry bestandene Tests als Fehler mit `failOnFlakyTests` oder einer geprüften Reportauswertung. Infrastrukturprobleme getrennt benennen.
- **Mobile** — Prüfe Bottom Navigation, Quick Actions, Sheet-Scrollen, Fokus nach dem Schließen, Browser-Zurück, Tastaturbedienung und überdeckte Eingaben. Prüfe horizontale Überläufe und sichtbare Aktionsflächen mit langen Übersetzungen. Kennzeichne echte Geräteprüfungen für Bildschirmtastatur und Safe Areas separat.
- **Visuelle Regression** — Login, KI-Einrichtung, Onboarding, Dashboard, Closet, Outfitbewertung, Produktauswahl, Noise AI und Fehlerzustände jeweils mobil und am Desktop. Fixiere Browser, OS, Fonts, Fixtures, Uhrzeit und Animationen. Liefere Soll, Ist und Differenz. Baselines nur bewusst lokal aktualisieren und im Review begründen.
- **Barrierefreiheit** — Prüfe mit axe und Tastaturtests, inklusive geöffneter Dialoge, Fehler- und Ladezustände. Blockiere Critical, Serious und neue bestätigte Verstöße. Dokumentiere manuelle WCAG-2.2-AA-Prüfungen separat.
- **Performance** — Messe pro Referenzroute drei Läufe unter festen Bedingungen. Zielmediane für Lighthouse sind 90 Performance, 95 Accessibility, 95 Best Practices und 90 SEO nur auf öffentlichen Seiten. Ziele für LCP unter 2,5 s, CLS unter 0,1 und TBT unter 200 ms. Verwende versionierte Budgets je Route für ausgeliefertes JS, CSS und Ladezeiten. Blockiere reproduzierbare Überschreitungen der festgelegten Grenzwerte. Fehlende Messungen sind Fehler. Keine Verwechslung von Laborwerten mit realen Nutzerdaten.

## 7. Docker Compose und Coolify

### 7.1 Zwei eigenständige Installationswege

Verwende ein gemeinsames Produktions-Dockerfile und pro Plattform dasselbe geprüfte App-Image für beide Installationswege. Die zwei produktiven Compose-Dateien müssen jeweils alleine funktionieren. Eine eventuelle Entwicklungsdatei bleibt getrennt.

| Merkmal | `docker-compose.yml` | `docker-compose.coolify.yml` |
| --- | --- | --- |
| Installation | Docker Compose mit lokaler .env | Coolify → Services → Docker Compose Empty |
| Bildreferenz | GARDEROBE_IMAGE als Pflichtwert | dieselbe Referenz als Pflichtwert |
| Zugangsdaten | explizite Pflichtvariablen, sichere Ersteinrichtung | Coolify Magic Variables |
| Öffentliche URL | BETTER_AUTH_URL aus der Umgebung | SERVICE_URL_GARDEROBE_3000 |
| App-Port | konfigurierbar, standardmäßig 127.0.0.1:3000 | intern 3000, via Coolify-Proxy |
| Migration | einmaliger Job mit Exit-Code-Prüfung | zusätzlich exclude_from_hc ausschließlich für migrate |
| PostgreSQL | nur intern | nur intern |

Übernimm vorhandene technische Namen aus der Garderobe-Vorlage. Insbesondere dürfen Änderungen am Branding keine bestehenden Volumes, Datenbankrollen, Schlüssel oder Dienstnamen umbenennen. Falls die aktuelle Vorlage bereits unter dem Standarddateinamen liegt, sichere zuerst deren Inhalt für die Coolify-Variante. Dokumentiere für Bestandsinstallationen den Wechsel des Dateinamens und den Erhalt der bisherigen Projekt- und Volume-Zuordnung.

### 7.2 Variablenvertrag

Prüfe die tatsächlichen Namen und Formate gegen die Konfigurationsvalidierung der App und das Migrationsskript. Erhalte bei der gelieferten Vorlage diese Zuordnung.

| Ziel | Standardvariable | Coolify-Quelle |
| --- | --- | --- |
| Externe Auth-URL | BETTER_AUTH_URL | SERVICE_URL_GARDEROBE_3000 |
| Auth-Secret | BETTER_AUTH_SECRET | SERVICE_PASSWORD_64_AUTHSECRET |
| Ersteinrichtung | SETUP_TOKEN | SERVICE_PASSWORD_64_SETUP |
| KI-Schlüsselverschlüsselung | ENCRYPTION_KEY | SERVICE_REALBASE64_32_AIKEY |
| Medienverschlüsselung | MEDIA_ENCRYPTION_KEY | SERVICE_REALBASE64_32_MEDIAKEY |
| App-Rolle in App und Migration | DB_PASSWORD | SERVICE_PASSWORD_64_APPDB |
| Auth-Rolle in App und Migration | AUTH_DB_PASSWORD | SERVICE_PASSWORD_64_AUTHDB |
| Adminname in PostgreSQL und Migration | POSTGRES_USER | SERVICE_USER_POSTGRES |
| Adminpasswort in PostgreSQL und Migration | POSTGRES_PASSWORD | SERVICE_PASSWORD_64_PGADMIN |

- Nutze für Standard-Compose verpflichtende Interpolation mit `:?` bei fehlenden oder leeren Pflichtwerten. Halte .env.example frei von echten und universell gültigen Secrets. Keine automatische Vergabe eines Standardpassworts.
- Biete `scripts/setup.sh` und `scripts/setup.ps1` für die Standardinstallation an. Generiere unabhängige kryptografische Zufallswerte. Beide Verschlüsselungsschlüssel müssen jeweils nach Base64-Dekodierung 32 Bytes lang sein. Bei vorhandener .env niemals ungefragt überschreiben, rotieren oder fehlende Schlüssel einer bestehenden Installation still neu erzeugen. Bei unvollständiger Altkonfiguration auf Wiederherstellung hinweisen. Verhindere Teilwrites und schütze Dateirechte. Keine Secret-Ausgabe in CI-Protokollen.
- Erhalte beide Schlüsselversionen und optionale Vorgängerschlüssel, SMTP, Medienquota, Zeitzone, KI-Defaults und Einschränkungen privater KI-Hosts. Optionale Felder bleiben optional. DB-Adminwerte dürfen ausschließlich in PostgreSQL und Migration landen.
- Dokumentiere die getrennte Sicherung von Schlüsseln, Medien und Datenbank. Erkläre, wie Nutzer die öffentliche URL und die Hostbindung bei LAN- oder Proxybetrieb konfigurieren. Ein bestehender Coolify-Stack darf beim Update keine neuen Schlüssel erhalten.

### 7.3 Pflichtprüfungen im vorhandenen Jobgraphen

Integriere die folgenden Schritte in die bestehenden Pflichtjobs. Der finale Gate-Job behält seine 15 direkten Vorgänger. Neue separate Pflichtjobs erfordern eine entsprechende Anpassung des Graphen, der Soll-Liste und der Tests.

**validate · vor dem Build**

1. Parse beide Dateien mit Erkennung doppelter YAML-Schlüssel. Prüfe Standard-Compose mit `docker compose --env-file <temporäre-Testdatei> -f docker-compose.yml config --quiet`. Erzeuge die Testwerte flüchtig. Verwende ein isoliertes Arbeitsverzeichnis ohne echte .env und ohne geerbte Projektvariablen.
2. Prüfe negative Fälle je Pflichtvariable mit fehlendem und leerem Wert. Die Validierung muss fehlschlagen. Stelle sicher, dass weder Coolify-Variablen noch Coolify-Erweiterungen in Standard-Compose erforderlich sind.
3. Prüfe die originale Coolify-Datei separat auf die erwarteten Magic Variables, URL-Deklaration und die eng begrenzte Healthcheck-Ausnahme. Erzeuge für den Docker-Test ausschließlich eine temporäre Kopie. Entferne nur die zuvor validierte Coolify-Erweiterung am Migrationsjob und simuliere die Auflösung mit synthetischen Werten. Unbekannte Abweichungen sind Fehler. Prüfe die normalisierte Kopie mit Docker Compose.
4. Vergleiche beide aufgelösten Strukturen nach einer expliziten Liste erlaubter Unterschiede. Beschränke diese auf URL-Deklaration, Variablenquellen, Host-Port, interne Portdeklaration und die Coolify-Ausnahme. Vergleiche alle anderen Inhalte einschließlich Images, Entrypoints, Rollen, Netzwerken, Mounts, Healthchecks, Neustartregeln, Abhängigkeiten, Security-Optionen und optionalen Defaults. Prüfe die Herkunft geteilter Werte mit unterschiedlichen Testwerten je Secret. Meldungen enthalten nur Feldpfade.
5. Erzwinge für die Vorlage `garderobe`, `migrate` und `postgresql`. App und Migration nutzen dasselbe Image. PostgreSQL entspricht in beiden Varianten derselben Version, aktuell postgres:16-alpine. Kein veröffentlichter Datenbankport. Die Migration wartet auf die gesunde Datenbank, die App zusätzlich auf die erfolgreich abgeschlossene Migration. Erhalte `garderobe-media` und `postgresql-data`, `no-new-privileges` und `cap_drop: ALL` für App und Migration.

**integration · vor dem Build**

Teste beide Setup-Skripte mit isolierten Verzeichnissen und passender Shell. Prüfe Erstlauf, unabhängige Werte, korrektes Format, unveränderte Datei beim zweiten Lauf, Abbruch bei unvollständigem Bestand und Verhalten bei Schreibfehlern. Prüfe, dass ein fehlerhafter Variablenverweis, ein zusätzlicher veröffentlichter DB-Port oder eine gelockerte Abhängigkeit den Strukturvergleich tatsächlich scheitern lässt.

**smoke · nach dem Image-Build**

Starte Standard-Compose und die normalisierte Coolify-Testkopie getrennt mit eindeutigen CI-Projektnamen und demselben lokal geladenen geprüften App-Image. Für den internen Coolify-Port den Healthcheck im Testnetz ausführen. Kein Registry-Push nötig. Prüfe Migrationserfolg, Readiness, Ersteinrichtung, Login und Medienzugriff. Erzeuge Container unter Beibehaltung der Testvolumes neu und kontrolliere, ob Daten und verschlüsselte Testwerte lesbar bleiben. Prüfe separat, dass ein fehlschlagender Migrationsjob den Start einer frischen App verhindert. Bereinige nur Ressourcen des jeweiligen Testprojekts.

Ein normalisierter Compose-Lauf simuliert die Plattform. Weise im Report den realen Coolify-Import, Magic-Variable-Erzeugung, Proxy-Routing und Neustart separat aus. Ein echter Plattformtest erfolgt nur in einer autorisierten Testinstanz. Halte die Standardinstallation ohne Coolify vollständig nutzbar.

### 7.4 Container, Releases und optionales Deployment

1. **Image bauen** — Erzeuge nach Browserfreigabe ein minimales Multi-Stage-Image mit geeignetem Non-Root-Nutzer, passender .dockerignore, Healthcheck und Runtime-Konfiguration. Nutze das geprüfte Artefakt bei passender Zielplattform. Muss Docker neu kompilieren, teste den tatsächlichen Container erneut mit allen kritischen Nutzerwegen.
2. **Identität nachweisen** — Exportiere ein OCI-Artefakt je Zielarchitektur mit Prüfsumme und Manifest-Digest. Reiche dasselbe Artefakt an Smoke und Scan weiter. Vergleiche Archivhash mit Archivhash und Registry-Digest mit dem passenden OCI-Manifest-Digest. Verwechsle diese Werte nicht mit der lokalen Image-ID.
3. **Prüfen** — Teste Start, Healthcheck, statische Assets, Login, Datenbank, private Medien, kontrolliertes Herunterfahren und dokumentierte Compose-Installation. Scanne Betriebssystem und Pakete mit gepflegter Schwachstellendatenbank. Erzeuge SBOM als SPDX oder CycloneDX. Teste AMD64 und jede angebotene weitere Plattform, insbesondere ARM64, vor der Veröffentlichung.
4. **Freigeben** — Release nur über geschützten SemVer-Tag oder explizit freigegebenen Lauf auf geschütztem Stand. Löse den Tag auf eine unveränderliche Commit-SHA auf und prüfe die Zugehörigkeit zur freigegebenen Historie. Führe für diese SHA den vollständigen Graphen samt erweiterter Matrix im vertrauenswürdigen Release-Lauf aus. Ein grüner PR-Commit allein genügt nicht. Kein Publish aus Forks, PRs oder ungeprüften Artefakten fremder Runs.
5. **Veröffentlichen** — Trenne Build ohne Schreibrechte vom Publish-Job mit minimalen Registry-Rechten. Verifiziere die geprüften Digests vor und nach dem Transfer ohne Änderung der Manifeste. Erzeuge bei mehreren Plattformen den Index ausschließlich aus geprüften Manifesten. Erzeuge Provenance und prüfe Zuordnung zu Repository, Workflow und Commit, soweit unterstützt. Erteile OIDC- und Attestierungsrechte ausschließlich den dafür vorgesehenen Jobs.
6. **Versionieren** — Verwende unveränderliche SemVer- und Commit-Tags. Beta und RC bekommen eigene Tags. Aktualisiere bewegliche Aliase wie latest erst nach erfolgreicher Freigabe und nur vorwärts für stabile Versionen. Bei Teilfehlern keine Alias-Aktualisierung. Wiederholungen prüfen vorhandene Digests und überschreiben keine fremden Versionen.
7. **Ausrollen** — Coolify ist optional und standardmäßig deaktiviert. Deploye nach erfolgreicher Veröffentlichung explizit per Digest. Prüfe, ob Git-Webhooks die Freigabe umgehen würden. Dokumentiere die Umstellung und halte Compose für unabhängiges Self-Hosting funktionsfähig. Produktionsreleases und Deployments je Ziel serialisieren. Halte den letzten funktionierenden Digest und den zugehörigen Schemastand fest.
8. **Wiederherstellen** — Kontrolliere Readiness, ausgelieferte Version und zentrale Nutzerwege. Bei einem Fehler nur bei bestätigter Schemakompatibilität auf das vorige Image zurückgehen. Andernfalls stoppen und den dokumentierten Wiederherstellungsplan anwenden. Keine automatischen destruktiven Datenbank-Rollbacks.

## 8. Repository-Regeln und Entwicklerablauf

- Geschützte Branches nur über PR, keine Force-Pushes oder Löschung. Verlange aktuelle Checks über Merge Queue oder aktuellen Zielbranch. Offene Review-Threads klären. Neue Commits entwerten veraltete Freigaben, soweit Reviews verpflichtend sind.
- Ein Maintainer muss eigene Änderungen über grüne PRs mergen können. Verlange keine unmögliche Selbstfreigabe. Für externe Beiträge Maintainer-Review einplanen. Bei mehreren aktiven Maintainern mindestens eine unabhängige Freigabe vorsehen. Dokumentiere, welche Differenzierung technisch erzwungen werden kann und welche organisatorisch bleibt.
- Prüfe bei Squash-Merges den PR-Titel auf Conventional Commits. Stelle bei Metadatenänderungen die erneute Auswertung sicher. PR-Template mit Motivation, Tests, Screenshots, Migrationen, neuen Variablen und Auswirkungen auf Self-Hosting. CODEOWNERS nur mit realen, berechtigten Accounts.
- Richte Dependabot oder die vorhandene Alternative für Anwendung, Docker und Actions ein. Gruppiere kompatible Updates, trenne Major-Wechsel und lasse sämtliche Pflichtprüfungen laufen. Kein automatischer Merge ohne vorgesehene Freigabe.
- Stelle `ci:quick` für Format, Lint, Typen, i18n und betroffene Unit-Tests bereit. `ci:full` führt lokal dieselben ausführbaren Schritte in derselben Reihenfolge aus. Nutze dieselben Skripte in Actions. Dokumentiere Mindestvoraussetzungen und Abweichungen für GitHub-spezifische Prüfungen.
- Berichte pro Job SHA, Dauer, Ergebnis, Testanzahl, Skips, Flakes und Fehlerstelle. Stelle bereinigte JUnit-, Coverage-, Playwright-, Performance- und Scanberichte auch bei Fehlern bereit. Erfolgreiche Testreports 7 Tage, Fehlerdiagnosen 14 Tage, temporäre Artefakte 3 Tage, soweit die Repository-Richtlinien dies erlauben. Keine echten Konten, Nutzerbilder, Sitzungstokens oder unbereinigten Netzwerktraces.
- Plane regelmäßige Vollprüfungen und Security-Scans des Default-Branches. Melde wiederkehrende Fehler zusammengefasst. Ein optionaler manueller Live-KI-Test benötigt eigene Testdaten, explizite Aktivierung und Kostenlimit. Er ist vom regulären Gate getrennt.

## 9. Abnahme der Pipeline selbst

Automatisiere einen Vertragstest für den Workflowgraphen. Prüfe Trigger, direkte und transitive Abhängigkeiten, das Verbot vorzeitiger Veröffentlichungen, vollständige Matrixberichte, eindeutige Checknamen und Minimalrechte. Verifiziere die Gate-Entscheidung an synthetischen Ergebnissen. Erzeuge Fehler nur in isolierten Test-Fixtures oder autorisierten Test-PRs.

| Eingebrachter Fehler | Erwartetes Ergebnis |
| --- | --- |
| Lint, Typen, Übersetzung oder Secret-Scan fehlerhaft | Keine Freigabe für Anwendungstests oder Build |
| Unit-Test schlägt fehl, Testanzahl null oder Coverage-Bericht fehlt | Kein Production Build |
| Migration nur bei Upgrade defekt | Kein Production Build trotz grüner Neuinstallation |
| Falsche Build-SHA oder korrupter Artefaktdownload | Browserprüfung bricht ab, kein Image |
| Browser-Shard fehlt, Screenshot weicht ab oder Retry rettet Test | Kein Image |
| Container startet nicht oder Scan ist unvollständig | Kein Publish |
| Pflichtjob fehlt, ist übersprungen, abgebrochen oder unbekannt | Gate kann nicht erfolgreich werden |
| PR-Lauf abgebrochen, Gate entfernt oder Name geändert | Geschützte Zusammenführung bleibt gesperrt |
| Fork-PR oder Dependabot | Vollständige CI ohne Release-Zugriff |
| PR grün, Merge-Gruppe rot | Kein Merge |
| Tag zeigt auf anderen Commit oder Digest weicht ab | Keine Freigabe des Releases |
| Alter Release läuft nach neuem fertig | Kein Zurücksetzen von latest oder Produktivstand |
| Deployment ungesund, Schema inkompatibel | Stopp und nachvollziehbare Wiederherstellungsanweisung |

### Übergabe

Liefere die Workflows, wiederverwendbaren Skripte, Tests, PR-Vorlage, Dependency-Konfiguration und eine zum Projekt passende Ruleset-Vorlage. Dokumentiere Installation, lokale Reproduktion, Fehlerdiagnose, erforderliche Secrets je Umgebung und den Release- und Rollback-Ablauf. Ergänze bestehende Projektdokumentation gezielt und erhalte die vorhandenen Regeln.

Gib je Prüfbereich den tatsächlichen Stand an. Unterscheide implementiert, lokal bestanden, in GitHub bestanden und offen. Nenne fehlende Berechtigungen, ausstehende Rulesets und Risiken ausdrücklich. Ein lokaler Gate-Test bestätigt weder Branchschutz noch ein reales Deployment.

## Referenzen für die Implementierung

- [GitHub · Required Status Checks und Merge Queue](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/collaborating-on-repositories-with-code-quality-features/troubleshooting-required-status-checks)
- [GitHub · needs-Kontext](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#needs-context)
- [GitHub · Sichere Verwendung von Actions](https://docs.github.com/en/actions/reference/security/secure-use)
- [GitHub · Code Scanning Merge Protection](https://docs.github.com/en/code-security/concepts/code-scanning/merge-protection)
- [GitHub · Artifact Attestations](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations)
- [Playwright · Testkonfiguration](https://playwright.dev/docs/api/class-testconfig)
