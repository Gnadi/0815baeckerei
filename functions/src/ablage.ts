import type { Bucket } from '@google-cloud/storage'
import type { Ablage } from './fotos'

// Die Fotos des Teams in Cloud Storage. Ein eigenes Modul, das den Bucket als Parameter bekommt, damit
// tests/emulator/ablage.test.ts es gegen den Storage-Emulator prüfen kann (index.ts reicht den echten herein).

export function ablageIn(bucket: () => Bucket): Ablage {
  return {
    async lade(pfad) {
      const datei = bucket().file(pfad)
      const [da] = await datei.exists()
      if (!da) return null
      const [[daten], [meta]] = await Promise.all([datei.download(), datei.getMetadata()])
      return { daten, typ: String(meta.contentType ?? 'application/octet-stream') }
    },
    async liste(ordner) {
      const [dateien] = await bucket().getFiles({ prefix: `${ordner}/` })
      return dateien.map((d) => ({
        pfad: d.name,
        id: String(d.metadata.metadata?.id ?? `${d.name}-${d.metadata.generation}`),
        angelegt: Date.parse(String(d.metadata.timeCreated)),
      }))
    },
    async speichere(pfad, daten, id) {
      try {
        // ifGenerationMatch 0: nur anlegen, nie ein Foto auf einem belegten Platz ersetzen.
        await bucket().file(pfad).save(daten, {
          resumable: false, contentType: 'image/jpeg', metadata: { metadata: { id } }, preconditionOpts: { ifGenerationMatch: 0 },
        })
        return true
      } catch (fehler) {
        if ((fehler as { code?: unknown }).code === 412) return false
        throw fehler
      }
    },
    async loesche(pfad) {
      await bucket().file(pfad).delete({ ignoreNotFound: true })
    },
  }
}
