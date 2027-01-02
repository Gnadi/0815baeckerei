# Rechtliches: was Semmelpost umsetzt und warum

Stand: 2. Jänner 2027. Diese Zusammenstellung ist eine Recherche, keine Rechtsberatung. Die Texte
(`src/locales/*/recht.json`) sind Entwürfe. Vor dem Start sollte eine Fachperson sie prüfen
(siehe [ROLLOUT-REVIEW.md](ROLLOUT-REVIEW.md)).

## Rollen

- **Kundschaft ↔ Bäckerei:** Der Kaufvertrag kommt zwischen der Kundschaft und der Bäckerei zustande.
  Semmelpost ist nicht Vertragspartner.
- **Bäckerei ↔ Semmelpost:** Die Bäckerei nutzt Semmelpost als Unternehmen (B2B) und kostenlos.
  - Für die Daten ihrer Kundschaft ist die Bäckerei Verantwortliche und Semmelpost
    Auftragsverarbeiter (Art. 28 DSGVO).
  - Für die Konten der Bäckereien ist Semmelpost selbst verantwortlich.
- Semmelpost speichert Inhalte der Bäckereien (Texte, Logos, Fotos) und macht sie öffentlich. Damit ist
  Semmelpost ein **Hostingdienst nach dem DSA**, aber keine Online-Plattform im engeren Sinn: Die
  Kundschaft stellt nichts öffentlich ein, und es gibt keinen Marktplatz.

## Was gilt, und wo es umgesetzt ist

| Pflicht | Grundlage | Umsetzung |
| --- | --- | --- |
| Bestellknopf eindeutig „zahlungspflichtig bestellen“ | § 8 Abs. 2 FAGG, § 312j BGB | `rechnung.abgeben` in `shop.json`, Knopf im Zettel |
| Vertragspartner, Gesamtpreis und Zahlart unmittelbar vor dem Knopf | § 8 Abs. 1 FAGG, PrAG (Endpreise) | `rechnung.hinweis` über dem Knopf, Summe in der Rechnung |
| Technische Schritte, Korrektur von Eingabefehlern, Vertragssprache | § 9 ECG | Frage „Wie läuft das Bestellen ab?“ auf dem Zettel |
| Eingang elektronisch bestätigen | § 10 ECG | Bestätigungs-E-Mail (`bestaetigungsMail`) |
| Impressum der Bäckerei | § 5 ECG, § 14 UGB | Ohne vollständiges Impressum nimmt der Zettel keine Bestellung an (`bestelle` → `nicht-bereit`) |
| Kein Rücktrittsrecht | § 1 Abs. 2 Z 11 FAGG (Lebensmittel bei regelmäßigen Fahrten), § 18 Abs. 1 Z 4 FAGG (verderbliche Waren) | Hinweis in „Wie läuft das Bestellen ab?“; stornieren bis zum Bestellschluss bleibt |
| Auftragsverarbeitungsvertrag, elektronisch | Art. 28 Abs. 3 und 9 DSGVO | `/auftragsverarbeitung`, Zustimmung beim Anlegen der Bäckerei |
| Nachweis der Zustimmung | Art. 5 Abs. 2, Art. 28 Abs. 9 DSGVO | `baeckereien/{id}.zustimmung { version, am, uid }`, schreibt nur `baeckereiAnlegen` |
| Auskunft und Löschung für die Kundschaft | Art. 15, 17, 28 Abs. 3 lit. e DSGVO | Verwaltung → „Daten einer Kundin oder eines Kunden“ (`functions/src/kundendaten.ts`): Export als JSON, Löschen leert die Personendaten |
| Speichern auf dem Gerät nur mit Zustimmung | § 165 Abs. 3 TKG 2021 | „Adresse merken“ ist nicht vorausgewählt, verfällt nach einem Jahr, lässt sich auf dem Zettel löschen (`src/lib/lieferdaten.ts`) |
| Firmen: Schlüssel auf dem Gerät | § 165 Abs. 3 TKG 2021 (unbedingt erforderlich für den gewünschten Dienst) | Nach dem Öffnen des eigenen Links gespeichert, damit das Lesezeichen funktioniert (`src/lib/firmenZugang.ts`); Hinweis und „Auf diesem Gerät vergessen“ auf dem Bestellblatt. Bitte prüfen lassen, ob das ohne Zustimmung geht. |
| Datenminimierung bei E-Mails und Links | Art. 5 Abs. 1 lit. c und e DSGVO | Inhalt der E-Mail nach dem Versand gelöscht (`versand.ts`), Adressen in Fehlertexten maskiert, Bestell-Link ohne Adresse nach 30 Tagen, Schlüssel nicht in der Adresszeile |
| AGB klar und verfügbar, Änderungen 15 Tage vorher | Art. 3 P2B-VO | `/nutzungsbedingungen` (Abschnitt 7), `RECHTSTEXTE_VERSION` |
| Sperre begründen, Beendigung 30 Tage vorher mit Begründung | Art. 4 P2B-VO | Nutzungsbedingungen, Abschnitt 6 |
| Gleichbehandlung, Ranking, Datenzugang offenlegen | Art. 5, 7, 9 P2B-VO | Nutzungsbedingungen, Abschnitte 2 und 8 (kein Ranking, alle gleich, alle Daten in der Verwaltung) |
| Kontaktstellen für Behörden und Nutzer:innen | Art. 11, 12 DSA | Nutzungsbedingungen, Abschnitt 5 (E-Mail der Betreiberin, Deutsch und Englisch) |
| Moderation in den AGB beschreiben | Art. 14 DSA | Nutzungsbedingungen, Abschnitt 4 (keine Vorabprüfung, keine automatischen Filter, Prüfung durch Menschen) |
| Melde- und Abhilfeverfahren | Art. 16 DSA | „Inhalt melden“ auf jedem Zettel (mailto an die Betreiberin), Nutzungsbedingungen, Abschnitt 5 |
| Begründung von Entscheidungen | Art. 17 DSA | Nutzungsbedingungen, Abschnitt 4 |
| Löschen auf Wunsch | Art. 17 DSGVO | Bäckerei und Konto löschen in der Verwaltung (`functions/src/loeschen.ts`) |
| Double-Opt-In für Abos | Nachweis der Einwilligung bzw. Schutz vor Missbrauch fremder Adressen | Abos vom Zettel starten erst nach Bestätigung, unbestätigte verfallen nach 7 Tagen |

