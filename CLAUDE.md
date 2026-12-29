# dartduell
Website und App «dartduell» für ein Dartturnier mit 30–40 Spielern und bis 8 Boards. Sprache: Hochdeutsch, Schweizer Schreibweise (ss statt ß).

## Dateien
- `turnier.js`: reine Turnierlogik ohne Oberfläche (Spielplan, Tabelle, Setzliste, Board-Belegung, Zeitschätzung)
- `index.html`: Website (Seiten der Website über `#start`, `#turniere`, `#kontakt`, für den Betreiber `#verwalten`; Seiten eines Turniers über `#turnier` mit Regeln, `#spielplan`, `#gruppen`, `#ko` (im Menü «Turnierbaum»), `#resultate`, `#board`, `#leitung`, `#beamer`; `#live` und `#regeln` leiten weiter) und Datenspeicher
- `speicher.js`: öffentlicher Speicher über Supabase (Lesen, Schreiben, Anmeldung), nur aktiv mit ausgefüllter `konfig.js`
- `konfig.js`: Adresse und öffentlicher Schlüssel von Supabase, Link für den QR-Code
- `supabase.sql`: Tabellen und Zugriffsregeln
- `supabase-turniere.sql`: mehrere Turniere, Zugang für Veranstalter und Turnier-Code für Spieler, als Datenbankfunktionen mit eigener Prüfung
- `supabase-push.sql`: Benachrichtigungen, Versand direkt aus der Datenbank
- `rechner.js`: Dart-Rechner ohne Oberfläche (Rest, Überwerfen, Double Out, Legs, Schnitt, Finish-Vorschlag)
- `manifest.webmanifest`, `sw.js`, `icons/`: installierbare App mit Zwischenspeicher (nur mit ausgefüllter `konfig.js` aktiv)
- `qr.js`: QR-Code als SVG, ohne Bibliothek
- `test.js`: Simulation von 300 Turnieren, Start mit `node test.js`
- `VEROEFFENTLICHEN.md`: Anleitung für den öffentlichen Link

## Modus
- Gruppen: 501 Single Out, 1 Leg, jeder gegen jeden
- K.-o.: 501 Single Out, Best of 3; ab Halbfinal Double Out
- Gleichstand: Siege, (Leg-Differenz bei Best of 3), Direktbegegnung, tiefere Restpunkte, Ausbullen (Knopf «Bull gewonnen», bei drei Spielern nacheinander: zuerst der Beste)
- K.-o.-Plätze: nur 2, 4, 8, 16, 32 und höchstens so viele wie Spieler (`koOpt`). Freilose sind bewusst nicht vorgesehen.
- Jede Spielerzahl ist möglich. `T.suggest()` wählt 1, 2, 4 oder 8 Gruppen und doppelt so viele K.-o.-Plätze: Aus jeder Gruppe kommen 2 weiter, Gruppen unterscheiden sich höchstens um eine Person. `T.fair()` beurteilt auch eigene Einstellungen (angezeigt unter `#leitung`)

## Mehrere Turniere
Jedes Turnier hat die Adresse `?t=NAME` und eigene Zeilen in `turnier`: `t-NAME`, `logo-NAME`, `sponsoren-NAME`. Das erste heisst `aktuell` (`logo`, `sponsoren`). Die Zeile `seite` enthält das Impressum. Ohne `?t` ist die Seite das Portal (`portal()`), `#turniere` zeigt alle Turniere, `#kontakt` wirbt für eigene Turniere (Anfrage per `mailto:`), `#verwalten` ist die Verwaltung für den Betreiber. Ein Wechsel lädt die Seite neu; `localStorage` trägt bei weiteren Turnieren den Namen als Vorsatz (`NS`).
Rechte: `chef` ist der Betreiber (Tabelle `leitung`), `edit` heisst, dass das Gerät dieses eine Turnier leitet. Veranstalter erhalten dafür den geheimen Link `?t=NAME#leitung=SCHLÜSSEL`; geschrieben wird über `leitung_speichert()`. `multi` ist `false`, solange `supabase-turniere.sql` nicht ausgeführt ist, dann läuft alles wie mit einem Turnier.
Jeder Stand aus dem Netz geht durch `T.sauber()`: Veranstalter könnten sonst über Kennungen oder Einstellungen fremden Code einschleusen. Freier Text ist nur in `name`, `info` und Spielernamen erlaubt und wird mit `esc()` ausgegeben. Neue Textfelder dort nachtragen.

## Beamer und Sponsoren
`V.beamer` zeigt links die Boards, rechts im Wechsel (`folien()`) Gruppen, Turnierbaum und auf Wunsch die Sponsoren gross. `passend()` verkleinert die Schrift, bis alles ohne Scrollen passt. Höchstens 10 Logos; `S.info.spons` enthält nur die Fassung, `S.info.sponsart` die Anzeige. Hell oder dunkel: `S.info.bfarbe`, am Gerät übersteuerbar (`bhell()`), Farben darum über `light-dark()`.

