import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { mitTexten } from '../i18n'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, Route, Routes, useLocation } from 'react-router'
import { Seitenblatt } from '../components/Seitenblatt'
import { abmelden } from '../services/konto'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import { darf, type Recht } from '../shared/rechte'
import { Abos } from './Abos'
import { Fahrt } from './Fahrt'
import { Bestellungen } from './Bestellungen'
import { LieferEinstellungen } from './LieferEinstellungen'
import { Auftritt } from './Auftritt'
import { Sortiment } from './Sortiment'
import { Team } from './Team'
import { Uebersicht } from './Uebersicht'
import { bereitPunkte } from './bereit'

// Auswertung (Diagramme) und Werbung (Leinwand, QR-Code, Social Media) sind die größten Teile der Verwaltung
// und werden seltener geöffnet als Bestellungen: eigene Chunks, erst beim ersten Aufruf geladen.
const Auswertung = lazy(() => import('./Auswertung').then((m) => ({ default: m.Auswertung })))
const Werbung = lazy(() => import('./Werbung').then((m) => ({ default: m.Werbung })))
const Firmen = lazy(() => mitTexten(['firma'], () => import('./Firmen')).then((m) => ({ default: m.Firmen })))
const laedt = <p className="hand kuli">…</p>

// Welche Bereiche es gibt und welches Recht sie brauchen (src/shared/rechte.ts). Die Regeln
// schützen die Daten; hier wird nur ausgeblendet, was die Person ohnehin nicht darf.
const BEREICHE: { pfad: string; schluessel: string; recht: Recht | 'team' | null }[] = [
  { pfad: '', schluessel: 'uebersicht', recht: null },
  { pfad: 'bestellungen', schluessel: 'bestellungen', recht: 'bestellungen' },
  { pfad: 'abos', schluessel: 'abos', recht: 'bestellungen' },
  { pfad: 'firmen', schluessel: 'firmen', recht: 'firmen' },
  { pfad: 'auswertung', schluessel: 'auswertung', recht: 'bestellungen' },
  { pfad: 'sortiment', schluessel: 'sortiment', recht: 'sortiment' },
  { pfad: 'lieferung', schluessel: 'lieferung', recht: 'lieferung' },
  { pfad: 'auftritt', schluessel: 'auftritt', recht: 'auftritt' },
  { pfad: 'team', schluessel: 'team', recht: 'team' },
  // Werbung drucken darf das ganze Team: Sie zeigt nur, was ohnehin öffentlich ist.
  { pfad: 'werbung', schluessel: 'werbung', recht: null },
]

/**
 * Die angemeldete Verwaltung: Reiter oben, darunter ein Bereich. Die Bäckerei liegt hier als
 * Zustand, damit eine Änderung in einem Bereich (Name, Einstellungen, Sortiment) in den
 * anderen sofort stimmt, ohne neu zu laden.
 */
export function Rahmen({ start, email, uid }: { start: VerwalteteBaeckerei; email: string; uid: string }) {
  const { t } = useTranslation('verwaltung')
  const { t: tk } = useTranslation('konto')
  const [b, setB] = useState(start)
  const ort = useLocation()
  // Unter /verwaltung/<bereich>; der Router der Bäckerei kann unter /b/<slug> hängen.
  const aktiv = ort.pathname.replace(/\/$/, '').split('/verwaltung')[1]?.replace(/^\//, '') ?? ''
  const aendere = (teil: Partial<VerwalteteBaeckerei>) => setB((alt) => ({ ...alt, ...teil }))
  const erlaubt = (recht: Recht | 'team' | null) => recht === null || darf(b.mitgliedschaft, recht)
  const sichtbar = BEREICHE.filter((r) => erlaubt(r.recht))
  const nur = (recht: Recht | 'team', element: ReactNode) => (erlaubt(recht) ? element : <Navigate to="/verwaltung" replace />)

  // Die Reiter scrollen mobil seitlich: der aktive soll nicht halb außerhalb des Bildschirms stehen.
  useEffect(() => {
    document.querySelector('.reiter-tab.aktiv')?.scrollIntoView({ inline: 'center', block: 'nearest' })
  }, [aktiv])

  const offen = bereitPunkte(b).filter((p) => !p.ok).length

  // Unterwegs am Handy zählt der nächste Halt: ohne Reiter und Kontoleiste darüber.
  const unterwegs = aktiv === 'fahrt'

  const reiter = (
    <nav className="reiter" aria-label={t('reiter.label')}>
      {sichtbar.map((r) => (
        <Link
          key={r.schluessel}
          to={r.pfad ? `/verwaltung/${r.pfad}` : '/verwaltung'}
          className={`reiter-tab ${aktiv === r.pfad ? 'aktiv' : ''}`}
          aria-current={aktiv === r.pfad ? 'page' : undefined}
        >
          {aktiv === r.pfad && <span className="reiter-papier" />}
          <span className="reiter-kw">{t(`reiter.${r.schluessel}`)}</span>
        </Link>
      ))}
    </nav>
  )

  return (
    <Seitenblatt
      breit
      reiter={unterwegs ? undefined : reiter}
      kopf={unterwegs ? undefined : (
        <div className="konto-leiste">
          <span className="konto-mail"><strong>{b.stammdaten.name}</strong> · {t(`rolle.${b.mitgliedschaft.rolle}`)}<br />{tk('angemeldetAls', { email })}</span>
          <button type="button" className="knopf klein leise" onClick={() => abmelden()}>{tk('abmelden')}</button>
        </div>
      )}
    >
      {offen > 0 && !unterwegs && aktiv !== '' && (
        <div className="einrichtung-banner nicht-drucken" role="status">
          <span>{t('bereit.banner', { count: offen })}</span>
          <Link className="knopf klein" to="/verwaltung">{t('bereit.zurEinrichtung')}</Link>
        </div>
      )}
      <Routes>
        <Route index element={<Uebersicht b={b} aendere={aendere} uid={uid} />} />
        <Route path="team" element={nur('team', <Team b={b} uid={uid} />)} />
        <Route path="auftritt" element={nur('auftritt', <Auftritt b={b} aendere={aendere} />)} />
        <Route path="bestellungen" element={nur('bestellungen', <Bestellungen b={b} aendere={aendere} />)} />
        <Route path="fahrt" element={nur('bestellungen', <Fahrt b={b} />)} />
        <Route path="abos" element={nur('bestellungen', <Abos b={b} />)} />
        <Route path="firmen" element={nur('firmen', <Suspense fallback={laedt}><Firmen b={b} /></Suspense>)} />
        <Route path="auswertung" element={nur('bestellungen', <Suspense fallback={laedt}><Auswertung b={b} /></Suspense>)} />
        <Route path="sortiment" element={nur('sortiment', <Sortiment b={b} aendere={aendere} />)} />
        <Route path="werbung" element={<Suspense fallback={laedt}><Werbung b={b} /></Suspense>} />
        {/* Der Reiter hieß früher „Flyer“; Lesezeichen und Anleitungen führen weiter hierher. */}
        <Route path="flyer" element={<Navigate to="/verwaltung/werbung" replace />} />
        <Route path="lieferung" element={nur('lieferung', <LieferEinstellungen b={b} aendere={aendere} />)} />
        <Route path="*" element={<Navigate to="/verwaltung" replace />} />
      </Routes>
    </Seitenblatt>
  )
}
