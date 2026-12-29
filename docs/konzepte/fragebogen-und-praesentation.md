# Konzept: Offene Punkte als Fragebogen, Dossier als Präsentation mit Quellenblatt

Stand: 29.12.2026 · Status: **nur Konzept**, nichts davon ist gebaut

**Annahme zur Lesart des Auftrags:** „Offene Punkte“ sind die offenen Fragen einer Idee in der Ausarbeitung: Leitfragen der KI (`toClarify` in Marktgröße und Business Case), offene Prüfungen der Gate-2-Reife (`server/src/ai/readiness.ts`), ungeprüfte Bausteine (R2-44) und Annahmen mit geringer Konfidenz. „Dossier“ ist der Steckbrief mit der Gate-2-Vorlage. Wenn etwas anderes gemeint ist, etwa die offenen Fragen des Projekts in `CLAUDE.md`, passt nur Teil A sinngemäß.

## A. Offene Punkte als Fragebogen verschicken

### Problem

Heute stehen offene Fragen verstreut in den KI-Ergebnissen. Wer die Idee ausarbeitet, muss sie abschreiben, per Mail verschicken und die Antworten von Hand zurückholen. Dabei geht verloren, von wem eine Angabe stammt und wann sie kam. Für die belegte Vorlage (Positionierung Version 3) ist aber genau das wichtig.

### Ablauf

1. **Sammeln:** Die Ideenseite zeigt „Offene Punkte (n)“. Das System sammelt sie aus den Quellen oben, entfernt Doppeltes und nennt bei jedem Punkt die Herkunft (Baustein und Abschnitt).
2. **Auswählen:** Die verantwortliche Person wählt Punkte aus, formuliert sie bei Bedarf um und wählt Empfängerinnen und Empfänger: die Ideengeberin, Fachleute im Arbeitsbereich oder eine Person mit Einladungslink. Auf Wunsch formuliert die KI die Fragen neutral (Baustein `reply_draft` mit eigener Aufgabe). Sie wählt keine Personen aus und bewertet niemanden.
3. **Verschicken:** Über die vorhandenen Benachrichtigungswege (`services/notify.ts`, Mail, Teams). Die Frist kommt aus der Fristen-Engine (Standard 5 Arbeitstage, je Mandant einstellbar), mit einer Erinnerung nach der Hälfte der Frist.
4. **Antworten:** Die Empfänger sehen nur ihre Fragen und den Titel der Idee, nicht das ganze Dossier (Prinzip „nur was nötig ist“). Je Frage gibt es ein Antwortfeld, „Weiß ich nicht“, „Gehört nicht zu mir“ und ein optionales Feld für einen Beleg (Link oder Datei).
5. **Zurückführen:** Antworten erscheinen am offenen Punkt als „Angabe von Person X am Datum“, getrennt von KI-Aussagen. Sie gelten als Quelle der Art `person` und tauchen im Quellenblatt auf. Eine Neuberechnung der Analyse startet nur nach einem Klick der verantwortlichen Person, nicht von selbst.
6. **Abschließen:** Ein Fragebogen ist fertig, wenn alle Fragen beantwortet oder abgelehnt sind, oder wenn die Frist endet. Unbeantwortete Fragen bleiben offene Punkte.

### Leitplanken

- **Vertrauliche Ideen:** nur an Personen im Arbeitsbereich, nie per Einladungslink nach außen.
- **Erkannte Meldungen** (R2-20) werden nicht verschickt.
- **Keine Leistungsauswertung:** Es gibt keine Antwortquote je Person und keine Rangliste. Die Auswertung zeigt nur aggregiert, wie viele Fragebögen fristgerecht zurückkamen, ab 5 Personen.
- **Löschfristen:** Antworten folgen der Löschfrist der Idee. Personen mit Einladungslink werden nach Abschluss gelöscht und nur als „externe Person“ geführt.
- **Barrierefreiheit:** Das Antwortformular erfüllt dieselben Regeln wie das Einreichen (Fehler erst nach Verlassen des Feldes, Eingaben bleiben bei Fehlern erhalten).

### Daten und API (Entwurf)

