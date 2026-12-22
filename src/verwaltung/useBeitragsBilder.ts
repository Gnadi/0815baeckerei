import { useCallback, useEffect, useRef, useState } from 'react'
import { ladeSchriften } from '../lib/bild'
import { ladeBild, ladeTeamFotos, loescheTeamFoto, speichereTeamFoto, type Fortschritt } from '../services/fotos'
import type { Motiv } from '../shared/beitraege'
import { FOTO_PLAETZE } from '../shared/bilder'

// Was die Social-Media-Seite lädt: Schriften, Beispielfotos, die Fotos des Teams und das Logo. Eigene Datei, damit
// Social.tsx nur noch die Beiträge zeigt und die Ladewege für sich lesbar bleiben.

/** Schriften einmal laden; bis dahin zeichnet nichts, sonst stünde kurz die Ersatzschrift da. */
export function useSchriften() {
  const [da, setDa] = useState(false)
  useEffect(() => {
    let aktiv = true
    ladeSchriften()
      .catch((f: unknown) => console.error('Schriften für Beiträge nicht geladen', f))
      .finally(() => { if (aktiv) setDa(true) })
    return () => { aktiv = false }
  }, [])
  return da
}

const beispielUrl = (m: Motiv) => `${import.meta.env.BASE_URL}beispielfotos/${m}.webp`
/** 240 px breit, für den Auswahlstreifen: Das volle Motiv (1080 px, bis 300 KB) kommt erst auf die Leinwand. */
export const vorschauUrl = (m: Motiv) => `${import.meta.env.BASE_URL}beispielfotos/klein/${m}.webp`

/** Beispielfotos erst laden, wenn ein Beitrag auf der Seite sie braucht, und dann behalten. */
export function useBeispielFotos(motive: Motiv[]) {
  const [bilder, setBilder] = useState<Partial<Record<Motiv, HTMLImageElement>>>({})
  const angefragt = useRef(new Set<Motiv>())
  const schluessel = [...new Set(motive)].sort().join(',')
  // Ohne Abbruch beim Aufräumen: Jedes Foto wird nur einmal angefragt, und ein späteres setBilder nach dem
  // Verlassen der Seite schadet nicht. Mit Abbruch ginge ein Foto verloren, wenn der Effekt neu läuft.
  useEffect(() => {
    for (const m of schluessel.split(',').filter(Boolean) as Motiv[]) {
      if (angefragt.current.has(m)) continue
      angefragt.current.add(m)
      const bild = new Image()
      bild.onload = () => setBilder((alt) => ({ ...alt, [m]: bild }))
      bild.onerror = () => { angefragt.current.delete(m); console.warn('Beispielfoto fehlt', m) }
      bild.src = beispielUrl(m)
    }
  }, [schluessel])
  return bilder
}

interface Geladen { id: string; pfad: string; url: string; bild: HTMLImageElement }

function alsBild(id: string, pfad: string, daten: Blob): Promise<Geladen> {
  const url = URL.createObjectURL(daten)
  const bild = new Image()
  return new Promise((fertig, fehler) => {
    bild.onload = () => fertig({ id, pfad, url, bild })
    bild.onerror = () => { URL.revokeObjectURL(url); fehler(new Error('Foto nicht lesbar')) }
    bild.src = url
  })
}

type FotoFehler = { art: 'laden' | 'speichern' | 'unlesbar' | 'zu-gross' | 'voll' | 'nichtErlaubt' | 'verbindung'; code?: string } | null

/**
 * Warum ein Foto nicht hochging, so genau es geht. Die Gründe kommen aus services/fotos.ts (Lesen, Verkleinern) und
 * aus der Function fotoHochladen; was keinen eigenen Text hat, zeigt wenigstens seinen Code – sonst sieht man in
 * Produktion nur „hat nicht geklappt“ und weiß nicht, woran.
 */
function fehlerAus(f: unknown): NonNullable<FotoFehler> {
  const grund = (f as Error | null)?.message ?? ''
  const code = String((f as { code?: unknown } | null)?.code ?? '')
  if (grund === 'unlesbar' || grund === 'kein-jpeg') return { art: 'unlesbar' }
  if (grund === 'zu-gross') return { art: 'zu-gross' }
  if (grund === 'voll') return { art: 'voll' }
  if (grund === 'kein-mitglied' || code === 'functions/permission-denied' || code === 'functions/unauthenticated') return { art: 'nichtErlaubt' }
  if (grund === 'keine-verbindung' || code === 'functions/unavailable') return { art: 'verbindung' }
  return { art: 'speichern', code: code || grund || 'unbekannt' }
}

/** Was gerade hochgeht: das wievielte Foto von wie vielen, und für welchen Beitrag (oder für die Sammlung oben). */
export type Hochladen = Fortschritt & { nr: number; von: number; fuer: string | null }

