# Plan: Aus „Flyer“ wird „Werbung“

Stand: 2026-12-22. Phase A und B sind umgesetzt (siehe dort), Phase C ist zurückgestellt. Der Plan vom 14.12.
steht darunter; was sich seitdem geändert hat, ist als „überholt“ markiert.

**Entscheidungen (14.12.):** Kampagnen-Versand durch Semmelpost (Phase C) ist **zurückgestellt**, bis Recht und Risiko
geklärt sind. Versand, falls er je kommt, nur für Inhaber:innen. Das Mail-Kontingent beträgt 300 Mails pro Tag für alle
Bäckereien zusammen. Anlasstexte gibt es auf Deutsch und Englisch. ~~**Keine hochgeladenen Fotos** in Vorlagen, wegen
Missbrauchsgefahr.~~ *Überholt am 16.12.:* Das Team lädt eigene Fotos hoch (höchstens 24, privat, nur über Functions,
siehe unten und README). Erste Umsetzung: Phase A und B.

## Ausgangslage

Der Reiter „Flyer“ (`src/verwaltung/Flyer.tsx`) druckt 4 × A6 oder einen A4-Aushang mit Name, Satz, Liefertagen,
Gebiet und QR-Code. Er liest nur die veröffentlichte Seite (`baeckereiSeiten/`), darf vom ganzen Team benutzt werden
und braucht keine Function. Das ist die richtige Grundlage: **Alles, was Werbung zeigt, kommt aus dem, was ohnehin
öffentlich ist.**

Was fehlt:

- keine Kanäle außer Papier,
- keine Möglichkeit, der Kundschaft zu schreiben (E-Mails gibt es nur als Bestätigung, Erinnerung, Abo),
- keine Erfolgsmessung: Die Bäckerei sieht nicht, ob der Flyer oder Instagram Bestellungen bringt.

## Recherche: Was bringt einer Bäckerei mit Hauszustellung etwas?

Die Quellen sind überwiegend Ratgeber und Anbieterblogs, keine Studien. Zahlen zu Posting-Frequenzen oder
Öffnungsraten haben wir nicht belastbar gefunden und planen deshalb nicht damit.

| Kanal | Wofür | Aufwand für die Bäckerei | Was Semmelpost liefern kann |
| --- | --- | --- | --- |
| **Druck** (Flyer, Aushang, Schaufenster, Sackerl-Beileger) | Neukundschaft im Liefergebiet | gering | mehr Formate, Beileger in der Lieferung |
| **Instagram** (Story, Feed, Reels) | Stammkundschaft hält Kontakt; Stories für Tagesangebot, „ausverkauft“, Öffnungszeiten; Feed als Erinnerung; Standort-Tag für lokale Auffindbarkeit | mittel | Bildvorlagen im Hochformat (Story/Reel 9:16) und Feed (4:5, 1:1), Textvorschlag, Bio-Link |
| **Facebook** | lokale Gemeinschaft, Angebote, Gruppen im Ort | gering | gleiche Bilder, Text für Beitrag und Veranstaltung |
| **WhatsApp-Kanal** | Einbahn-Kanal, Follower bleiben anonym, kein Algorithmus, also Reichweite nur über eigene Kanäle; WhatsApp selbst nennt „tägliche Angebote beim Bäcker“ als Beispiel | gering, 2–3 Beiträge pro Woche reichen | Kurztexte zum Kopieren, QR-Code und Einladungslink zum Kanal auf Flyer und Zettel |
| **Google-Unternehmensprofil** | Wer „Bäckerei + Ort“ sucht, sieht Beiträge zu Neuigkeiten, Angeboten, Veranstaltungen | gering, einmal einrichten | Beitragstexte (kurz, mit Aufruf), Link mit Quelle |
| **E-Mail an die Kundschaft** | gehört der Bäckerei, kein Algorithmus; passt zu Bestellungen mit Liefertagen | mittel | Vorlagen, Empfängerliste mit Einwilligung, Versand über `mail/` |
| **Gemeinde, Vereine, Pfarrblatt, Gemeinde-App** | Reichweite im Ort | gering | druckfertiger Text und Logo |

Nicht empfohlen: Versand von Werbe-Mails durch Semmelpost (siehe Recht und Phase C), Online-Zahlung (steht gegen die Projektregeln), Kundenkonto, eigene Posting-Automatik zu Meta
(App-Review, Tokens, hoher Pflegeaufwand für wenig Nutzen, siehe „Später“).

