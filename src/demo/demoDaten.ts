import type { BaeckereiSeite } from '../shared/typen'

// Die Demo-Bäckerei unter /demo. Erfunden, läuft ohne Firebase und schickt nichts ab.
// Das Emulator-Seed (scripts/seed-emulator.ts) legt dieselbe Bäckerei als „kornblume“ an.
// Diese Datei importiert zur Laufzeit nichts, damit Node sie im Seed direkt laden kann.

export const DEMO_BAECKEREI: BaeckereiSeite = {
  id: 'demo',
  slug: 'demo',
  name: 'Backstube Kornblume',
  ort: 'Linz',
  sprache: 'de',
  gruss: 'Neu: Zimtschnecken! Die waren letzte Woche in zwei Tagen weg – jetzt backen wir mehr.',
  unterschrift: 'eure Backstube Kornblume',
  ueberUns: 'Wir sind eine kleine Handwerksbäckerei und backen jede Nacht mit Sauerteig und langer Teigführung. Unsere Zusteller:innen bringen das Gebäck frühmorgens in die umliegenden Gassen.',
  einstellungen: {
    liefertage: [2, 3, 4, 5, 6, 0],
    bestellschluss: { tageVorher: 1, uhrzeit: '18:00' },
    backbeginn: '2:30',
    zeitfenster: ['6:00', '6:30', '7:00', '7:30', '8:00', '8:30'],
    fensterMinuten: 30,
    liefergebuehr: 2.5,
    gratisAb: 20,
    kapazitaet: 45,
    kartenzahlung: true,
    liefergebiet: { plz: ['4020', '4040'], strassen: [] },
    vorausTage: 5,
    geschlossen: [],
  },
  logoUrl: null,
  symbolUrl: null,
  farbe: '#2f6b4f',
  // Erfunden. Die Adresse gibt es (hoffentlich) nicht; sie zeigt nur, wie Links auf dem Zettel aussehen.
  kanaele: { instagram: 'https://www.instagram.com/kornblume_erfunden_demo', facebook: '', whatsapp: '', google: '' },
  // Erfunden – auch Firmenbuch und UID.
  kontakt: {
    firma: 'Backstube Kornblume e.U.', strasse: 'Kornblumengasse 1', plz: '4020', ort: 'Linz',
    telefon: '+43 732 000 000', email: 'hallo@kornblume.test', uid: 'ATU00000000', firmenbuch: 'FN 000000 x',
    behoerde: 'Mitglied der Wirtschaftskammer Oberösterreich, Landesinnung der Lebensmittelgewerbe. Gewerbebehörde: Magistrat Linz.',
  },
  produkte: [
    { id: 'semmel', name: 'Kaisersemmel', notiz: 'handgeschlagen, resch', preis: 0.6, form: 'semmel', kontingent: 160, allergene: ['A'] },
    { id: 'dinkel', name: 'Dinkelweckerl', notiz: 'mit Sonnenblumenkernen', preis: 0.9, form: 'dinkel', kontingent: 80, allergene: ['A'] },
    { id: 'brezel', name: 'Laugenbrezel', notiz: 'grobes Salz obendrauf', preis: 1.2, form: 'brezel', kontingent: 60, allergene: ['A'] },
    { id: 'flesserl', name: 'Mohnflesserl', notiz: 'geflochten, dick Mohn', preis: 0.95, form: 'flesserl', kontingent: 60, allergene: ['A'] },
    { id: 'bauernbrot', name: 'Bauernbrot', notiz: 'Roggensauerteig, 750 g', preis: 4.9, form: 'laib', kontingent: 20, allergene: ['A'] },
    { id: 'zopf', name: 'Butterzopf', notiz: 'mit Hagelzucker', preis: 4.5, form: 'zopf', kontingent: 14, allergene: ['A', 'C', 'G'] },
    { id: 'linzer', name: 'Linzer Schnitte', notiz: 'Ribiselmarmelade, Gitter', preis: 2.9, form: 'linzer', kontingent: 30, allergene: ['A', 'C', 'G', 'H'] },
    { id: 'zimt', name: 'Zimtschnecke', notiz: 'erst seit dieser Woche', preis: 2.4, form: 'schnecke', kontingent: 24, allergene: ['A', 'C', 'G'] },
  ],
}
