// Bilder für Netzwerke, im Browser auf ein Canvas gezeichnet und als PNG heruntergeladen. Nichts
// wird hochgeladen, und es gibt keine Fotos. Auch das Logo fehlt mit Absicht: Es liegt in Storage auf
// einer anderen Adresse, und ein Canvas darf Bilder von dort nur lesen, wenn der Bucket eine
// CORS-Freigabe hat. Statt den Bucket dafür zu öffnen, steht ein Monogramm in der Akzentfarbe da.

export type BildFormat = 'story' | 'feed' | 'quadrat'
export const BILDFORMATE: BildFormat[] = ['story', 'feed', 'quadrat']
export const BILDGROESSE: Record<BildFormat, { w: number; h: number }> = {
  story: { w: 1080, h: 1920 }, // 9:16 – Story und Reel
  feed: { w: 1080, h: 1350 }, // 4:5
  quadrat: { w: 1080, h: 1080 },
}

/** Bricht Text an Wortgrenzen um; ein einzelnes zu langes Wort bleibt auf einer Zeile. */
export function umbrich(text: string, maxBreite: number, misst: (s: string) => number): string[] {
  const zeilen: string[] = []
  for (const absatz of text.split('\n')) {
    let zeile = ''
    for (const wort of absatz.split(/\s+/).filter(Boolean)) {
      const probe = zeile ? `${zeile} ${wort}` : wort
      if (zeile && misst(probe) > maxBreite) { zeilen.push(zeile); zeile = wort } else zeile = probe
    }
    if (zeile) zeilen.push(zeile)
  }
  return zeilen
}

export interface BildInhalt {
  name: string
  ort: string
  titel: string
  text: string
  /** „Sa, So · 6:00–9:00“ */
  wann: string
  adresse: string
  /** Akzentfarbe der Bäckerei, schon lesbar gemacht (Spiegel). */
  farbe: string
}

const SCHRIFT = {
  titel: '500 {px}px "Zettel Titel", "Zettel Serif", Georgia, serif',
  hand: '500 {px}px "Zettel Hand", "Comic Sans MS", cursive',
  druck: '400 {px}px "Zettel Serif", Georgia, serif',
  fett: '600 {px}px "Zettel Serif", Georgia, serif',
}
const schrift = (art: keyof typeof SCHRIFT, px: number) => SCHRIFT[art].replace('{px}', String(px))

/** Die Schriften sind Web-Schriften: ohne Laden zeichnet das Canvas mit der Ersatzschrift. */
export async function ladeSchriften(): Promise<void> {
  await Promise.all((Object.keys(SCHRIFT) as (keyof typeof SCHRIFT)[]).map((a) => document.fonts.load(schrift(a, 48), 'Äöü Hallo')))
}

/** Der erste Buchstabe des Namens (auch bei Umlauten und Emojis ganz), für das Monogramm im Bild. */
export const anfangsbuchstabe = (name: string) => ([...name.trim()][0] ?? '').toUpperCase()

/**
 * Zeichnet das Bild. Bei der Story bleiben oben und unten Streifen frei, die Instagram mit
 * Name und Antwortfeld überdeckt; der Inhalt liegt in der Mitte.
 */
export function zeichneBild(ctx: CanvasRenderingContext2D, format: BildFormat, inhalt: BildInhalt): void {
  const { w, h } = BILDGROESSE[format]
  const rand = 96
  const oben = format === 'story' ? 250 : rand
  const unten = format === 'story' ? h - 340 : h - rand
  const k = format === 'quadrat' ? 0.82 : format === 'feed' ? 0.94 : 1
  const breite = w - 2 * rand

  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = '#fbf7ef'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = inhalt.farbe
  ctx.fillRect(0, 0, w, 24)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'

  // Kopf: Monogramm (rund, in der Akzentfarbe) und Name.
  let y = oben
  const kreis = Math.round(132 * k)
  ctx.fillStyle = inhalt.farbe
  ctx.beginPath(); ctx.arc(rand + kreis / 2, y + kreis / 2, kreis / 2, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'center'
  ctx.font = schrift('titel', Math.round(76 * k))
  ctx.fillText(anfangsbuchstabe(inhalt.name), rand + kreis / 2, y + kreis / 2 + 26 * k)
  ctx.textAlign = 'left'
  const textX = rand + kreis + 36
  ctx.fillStyle = '#24211d'
  ctx.font = schrift('titel', Math.round(62 * k))
  ctx.fillText(inhalt.name, textX, y + kreis / 2 + (inhalt.ort ? 4 : 20 * k), w - textX - rand)
  if (inhalt.ort) {
    ctx.fillStyle = '#5b5248'
    ctx.font = schrift('druck', Math.round(38 * k))
    ctx.fillText(inhalt.ort, textX, y + kreis / 2 + 52 * k, w - textX - rand)
  }
  y += kreis + 80 * k

  // Überschrift in der Handschrift, in der Akzentfarbe.
  ctx.fillStyle = inhalt.farbe
  const kopf = Math.round(112 * k)
  ctx.font = schrift('hand', kopf)
  for (const zeile of umbrich(inhalt.titel, breite, (s) => ctx.measureText(s).width)) {
    y += kopf * 1.08
    ctx.fillText(zeile, rand, y)
  }
  y += 44 * k

  // Satz und Zeiten.
  ctx.fillStyle = '#24211d'
  const satz = Math.round(48 * k)
  ctx.font = schrift('druck', satz)
  for (const zeile of umbrich(inhalt.text, breite, (s) => ctx.measureText(s).width)) {
    y += satz * 1.4
    ctx.fillText(zeile, rand, y)
  }
  y += 36 * k
  ctx.font = schrift('fett', Math.round(42 * k))
  for (const zeile of umbrich(inhalt.wann, breite, (s) => ctx.measureText(s).width)) {
    y += 42 * k * 1.4
    ctx.fillText(zeile, rand, y)
  }

  // Die Adresse als Schild am Fuß des Inhalts.
  const hoehe = Math.round(120 * k)
  const schild = unten - hoehe
  ctx.fillStyle = inhalt.farbe
  ctx.beginPath(); ctx.roundRect(rand, schild, breite, hoehe, hoehe / 2); ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'center'
  ctx.font = schrift('fett', Math.round(48 * k))
  ctx.fillText(inhalt.adresse, w / 2, schild + hoehe / 2 + 17 * k, breite - 60)
}
