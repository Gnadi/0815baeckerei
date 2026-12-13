import { kontaktVollstaendig } from '../shared/neueBaeckerei'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'

/** Was fehlt, bevor die Kundschaft bestellen kann – Text unter `bereit.<schluessel>` in verwaltung.json. */
export interface BereitPunkt {
  schluessel: 'sortiment' | 'tage' | 'gebiet' | 'impressum'
  ok: boolean
  /** Wohin man zum Erledigen kommt. */
  zu: string
}

export function bereitPunkte(b: Pick<VerwalteteBaeckerei, 'produktAnzahl' | 'einstellungen' | 'kontakt'>): BereitPunkt[] {
  const e = b.einstellungen
  return [
    { schluessel: 'sortiment', ok: b.produktAnzahl > 0, zu: '/verwaltung/sortiment' },
    { schluessel: 'tage', ok: e.liefertage.length > 0 && e.zeitfenster.length > 0, zu: '/verwaltung/lieferung' },
    { schluessel: 'gebiet', ok: e.liefergebiet.plz.length > 0 || e.liefergebiet.strassen.length > 0, zu: '/verwaltung/lieferung' },
    { schluessel: 'impressum', ok: kontaktVollstaendig(b.kontakt), zu: '/verwaltung#kontakt' },
  ]
}
