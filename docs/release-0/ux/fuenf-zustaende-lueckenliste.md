# Fünf Zustände: Lückenliste der Oberfläche

Stand: 29.12.2026 · Grundlage: Code von `web/src` (59 Dateien mit Listen oder Formularen) · Methode: Suche im Code nach Lade-, Fehler- und Leerzustand je Datei, danach Stichproben von Hand. Es gab **keinen Klicktest** und keine Bildschirmfotos. Der Extremfall (lange Wörter, viele Einträge, fehlende Felder) wurde nur am CSS geprüft.

Vorbild: `library/design/craft/state-coverage.md` und `form-validation.md` aus nexu-io/opengame (Commit `8b497f8fa76efedcfa763bd20bb793b12366e5a9`, Apache-2.0). Gelesen, nicht übernommen; die Regeln sind hier neu und kurz gefasst.

## Ziele

1. **Lädt:** Anzeige während des Ladens, nach 15 Sekunden ein Hinweis, dass es länger dauert.
2. **Leer:** eigene Meldung mit Erklärung und nächstem Schritt, nie eine leere Fläche.
3. **Fehler:** Ursache in klaren Worten, ein Weg weiter, **Eingaben bleiben erhalten**.
4. **Gefüllt:** der Normalfall.
5. **Extremfall:** lange Titel und Wörter, viele Einträge, fehlende optionale Felder brechen das Layout nicht.

Für Formulare zusätzlich: **Fehler erst nach Verlassen des Feldes**, nie beim Tippen.

## Ergebnis

| Nr. | Lücke | Wo | Größe | Stand |
| --- | --- | --- | --- | --- |
| L1 | Kein Hinweis nach 15 Sekunden Laden | alle 76 Stellen mit `<Loading />` | klein, zentral | **behoben**: `Loading` zeigt nach 15 s „Das dauert länger als üblich …“ in einer Live-Region, die von Anfang an da ist (`components.tsx`, Test in `web/test/components.test.tsx`) |
| L2 | Qualitäts-Dashboard zeigt beim Laden eine leere Karte | `ai/QualityDashboard.tsx` | klein | **behoben**: Ladeanzeige statt leerer Karte |
| L3 | Gremiumsvorlage verschwindet still, wenn das Laden fehlschlägt | `ai/Extras.tsx` (`MeetingBrief`) | klein | **behoben**: Fehlermeldung statt nichts |
| L4 | Coach: die Antwort der Person ist nach einem Fehler aus dem Eingabefeld verschwunden | `ai/SubmitAssist.tsx` | klein | **behoben**: Bei einem Fehler steht der Text wieder im Feld (Test in `web/test/coach.test.tsx`) |
| L5 | Portfolio ohne Treffer zeigt nur leere Spalten mit „0“ | `pages/Portfolio.tsx` | klein | **behoben**: Meldung mit nächstem Schritt („Filter ändern“) |
| L6 | Lange Wörter (z. B. URLs, zusammengesetzte Wörter) können Karten und Tabellen sprengen | global, nur `.ai-sources` hatte einen Umbruch | klein | **behoben**: `overflow-wrap: break-word` am `body` |
| L7 | Formularfehler: Es gibt keine Markierung am Feld. Die Pflichtfelder melden sich erst beim Absenden über die Browser-Blase, Serverfehler nur oben im Formular | alle Formulare | mittel | **teilweise behoben**: Ungültige Felder bekommen nach dem Verlassen einen roten Rand (`:user-invalid`, nie beim Tippen). Offen: Text am Feld mit `aria-describedby` und Serverfehler am richtigen Feld; das braucht eine gemeinsame Formular-Komponente |
| L8 | Anfragen haben keine Zeitgrenze; ein Ladezustand kann ewig laufen | `api.ts` | mittel | **behoben** (30.12.2026): Lesen 30 s, Schreiben 60 s, KI, Import, Export, Uploads und Aufrufe anderer Systeme 10 min (`requestLimits.ts`). **Annahme**, bitte bestätigen. Schreibende Anfragen wiederholt die App nie; die Meldung sagt, dass unklar ist, ob der Vorgang ausgeführt wurde |
| L9 | Erneut versuchen fehlt bei Ladefehlern meist; es bleibt nur das Neuladen der Seite | die meisten Seiten mit `useLoad` | mittel | **behoben** (30.12.2026): Ladefehler aus `useLoad` und `usePaged` bringen den Knopf „Erneut laden“ in `ErrorBox` mit, aber nur, wenn ein neuer Versuch helfen kann (keine Antwort, Serverfehler, Überlastung; nicht bei 403 oder 404). Ohne Antwort gilt niemand mehr als abgemeldet, und ein nicht geladener Entwurf zeigt kein leeres Formular mehr (Tests in `web/test/request-limits.test.tsx`) |
| L10 | Garantie-Karte und Erfindungsmeldung blenden sich bei Ladefehlern aus | `pages/Guarantee.tsx`, `pages/idea/Invention.tsx` | klein | **bewusst gelassen** (Annahme): beide sind Zusatzkarten, die auch ohne Freischaltung fehlen; ein Fehler dort blockiert nichts. Bitte bestätigen |
| L11 | Leerzustand nicht erkennbar | `Calibration`, `ChatSettings`, `Legal`, `ProcessAssistant`, `Public`, `Steckbrief` | – | **geprüft, keine Lücke**: Diese Seiten haben entweder immer Inhalt (Rechtstexte, Einstellungen) oder zeigen erst ab 5 Fällen Zahlen |
| L12 | Extremfall mit vielen Einträgen | Listen mit `usePaged` | – | **keine Lücke im Code**: Listen laden seitenweise („Mehr laden“). Ein Lasttest der Oberfläche mit 10.000 Einträgen fehlt |

## Nicht geprüft

- Darstellung auf dem Bildschirm (kein Klicktest, keine Bildschirmfotos), rechts-nach-links-Texte, Zoom auf 200 %.
- Bildschirmleser: Die Live-Region von L1 ist im Test vorhanden; wie NVDA oder VoiceOver sie ansagen, wurde nicht gehört.