/** Die Fotos des Teams aus Storage (`services/fotos.ts`); als Blob geladen, damit das Canvas sie lesen darf. */
export function useTeamFotos(baeckereiId: string) {
  const [fotos, setFotos] = useState<Geladen[]>([])
  const [laedt, setLaedt] = useState(true)
  const [fehler, setFehler] = useState<FotoFehler>(null)
  const [hochladen, setHochladen] = useState<Hochladen | null>(null)
  const offen = useRef<Geladen[]>([])
  useEffect(() => { offen.current = fotos }, [fotos])
  useEffect(() => {
    let aktiv = true
    setLaedt(true)
    ladeTeamFotos(baeckereiId)
      .then((alle) => Promise.all(alle.map((f) => alsBild(f.id, f.pfad, f.daten).catch(() => null))))
      .then((geladen) => { if (aktiv) setFotos(geladen.filter((g): g is Geladen => g !== null)) })
      .catch((f: unknown) => { console.warn('Fotos nicht geladen', f); if (aktiv) setFehler({ art: 'laden' }) })
      .finally(() => { if (aktiv) setLaedt(false) })
    return () => { aktiv = false }
  }, [baeckereiId])
  // Beim Verlassen der Seite die Fotos wieder freigeben.
  useEffect(() => () => { for (const f of offen.current) URL.revokeObjectURL(f.url) }, [])

  /** Lädt die Dateien hoch (höchstens bis zur Grenze) und gibt die Kennung des ersten neuen Fotos zurück. */
  const hinzufuegen = useCallback(async (dateien: File[], fuer: string | null = null): Promise<string | null> => {
    setFehler(null)
    const neu: Geladen[] = []
    const von = Math.min(dateien.length, FOTO_PLAETZE - offen.current.length)
    try {
      for (const [i, datei] of dateien.slice(0, von).entries()) {
        try {
          const f = await speichereTeamFoto(baeckereiId, datei, (s) => setHochladen({ ...s, nr: i + 1, von, fuer }))
          const geladen = await alsBild(f.id, f.pfad, f.daten)
          neu.push(geladen)
          // Gleich zeigen, nicht erst am Ende: Bei mehreren Fotos sieht man so, dass es vorangeht.
          setFotos((alt) => [geladen, ...alt])
        } catch (f) {
          console.warn('Foto nicht gespeichert', f)
          setFehler(fehlerAus(f))
        }
      }
    } finally {
      setHochladen(null)
    }
    return neu[0]?.id ?? null
  }, [baeckereiId])
  const loeschen = useCallback(async (foto: Geladen) => {
    setFehler(null)
    try {
      await loescheTeamFoto(foto.pfad)
    } catch (f) {
      console.warn('Foto nicht gelöscht', f)
      setFehler(fehlerAus(f))
      return
    }
    URL.revokeObjectURL(foto.url)
    setFotos((alt) => alt.filter((f) => f.id !== foto.id))
  }, [])
  return { fotos, laedt, fehler, hochladen, hinzufuegen, loeschen }
}

/** Welcher Beitrag welches Foto zeigt; gemerkt auf diesem Gerät – jede:r im Team stellt sich die Beiträge selbst zusammen. */
export function useZuordnung(baeckerei: string) {
  const schluessel = `semmelpost-social-fotos-${baeckerei}`
  const [zuordnung, setZuordnung] = useState<Record<string, string>>(() => {
    try { return JSON.parse(localStorage.getItem(schluessel) ?? '{}') as Record<string, string> } catch { return {} }
  })
  const setze = useCallback((beitragId: string, fotoId: string | null) => setZuordnung((alt) => {
    const neu = { ...alt }
    if (fotoId) neu[beitragId] = fotoId
    else delete neu[beitragId]
    try { localStorage.setItem(schluessel, JSON.stringify(neu)) } catch { /* privates Fenster: gilt nur bis zum Neuladen */ }
    return neu
  }), [schluessel])
  return [zuordnung, setze] as const
}

/**
 * Das Logo der Bäckerei fürs Canvas, über die Function bildLaden: Direkt aus Storage geladen dürfte das Canvas
 * es ohne CORS-Freigabe am Bucket nicht verwenden. Ohne Logo steht in der Fußzeile nur der Name.
 */
export function useLogo(pfad: string | null) {
  const [logo, setLogo] = useState<HTMLImageElement | null>(null)
  useEffect(() => {
    setLogo(null)
    if (!pfad) return
    let aktiv = true
    let url: string | null = null
    ladeBild(pfad)
      .then((daten) => {
        if (!aktiv) return
        url = URL.createObjectURL(daten)
        const bild = new Image()
        bild.onload = () => { if (aktiv) setLogo(bild) }
        bild.src = url
      })
      .catch((f: unknown) => console.warn('Logo für Beiträge nicht geladen', f))
    return () => { aktiv = false; if (url) URL.revokeObjectURL(url) }
  }, [pfad])
  return logo
}
