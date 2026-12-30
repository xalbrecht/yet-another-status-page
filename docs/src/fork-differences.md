# Fork und Original

Stand 30.12.2026. Diese Seite beschreibt in großen Blöcken, was dieser Fork gegenüber dem Original
([Hostzero-GmbH/yet-another-status-page](https://github.com/Hostzero-GmbH/yet-another-status-page))
erweitert. Einzelheiten stehen in den Seiten des Admin-Handbuchs.

## Kurzfassung

Das Original ist eine schlanke Statusseite: Dienste und Dienstgruppen, Störungen, Wartungen,
Benachrichtigung per E-Mail und SMS, öffentliche API und Feeds. Der Fork baut daraus ein Werkzeug für
den Betrieb einer Statusseite mit mehreren Teams. Er ergänzt eine Startseite mit Lagebild, einen
Verfügbarkeitsbericht mit Export, Vorlagen und Assistenten für Meldungen, ein Rollen- und
Rechtesystem sowie eine vollständig deutsche Oberfläche.

| Merkmal | Original | Fork |
|---|---|---|
| Basis | Version 1.0.0 (20.12.2026) | abgezweigt von Version 0.6.0, die Änderungen aus 0.7.0 sind einzeln übernommen, zu 1.0.0 siehe unten |
| Umfang der Änderungen | – | rund 730 Dateien, etwa 61.500 Zeilen hinzugefügt (gemessen ab Version 0.6.0) |
| Datenbankmigrationen | 12 | 64 |
| Browser-Tests (E2E), Dateien | 16 | 76 |
| Einheitstests, Dateien | 17 | 183 |
| Rollen | feste Rolle „Admin“ und ein Redakteur | frei definierbare Rollen mit 22 einzeln vergebbaren Rechten |
| Sprache | Englisch | Englisch als Vorgabe, Deutsch mitgeliefert, eigene Sprachen per Datei |
| Hilfe | – | Kapitel und FAQ auf der Statusseite und im Admin, Texte aus einem Hilfeordner |

## 1. Startseite mit Lagebild

Das Original zeigt die Dienste als Liste je Gruppe. Der Fork stellt die Lage auf einen Blick dar.

- **Kachel je Dienstgruppe** mit Symbol und Status. Ein Klick klappt die Dienste der Gruppe auf.
- **Statusübersicht** über alle Gruppen. Sie ist beim Aufruf zugeklappt. Die deutsche Oberfläche der öffentlichen Seite nennt die Gruppen „Servicegruppen“.
- **Balken der letzten 12 Stunden** je Gruppe und Dienst, als Striche mit Tooltip. Der Zeitraum ist wählbar.
- **Rückschau auf die Störungen der letzten 14 Tage.**
- **Kasten für laufende Störungen und Wartungen** neben dem Lagebild. Eine laufende Wartung erscheint in der Zeile des Dienstes.
- **Legende der Stufen** (Beeinträchtigung, Teilausfall, schwerer Ausfall) in drei Varianten. Der Betreiber schaltet sie je Seite ein oder aus.
- **Leiste „Stand“** unter der Kopfzeile und **automatisches Neuladen** in einstellbarem Takt (aus, 1, 3, 5, 10 Minuten). Das Neuladen pausiert, wenn der Server nicht antwortet.
- **Zwischenspeicher** für das Lagebild, damit die Seite bei vielen Besuchern schnell bleibt. Er leert sich bei jeder Störung.
- **Symbole der Dienstgruppen** aus einem Raster wählbar.

## 2. Statusprotokoll und Verfügbarkeitsberechnung

- **Statusprotokoll:** Jede Änderung des Status eines Dienstes wird festgehalten. Störungen und Wartungen setzen den Status der betroffenen Dienste automatisch.
- **Lebenszeit eines Dienstes:** Dienste haben Beginn und Ende. Beendete Dienste verschwinden von der Statusseite, bleiben aber im Bericht.
- **Neuberechnung alter Störungen:** Eine Pflegeseite im Admin rechnet das Protokoll für ältere Daten nach.
- **Einheitliche Stufen der Störung** mit Erklärung an den Feldern im Formular.

## 3. Verfügbarkeitsbericht

Im Original nicht vorhanden. Der Bericht beantwortet die Frage, wie verfügbar ein Dienst im gewählten Zeitraum war.

- **Eigene Seite im Admin** mit Reitern und einem Blatt je Dienstgruppe.
- **Zielwert und Nachrechnung:** Die Verfügbarkeit wird gegen einen Zielwert gerechnet. Wartungen zählen je nach Art unterschiedlich.
- **Einordnungsregeln einstellbar:** Der Betreiber legt fest, wie Störungen in die Berechnung eingehen.
- **Export** als ZIP, PDF und Excel.
- **Versand per E-Mail** mit einstellbarer Größe der Mail.
- **Filter nach Dienstgruppe**, damit jedes Team nur seinen Bereich sieht.

## 4. Störungen und Wartungen melden

- **Assistent für Störungen und Wartungen:** führt Schritt für Schritt durch die Meldung und bietet nur aktive Dienste an.
- **Vorlagen für Meldungen:** Textbausteine für neue Meldungen und für Updates. Die Standardtexte sind als Vorlagen übernommen.
- **Entwurf der Benachrichtigung:** Mit der Meldung entsteht auf Wunsch ein Entwurf für E-Mail, SMS und Push-Nachricht. Er ist im Formular sichtbar und lässt sich dort prüfen und senden.
- **Art der Wartung:** Der Fork speichert die Art der Wartung. Den Zustandswechsel zum geplanten Zeitpunkt hat auch das Original.
- **Zustand vor der Störung merken:** Bei der Behebung bietet das System an, den früheren Zustand wiederherzustellen.
- **Grund bei abgelehntem Löschen:** Die Oberfläche nennt den Grund, zum Beispiel bei einer Gruppe mit Diensten.

## 5. Rollen, Rechte und Bereiche

Der größte Umbau am Zugriffsmodell.

- **Rechtekatalog mit 22 Rechten.** Jeder Zugriff im Code prüft ein Recht, nie eine feste Rolle. Ein Codescan im Test stellt das sicher.
- **Rollen als Daten:** Der Admin legt eigene Rollen an. Ein Benutzer kann mehrere Rollen haben, die Rechte addieren sich. Mitgeliefert sind Admin, ServiceDesk und Produktmanager.
- **Dialog „Rollen und Rechte“** als Matrix im Admin.
- **Kürzel am Dienst:** stabile Kennung aus 4 Zeichen für externe Systeme, mit Protokoll, dauerhafter Sperre, Freigabe durch den Admin und Suche in der öffentlichen Schnittstelle.
- **Bereiche:** Mehrere Dienstgruppen fassen sich zu einem Bereich zusammen. Ein Benutzer sieht und ändert nur Meldungen seiner Bereiche.
- **Bereichsadmin:** Ein Benutzer mit dem Recht „Bereiche zuweisen“ vergibt Bereiche an andere, aber nur aus dem eigenen Bereich.
- **Schutzregeln:** Ein Konto mit mehr Rechten lässt sich nicht von einem Konto mit weniger Rechten ändern. Der letzte Admin kann seine Rolle nicht verlieren.
- **Begrenzung der Benachrichtigungen und des Berichts** auf die eigenen Dienstgruppen.
- **Strengere SSO-Anmeldung:** Die Adresse des Anbieters muss bestätigt sein, und ein verbundenes Konto gibt es nur für dieselbe Kennung. Siehe [Configuration](getting-started/configuration.md).

## 6. Abonnenten

- **Gruppenwahl bei der Anmeldung:** Abonnenten wählen, für welche Dienstgruppen sie Nachrichten bekommen.
- **Änderung per Link:** Die Auswahl lässt sich später über einen Link in der Mail ändern.
- **Bestätigung:** Nachrichten gehen nur an bestätigte Abonnenten. Abgemeldete lassen sich neu aktivieren.
- **Empfängerzahl** vor dem Versand sichtbar.
- **Härtung:** Anonymes Anlegen von Abonnenten ist gesperrt, die Abmeldung per Einmallink läuft über POST.

## 7. Sprachen

- **Oberflächentexte in JSON-Dateien** (`locales/`). Statusseite, Mails, Feeds, Kalender und Admin lesen daraus.
- **Vorgabesprache Englisch**, gesetzt über `DEFAULT_LANGUAGE`. Deutsch liegt bei.
- **Eigene Sprachen:** Eine neue Datei genügt, siehe [Adding a Language](getting-started/adding-a-language.md).
- **Vollständig deutsche Oberfläche:** Auch der Admin von Payload, alle Feldbeschreibungen, Rollennamen und Meldungen.

## 8. Admin-Oberfläche

- **Menü in Gruppen** (Status, Verfügbarkeit, Admin) statt einer langen Liste. Seiten ohne Recht verschwinden aus dem Menü.
- **Einstellungen in Reitern**, dazu **eigene Seiten** für die Statusmeldung und die Einstellungen des Verfügbarkeitsberichts.
- **Knopf „Abbrechen“** neben „Speichern“ in jeder Sammlung und jeder Einstellungsseite.
- **Testdatensätze gekennzeichnet**, **Image-Tag und Build-Datum** sichtbar.
- **Laufband und Kennzeichnung der Umgebung:** Eine Tagesmeldung läuft als Band über der Kopfzeile, auf der Statusseite und im Admin, mit Stil, Geschwindigkeit, Zeitfenster und optionalem Link. Eine violette Zeile kennzeichnet Test- und Entwicklungssystem. Eigenes Recht `ticker.manage`. Siehe [Ticker](admin/ticker.md).
- **API:** Laufende Wartungen je Dienst erscheinen in der öffentlichen API.
- **Hilfe:** Kapitel und FAQ auf der Statusseite (`/help`, Link in der Kopfzeile) und im Admin (`/admin/help`, Menügruppe „Hilfe“). Die Texte liegen in einem Hilfeordner (`HELP_DIR`), das Image bringt eine kurze Standardhilfe mit. Im Admin sieht jedes Konto nur die Kapitel, für die es das Recht hat. Eine Kontaktliste, die der Administrator in den Einstellungen pflegt, erscheint in der Hilfe, Besucher sehen nur öffentliche Einträge. Eine Markierung in einer Hilfeseite blendet die Legende der Störungsstufen ein. Siehe [Help](admin/help.md).

## 9. Qualität und Betrieb

- **Tests:** 76 Dateien mit Browser-Tests (Original: 16), dazu 183 Dateien mit Einheitstests (Original: 17). Die CI wählt die Browser-Tests nach geänderten Pfaden und teilt sie auf zwei Läufe auf.
- **Prüfungen in der CI:** Typprüfung, Lint, Einheitstests, Prüfung jeder Migration gegen das Schema, Zugriffsschutz der Admin-Routen.
- **Schrift Inter lokal** eingebunden, ohne Abruf bei einem Dritten.
- **Abhängigkeiten angehoben:** Next.js 16.5, React 19.3, Payload 3.97, Tailwind 4.3.
- **Dokumentation:** neue Seiten zu Rollen, Hilfe, Lagebild, Verfügbarkeitsbericht, Vorlagen, Pflege des Statusprotokolls, Sprachen, Tests und Browser-Prüfliste.

## Stand der Übernahme aus Version 0.7.0

Das Original hat seit dem Abzweig Version 0.7.0 veröffentlicht. Der Fork übernahm die Änderungen einzeln, weil die Historien nicht zusammenlaufen und ein `git merge` Dutzende Dateien in Konflikt bringt. Alle drei Änderungen sind übernommen:

1. **Sicherheitskorrektur:** Der Start verlangt ein echtes `PAYLOAD_SECRET`. Ein unauthentifizierter API-Zugriff ist geschlossen. Im Fork waren die meisten Stellen über das Rechtesystem schon geschlossen. Offen waren das Secret und die SMS-Einstellungen, beide sind jetzt geschlossen.
2. **Sicherheitsupdates** für Payload, Next.js und nodemailer. Der Fork liegt bei Payload 3.97.0, Next.js 16.5.3 und React 19.3.1. Das Original setzt React 19.2.9, der Fork bleibt auf der 19.3-Linie.
3. **SSO-Knopf** auf der Anmeldeseite des Admins, mit der Spalte `users.sub`. Die Texte folgen der gewählten Sprache.

## Stand gegenüber Version 1.0.0

Verglichen am 28.12.2026.

| Neu im Original | Fork |
|---|---|
| E-Mail-Adresse bei SSO in Kleinbuchstaben | übernommen |
| Auswirkung einer Störung auf die betroffenen Dienste | eigene Lösung, merkt sich zusätzlich den Zustand davor |
| Vorlagen für Störungen und Wartungen | eigene Lösung |
| Ein-Klick-Abmeldung aus dem Mailprogramm | eigene Lösung |
| Abmeldelink je Abonnent oder global abschaltbar | übernommen, gilt im Fork auch für die Gruppenwahl |
| Schalter für die Indexierung durch Suchmaschinen | übernommen, `robots.txt` sperrt im Fork das Abrufen nicht |
| Empfänger je Meldung wählen (Abonnentengruppen) | eigene Lösung nach dem Vorbild des Originals. Die Dienstgruppenwahl der Abonnenten heißt im Fork `serviceGroups` |
| Akzentfarbe und eigenes CSS | übernommen, das CSS in einem Textfeld statt im Code-Editor, der von einem fremden Server geladen würde. Die helle Akzentfarbe gilt nur im hellen Design, im Original auch im dunklen |
| Statusnamen umbenennen („Status Labels“) | übernommen. Im Fork haben die Felder keinen Vorgabewert, ein leeres Feld zeigt den Text der Sprachdatei |
| Öffentliche Seiten aus Blöcken | fehlt |
| Vereinfachte Formulare für Störung und Wartung („More options“) | übernommen. Der Assistent des Forks bleibt daneben bestehen |

Die Versionsnummer im Fork bleibt bei 0.6.0. Neue Änderungen des Originals kommen mit der nächsten Version hinzu und werden hier nachgeführt.