## Geschäftskundschaft (Firmen)

- Hotels, Cafés und Büros bestellen als Unternehmen: Das FAGG gilt für sie nicht. Der Knopf heißt trotzdem
  „Zahlungspflichtig bestellen“, und die Bestellung wird per E-Mail bestätigt.
- **Die Rechnung stellt die Bäckerei aus** (§ 11 UStG). Semmelpost erzeugt keine Rechnungen und nimmt kein Geld an;
  jede E-Mail an eine Firma sagt ausdrücklich, dass sie keine Rechnung ist.
- **Lieferschein:** Die Verwaltung druckt je Lieferort einen Lieferschein mit Stückzahlen, Allergenen laut Sortiment und einer Zeile für die
  Unterschrift, auf Wunsch mit Preisen. Er sagt ausdrücklich, dass er keine Rechnung ist. Ob die Allergene darauf als Information an
  Betriebe reichen, die das Gebäck weitergeben, bitte prüfen lassen.
- **Monatsaufstellung:** Je Firma die Lieferungen eines Monats mit Summen, als Vorlage für die Rechnung. Sie hat keine Rechnungsnummer und
  keinen Steuersatz und sagt ausdrücklich, dass sie keine Rechnung ist. Bestellungen bleiben 13 Monate (`src/shared/fristen.ts`);
  die Aufbewahrungspflicht für Rechnungen und Belege (§ 132 BAO) erfüllt die Bäckerei in ihrer eigenen Buchhaltung.
- **Dauerbestellung:** Die Firma bestellt damit verbindlich jede Woche, bis sie den Plan ändert, pausiert oder beendet; einzelne Tage
  storniert sie bis zum Bestellschluss. Den Plan bekommt sie per E-Mail, die einzelnen Lieferungen nicht mehr. Ändert die Bäckerei die
  Preisliste, gilt der neue Preis für alle Tage vor dem Bestellschluss: Die Bäckerei vereinbart ihn vorher mit der Firma. Bitte prüfen lassen.
- Preise sind brutto (inklusive USt.) wie überall in Semmelpost. Weist die Bäckerei netto aus, rechnet sie selbst um.
- Ansprechpersonen sind natürliche Personen: Auskunft und Löschung laufen wie bei der übrigen Kundschaft
  (`functions/src/kundendaten.ts`); eine Firma mit der gesuchten E-Mail-Adresse muss zuerst gelöscht werden.