Gemeinsamer Kern aller Kanäle: **ein Anlass, einmal formuliert, in mehreren Formen ausgegeben.**
Dieselben Anlässe tragen Flyer, Bild, Kurztext und E-Mail:

1. Neu im Sortiment / Saisonware (Krapfen, Allerheiligenstriezel, Weihnachtsgebäck, Osterpinze, Fastenbrezen)
2. Wir liefern jetzt auch nach … (neue PLZ im Liefergebiet)
3. Frühstücks-Abo („Jeden Samstag Semmeln“) – wirbt für das Abo
4. Feiertage und Betriebsurlaub (Schließzeiten gibt es schon in der Verwaltung)
5. Bestellschluss-Erinnerung („Heute bis 18 Uhr für morgen früh bestellen“)
6. Tagesangebot / ausverkauft / noch Plätze frei
7. „Wer backt hier?“ (Team, Hinter den Kulissen)
8. Danke und Bitte um Bewertung bei Google

## Recht (Österreich, `semmelpost.at`)

Wichtig für den E-Mail-Teil. Stand der Recherche: Zusammenfassungen der WKO; den Gesetzestext (TKG 2021 § 174 auf
RIS) haben wir nicht vollständig gelesen. **Vor dem Start muss das jemand mit Fachwissen prüfen.**

- E-Mail zu Werbezwecken braucht grundsätzlich die **vorherige Einwilligung** (§ 174 Abs. 1 TKG 2021), jederzeit widerrufbar.
- Die Ausnahme für bestehende Kundschaft ist eng (Adresse beim Kauf erhoben, ähnliche Produkte, Ablehnung schon bei der
  Erhebung möglich, Abmeldung in jeder Mail, Eintrag in der ECG-Liste der RTR sperrt auch hier).
- Werbe-Mails müssen **im Betreff als Werbung erkennbar** sein (§ 7 ECG). Strafen laut WKO bis 50.000 Euro.

**Entscheidung für den Plan:** Wegen dieser Pflichten (Einwilligungsnachweis, Abmeldung, Kennzeichnung, ECG-Liste,
Strafrahmen, Auftragsverarbeitung) ist für ein kleines Open-Source-Projekt der Versand durch Semmelpost **ein Risiko, das
erst nach Rechtsprüfung eingegangen wird**. Phase C ist deshalb zurückgestellt. Sollte sie kommen, dann nur auf
ausdrückliche Einwilligung, nicht auf die Kundenausnahme. Das ist einfacher zu erklären und zu belegen. Folgen:

- Bestätigungen, Erinnerungen und Abo-E-Mails bleiben, was sie sind (Vertragsabwicklung), und werden **nie** mit Werbung
  gemischt.
- Beim Bestellen kommt ein **nicht vorangekreuztes** Feld „Ab und zu Neuigkeiten der Bäckerei per E-Mail“ dazu.
  Gespeichert werden Zeitpunkt und Wortlaut der Einwilligung (Nachweis).
- Jede Kampagne trägt „Werbung:“ im Betreff und einen Abmelde-Link; Abmelden geht ohne Anmeldung.
- Wer sich abmeldet, bekommt nie wieder Werbung dieser Bäckerei, auch wenn er wieder bestellt, solange er nicht neu zustimmt.
- Eintrag im Impressum und Datenschutztext: Bäckerei ist Verantwortliche, Semmelpost Auftragsverarbeiter (Texte in
  `src/locales/*/recht.json` ergänzen, Auftragsverarbeitungsvertrag klären).

## Umbau der Oberfläche

Reiter „Flyer“ → **„Werbung“** (`/verwaltung/werbung`, alte Adresse `/verwaltung/flyer` leitet um). Darin vier Bereiche
als Unterreiter, jeder mit Vorschau, Texten zum Anpassen und einem klaren Ausgabeknopf:

1. **Drucken** – der heutige Flyer, dazu weitere Formate
2. **Social Media** – Bilder und Texte
3. **E-Mail-Vorlagen** – fertige Texte zum Kopieren in das eigene Mailprogramm der Bäckerei; Semmelpost sendet nichts
   und speichert keine Empfängerliste (Phase C, falls später, ersetzt das)
4. **Kanäle & Links** – Einladungslinks, QR-Codes, Quelle der Bestellungen

