import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocale } from '../i18n/useFormat'
import { Fehler } from '../konto/Fehler'
import { ladeAbos, type VerwaltetesAbo } from '../services/abos'
import { fehlerCode } from '../services/konto'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import { datumKurz, wochentag } from '../shared/format'
import { ausSchluessel } from '../shared/zeit'

const WOCHE = [1, 2, 3, 4, 5, 6, 0]
const tagMit = (w: number) => new Date(2026, 10, 1 + w)

/** Summe pro Gebäck über die laufenden (nicht pausierten) Abos eines Wochentags. */
export function aboSummen(abos: VerwaltetesAbo[]): { name: string; menge: number }[] {
  const summe = new Map<string, { name: string; menge: number }>()
  for (const a of abos) {
    if (a.status !== 'aktiv') continue
    for (const p of a.positionen) summe.set(p.id, { name: p.name, menge: (summe.get(p.id)?.menge ?? 0) + p.menge })
  }
  return [...summe.values()]
}

/**
 * Die Abos der Bäckerei zum Planen. Verwalten kann sie nur die Kundschaft (über ihren Link);
 * eine Bestellung aus einem Abo storniert die Bäckerei wie jede andere unter „Bestellungen“.
 */
export function Abos({ b }: { b: VerwalteteBaeckerei }) {
  const { t } = useTranslation('verwaltung')
  const loc = useLocale()
  const [abos, setAbos] = useState<VerwaltetesAbo[] | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)

  useEffect(() => { ladeAbos(b.id).then(setAbos).catch((f) => { setFehler(fehlerCode(f)); setAbos([]) }) }, [b.id])

  if (!abos) return <section className="verwaltung-abschnitt erster"><h2>{t('abos.titel')}</h2><p className="hand kuli">…</p></section>

  const laufend = abos.filter((a) => a.status === 'aktiv').length
  return (
    <section className="verwaltung-abschnitt erster">
      <h2>{t('abos.titel')}</h2>
      <p className="bestellungen-summe">{t('abos.summe', { count: laufend, pausiert: abos.length - laufend })}</p>
      <p className="feld-hilfe">{t('abos.hinweis')}</p>
      <Fehler code={fehler} />
      {abos.length === 0 && <p className="feld-hilfe">{t('abos.leer')}</p>}
      {WOCHE.filter((w) => abos.some((a) => a.wochentag === w)).map((w) => {
        const tag = abos.filter((a) => a.wochentag === w).sort((x, y) => x.zeit.localeCompare(y.zeit))
        const summen = aboSummen(tag)
        return (
          <section key={w} className="abo-tag">
            <h3>{wochentag(tagMit(w), loc)}</h3>
            {summen.length > 0 && <p className="feld-hilfe">{summen.map((s) => `${s.menge}× ${s.name}`).join(', ')}</p>}
            <ol className="bestell-liste">
              {tag.map((a) => (
                <li key={a.id} className={`bestell-karte ${a.status === 'aktiv' ? '' : 'status-storniert'}`}>
                  <div className="bestell-kopf">
                    <strong>{a.zeit}</strong> · {a.name}
                    {a.status === 'pausiert' && (
                      <span className="abzeichen">
                        {a.pausiertBis ? t('abos.pausiertBis', { bis: datumKurz(ausSchluessel(a.pausiertBis)!, loc) }) : t('abos.pausiert')}
                      </span>
                    )}
                  </div>
                  <p>{a.adresse.strasse} {a.adresse.hausnummer}{a.adresse.stock && `/${a.adresse.stock}`}, {a.adresse.plz}</p>
                  <p>{a.positionen.map((p) => `${p.menge}× ${p.name}`).join(', ')}</p>
                </li>
              ))}
            </ol>
          </section>
        )
      })}
    </section>
  )
}
