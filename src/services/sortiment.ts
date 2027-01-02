import { addDoc, collection, deleteDoc, doc, firestore, getDocs, orderBy, query, setDoc, updateDoc, writeBatch } from '../config/firestore'
import { bereinigeProdukt } from '../shared/bereinigen'
import type { ProduktDaten } from '../shared/pruefen'
import type { Einstellungen } from '../shared/typen'

// Sortiment und Einstellungen einer Bäckerei, für ihre Verwaltung. Die Regeln lassen nur
// Mitglieder schreiben und prüfen jedes Produkt vollständig – deshalb wird ein Produkt immer
// als Ganzes geschrieben, auch wenn sich nur die Reihenfolge ändert.

export interface GespeichertesProdukt extends ProduktDaten {
  id: string
}

const produkte = (baeckereiId: string) => collection(firestore(), 'baeckereien', baeckereiId, 'produkte')

function alsProdukt(id: string, roh: Record<string, unknown>): GespeichertesProdukt | null {
  const p = bereinigeProdukt(id, roh)
  if (!p) return null
  const { id: _id, ...rest } = p
  return {
    id,
    ...rest,
    reihenfolge: typeof roh.reihenfolge === 'number' ? roh.reihenfolge : 0,
    aktiv: roh.aktiv !== false,
    nurFirmen: roh.nurFirmen === true,
  }
}

export async function ladeProdukte(baeckereiId: string): Promise<GespeichertesProdukt[]> {
  const ergebnis = await getDocs(query(produkte(baeckereiId), orderBy('reihenfolge')))
  return ergebnis.docs.map((d) => alsProdukt(d.id, d.data())).filter((p): p is GespeichertesProdukt => p !== null)
}

const nurDaten = (p: ProduktDaten): ProduktDaten => ({
  name: p.name.trim(), notiz: p.notiz.trim(), preis: p.preis, form: p.form, kontingent: p.kontingent,
  allergene: [...p.allergene].sort(), reihenfolge: p.reihenfolge, aktiv: p.aktiv, nurFirmen: p.nurFirmen,
})

/** Legt ein Produkt an (ohne `id`) oder ersetzt es; gibt die ID zurück. */
export async function speichereProdukt(baeckereiId: string, id: string | null, p: ProduktDaten): Promise<string> {
  if (id) {
    await setDoc(doc(produkte(baeckereiId), id), nurDaten(p))
    return id
  }
  return (await addDoc(produkte(baeckereiId), nurDaten(p))).id
}

/** Legt mehrere Produkte in einem Schritt an (Vorlage) – jedes vollständig, wie die Regeln es wollen. */
export async function legeProdukteAn(baeckereiId: string, liste: ProduktDaten[]): Promise<void> {
  const stapel = writeBatch(firestore())
  for (const p of liste) stapel.set(doc(produkte(baeckereiId)), nurDaten(p))
  await stapel.commit()
}

export async function loescheProdukt(baeckereiId: string, id: string): Promise<void> {
  await deleteDoc(doc(produkte(baeckereiId), id))
}

/** Schaltet mehrere Produkte auf einmal auf den Zettel oder pausiert sie; jedes wird vollständig geschrieben. */
export async function setzeAktiv(baeckereiId: string, liste: GespeichertesProdukt[], aktiv: boolean): Promise<void> {
  const stapel = writeBatch(firestore())
  for (const p of liste) stapel.set(doc(produkte(baeckereiId), p.id), nurDaten({ ...p, aktiv }))
  await stapel.commit()
}

/** Löscht mehrere Produkte in einem Schritt. */
export async function loescheProdukte(baeckereiId: string, ids: string[]): Promise<void> {
  const stapel = writeBatch(firestore())
  for (const id of ids) stapel.delete(doc(produkte(baeckereiId), id))
  await stapel.commit()
}

/** Tauscht die Plätze zweier Produkte in einem Schritt. */
export async function tauscheReihenfolge(baeckereiId: string, a: GespeichertesProdukt, b: GespeichertesProdukt): Promise<void> {
  const stapel = writeBatch(firestore())
  stapel.set(doc(produkte(baeckereiId), a.id), nurDaten({ ...a, reihenfolge: b.reihenfolge }))
  stapel.set(doc(produkte(baeckereiId), b.id), nurDaten({ ...b, reihenfolge: a.reihenfolge }))
  await stapel.commit()
}

export async function speichereEinstellungen(baeckereiId: string, e: Einstellungen): Promise<void> {
  await updateDoc(doc(firestore(), 'baeckereien', baeckereiId), { einstellungen: e })
}