Rechte: Drucken und Social Media zeigen nur Öffentliches und bleiben für das ganze Team offen (wie heute der Flyer).
Sollte Phase C kommen: eigenes Recht `kundschaft` in `src/shared/rechte.ts`, **nur Inhaber:in**, weil damit Adressen
verwendet werden.

## Phasen

### Phase A – Fundament und Druck ✅ umgesetzt (14.12.)

Stand: Der Reiter heißt „Werbung“ (`/verwaltung/werbung`, `/verwaltung/flyer` leitet um). Der Anlass-Baukasten
(`src/shared/anlaesse.ts`: Bäckerei vorstellen, Abo, Neu im Sortiment, neues Liefergebiet, Betriebsurlaub) füllt
Überschrift und Satz in der oben gewählten Sprache. Formate: Flyer (4 × A6), Aushang (A4), Plakat (A3), Karte
(10 × 85 × 55 mm). Der QR-Code führt auf die blanke Adresse (`https://kornblume.semmelpost.at`).

**Verworfen (16.12.): Quelle im Link.** Ein Anhängsel wie `?q=flyer` sah für die Kundschaft kryptisch aus und lenkte
von der Adresse ab, die sie sich merken soll. Links, QR-Codes und Vorlagen tragen deshalb keine Quelle mehr, Bestellungen
speichern keine, und die Auswertung zeigt keine Herkunft. Unterreiter gibt es erst mit Phase B (heute wäre es einer).
Abweichend vom ersten Entwurf: Beileger und Gutschein entfallen (ein A6-Flyer lässt sich ebenso beilegen, ein Gutschein
bräuchte ein Rabattsystem).

Ursprünglicher Entwurf:

- Reiter umbenennen, Unterreiter, Weiterleitung. Texte in `de` und `en`.
- **Anlass-Baukasten** `src/shared/anlaesse.ts` (rein, ohne React): Anlass → Titel, Kurztext, Langtext,
  Hashtags, aus der veröffentlichten Seite (Name, Ort, Liefertage, PLZ, Produkte, Schließzeiten). Mit Tests.
  Texte in der Sprache der Bäckerei, nicht der Oberfläche (wie der Flyer heute).
- Weitere Druckformate aus dem vorhandenen Flyer-Aufbau: **Türanhänger/Sackerl-Beileger** (Abo-Werbung, zum Mitliefern),
  **Schaufenster-Plakat A3**, **Tischaufsteller**, **Visitenkarte mit QR**, **Gutschein „erste Lieferung“** (nur Text, kein
  Rabattsystem; Einlösen weiterhin an der Tür).
- **Quelle der Bestellung messen:** Link-Parameter `?q=flyer|instagram|facebook|whatsapp|google|mail`. Die
  Function `bestellen` übernimmt nur Werte aus einer festen Liste und speichert sie an der Bestellung (Regeln und
  Test anpassen), „Auswertung“ zeigt Bestellungen pro Quelle. Das beantwortet „Bringt der Flyer etwas?“.
  Der QR-Code auf dem Flyer trägt künftig `?q=flyer`.

### Phase B – Social Media (nur Browser) ✅ größtenteils umgesetzt (14.12.)

Stand: Der Reiter „Werbung“ hat zwei Bereiche, „Drucken“ und „Social Media“; Anlass, Überschrift und Satz gelten für
beide. Bilder (Story/Reel 9:16, Feed 4:5; das ursprünglich geplante Quadrat 1:1 gibt es nicht – `BILDFORMATE` in `src/lib/bild.ts`) zeichnet `src/lib/bild.ts` im Browser auf ein Canvas, ohne Fotos,
Logo und Upload; Download als PNG, am Handy „Teilen…“ über die Web-Share-API.

**Umbau (16.12.): fertige Beiträge statt Texte.** Die Beitragstexte je Kanal, der Link für die Bio und die Links mit
Quelle sind entfernt – sie brachten nichts. „Social Media“ zeigt jetzt eine Galerie: pro Anlass ein fertiges Bild
(Zustellung, Erinnerung vor dem Bestellschluss, Abo, neu im Sortiment, neuer Liefertag, neues Liefergebiet,
Betriebsurlaub, Bewertung), in 4:5 oder 9:16, mit einem Klick heruntergeladen oder am Handy geteilt.

