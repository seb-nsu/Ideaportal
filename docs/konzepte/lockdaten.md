# Konzept: Lockdaten (falsche Schlüssel mit Alarm)

Stand: 29.12.2026 · Status: **nur Konzept**, nichts davon ist gebaut · Bezug: Sicherheitskonzept (`docs/sicherheit/sicherheitskonzept.md`), Pentest-Vorbereitung

## Worum es geht

Lockdaten sind Einträge in der Datenbank, die wie echte Zugangsdaten aussehen, aber nie an Menschen oder Systeme ausgegeben werden. Wer sie benutzt, hat sie gestohlen: aus einem Datenbank-Abzug, einer Sicherung, einem Log oder über eine Lücke. Jede Benutzung löst darum sofort einen Alarm aus. Falsche Alarme gibt es praktisch nicht, weil kein rechtmäßiger Weg zu diesen Werten führt.

Das ergänzt die vorhandene Abwehr (Row-Level-Security, verschlüsselte Geheimnisse, gehashte Tokens, Audit-Kette). Es verhindert keinen Diebstahl, macht ihn aber sichtbar, oft lange bevor er sonst auffiele.

## Eigene Umsetzung

Ähnliche Funktionen gibt es in Secret-Managern. Laut Auftrag ist die Umsetzung von Infisical dafür lizenzpflichtig (Enterprise-Teil); ihr Code wurde für dieses Konzept **nicht gelesen und nicht verwendet**. Das Konzept beruht auf der allgemein bekannten Idee der Honeytokens und auf dem, was das Ideenportal schon hat.

## Was ein Angreifer überhaupt nutzen kann

Wichtig für die Wahl der Köder: Das Portal speichert Tokens nur als SHA-256 (`api_tokens`, `scim_tokens`, Einladungen, Sitzungen). Ein falscher Eintrag dort nützt nichts, denn aus dem Hash lässt sich kein benutzbares Token gewinnen. Ein Köder muss also **im Klartext oder entschlüsselbar** an einer Stelle liegen, die ein Angreifer mitnimmt, und sein Wert muss **von unserem eigenen Server geprüft** werden. Nur dann merken wir die Benutzung. Ein falscher Schlüssel im Format eines fremden Anbieters (zum Beispiel eines KI-Anbieters) würde beim Anbieter benutzt, und wir erführen nichts davon.

## Die Köder

| Nr. | Köder | Wo er liegt | Woran die Benutzung erkannt wird |
| --- | --- | --- | --- |
| K1 | API-Token im eigenen Format `ipt_<prefix>_<geheim>` | als verschlüsseltes Geheimnis in `tenant_secrets` unter einem glaubwürdigen Namen, z. B. `connector:legacy-export` | Die Anmeldung mit API-Token schlägt das Präfix nach. Gehört es zu einem Köder, gibt es Alarm. |
| K2 | dasselbe Token im Klartext | in einer Einstellung, die in Sicherungen und Exporten landet, z. B. `settings.connectors[].note` eines nie aktiven Konnektors | wie K1 |
| K3 | Konto mit Admin-Rolle und realistischer Adresse | in einem eigenen, nie angezeigten Plattform-Mandanten `lockdaten` | jeder Anmeldeversuch, jede Passwort-Zurücksetzung, jede SCIM- oder SSO-Anfrage für diese Adresse |
| K4 | Webhook-Geheimnis | bei einem nie aktiven Webhook des Plattform-Mandanten | eine eingehende Anfrage mit gültiger Signatur dieses Geheimnisses |

Je Mandant reicht K1. K2 bis K4 gibt es einmal für die Plattform. K3 liegt bewusst nicht in echten Mandanten, damit es nie in Personenlisten, Auswertungen (ab 5 Personen), Exporten oder der Abrechnung auftaucht.

## Ablauf

