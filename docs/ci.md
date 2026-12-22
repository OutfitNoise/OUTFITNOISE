# Prüfen, bauen und ausliefern

Die verbindliche Vorgabe ist `CI.md`. Diese Seite beschreibt, was davon umgesetzt ist, wie du es lokal ausführst und was in GitHub noch eingestellt werden muss.

## Ablauf

Eine Liste von Befehlen für GitHub Actions und für deinen Rechner: `ci/run.mjs`. Jeder Job in `.github/workflows/ci.yml` ruft nur `node ci/run.mjs <job>` auf.

| Job | Braucht | Prüft |
| --- | --- | --- |
| validate | – | Konfliktmarker, Zeilenenden, YAML und JSON, ausgeschaltete Tests, veröffentlichte Migrationen, Versionen, Ausnahmen, PR-Titel, beide Compose-Dateien, actionlint, ShellCheck, Hadolint, Testlisten |
| quality | validate | ESLint ohne Warnung, Routentypen, TypeScript, knip, Client-Grenze, Design Tokens, Logo |
| security | validate | gitleaks (Commits und Dateien), `pnpm audit`, Lizenzen, Semgrep |
| unit, database, integration | quality, security | Vitest mit Coverage, JUnit-Bericht, Mindestzahl an Tests, keine Skips |
| coverage | unit, database, integration | Zusammengeführte Rohdaten, Gesamtwerte, kritische Gruppen, geänderte Zeilen |
| build | unit, database, integration, coverage | Ein Produktionsbuild als OCI-Artefakt mit Manifest (SHA, Lockfile, Prüfsummen, Dateibaum) |
| e2e, visual, a11y, performance | build | Playwright gegen genau dieses Artefakt |
| image | e2e, visual, a11y, performance | Laufzeit-Image aus demselben Artefakt, ohne neuen Build |
| smoke | image | Beide Compose-Dateien, Erstkonto, Neustart, kaputte Migration, Betriebsübung |
| scan | image | Trivy auf Schwachstellen und Secrets im Image, SBOM |
| OUTFITNOISE Merge Gate | alle 15 | Besteht nur, wenn jeder Job `success` meldet |

Kein Job hat `continue-on-error`, `|| true` oder einen Pfadfilter. Ein abgebrochener, übersprungener oder fehlender Job lässt das Merge Gate scheitern.

## Lokal ausführen

```sh
pnpm ci:quick          # Format, Lint, Typen, Codegrenzen und die Unit-Tests der geänderten Dateien
node ci/run.mjs unit   # ein einzelner Job, Namen wie in der Tabelle
pnpm ci:full           # alle 15 Jobs in Reihenfolge, braucht Docker, etwa 30 Minuten
```

Die Browser-Jobs brauchen einmal `npx playwright install chromium firefox webkit`. Screenshots laufen in einem festen Container (`mcr.microsoft.com/playwright:v1.66.0-noble`), damit Linux, macOS und Windows dieselben Bilder machen. Neue Referenzbilder nach einer gewollten Änderung: `node ci/browser.mjs visual --update`, dann die Bilder im Review ansehen. Die Pipeline aktualisiert nie selbst Referenzbilder.

Berichte liegen in `reports/ci/` (nicht in Git).

## Coverage

Gemessen wird der Produktcode: `lib`, `app/api`, `app/actions`, `proxy.ts`, `scripts`. Die Pipeline-Skripte in `ci/` und `ops/` steuern Docker, Registries und Browser; sie prüfen `tests/ci` und der Lauf der Pipeline selbst.

| Messung | Ziel (CI.md) | Stand 2026-12-22 | Eingefrorene Untergrenze |
| --- | --- | --- | --- |
| Statements | 85 % | 90,33 % | 90 % |
| Branches | 80 % | 82,56 % | 82 % |
| Functions | 85 % | 88,11 % | 88 % |
| Lines | 85 % | 92,56 % | 92 % |
| Kritisch (Anmeldung, Schlüssel, Isolation, Upload, SSRF, Migration, Server Actions, Passwort-Skript) | 95 % | 97,51 % | 97 % |
| KI-Antworten prüfen | 90 % | 95,48 % | 95 % |
| Geänderte Zeilen | 90 % | sofort verbindlich | – |

Alle Ziele sind erreicht. Zusätzlich gilt die gemessene Untergrenze aus `ci/coverage-baseline.json`. Sie darf nur steigen (`node ci/check-coverage.mjs --raise` nach neuen Tests); eine Senkung gegenüber dem Zielbranch blockiert.

## Tests nach Bereich