| Tabelle | Inhalt |
| --- | --- |
| `questionnaires` | `tenant_id`, `idea_id`, `status` (offen, fertig, abgelaufen), `due_at`, `created_by` |
| `questionnaire_items` | Fragetext, Herkunft (`result_id`, Pfad), Reihenfolge |
| `questionnaire_recipients` | `user_id` oder gehashter Einladungstoken, `notified_at`, `reminded_at` |
| `questionnaire_answers` | Antwort, Art (Antwort, weiß nicht, nicht zuständig), Beleg, `answered_at` |

Alle Tabellen bekommen `tenant_id`, eine RLS-Policy und einen Test im RLS-Wächter. Endpunkte: `GET /api/ideas/:id/open-points`, `POST /api/ideas/:id/questionnaires`, `GET /api/questionnaires/:id` (nur Empfänger und Verantwortliche), `POST /api/questionnaires/:id/answers`. Tests: Fristen, Rechte (Empfänger sieht nur seine Fragen, fremder Mandant 404) und vertrauliche Ideen nie nach außen.

Grobe Schätzung: 13 Story Points.

## B. Dossier als Präsentation mit Quellenblatt

### Problem

Gremien entscheiden oft in einer Sitzung mit Folien. Heute gibt es die Gate-2-Vorlage und den Nachweis als PDF, aber keine Folien. Wer Folien baut, kopiert Zahlen und verliert dabei die Quellen.

### Ergebnis

Ein Knopf „Als Präsentation“ am Steckbrief erzeugt eine Datei (Format offen, siehe unten) mit diesen Folien:

1. Titel, Ideentyp, Themenfeld, Stand, Status der Prüfung
2. Problem und Betroffene
3. Idee und was an diesem Fall anders ist (aus dem Coach, Aufgabe 3 dieses Durchgangs)
4. Nutzen und Business Case: Spannen statt Punktwerte, Annahmen sichtbar
5. Markt oder interner Bedarf, Wettbewerb und Alternativen
6. Risiken (Ampel), Gegenargumente und Pre-Mortem
7. Experiment und Ergebnis, falls vorhanden
8. Offene Punkte (Teil A) und Reife-Check
9. Die Entscheidungsfrage an das Gremium, ohne Empfehlung der KI zur Entscheidung (Leitplanke: KI entscheidet nicht)
10. **Quellenblatt**

### Quellenblatt

- Jede Aussage auf den Folien trägt ihre Kennzeichnung: `[n]` für eine Quelle, „Schätzung (Konfidenz)“ oder „Annahme“. Das Quellenblatt löst die Nummern auf.
- Je Quelle: Nummer, Titel, Herkunft (Web, interne Idee, Angabe einer Person aus dem Fragebogen), Adresse oder interner Verweis, Abrufdatum und Ergebnis der Quellenprüfung (R2-46: Seite erreichbar, Aussage gefunden).
- Darunter: Modell und Prompt-Version je Baustein, Datum der Erstellung und ein Verweis auf den KI-Nachweis (`/api/ideas/:id/ai/proof.pdf`).
- Interne Quellen bekommen keinen Link nach außen. Bei vertraulichen Ideen trägt jede Folie den Vermerk „vertraulich“.

### Technik (Vorschlag, Entscheidung offen)

- **Variante 1, PDF im Folienformat (16:9):** mit der Technik des vorhandenen KI-Nachweises. Keine neue Abhängigkeit, aber nicht bearbeitbar.
- **Variante 2, PPTX:** bearbeitbar, braucht eine neue Bibliothek (Kandidat `pptxgenjs`, MIT; vor der Aufnahme Lizenz und Pflege prüfen).
- Empfehlung: Variante 2, weil Gremien Folien ergänzen. Die Zahlen kommen aus den gespeicherten Ergebnissen; die Erzeugung ruft kein Modell auf und kostet nichts.

Grobe Schätzung: 8 Story Points (Variante 2), 5 (Variante 1).

## Offene Fragen an den Product Owner

1. Stimmt die Lesart von „offene Punkte“ und „Dossier“?
2. Dürfen Fragebögen an Personen mit Einladungslink gehen, oder nur an Personen im Arbeitsbereich?
3. PPTX oder PDF?
4. Soll die Präsentation eine Vorlage des Kunden (Farben, Logo) übernehmen? Das wäre eine Einstellung je Mandant.