## Sicherung und Pausenschutz
`sichern()` und `einlesen()` (Leitung, Bereich Turnier) speichern und ersetzen ein Turnier samt Logo und Sponsoren als JSON-Datei; beim Einlesen gelten dieselben Prüfungen wie für Daten aus dem Netz. `.github/workflows/wach.yml` liest täglich aus der Datenbank, damit Supabase das Gratis-Projekt nicht pausiert, und meldet einen Ausfall per E-Mail von GitHub.

## Online-Anmeldung
Seite `#anmelden` (öffentliches Formular), Leitung im Bereich «Anmeldung» (`anmeldekarte()`), Datenbank `supabase-anmeldung.sql`. Kontaktdaten liegen nur in der Tabelle `anmeldung`, nie im öffentlichen Stand; dort stehen bloss die Einstellungen (`S.info.an`, `anmax`, `anbis`, `anmail`, `antel`, `anfrage`), die `anmeldung_neu()` prüft. `anfrage` ist der Titel des freien Felds (Vorgabe «Bemerkungen»), leer heisst kein Feld. Nur in der Oberfläche: `antext` (Infotext), `anlogo` und `anspons` (`'0'` blendet Logo oder Sponsoren aus). Offen nur vor dem Auslosen, das Auslosen schliesst sie. Nach zwölf Monaten löscht `anmeldung_stand()` alte Einträge, `wach.yml` ruft es täglich auf. Die Sicherung enthält keine Anmeldungen.

## Plauschgruppe
Mit `S.extra` ist die letzte Gruppe eine Plauschgruppe: jeder gegen jeden, eigene Rangliste, nie in `T.ranking()` und damit nie im K.-o. Ihre Spiele tragen `x` und laufen während der K.-o.-Phase weiter (`T.matches()`); sie halten den Start der K.-o.-Phase nicht auf. `T.zahl()` zählt nur die übrigen Gruppen. `champ()` ist der Turniersieger, `aus1()` heisst, dass wirklich alles gespielt ist. Auswahl in der Vorbereitung über `D.extra` (Namen). `spiel_gegner()` in SQL kennt dieselbe Regel, `fassung()` zeigt, ob die Datenbank nachgeführt ist.

## Eingabefelder
Felder, die beim Tippen schon `change` auslösen (Datum, Zahl), speichern mit `change(fn, true)`: ohne Neuzeichnen, sonst verliert das Feld den Fokus. Datumsfelder bekommen `DATUM` (vierstelliges Jahr) und `heute()` als Vorgabe; Zwischenwerte prüft `datumOk()`.

## Restpunkte
Bei Gruppenspielen mit 1 Leg wird das Resultat auf der Eingabekarte (`eingabe()`, Seite `#resultate`) erfasst: Sieger antippen, Restpunkte des Verlierers (1–501) eintragen, speichern. Korrekturen laufen über den Spielplan (Dialog `result()`).

## Turnier-Code
Geräte ohne Anmeldung speichern mit dem Code über `spieler_speichert()`. Die Funktion nimmt nur neue Resultate laufender Spiele, die Belegung frei gewordener Boards und den ersten 180er an und baut den neuen Stand selbst; das Gerät übernimmt ihn. Bei einem Konflikt gilt `T.ergaenze()` statt `T.merge()`. In der Oberfläche heisst das Recht `spieler`, `edit` bleibt der Leitung vorbehalten. Ändert sich der Aufbau von `S.res`, `S.live`, `S.e180` oder der Spiel-IDs, muss `spieler_speichert()` angepasst und im SQL-Editor neu ausgeführt werden.
Der Code hat drei Buchstaben und eine Zahl; `code_stimmt()` sperrt darum einen Anschluss nach 30 falschen Versuchen für 15 Minuten.

## Erster 180er
`S.e180` = `{p, m, t}` (Spieler, Spiel, Zeit). Der Rechner erkennt 180er (`spiel().max`), `max180()` zeigt beim ersten die grosse, danach nur eine kleine Animation. Gespeichert wird der erste nur auf einem Gerät der Leitung oder mit Turnier-Code; andere Geräte merken sich in `localStorage` (`dart:e180`), dass sie ihn schon gefeiert haben. Von Hand änderbar im Feld unter dem Turnierbaum. Ein Auslosen oder Zurücksetzen leert das Feld.

## Meine Spiele und Benachrichtigungen
Der gewählte Name liegt auf dem Gerät (`dart:ich` mit Turnier-ID; bei einem neuen Turnier zählt der Name). `zeitplan()` schätzt die Startzeiten. Kommt ein neues Spiel in `S.live`, schickt der Trigger `push_melde` ein leeres Web-Push-Zeichen (pg_net, VAPID-Signatur in SQL). `sw.js` liest den Stand selbst und formuliert den Text. Der geheime Schlüssel bleibt im Schema `push`. Ändern sich Spiel-IDs, `S.live` oder `S.tid`, muss das SQL angepasst werden. Auf dem iPhone geht Push nur in der installierten App.

## Simulation
Unter Leitung, live (`simSchritt`, nur solange die Seite offen ist) oder ganze Phase auf einmal (`dice`). Erfundene Resultate tragen `sim: true` und lassen sich einzeln wieder löschen (`simweg`).