| Bereich | Wo | Stand |
| --- | --- | --- |
| Regeln, KI-Schicht, SSRF | `tests/unit` | umgesetzt |
| RLS, Schema, Daten | `tests/db` | umgesetzt |
| Upgrade von einer alten Datenbank | `tests/db/upgrade.test.ts` | umgesetzt, ab Stand `0002_app` (`ci/upgrade-baseline.json`) |
| API-Verträge, Herkunft, Anmeldung, Medien, Export | `tests/integration/api.test.ts` | umgesetzt |
| Beide Installationen, Setup-Skripte | `tests/integration/install.test.ts` | umgesetzt; der Test für nicht beschreibbare Ordner läuft nur unter Linux und macOS |
| Pipeline selbst | `tests/ci` | umgesetzt |
| Kritische Wege in Chromium, Firefox, WebKit | `tests/e2e/critical.spec.ts` | umgesetzt |
| Screenshots | `tests/e2e/visual.spec.ts` | umgesetzt, Referenzen in `tests/e2e/__screenshots__` |
| Randgrößen 320, 768, 1024 | `tests/e2e/layout.spec.ts` | umgesetzt |
| Barrierefreiheit | `tests/e2e/a11y.spec.ts` | umgesetzt, axe; manuelle Prüfung siehe unten |
| Leistung | `tests/e2e/performance.spec.ts` | umgesetzt, Laborwerte |
| Komponenten einzeln | – | kein Test-Framework für Komponenten; Oberfläche ist über die Browser-Tests abgedeckt |
| Sprachdateien | `ci/check-code.mjs` | Die App ist nur deutsch; der Vergleich greift, sobald es Sprachdateien gibt |
| KI-Einrichtung vor dem Onboarding | – | offen: als Abnahmefall in CI.md genannt, in der App nicht als eigener Ablauf vorhanden |

Erweiterte Matrix (sonntags um 02:17 UTC mit `weekly.yml` und vor jedem Release, `CI_EXTENDED=1`): die kritischen Wege in Chromium, Firefox und WebKit auf 375×812, 412×915, 430×932, 1280×800, 1920×1080 und 844×390. `CI.md` sieht das jede Nacht vor; wegen der Actions-Minuten läuft es bewusst einmal pro Woche (entschieden am 2026-12-22).

## Leistung

Fünf Referenzrouten, je drei Läufe mit Lighthouse (simuliertes 4G, CPU vierfach gebremst), der Median gegen `ci/performance-budgets.json`. JavaScript und CSS: Bytes über das Netz ohne Cache. Das sind Laborwerte von einem Rechner, keine Daten echter Menschen.

| Route | Performance | LCP | TBT | JS | CSS |
| --- | --- | --- | --- | --- | --- |
| `/anmelden` | 100 | 1,37 s | 63 ms | 183 KB | 11 KB |
| `/` | 100 | 1,21 s | 66 ms | 183 KB | 11 KB |
| `/schrank` | 100 | 0,78 s | 44 ms | 214 KB | 11 KB |
| `/outfits/kritik` | 100 | 0,60 s | 4 ms | 190 KB | 11 KB |
| `/noise` | 100 | 0,67 s | 24 ms | 180 KB | 11 KB |

`is-crawlable` ist ausgenommen: Die App bittet Suchmaschinen absichtlich, sie nicht aufzunehmen.

## Barrierefreiheit von Hand

axe findet nur einen Teil der Probleme. Vor einem größeren Release zusätzlich prüfen: Bildschirmleser (VoiceOver auf iOS, TalkBack auf Android) auf Heute, Closet und Neu; 200 % Zoom; nur Tastatur durch Anmelden, Hinzufügen und Einstellungen; Bewegung reduzieren.

## Ausnahmen

Ein Befund, der bleiben darf, steht in `ci/exceptions.json`, mit Werkzeug, Regel, genau einer Stelle, Grund, Verantwortlichem, Verweis und Ablaufdatum (höchstens ein Jahr). Platzhalter wie `*` oder `high` sind verboten. Ein abgelaufener Eintrag blockiert.

| Werkzeug | Regel | Stelle | Grund | Ende |
| --- | --- | --- | --- | --- |
| sast | pnpm-minimum-release-age | `pnpm-workspace.yaml:9` | 1 statt 7 Tage Wartezeit: Next.js 16.5.3 und 44 weitere Pakete im Lockfile sind jünger als 7 Tage. Auf 10080 erhöhen, sobald `pnpm install --frozen-lockfile --config.minimum-release-age=10080` durchläuft | 2027-01-15 |

## Veröffentlichen

Ein Push auf `master` prüft nur und veröffentlicht nichts. Ein Image entsteht durch einen Release:

