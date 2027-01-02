# Auswertung für Bäckereien – Konzept

> Stand: November 2026. Grundlage für die Übersicht (Reiter „Übersicht“) und die Auswertung (Reiter „Auswertung“).

## 1. Was die Recherche zeigt

- **Was Bäckereien täglich ansehen:** Umsatz, Bestseller, Abfall und Rohstoffkosten, am liebsten auf einer
  Seite statt in vielen Berichten ([Odoo – Reporting for bakeries](https://quickstart-implementation.readthedocs.io/en/latest/industries/bakery/reporting-and-analytics-for-growth.html),
  [Restroworks – Data analytics for bakeries](https://www.restroworks.com/blog/data-analytics-for-bakery-businesses/)).
  Kassensysteme für Bäckereien liefern dafür vor allem **Artikelstatistik** und **Warengruppen** über einen
  wählbaren Zeitraum ([Melzer – Webreports](https://handbuch.melzer-kassen.com/pdf/v18/seiten/handbuch/auswertungen/webreports.pdf)).
- **Stammkundschaft** gilt als wichtigste Größe für Planung und Preise, kann aber täuschen, wenn wenige Haushalte
  viele Bestellungen machen ([Financial Models Lab – Bakery KPIs](https://financialmodelslab.com/products/bakery-kpi-metrics)).
  **Ø Bestellwert** allein sagt wenig: 50 kleine Bestellungen sind nicht besser als 30 große.
- **Abfall** ist bei Bäckereien 8–15 % der Produktion (siehe Marktanalyse). Mit Vorbestellung ist die Menge
  bekannt – hilfreich ist also, **zu sehen, was die nächsten Tage schon feststeht**, inklusive der Abos, die
  ihre Bestellung noch nicht angelegt haben.
- **Aufbau:** zuerst die Zusammenfassung, dann die Tiefe („overview first, details on demand“). Oben wenige
  Kennzahlen als große Zahl mit Vergleich und Verlaufslinie, darunter Diagramme, ganz unten die Einzelheiten.
  Ein Zeitraum-Filter oben gilt für alles darunter ([Domo – Dashboard design](https://www.domo.com/learn/article/dashboard-design-examples-best-practices),
  [Business Analytics – Dashboard principles](https://drcrani.github.io/Business-Analytics-with-Visualisation/2-visualization-design-for-business-audiences/17-dashboard-design-principles-and-best-practices.html)).
  Farbe nur, wo sie etwas bedeutet.

## 2. Was Semmelpost weiß (und was nicht)

Aus `bestellungen/`: Liefertag, Gebäck mit Menge und Preis, Summen, Lieferfenster, Zahlart, Status und wer
storniert hat, ob die Bestellung zu einem Abo gehört, ob die Bäckerei sie eingetragen hat, Postleitzahl.
Aus `abos/`: Wochentag, Korb, Status. **Nicht** bekannt: Verkauf im Geschäft, Rohstoffkosten, tatsächlicher
Abfall. Die Auswertung sagt deshalb „über Semmelpost“ und erfindet keine Marge.

Geschäftskundschaft (Firmen) zählt in keiner dieser Zahlen mit: Ein Hotel mit 300 Semmeln würde Ø Bestellwert,
Stammkundschaft und Auslastung unbrauchbar machen. Sie hat einen eigenen Abschnitt am Ende. In der Planung stehen ihre
Stück bei den Mengen je Gebäck dabei (gebacken werden muss alles), aber nicht bei den Sackerln und Plätzen.

Haushalte werden über die E-Mail erkannt, ohne E-Mail über Name und Adresse. Namen einzelner Kund:innen
erscheinen in der Auswertung nicht – nur Summen.

## 3. Fragen → Darstellung

| Frage der Bäckerei | Kennzahl | Darstellung |
|---|---|---|
| Was muss ich die nächsten Tage backen? | Sackerl, Stück je Liefertag; davon noch aus Abos zu erwarten; Auslastung | **Planungstabelle** mit Meter je Tag (Übersicht) |
| Läuft es besser oder schlechter? | Umsatz, Bestellungen, Ø Bestellwert, Stammkundschaft – gegen den Zeitraum davor | **Kennzahl-Kacheln** mit Veränderung und Verlaufslinie |
| Wie entwickelt es sich? | Umsatz / Bestellungen / Stück je Woche (bei 12 Monaten je Monat), Abo und Einzel getrennt | **gestapelte Säulen**, zwei Farben, Legende |
| Was verkauft sich, was nicht? | Stück und Umsatz je Gebäck; Ø je Liefertag gegen Kontingent | **Rangliste als Balken**; Klick öffnet das Gebäck im Detail (Verlauf, Wochentage, Kontingent als Meter) |
| Welche Tage, welche Uhrzeiten? | Ø Sackerl je Wochentag, Auslastung; Bestellungen je Lieferfenster | **Säulen** je Wochentag, **Balken** je Fenster |
| Wer bestellt? | Haushalte, Anteil Stammkundschaft, Postleitzahlen, Zahlart, Zettel oder eingetragen | **Balken** für PLZ, **Segmentbalken** für Anteile |
| Was geht schief? | Stornos, von wem | Kachel + Segmentbalken |

Jedes Diagramm hat eine **Tabellen-Ansicht** (zum Nachlesen, für Screenreader und zum Abschreiben) und zeigt
beim Darüberfahren oder per Tastatur die genauen Werte.

## 4. Farben

Geprüft mit dem Palette-Validator (Farbsehschwächen, Kontrast auf dem Papier `#fbf8f1`):

- Reihe 1 **Kuli-Blau `#2d47a8`** – Abo, bzw. die eine Reihe, wenn es nur eine gibt
- Reihe 2 **gebranntes Orange `#d0661c`** – Einzelbestellung
- Zurückgenommen **`#b9ad99`** – Vorperiode in Verlaufslinien, Schiene der Meter
- Text bleibt in Tusche; Farbe trägt nur die Markierung, nie die Schrift.

Die Akzentfarbe der Bäckerei bleibt Knöpfen vorbehalten: Sie ist frei gewählt und nicht auf Lesbarkeit
neben einer zweiten Reihe geprüft.

## 5. Zeiträume und Kosten

Wählbar: 4 Wochen, 12 Wochen, 12 Monate – jeweils mit dem gleich langen Zeitraum davor als Vergleich.
Geladen wird nur, was gebraucht wird (Abfrage `baeckereiId` + Bereich auf `liefertag`, Index in
`firestore.indexes.json`). Bestellungen werden nach 13 Monaten anonymisiert; der Vergleich für 12 Monate
reicht deshalb nur so weit zurück, wie Daten da sind.
