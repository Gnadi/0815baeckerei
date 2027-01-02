# Semmelpost – Konzept

> Stand: November 2026. Löst den Business Plan der Radlbäckerin ab ([archiviert](archiv/radlbaeckerin-konzept.md)).
> Wie es technisch umgesetzt wird, steht in [PLAN-SAAS.md](PLAN-SAAS.md).

## Idee in einem Satz

Semmelpost ist eine **kostenlose Bestellseite für Bäckereien mit Hauszustellung**: Jede Bäckerei bekommt
ihre eigene Adresse (`kornblume.semmelpost.at`), ihre Kundschaft bestellt bis zum Bestellschluss am Vorabend,
und frühmorgens hängt das Frühstück an der Haustür.

## Entscheidungen

| Frage | Entscheidung |
|---|---|
| Name | **Semmelpost**, Domain `semmelpost.at` (Platzhalter, per `VITE_HAUPTDOMAIN` änderbar) |
| Wer braucht ein Konto? | **Nur die Bäckerei** (Firebase Authentication). Kund:innen bestellen ohne Konto – auch ein Abo. |
| Abo ohne Konto | Pausieren, ändern und kündigen über einen geheimen Link; jede Abo-E-Mail bringt einen frischen. Bestellungen aus dem Abo werden angelegt, sobald der Tag bestellbar ist. |
| Bezahlen | **Nur an der Tür**: bar, und mit Karte, wenn die Bäckerei ein Terminal mitnimmt (Einstellung pro Bäckerei). Keine Online-Zahlung. |
| Geschäftskundschaft | Hotels, Cafés und Büros legt die Bäckerei als **Firma** an: eigene Preisliste, Lieferorte, Liefertage und eigener Bestellschluss. Bestellt wird unter `/b2b` mit einem geheimen Link, ohne Konto, tageweise oder als **Dauerbestellung** je Wochentag und Lieferort. **Bezahlt wird auf Rechnung**, die die Bäckerei selbst ausstellt. Nichts davon ist öffentlich. Unter dem Pfad statt unter `b2b.kornblume.semmelpost.at`, weil das Zertifikat für `*.semmelpost.at` nur eine Ebene abdeckt. |
| Kosten für Bäckereien | **Kostenlos**: keine Grundgebühr, keine Provision. |
| Sprachen | **Deutsch und Englisch** von Anfang an (i18next). Die Oberfläche folgt dem Browser; die Texte der Bäckerei (Produkte, Gruß) bleiben in ihrer Sprache. |

## Für wen

- **Bäckereien**, die zustellen oder es wollen – vom Handwerksbetrieb mit Lieferfahrzeug bis zur
  Heimbäckerei mit Rad. Sie bekommen eine fertige Bestellseite statt Telefon, Zettel und WhatsApp.
- **Ihre Kundschaft**: Haushalte im Liefergebiet, die sich ein frisches Frühstück wünschen, ohne früh aufzustehen.

## Was eine Bäckerei einstellt

- Name, Ort, Gruß auf dem Zettel, „Wer backt hier?“
- Sortiment mit Preis, Tageskontingent und Allergenen (A–R)
- Liefertage, Bestellschluss (z. B. Vortag 18:00), Lieferfenster, Beginn der Backstube
- Liefergebiet (Postleitzahlen, optional Straßen), Liefergebühr und Gratis-ab-Betrag
- Höchstzahl an Bestellungen pro Liefertag, Kartenzahlung ja/nein

## Was die Kundschaft sieht

Den **Frühstückszettel** der Bäckerei: einen Bestellzettel auf Papier, der zeigt, wo der nächste Liefertag gerade
steht (Bestellen → Teig ruht → Backstube → Lieferung → Guten Appetit), Restmengen pro Gebäck, freie Plätze,
Lieferfenster und Zahlart. Nach dem Abgeben bleibt ein Abschnitt mit Kalendereintrag. „Wie letztes Mal“
und die Adresse merkt sich der Browser – ohne Konto.

## Warum kostenlos?

Das Projekt soll kleinen Bäckereien die Zustellung leicht machen, nicht an ihnen verdienen. Die laufenden
Kosten sind gering (Firebase und Vercel im Gratis- bzw. Einstiegstarif). Sollte sich das ändern, wird das
offen angekündigt – Bestellungen und Geld der Bäckereien laufen ohnehin nicht über Semmelpost.

## Rechtliches (vor dem Start zu klären)

- **Impressum und Datenschutzerklärung** der Plattform; Auftragsverarbeitung für die Bäckereien (Semmelpost
  speichert Namen und Adressen ihrer Kundschaft).
- **Allergenkennzeichnung** ist Pflicht für die Bäckerei; die Seite zeigt sie pro Produkt.
- **Nutzungsbedingungen** für Bäckereien (Haftung für Angebot und Lieferung liegt bei ihnen).