- Inhalt: `src/shared/beitraege.ts` (rein, getestet). Pro Bild eine Überschrift mit wenigen Wörtern, höchstens zwei Zeilen
  Fakten, die blanke Adresse. Texte in `social.beitrag.<art>`.
- Zeichnen: `src/lib/bild.ts`, ein Layout für alles: Foto randlos oben, darunter ein Band in der Farbe der Bäckerei mit
  Dachzeile (gesperrtes Etikett), Überschrift, einer Zeile Fakten und der Fußzeile mit Logo, Name und Adresse. Text liegt
  nie auf der Ware; eine Schriftfamilie, keine Stempel, Daten von Festen stehen in der Dachzeile.
- Foto (17.12.): Jeder Beitrag zeigt ein Foto. Das Team legt unter „Eure Fotos“ eigene ab und wählt unter jedem Beitrag,
  welches er zeigt, oder lädt direkt dort eins hoch. Die Fotos liegen in Storage unter `fotos/<bäckerei>/<platz>.jpg`
  (`services/fotos.ts`): jedes Format, das sich lesen lässt, auch HEIC vom iPhone (`lib/bildLesen.ts`, Decoder wird erst
  dann nachgeladen); verkleinert auf 1800 px, als JPEG ohne Metadaten, nicht öffentlich. Beim Hochladen zeigt ein
  Balken, welches Foto gerade vorbereitet oder zu wie viel Prozent hochgeladen ist. Der Browser greift auf
  `fotos/` in Storage gar nicht zu (storage.rules: zu). Auflisten, lesen, hochladen und löschen gehen über die
  Functions `fotosAuflisten`, `bildLaden`, `fotoHochladen` und `fotoLoeschen` (`functions/src/fotos.ts`): Sie prüfen
  Mitgliedschaft, JPEG, Größe und wählen den freien Platz (0–23, nie überschreiben). Zuerst lud der Browser direkt
  hoch – das hing in Produktion an Bucket-Variable, Regel-Deploy, Zugriff der Regeln auf Firestore und App Check, und
  jede Panne kam als dasselbe „unauthorized“ an. Kann der Browser ein JPEG nicht verkleinern, geht es unverändert
  hoch, wenn es klein genug ist (wie in 0815 Memories). Fehler zeigen ihren Grund oder wenigstens den Code.
  Welcher Beitrag welches Foto zeigt, merkt sich jedes Gerät selbst.
  Ohne eigenes Foto zeigt jeder Beitrag ein Beispielfoto zu
  seinem Motiv (`MOTIVE` in `shared/beitraege.ts`, Dateien in `public/beispielfotos/`, Quellen in `docs/BEISPIELFOTOS.md`),
  gekennzeichnet als „Beispielfoto – zeigt nicht euer Gebäck“. Die gezeichneten Gebäcke sind weg: Die Prüfer lasen sie
  als Clipart und deckelten die Beiträge bei 5–6, und sie gefielen nicht.
- Farbe: vorgeschlagen ist immer die Farbe der Bäckerei (`lesbar()` dunkelt sie für Kontrast ab), umschaltbar auf
  Vorschläge oder eine freie Farbe; gespeichert wird nichts.
- Logo: ebenfalls über `bildLaden` (Symbol, sonst Logo). Ohne Logo steht in der Fußzeile nur der Name.
- Saison-Beiträge: die Feste der nächsten zehn Wochen aus dem Werbekalender, dazu eine Karte für jedes andere Fest;
  „Vorlage ansehen“ im Kalender springt zum passenden Beitrag. Jedes Fest hat sein Motiv (Krapfen, Osterpinze,
  Allerheiligenstriezel, Kipferl zu Martini, Stollen im Advent, Lebkuchen zum Nikolaus, Vanillekipferl, …).
- Beispielfotos statt KI-Bildern: Text in KI-Bildern ist unzuverlässig, und es kämen laufende Kosten, ein Schlüssel und
  ein Auftragsverarbeiter dazu. Ein fremdes Foto ist nicht das Gebäck der Bäckerei – deshalb steht unter jedem
  Beispielfoto, dass es eines ist, und die Seite lädt bei jedem Beitrag zum eigenen Foto ein.