## Fehlende Resultate
`S.seit` hält fest, seit wann ein Spiel am Board steht (gepflegt in `T.fill()`). Überfällig (roter Rand auf der Eingabekarte) ab dem Anderthalbfachen der geplanten Dauer (`cfg.min` pro Leg). `fehlt()` weist auf der Seite Leitung darauf hin.

## Website-Angaben
Datum, Beginn, Ort, Startgeld, Kontakt und Text stehen in `S.info`, der Name in `S.name`. Die Leitung bearbeitet sie im Formular `webform()`. Leere Angaben werden nicht angezeigt. «Turnier zurücksetzen» lässt sie stehen.

## Logo oder Bild
Hochgeladen unter «Leitung», im Browser verkleinert (`bildKlein`). Es liegt in `turnier`, Zeile `logo` (weitere Turniere `logo-NAME`), nie im Stand selbst. `S.info.bild` enthält nur die Fassung; ändert sie sich, holt jedes Gerät das Bild einmal und merkt es sich (`dart:bild`).

## Impressum und Datenschutz
`#impressum` und `#datenschutz` (Objekt `RECHT`), verlinkt in der Fusszeile. Betreiberangaben (`bname`, `bstr`, `bort`) stehen in der Zeile `seite`, vor dem Umzug in `S.info` (`bt()`). Die E-Mail ist überall `KMAIL`. Der Text muss zum Verhalten der Seite passen: Keine fremden Schriften, Skripte oder Statistikdienste einbinden, ohne ihn nachzuführen. Die Schrift liegt deshalb in `fonts/`.

## Adresse
Die Seite läuft über GitHub Pages unter `dartduell.ch` (Datei `CNAME`, nicht löschen). DNS liegt bei Hostfactory. Die alte Adresse unter `realmadiego.github.io` leitet weiter.

## Suchmaschinen
Titel, Beschreibung, Vorschaubild (`icons/teilen.jpg`, 1200×630) und JSON-LD stehen im Kopf von `index.html`, dazu `robots.txt`, `sitemap.xml` und `404.html`. Alles hinter `#` zählt für Suchmaschinen als eine Seite. Das aktuelle Turnier trägt `data-nosnippet`, damit keine Spielernamen im Suchtext stehen.

## Daten
Der ganze Stand eines Turniers liegt in einem Dokument. Spiele werden daraus abgeleitet, gespeichert sind nur Resultate. Mit Supabase dürfen mehrere Geräte gleichzeitig Resultate speichern: `speicher.js` schreibt nur auf die zuletzt gelesene Version, bei einem Konflikt überträgt `T.merge()` die eigenen Änderungen auf den neuen Stand. Auf claude.ai gewinnt weiterhin die letzte Speicherung.

## Spielen
`#board` (im Menü «Spielen») zeigt nur das auf dem Gerät gewählte Board mit Dart-Rechner. Die Eingaben liegen bis zum Speichern in `localStorage` (`dart:spiele`). Mit Supabase ist die Seite gesperrt (`gesperrtOhneCode()`, `sperrseite()`), bis das Gerät als Leitung angemeldet ist oder den Turnier-Code eingegeben hat.

## Veröffentlichen
Bei Änderungen an JavaScript-Dateien die Nummer `?v=` in `index.html` und in `sw.js` (`SPEICHER`, `DATEIEN`) erhöhen, sonst mischen Browser alte und neue Dateien.

## Zwei Betriebsarten
- `konfig.js` leer: Live-Speicher von claude.ai (`window.claude.use("db")`), nur für angemeldete Personen. Fehlt er, bietet die App den lokalen Modus an.
- `konfig.js` ausgefüllt: Supabase. Lesen für alle (Abfrage alle 3 Sekunden), Schreiben nur für Konten in der Tabelle `leitung`. Die Regel steht in `supabase.sql`, die Oberfläche blendet nur aus.

Beide Speicher haben dieselbe Schnittstelle: `ref.set()` und `ref.onSnapshot()`. `S.rev` zählt Änderungen, `S.w` kennzeichnet das schreibende Gerät.

## Design
Marke «dartduell», immer und überall klein geschrieben, auch am Satzanfang. Zeichen `marke()`: zwei verschobene Halbkreise (zwei D, geteilte Dartscheibe). Schrift Geist, enge Titel. Schwarzer Kopf mit geteilter Scheibe `duell()`, Rot `#e0162b` als Akzent, helle Board-Karten (dunkel nur am dunklen Beamer), Grün nur für Sieger, Weiterkommen und «Läuft jetzt». Hell und Dunkel über `light-dark()`. Die Startseite gehört dartduell und zeigt höchstens ein Turnier, alle stehen auf `#turniere`. Die Bilder `icons/zeigt-*.webp` sind Bildschirmfotos mit erfundenen Namen; bei grösseren Änderungen am Aussehen neu aufnehmen. Sein Name (`S.name`) steht gross auf `#turnier`. Die Beamer-Ansicht muss bei 1920×1080 mit 8 Boards und Fünfergruppen ohne Scrollen passen.
