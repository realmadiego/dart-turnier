# Dart-Turnier-Website
Website für ein Dartturnier mit 30–40 Spielern und bis 8 Boards. Sprache: Hochdeutsch, Schweizer Schreibweise (ss statt ß).

## Dateien
- `turnier.js`: reine Turnierlogik ohne Oberfläche (Spielplan, Tabelle, Setzliste, Board-Belegung, Zeitschätzung)
- `index.html`: Website (Seiten über `#start`, `#live`, `#gruppen`, `#ko`, `#spielplan`, `#regeln`, `#leitung`, `#beamer`) und Datenspeicher
- `speicher.js`: öffentlicher Speicher über Supabase (Lesen, Schreiben, Anmeldung), nur aktiv mit ausgefüllter `konfig.js`
- `konfig.js`: Adresse und öffentlicher Schlüssel von Supabase, Link für den QR-Code
- `supabase.sql`: Tabellen und Zugriffsregeln
- `qr.js`: QR-Code als SVG, ohne Bibliothek
- `test.js`: Simulation von 300 Turnieren, Start mit `node test.js`
- `VEROEFFENTLICHEN.md`: Anleitung für den öffentlichen Link

## Modus
- Gruppen: 501 Single Out, 1 Leg, jeder gegen jeden
- K.-o.: 501 Single Out, Best of 3; ab Halbfinal Double Out
- Gleichstand: Siege, (Leg-Differenz bei Best of 3), Direktbegegnung, tiefere Restpunkte, Ausbullen (Knopf «Bull gewonnen», bei drei Spielern nacheinander: zuerst der Beste)

## Restpunkte
Bei Gruppenspielen mit 1 Leg wird das Resultat direkt auf der Board-Karte erfasst: Sieger antippen, Restpunkte des Verlierers (1–501) eintragen, speichern. Korrekturen laufen über den Spielplan (Dialog `result()`).

## Website-Angaben
Datum, Beginn, Ort, Startgeld, Kontakt und Text stehen in `S.info`, der Name in `S.name`. Die Leitung bearbeitet sie im Formular `webform()`. Leere Angaben werden nicht angezeigt. «Turnier zurücksetzen» lässt sie stehen.

## Daten
Der ganze Stand liegt in einem Dokument (`turnier/aktuell`). Spiele werden daraus abgeleitet, gespeichert sind nur Resultate. Eine Person führt die Resultate: Schreiben zwei gleichzeitig, gewinnt die letzte Speicherung.

## Zwei Betriebsarten
- `konfig.js` leer: Live-Speicher von claude.ai (`window.claude.use("db")`), nur für angemeldete Personen. Fehlt er, bietet die App den lokalen Modus an.
- `konfig.js` ausgefüllt: Supabase. Lesen für alle (Abfrage alle 3 Sekunden), Schreiben nur für Konten in der Tabelle `leitung`. Die Regel steht in `supabase.sql`, die Oberfläche blendet nur aus.

Beide Speicher haben dieselbe Schnittstelle: `ref.set()` und `ref.onSnapshot()`. `S.rev` zählt Änderungen, `S.w` kennzeichnet das schreibende Gerät.

## Design
Schrift Archivo (breit für Titel), Dartscheiben-Rot, schwarze Board-Karten, Grün nur für Sieger und Weiterkommen. Hell und Dunkel über `light-dark()`. Die Beamer-Ansicht muss bei 1920×1080 mit 8 Boards und Fünfergruppen ohne Scrollen passen.
