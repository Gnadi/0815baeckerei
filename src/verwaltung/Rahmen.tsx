import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, Route, Routes, useLocation } from 'react-router'
import { Seitenblatt } from '../konto/Seitenblatt'
import { abmelden } from '../services/konto'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import { Abos } from './Abos'
import { Bestellungen } from './Bestellungen'
import { LieferEinstellungen } from './LieferEinstellungen'
import { Sortiment } from './Sortiment'
import { Uebersicht } from './Uebersicht'

const BEREICHE = [
  { pfad: '', schluessel: 'uebersicht' },
  { pfad: 'bestellungen', schluessel: 'bestellungen' },
  { pfad: 'abos', schluessel: 'abos' },
  { pfad: 'sortiment', schluessel: 'sortiment' },
  { pfad: 'lieferung', schluessel: 'lieferung' },
] as const

/**
 * Die angemeldete Verwaltung: Reiter oben, darunter ein Bereich. Die Bäckerei liegt hier als
 * Zustand, damit eine Änderung in einem Bereich (Name, Einstellungen, Sortiment) in den
 * anderen sofort stimmt, ohne neu zu laden.
 */
export function Rahmen({ start, email }: { start: VerwalteteBaeckerei; email: string }) {
  const { t } = useTranslation('verwaltung')
  const { t: tk } = useTranslation('konto')
  const [b, setB] = useState(start)
  const ort = useLocation()
  // Unter /verwaltung/<bereich>; der Router der Bäckerei kann unter /b/<slug> hängen.
  const aktiv = ort.pathname.replace(/\/$/, '').split('/verwaltung')[1]?.replace(/^\//, '') ?? ''
  const aendere = (teil: Partial<VerwalteteBaeckerei>) => setB((alt) => ({ ...alt, ...teil }))

  const reiter = (
    <nav className="reiter" aria-label={t('reiter.label')}>
      {BEREICHE.map((r) => (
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
      reiter={reiter}
      kopf={
        <p className="formular-konto">
          <strong>{b.stammdaten.name}</strong><br />
          {tk('angemeldetAls', { email })} · <button type="button" className="link-knopf" onClick={() => abmelden()}>{tk('abmelden')}</button>
        </p>
      }
    >
      <Routes>
        <Route index element={<Uebersicht b={b} aendere={aendere} />} />
        <Route path="bestellungen" element={<Bestellungen b={b} />} />
        <Route path="abos" element={<Abos b={b} />} />
        <Route path="sortiment" element={<Sortiment b={b} aendere={aendere} />} />
        <Route path="lieferung" element={<LieferEinstellungen b={b} aendere={aendere} />} />
        <Route path="*" element={<Navigate to="/verwaltung" replace />} />
      </Routes>
    </Seitenblatt>
  )
}