## Was nicht gilt (oder nicht für uns)

- **Plattformpflichten ab Art. 19 DSA** (internes Beschwerdemanagement, außergerichtliche Streitbeilegung,
  Händler-Nachverfolgbarkeit) gelten nicht für Kleinst- und Kleinunternehmen. Auch die
  Transparenzberichte nach Art. 15 entfallen. Art. 11 bis 18 gelten aber für alle Hostingdienste.
  Eine Seite der IHK Köln sagt anderes, die Bundesnetzagentur und der Verordnungstext nicht.
- **Internes Beschwerdemanagement und Mediation nach der P2B-VO** (Art. 11, 12) braucht ein kleines
  Unternehmen nicht. Die Nutzungsbedingungen nennen trotzdem eine Adresse für Beschwerden.
- **Barrierefreiheitsgesetz (BaFG):** Kleinstunternehmen, die Dienstleistungen anbieten, sind ausgenommen.
  Die Oberfläche folgt WCAG trotzdem so weit wie möglich.
- **Widerrufsbutton (§ 13a FAGG, ab 19. Juni 2026):** Er gilt für Fernabsatzverträge mit Rücktrittsrecht.
  Bestellungen über Semmelpost haben keines (siehe oben). Bei der Prüfung bitte bestätigen lassen.

## Offen und zu beobachten

- Die Kommission hat am 19. November 2025 vorgeschlagen, die P2B-Verordnung aufzuheben
  (Vereinfachungspaket). Bis zu einem Beschluss gilt sie.
- Ändern sich die Texte inhaltlich, die Bäckereien mindestens 15 Tage vorher per E-Mail
  informieren. Danach `RECHTSTEXTE_VERSION` erhöhen. Einen Versand dafür gibt es noch nicht. Bei
  wenigen Bäckereien geht er von Hand.
- Unterauftragsverarbeiter im AVV: Google Ireland (Firebase), Vercel, der Mail-Dienst
  (`VITE_MAILDIENST`, z. B. Brevo). Kommt einer dazu, die Bäckereien 15 Tage vorher informieren
  (AVV, Abschnitt 6).
- Die Bäckereien brauchen eigene AGB nur, wenn sie über das Gesetz hinaus etwas regeln wollen. Die
  Informationen nach FAGG und ECG liefert der Zettel.

## Quellen

- WKO: [Der Bestell-Button im Webshop](https://www.wko.at/internetrecht/der-bestell-buton-im-webshop),
  [Button-Lösung](https://www.wko.at/handel/versandhandel/button-loesung),
  [Webshop – in 7 Schritten zur Bestellung](https://www.wko.at/oe/internetrecht/webshop-in-7-schritten-zur-bestellung)
- Gesetzestext: [§ 8 FAGG (jusline)](https://www.jusline.at/gesetz/fagg/paragraf/8.pdf). § 1 Abs. 2 Z 11
  und § 18 FAGG bitte im RIS in der geltenden Fassung nachlesen.
- WKO: [Spezielle Informationspflichten im Fernabsatz](https://www.wko.at/internetrecht/spezielle-informationspflichten-im-fernabsatz-b2c-im-detail)
- WKO: [P2B-Verordnung](https://www.wko.at/handel/p2b-verordnung),
  [Fairness und Transparenz für gewerbliche Nutzer](https://www.wko.at/internetrecht/fairness-transparenz-gewerbliche-nutzung-online-plattformen)
- Bundesnetzagentur: [P2B-Verordnung](https://www.bundesnetzagentur.de/p2b),
  [Pflichten der Vermittlungsdienste (DSA)](https://bundesnetzagentur.de/DE/Fachthemen/DSC/1_Themen/PflichtenVermittlunggsdienste/start.html)
- Europäische Kommission: [Plattform-Geschäftspraktiken](https://digital-strategy.ec.europa.eu/de/policies/platform-business-trading-practices)
- WKO: [Digital Services Act – Verpflichtungen für Provider](https://www.wko.at/internetrecht/digital-services-act-verpflichtungen-provider)
- WKO: [Muster-Vereinbarung Auftragsverarbeitung](https://www.wko.at/dsgvo4kmu/muster-vereinbarung-auftragsverarbeitung),
  [Mustervertrag Auftragsverarbeitung](https://www.wko.at/datenschutz/eu-dsgvo-auftragsverarbeitung-mustervertrag)