1. Auf einem Commit von `master`, dessen Pipeline grün ist: `git tag v1.2.3 && git push origin v1.2.3`.
2. Der Workflow „Release prüfen“ (`release.yml`) prüft, dass der Tag auf `master` liegt, und lässt die ganze Pipeline mit erweiterter Matrix laufen. Er veröffentlicht nichts und hebt das geprüfte Image 3 Tage auf.
3. Ist der Lauf grün: in GitHub **Actions → Release veröffentlichen → Run workflow**, Branch `master`, die Version ohne `v` eintragen (`1.2.3`). Dieser Start ist deine Freigabe.
4. `publish.yml` sucht den grünen Lauf genau dieses Tags und Commits und schiebt dessen Image unverändert nach `ghcr.io/<konto>/<repository>` mit den Tags `1.2.3` und `sha-<commit>`, bei einer Vorabversion `1.2.3-rc.1` und `sha-<commit>-rc.1`. So kann dieselbe Commit-SHA erst als Vorabversion und dann stabil erscheinen. Es baut nichts neu. Ohne grünen Lauf bricht es ab. Tags werden nie überschrieben. `latest` rückt nur bei stabilen Versionen und nur vorwärts.
5. Danach legt derselbe Lauf unter **Releases** die Seite zur Version an: mit der Referenz `ghcr.io/<konto>/<repository>@sha256:…` für `GARDEROBE_IMAGE` und den Änderungen seit der letzten stabilen Version. Vorabversionen sind dort als „Pre-release“ markiert. Den Text kannst du bearbeiten; ein wiederholter Lauf ändert ihn nicht.

Sind die 3 Tage vorbei, startest du den Lauf des Tags mit „Re-run all jobs“ neu und veröffentlichst danach. Die Freigabe ist ein eigener Workflow, weil GitHub Prüfer für Umgebungen in privaten Repositories nur mit Enterprise anbietet ([GitHub-Dokumentation](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments)). Wer Schreibrechte im Repository hat, kann veröffentlichen.

### Rollback

Zurück zu einer alten Version: deren Referenz eintragen, wie in den Installationsanleitungen beschrieben. Es wird nichts neu gebaut.

## Ausliefern an Coolify

Ist aus, solange `COOLIFY_DEPLOY` nicht `true` ist. Eingeschaltet setzt der letzte Job von „Release veröffentlichen“ bei stabilen Versionen `GARDEROBE_IMAGE` per Coolify-API auf die Referenz mit Digest, startet das Deployment und wartet, bis `PUBLIC_URL/api/health` antwortet. Der Deploy-Aufruf ist noch nicht gegen eine echte Coolify-Instanz geprüft.

## Einstellungen in GitHub

Nichts davon hat die Einrichtung selbst geändert.

| Einstellung | Wert |
| --- | --- |
| Ruleset für `master` | Vorlage `.github/rulesets/master.json`: kein Löschen, kein Force-Push, lineare Historie, nur über Pull Request, Konversationen gelöst, Pflichtcheck „OUTFITNOISE Merge Gate“. Für private Repositories eines persönlichen Kontos braucht das GitHub Pro (oder Team/Enterprise) |
| Umgebung `production` | Nur für die automatische Auslieferung: Secret `COOLIFY_TOKEN`; Variablen `COOLIFY_URL`, `COOLIFY_SERVICE_UUID`, `PUBLIC_URL`; nur Branch `master`. Secrets und Branch-Regeln einer Umgebung brauchen in einem privaten Repository GitHub Pro oder Team. Mit GitHub Free legst du Secret und Variablen direkt am Repository an |
| Repository-Variablen | `COOLIFY_DEPLOY=true` nur, wenn automatisch ausgeliefert werden soll. `OUTFITNOISE_ATTEST=true` nur mit einem Plan, der Attestierungen für private Repositories erlaubt (Enterprise Cloud) |
| Actions | Workflow-Rechte „read“ als Standard. Mehr brauchen nur `publish.yml` und der wöchentliche Bericht |
| Dependabot | Version Updates aktivieren; Updates kommen als Pull Request mit 7 Tagen Wartezeit |
| Coolify | Automatisches Deployment bei Git-Pushes für diesen Dienst ausschalten |

Jeder Lauf startet 16 Jobs und verbraucht Actions-Minuten. Gemessen am 2026-12-22: 20 Minuten Dauer, etwa 45 abgerechnete Minuten, weil GitHub jeden Job aufrundet. Der wöchentliche Lauf braucht wegen der erweiterten Matrix mehr. Prüfe das Kontingent deines Plans.

## Aufbewahrung

Erfolgreiche Berichte 7 Tage, Berichte fehlgeschlagener Jobs 14 Tage, Artefakte zwischen Jobs 3 Tage. Berichte enthalten keine echten Konten, Fotos, Sitzungen oder Schlüssel; Testkonten sind zufällig erzeugt.
