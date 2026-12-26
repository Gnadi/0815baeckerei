// Abstürze im Browser (src/components/Fehlergrenze.tsx) landen hier und damit im Log von Vercel, wo ein
// Alarm darauf zeigen kann. Ohne das bliebe eine weiße Seite auf dem Zettel unbemerkt.
// Nur Fehlertext, Stelle und Pfad, gekürzt – keine Eingaben, keine Query (dort stünde der Schlüssel eines Links).

const kurz = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '')

export async function bericht(request: Request): Promise<Response> {
  const roh = await request.text().catch(() => '')
  if (roh.length > 8000) return new Response(null, { status: 413 })
  let d: Record<string, unknown> = {}
  try { d = JSON.parse(roh) } catch { return new Response(null, { status: 400 }) }
  console.error(JSON.stringify({
    severity: 'ERROR',
    quelle: 'browser',
    meldung: kurz(d.meldung, 300),
    stelle: kurz(d.stelle, 2000),
    pfad: kurz(d.pfad, 200).split('?')[0],
    host: kurz(request.headers.get('host'), 100),
  }))
  return new Response(null, { status: 204 })
}

/** Vercel Function (Node, Web-Handler). */
export function POST(request: Request): Promise<Response> {
  return bericht(request)
}
