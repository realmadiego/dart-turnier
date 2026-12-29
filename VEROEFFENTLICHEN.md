# Öffentlicher Link ohne Login

Zuschauer öffnen den Link oder scannen den QR-Code am Beamer. Nur die Leitung meldet sich an.

1. **Supabase-Projekt anlegen** auf supabase.com, am besten mit Region Zürich oder Frankfurt.
2. **Tabellen anlegen:** Im SQL-Editor den Inhalt von `supabase.sql` einfügen und ausführen.
3. **Konto für die Leitung anlegen:** Unter Authentication einen Benutzer mit E-Mail und Passwort hinzufügen und als bestätigt markieren. Danach im SQL-Editor freischalten:
   ```sql
   insert into public.leitung select id from auth.users where email = 'DEINE@ADRESSE.ch';
   ```
   Kommt später jemand dazu, wiederholst du diesen Schritt.
4. **Schlüssel eintragen:** In `konfig.js` die Projekt-Adresse und den öffentlichen Schlüssel («anon» oder «publishable») eintragen. Der Schlüssel «service_role» oder «secret» darf nie in diese Datei, denn er umgeht alle Regeln.
5. **GitHub Pages einschalten:** Die Änderung an `konfig.js` ins Repository speichern. Dann im Repository unter Settings → Pages als Quelle «Deploy from a branch» wählen, Branch `main`, Ordner `/ (root)`. Im Gratis-Konto geht das nur, wenn das Repository öffentlich ist. Nach wenigen Minuten zeigt GitHub dort die Adresse an. Jede Änderung auf `main` erscheint danach von selbst.
6. **Vor dem Turnier ausprobieren:** Unter «Leitung» anmelden, bei «Simulation» die Live-Simulation starten und am Handy ohne Anmeldung mitschauen. Danach «Turnier zurücksetzen».
7. **Mehrere Turniere, Zugänge und Turnier-Code:** Im SQL-Editor den Inhalt von `supabase-turniere.sql` einfügen und ausführen. Danach legst du unter «Verwalten» Turniere an. Unter «Leitung», «Zugänge» erstellst du den Turnier-Code für Spieler und kopierst den geheimen Link für den Veranstalter. Logos von Sponsoren kommen unter «Leitung», «Beamer» dazu.
8. **Logo oder Bild (freiwillig):** Unter «Leitung» ein Bild auswählen. Fehlt in der Datenbank der Platz dafür, zeigt die Seite dort die Zeile, die du einmal im SQL-Editor ausführst.
9. **Benachrichtigungen (freiwillig):** Im SQL-Editor den Inhalt von `supabase-push.sql` einfügen und ausführen. Danach können Spieler auf der Seite «Turnier» eine Meldung einschalten, wenn sie dran sind.
10. **Online-Anmeldung (freiwillig):** Im SQL-Editor den Inhalt von `supabase-anmeldung.sql` einfügen und ausführen. Danach öffnest du die Anmeldung unter «Leitung», «Anmeldung» und verschickst den Link.

Gut zu wissen:
- Die Namen der Spieler sind für alle sichtbar, die den Link haben.
- Mehrere angemeldete Geräte können gleichzeitig Resultate speichern, zum Beispiel eines pro Board.
- Wer als Leitung angemeldet ist, darf alles, auch das Turnier zurücksetzen. Melde nur Geräte an, die du im Blick hast.
- Gratis-Projekte pausieren bei Supabase nach längerer Inaktivität. Öffne das Projekt am Vortag und prüfe, ob es läuft.