**Prüfung gegen echte Beiträge (16.12.).** Die Beiträge wurden in vier Runden blind zwischen echten Posts bewertet:
57 Beiträge von 14 Bäckereien (Sailer, Anker, Der Mann, Schwarz, Schmidt, Voigt, Merzenich, Levain, Milk Bar,
GAIL's, Lune, Crosstown, Poilâne, Birley), anonymisiert und gemischt, von drei Prüfer-Agenten mit unterschiedlicher
Rolle nach einem Raster aus zwölf Kriterien (Produktbild, Botschaft in zwei Sekunden, Textmenge, Hierarchie, Schriften,
Kontrast, Text nicht auf der Ware, Weißraum, Format-Sicherheit, Marke, Konkretheit, Bildqualität) und einer Gesamtnote.
Die Referenzbilder liegen nicht im Repo. 
Ergebnis (Runde 4, Gesamtnote 1–10, Mittel der drei Prüfer; K = Mittel der zwölf Kriterien 1–5):

| | Gesamt | K |
| --- | --- | --- |
| Milk Bar | 7,75 | 4,34 |
| Levain | 7,04 | 4,09 |
| GAIL's | 6,83 | 3,78 |
| Birley | 6,75 | 3,83 |
| Sailer | 6,72 | 3,99 |
| **Semmelpost mit eigenem Foto** | **6,56** | **4,34** |
| Crosstown, Lune, Poilâne | 5,67–6,00 | 3,58–3,78 |
| **Semmelpost ohne Foto** | **5,47** | **4,07** |
| Merzenich, Schwarz, Voigt, Anker, Der Mann, Schmidt | 3,39–5,44 | 2,92–3,79 |

Verlauf der Gesamtnote der eigenen Beiträge: 4,8 (Runde 2) → 6,0 (Runde 3) → 5,8 (Runde 4, mit Foto 6,6).
Behoben wurde, was die Prüfer bemängelten: Salz der Brezel sah wie Ankerpunkte aus, Krapfen und Osterpinze unkenntlich,
Liefertage auf Fest-Beiträgen, Wiederholungen, Shop-Adresse unter der Bitte um eine Google-Bewertung, Textkarte und
Stempel auf dem Gebäck, einzelne Wörter in der letzten Zeile, zu viel Nebentext.

Was bleibt: Die Vorlage selbst ist in Hierarchie, Kontrast, Platzierung und Konkretheit bei allen Prüfern vorn. Den
Abstand nach oben macht das Foto: Mit Testfotos aus einer Bilddatenbank lagen die Beiträge auf dem Niveau von Sailer,
Birley und GAIL's; Kritik betraf fast nur noch den Stock-Look der Testfotos. Ohne Foto deckeln die Zeichnungen das
Ergebnis (Produktbild und Bildqualität). Deshalb lädt die Seite bei jedem Beitrag zum eigenen Foto ein.

Runde 5 (nur Beiträge ohne Foto, gegen je zwei Posts pro Bäckerei): Gebäck mit Licht, Schatten und braunen statt
schwarzen Umrissen hob die Beiträge ohne Foto von 5,5 auf 5,7 (Bildqualität 3,0 → 3,2), knapp unter Sailer (6,0) und vor
Schwarz, Voigt, Merzenich, Schmidt, Anker und Der Mann. Die Referenzbilder bekamen in beiden Runden fast dieselben Noten,
die Prüfer waren also gleich streng. Mehr ist ohne Foto kaum zu holen: Das Produktbild bleibt bei Zeichnungen bei 2 von 5.

Runde 6 und 7 (Beiträge mit Foto, gegen 20 Posts von 14 Bäckereien und die nackten Testfotos ohne Vorlage): In Runde 6
lag das Foto mit Farbband bei 6,5, das randlose Foto mit Text darauf bei 5,8 und das nackte Foto bei 5,9 – das randlose
fiel deshalb weg. Die Prüfer nannten als Abstand zu 8–9: drei Schriften (Handschrift als Dachzeile), aufgesetztes
Logo-Schild und Zickzack-Stempel, leere Fläche unten in der Story. Seither hat der Foto-Beitrag eine Schriftfamilie
(Dachzeile als gesperrtes Etikett), keinen Stempel, und Logo, Name und Adresse stehen als Fußzeile im Band.
Runde 7: Semmelpost mit Foto 6,9 (K 4,47, nach Milk Bar das höchste Kriterienmittel), nacktes Foto 6,3; Milk Bar 8,3,
Levain 7,8, Birley 7,5, Poilâne 7,3, GAIL's und Lune 7,2, Sailer 6,3. Mit einem scharfen, gut ausgeleuchteten Brotfoto
gaben alle drei Prüfer 8, mit einem weichen, gelbstichigen Semmelfoto alle drei 6. Die Vorlage trägt also bis 8; was
darüber und darunter entscheidet, ist das Foto. Deshalb gibt die Seite beim Foto-Knopf Hinweise für ein gutes Bild.

Runde 8 (Beiträge ohne Foto, dieselben 20 echten Posts, dazu vier Beiträge im alten Stil): Dieselbe Etikett-Zeile und
Fußzeile wie beim Foto, ohne Stempel und ohne Handschrift. Die neuen Grafiken kamen auf 5,5 (K 4,24, nach Milk Bar,
Birley und Poilâne das höchste Kriterienmittel), dieselben Beiträge im alten Stil auf 5,0; alle drei Prüfer nannten
Handschrift und Stempel als Grund. Milk Bar 7,5, Birley 7,3, Levain und Lune 7,2, GAIL's 7,0, Sailer 6,0, Merzenich 5,0,
Voigt, Anker, Schwarz, Schmidt und Der Mann 3,0–4,7. Die Grenze bleibt die Zeichnung: Ohne Foto deckeln die Prüfer bei 6.

**Kanal-Links (14.12.):** „Auftritt“ hat den Abschnitt „Eure Kanäle“ (`kanaele` an der Bäckerei, Recht „auftritt“). Jeder Link
darf nur zu seinem Anbieter führen (https, kein Weiterleitungs-Endpunkt wie `google.com/url`); die Muster stehen in
`src/shared/kanaele.ts` und `firestore.rules` und werden im Spiegel noch einmal angewendet. Sie erscheinen als „Folgt
uns“ in der Fußzeile des Zettels (`rel="noopener noreferrer nofollow ugc"`), als Zeile auf Flyern (Instagram, Facebook) und
liefern den Google-Link für den neuen Anlass „Bewertung erbitten“ (nur digital, nicht für Papier).

**Kalender (14.12.):** Vierter Bereich „Kalender“ (`src/shared/werbekalender.ts`): Saison und Feste (Fasching, Fastenzeit,
Ostern, Muttertag, Allerheiligen, Martini, Advent, Nikolaus, Weihnachten, Silvester, Valentinstag, bewegliche Feste von Ostern
aus) und der eingetragene Betriebsurlaub, acht Wochen voraus, mit Beitragstermin, Tipp und Knopf „Vorlage ansehen“. Nur
Vorschläge; keine Erinnerungen per E-Mail und kein Versand. Der Wochenrhythmus steht als Text darüber.


Ursprünglicher Entwurf:

- **Bildvorlagen** als SVG im Browser gezeichnet, als PNG herunterladbar: Story/Reel-Cover 9:16, Feed 4:5 und 1:1,
  WhatsApp-Status. Inhalte: Logo, Akzentfarbe, Gebäck-Zeichnungen (`Gebaeck`), Anlass-Text, QR-Code. **Keine
  Fotos und keine Uploads:** Nur die eigenen Zeichnungen und das schon veröffentlichte Logo, damit die Funktion nicht
  missbraucht werden kann. Wer ein Foto möchte, fügt es in der Instagram-App selbst ein.
- **Textvorschläge** je Kanal (Instagram mit Hashtags und Standort-Hinweis, Facebook, WhatsApp-Kanal kurz,
  Google-Beitrag mit Aufruf) mit **Kopieren-Knopf**. Eine Eingabe, vier Ausgaben.
- Teilen-Knöpfe: Web-Share-API mit Bild am Handy, `wa.me`-Link, Facebook-Teilen. Kein Posten im Namen der Bäckerei.
- **Kanäle & Links:** Eingabe der eigenen Instagram-, Facebook-, WhatsApp-Kanal- und Google-Links *als Hinweis für
  die Bäckerei* (öffentliche Felder, also in die Allowlist in `functions/src/spiegel.ts`, in `GRENZEN`/`pruefen.ts` und
  in `firestore.rules`, mit Regeltests). Sie erscheinen auf dem Zettel und können auf Flyern stehen.
- Redaktionsplan: Kalender mit Vorschlägen für die nächsten vier Wochen (Saison, Feiertage, Betriebsurlaub), Wochenrhythmus
  als Anregung. Nur Anzeige, kein Versand.
- Technischer Stolperstein: Ein Bild direkt aus Storage verfälscht den Canvas, wenn die Antwort keine CORS-Header hat.
  Gelöst ohne Einstellung am Bucket: Logo und Fotos kommen über die Function `bildLaden` als Daten.

### Phase A+: E-Mail-Vorlagen zum Kopieren (ohne Versand) ✅ umgesetzt (14.12.)

Stand: Dritter Bereich „E-Mail-Vorlagen“ in „Werbung“ (`MailVorlage.tsx`, `src/shared/mailvorlage.ts`). Betreff beginnt mit
„Werbung:“, dazu Anrede, Anlass-Text, die Adresse der Bäckerei, Gruß, Abmelde-Hinweis (kurze Antwort) und Impressumszeilen aus
dem Kontakt. Alles bleibt bearbeitbar, bis der Anlass wechselt. Kopieren, „Im Mailprogramm öffnen“ (mailto ohne
Empfänger, BCC trägt die Bäckerei selbst ein). Der Text für Gemeinde-, Vereins- und Pfarrblatt ist am 16.12. entfallen. Die
Vorlage folgt der oben gewählten Sprache. Über
der Vorlage steht eine Checkliste (Einwilligung, Bestellung ist keine Zustimmung, Betreff, Abmeldung, BCC) mit Link zur
WKO; ausdrücklich keine Rechtsberatung. Semmelpost sendet und speichert nichts.

Ursprünglicher Entwurf:

Statt Versand durch Semmelpost: dieselben Anlass-Texte als Betreff (mit „Werbung:“ als Hinweis) und Text zum Kopieren,
dazu ein Hinweis in Klartext zu Einwilligung und Abmeldung, den die Bäckerei selbst beachten muss (kein Rechtsrat).
Die Bäckerei ist Absenderin und Verantwortliche, Semmelpost speichert keine Werbe-Einwilligungen. Dazu ein Aushang-Text
für Gemeinde, Verein und Pfarrblatt. Kein Eingriff in Functions oder Regeln.

### Phase C – E-Mail an die Kundschaft (**zurückgestellt**, erst nach Rechtsprüfung)

Gründe: Pflichten und Strafrahmen (siehe Recht); 300 Mails pro Tag gelten für *alle* Bäckereien zusammen, eine Kampagne
würde Bestätigungen, Erinnerungen und Abo-Mails verdrängen; Missbrauch und Absenderruf von `semmelpost.at` (Spam-Einstufung
trifft alle Bäckereien). Offen vor einem Start: Rechtsprüfung, Auftragsverarbeitung, eigener Absender oder Kontingent
je Bäckerei, harte Obergrenzen. Der folgende Entwurf bleibt als Vorlage erhalten.

Daten (alles nur von Functions geschrieben, ins AGENTS.md-Muster eingefügt):

- `baeckereien/{id}/empfaenger/{hash}`: E-Mail, Name, Einwilligung (Zeitpunkt, Wortlaut-Version, Quelle: Bestellung,
  Zettel, Flyer-QR), Abmelde-Schlüssel nur als SHA-256-Hash, `abgemeldet`. Lesen nur mit Recht `kundschaft`,
  Schreiben nur Functions, Abmelden über Function mit Schlüssel (gleich() zeitkonstant).
- `baeckereien/{id}/kampagnen/{id}`: Vorlage, Betreff, Inhalt (strukturiert, keine freie HTML-Eingabe), Status,
  Zahl der Empfänger:innen, Zeitpunkt. Eine Function legt Kampagnen an und verteilt in `mail/`.

Funktionen:

- `bestellen`: Einwilligungsfeld mitnehmen und Empfänger:in anlegen (in derselben Transaktion wie die Bestellung).
- `werbungAbonnieren`: Anmeldung ohne Bestellung (Formular auf dem Zettel und per Flyer-QR), mit Bestätigungslink
  (Double-Opt-In, damit niemand fremde Adressen einträgt; die Bestätigungsmail enthält keine Werbung).
- `werbungAbmelden`: Link in jeder Kampagne, ohne Anmeldung.
- `kampagneSenden`: prüft Recht, Drosselung (`drossel.ts`), Obergrenze pro Tag und Monat (Brevo-Kontingent,
  vor Start den Tarif prüfen), schreibt pro Empfänger:in eine Mail mit „Werbung:“ im Betreff und dem Abmelde-Link.
  Links aus `BAECKEREI_URL` mit aktuellem `slug` (Regel zu Adressänderungen). **Testversand an die eigene Adresse**
  ist Pflicht vor dem Senden.
- `kampagnen/`-Texte in `src/locales/*/mail.json` bzw. Anlass-Baukasten; HTML-Maskierung wie in `functions/src/mail.ts`.

Vorlagen (Anfang): Neu im Sortiment, Saison, Betriebsurlaub, Wir liefern jetzt nach …, Abo-Einladung („Samstagssemmeln
für immer“), Danke + Bewertungsbitte, Bestellschluss-Erinnerung zum Wochenende. Jede mit Platz für ein persönliches
Wort der Bäckerei. Segmente anfangs nur: alle / nur Abo-Kundschaft / nach PLZ.

Tests: Regeltest je neuer Collection (`tests/emulator/regeln.test.ts`), Logiktests für Einwilligung, Abmeldung,
Segmentierung, Versandgrenzen im Emulator; Vitest für Vorlagen und Betreff-Kennzeichnung.

### Phase D – Feinschliff

- Vorschlag auf der Übersicht: „Nächste Woche ist Allerheiligen – Vorlage ansehen“.
- Wiederkehrende Entwürfe, Zeitplan für den Versand (`regelmaessig` läuft ohnehin alle 15 Minuten).

### Später, nur bei Bedarf

- Direktes Veröffentlichen zu Instagram/Facebook über die Meta-Schnittstelle (App-Review, Token-Pflege).
- WhatsApp Business API für Nachrichten an Einzelne (Einwilligung, Kosten, Vorlagenfreigabe).
- SMS. Eigene Landingpages pro Kampagne. Teilen durch Kund:innen („Empfehle uns“) mit Empfehlungslink.

## Reihenfolge und Aufwand

| Phase | Nutzen | Aufwand | Risiko |
| --- | --- | --- | --- |
| A | sofort sichtbar, Quelle messbar | klein | gering |
| B | größter Zugewinn für den Alltag der Bäckerei | mittel | Logo/Canvas, Bildqualität |
| C | stärkster Hebel für Bestellungen, aber auch die meisten Pflichten | groß | **zurückgestellt**: Recht, 300-Mails-Grenze, Zustellbarkeit, Missbrauch |
| D | Komfort | klein bis mittel | gering |

Empfehlung: A, A+ und B zuerst in einem Zug; C nur als eigenes Vorhaben nach Rechtsprüfung.

## Entschiedene Fragen

1. Einwilligung oder Kundenausnahme: Phase C zurückgestellt, vorher neu bewerten und rechtlich prüfen lassen.
2. Wer darf Werbe-Mails senden: nur Inhaber:innen (falls Phase C kommt).
3. Brevo-Kontingent: 300 Mails pro Tag, gemeinsam für alle Bäckereien. Ein Grund für die Zurückstellung.
4. Sprachen: Deutsch und Englisch, mit denselben Schlüsseln (ein Test prüft das).
5. Eigene Fotos: nein. Keine Uploads für Werbung, wegen Missbrauchsgefahr.

## Quellen

- WKO: E-Mail-Werbung und Telekommunikationsgesetz – https://www.wko.at/service/wirtschaftsrecht-gewerberecht/E-Mail-Fax-Telefonwerbung-Telekommunikationsgesetz-Detail.html
- WKO-Checkliste TKG – https://www.wko.at/internetrecht/checklistetkg.pdf
- RIS: § 174 TKG 2021 – https://www.ris.bka.gv.at/eli/bgbl/i/2021/190/P174/NOR40238632
- WhatsApp: Kanäle – https://blog.whatsapp.com/introducing-whatsapp-channels-a-private-way-to-follow-what-matters?lang=de
- OMR: WhatsApp Broadcast Channels – https://omr.com/de/reviews/contenthub/broadcast-channel-whatsapp
- Google: Beiträge im Unternehmensprofil – https://support.google.com/business/answer/7342169?hl=de
- Social Media für Cafés und Bäckereien (Stories, Feed, Google) – https://socialk.it/de/blog/social-media-for-cafes-and-bakeries
- Bayerisches Wirtschaftsministerium, Social-Media-Kampagnen – https://stmwi.bayern.de/fileadmin/user_upload/stmwi/Landing_Pages/Erfolgreich_handeln/2024-05_Infoblatt_Social-Media-Kampagnen.pdf