1. **Anlegen:** Ein Befehl des Betriebs (`npm run lockdaten -w server -- --plant`, über `operator-cli`) legt die Köder an und rotiert sie auf Wunsch. Beim Anlegen eines Mandanten legt das System K1 automatisch an (Einstellung `security.lures.enabled`, Standard an).
2. **Merken:** Eine neue Tabelle `lures` enthält je Köder `id`, `tenant_id` (bei Plattform-Ködern leer), `kind`, `lookup` (Präfix oder Adresse), `created_at`, `rotated_at`, `last_triggered_at`. Es gibt keinen Klartext und keinen Hash des Geheimnisses: Die Erkennung braucht nur den Nachschlagewert. Row-Level-Security wie bei `ops_alerts`: nur die Rolle des Betriebs liest die Tabelle, `ideenportal_app` sieht sie nicht.
3. **Erkennen:** Die Prüfstellen kennen schon heute einen Nachschlagewert (Präfix des API-Tokens, E-Mail bei der Anmeldung, Webhook-Kennung). Dort kommt eine Abfrage `isLure(kind, lookup)` dazu, über eine Funktion mit `SECURITY DEFINER`, damit die App-Rolle die Tabelle nicht lesen muss.
4. **Antworten:** Die Antwort an den Aufrufer ist genau dieselbe wie bei einem ungültigen Token oder falschen Passwort, mit gleicher Laufzeit. Der Angreifer soll nicht merken, dass er erkannt wurde.
5. **Alarm:** Ein Eintrag in `ops_alerts` (Schlüssel `lure:<id>`), ein Eintrag im Audit-Log des betroffenen Mandanten (Hash-Kette, SIEM-Weiterleitung), ein Prometheus-Zähler `ideenportal_lure_hits_total{kind}` ohne Mandantenbezug und eine sofortige Nachricht an den Betrieb über den vorhandenen Weg für Betriebsalarme. Gespeichert werden Zeit, Köder, gehashte Client-Adresse und User-Agent, wie im Audit-Log üblich.
6. **Drosseln:** Höchstens ein Alarm je Köder und Stunde, weitere Treffer nur gezählt. So lässt sich der Betrieb nicht mit Alarmen fluten.
7. **Reagieren:** Die Betriebsanleitung (`docs/betrieb.md`) bekommt einen Abschnitt: Welche Quelle kann den Köder enthalten haben (Datenbank, Sicherung, Export)? Dann echte Schlüssel rotieren (`rotate-key.ts`), Sitzungen beenden und betroffene Mandanten nach Art. 33 DSGVO prüfen. Danach den Köder rotieren.

## Leitplanken

- Köder enthalten **keine echten Personendaten**. Die Adresse von K3 gehört zu einer eigenen Domain des Betreibers, die nichts zustellt.
- Ein Köder **gewährt nie Zugriff**. Er existiert in keiner Rechte-Tabelle. K1 und K2 haben kein Gegenstück in `api_tokens`.
- Köder erscheinen **nirgends in der Oberfläche**, in Exporten für Kunden, in der Datenauskunft oder in der Löschung. Der Plattform-Mandant `lockdaten` ist von Mandantenlisten, Abrechnung und Statusseite ausgenommen.
- **Mitbestimmung:** Das Verfahren wertet kein Verhalten von Beschäftigten aus. Ausgewertet wird nur die Benutzung eines Werts, den niemand rechtmäßig kennt. Für die Muster-Betriebsvereinbarung reicht ein Satz dazu (Prüfung durch Anwalt offen).
- Der Pentest muss davon wissen (`docs/sicherheit/pentest-vorbereitung.md`), sonst sieht ein Treffer im Test wie ein Einbruch aus.

## Tests (Definition of Done)

- Ein API-Token-Köder löst bei Benutzung Alarm, Audit-Eintrag und Zähler aus und bekommt dieselbe Antwort (Status, Text, ungefähre Laufzeit) wie ein falsches Token.
- Der Alarm kommt höchstens einmal je Stunde und Köder.
- `ideenportal_app` kann `lures` nicht lesen (RLS-Wächter-Test erweitern).
- Der Köder-Mandant erscheint in keiner Liste des Betriebs-Dashboards außer der Köder-Übersicht und in keiner Auswertung.
- Mandantentrennung: Ein Treffer auf den Köder von Mandant A schreibt nur ins Audit-Log von A.

## Aufwand und offene Punkte

Grobe Schätzung: 8 Story Points (K1, K3, Alarm, Tests), K2 und K4 zusammen 3 weitere.

Offen für den Product Owner und den Betrieb:

1. Wer bekommt den Alarm außerhalb der Arbeitszeit?
2. Soll der Kunde bei einem Treffer in seinem Mandanten informiert werden, und wie schnell?
3. Darf die Köder-Domain für K3 registriert werden?
4. Annahme: Ein Köder je Mandant genügt. Mehr Köder erhöhen die Trefferchance, machen den Betrieb aber unübersichtlicher.
