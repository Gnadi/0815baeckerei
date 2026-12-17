import type { Beitrag } from '../shared/beitraege'
import type { BildForm } from '../shared/beitraege'

// Social-Media-Beiträge, im Browser auf ein Canvas gezeichnet und als PNG heruntergeladen. Aufgebaut wie
// ein Plakat, nicht wie ein Brief: eine große Überschrift, höchstens zwei Zeilen Fakten, Gebäck im Bild,
// die Adresse unten. Ein eigenes Foto bleibt auf dem Gerät und wird nirgends hochgeladen.
// Das Logo kommt aus Storage; ein Canvas darf es nur lesen, wenn der Bucket CORS erlaubt
// (storage-cors.json). Ohne steht der Name allein als Schriftzug da.

export type BildFormat = 'feed' | 'story'
export const BILDFORMATE: BildFormat[] = ['feed', 'story']
export const BILDGROESSE: Record<BildFormat, { w: number; h: number }> = {
  feed: { w: 1080, h: 1350 }, // 4:5
  story: { w: 1080, h: 1920 }, // 9:16 – Story und Reel
}

/**
 * Was frei bleiben muss. Im Feed schneidet Instagram das Raster seitlich auf 3:4 zu, bei der Story
 * liegen oben Name und Fortschritt, unten das Antwortfeld darüber.
 */
const RAND: Record<BildFormat, { x: number; oben: number; unten: number }> = {
  feed: { x: 96, oben: 88, unten: 88 },
  story: { x: 96, oben: 250, unten: 360 },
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

/**
 * Die größte Schrift zwischen `max` und `min`, bei der der Text in höchstens `zeilen` Zeilen passt
 * und kein Wort über den Rand ragt. Passt nichts, gilt `min` (und das Canvas staucht die Zeile).
 */
export function passend(text: string, breite: number, zeilen: number, max: number, min: number, misst: (s: string, px: number) => number): { px: number; zeilen: string[] } {
  for (let px = max; px > min; px -= 4) {
    const z = umbrich(text, breite, (s) => misst(s, px))
    if (z.length <= zeilen && z.every((s) => misst(s, px) <= breite)) return { px, zeilen: ausgeglichen(text, breite, z.length, (s) => misst(s, px)) }
  }
  return { px: min, zeilen: umbrich(text, breite, (s) => misst(s, min)) }
}

/**
 * Gleich lange Zeilen statt einer vollen und einem einzelnen Wort darunter („Frühstück bis an eure / Tür“):
 * die schmalste Breite, bei der der Text noch in gleich vielen Zeilen bleibt.
 */
function ausgeglichen(text: string, breite: number, anzahl: number, misst: (s: string) => number): string[] {
  let beste = umbrich(text, breite, misst)
  if (anzahl < 2) return beste
  for (let b = breite - 10; b > breite * 0.5; b -= 10) {
    const z = umbrich(text, b, misst)
    if (z.length > anzahl || z.some((s) => misst(s) > b)) break
    beste = z
  }
  return beste
}

/** Der erste Buchstabe des Namens (auch bei Umlauten und Emojis ganz). */
export const anfangsbuchstabe = (name: string) => ([...name.trim()][0] ?? '').toUpperCase()

const SCHRIFT = {
  titel: '500 {px}px "Zettel Titel", "Zettel Serif", Georgia, serif',
  fett: '700 {px}px "Zettel Serif", Georgia, serif',
  druck: '400 {px}px "Zettel Serif", Georgia, serif',
  kursiv: 'italic 500 {px}px "Zettel Serif", Georgia, serif',
  hand: '600 {px}px "Zettel Hand", "Comic Sans MS", cursive',
}
type Schrift = keyof typeof SCHRIFT
const schrift = (art: Schrift, px: number) => SCHRIFT[art].replace('{px}', String(Math.round(px)))

/** Die Schriften sind Web-Schriften: ohne Laden zeichnet das Canvas mit der Ersatzschrift. */
export async function ladeSchriften(): Promise<void> {
  await Promise.all((Object.keys(SCHRIFT) as Schrift[]).map((a) => document.fonts.load(schrift(a, 48), 'Äöü Hallo')))
}

const CREME = '#fbf5e9'
const PAPIER = '#f6eedf'
const TUSCHE = '#24211d'
const TUSCHE_LEICHT = '#5b5248'

export interface Marke {
  name: string
  /** „kornblume.semmelpost.at“ */
  adresse: string
  /** Akzentfarbe der Bäckerei, schon lesbar gemacht (Spiegel): weiße Schrift steht darauf gut. */
  farbe: string
}

export interface Mittel {
  /** Gebäck als Bild, dunkel für Papier, hell für die Farbfläche. */
  gebaeck: (form: BildForm, hell: boolean) => HTMLImageElement | undefined
  /** Eigenes Foto; dann wird jeder Beitrag zum Foto-Layout. */
  foto?: HTMLImageElement | null
  /** Logo oder Symbol der Bäckerei, schon geladen; ohne steht nur der Name da. */
  logo?: HTMLImageElement | null
}

type Ctx = CanvasRenderingContext2D

/** Ein immer gleiches Korn, damit die Fläche nach Papier aussieht und nicht nach Bildschirm. */
function korn(ctx: Ctx, w: number, h: number, farbe: string, alpha: number) {
  let s = 7
  const zufall = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  ctx.save()
  ctx.fillStyle = farbe
  ctx.globalAlpha = alpha
  for (let i = 0; i < (w * h) / 900; i++) ctx.fillRect(zufall() * w, zufall() * h, 1.6 + zufall() * 1.6, 1.6 + zufall() * 1.6)
  ctx.restore()
}

function zeilen(ctx: Ctx, z: string[], x: number, y: number, px: number, abstand: number, breite: number): number {
  for (const zeile of z) { y += px * abstand; ctx.fillText(zeile, x, y, breite) }
  return y
}

const misstMit = (ctx: Ctx, art: Schrift) => (s: string, px: number) => { ctx.font = schrift(art, px); return ctx.measureText(s).width }

/** Runder Stempel mit gezacktem Rand, leicht schräg – wie ein Aufkleber. */
function sticker(ctx: Ctx, x: number, y: number, r: number, text: string, grund: string, schriftFarbe: string) {
  if (!text) return
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(0.21)
  ctx.beginPath()
  const zacken = 28
  for (let i = 0; i <= zacken * 2; i++) {
    const winkel = (i / (zacken * 2)) * Math.PI * 2
    const rr = i % 2 ? r : r * 0.92
    ctx.lineTo(Math.cos(winkel) * rr, Math.sin(winkel) * rr)
  }
  ctx.closePath()
  ctx.shadowColor = 'rgba(0, 0, 0, .18)'
  ctx.shadowBlur = 18
  ctx.shadowOffsetY = 6
  ctx.fillStyle = grund
  ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.strokeStyle = schriftFarbe
  ctx.globalAlpha = 0.5
  ctx.lineWidth = 3
  ctx.setLineDash([2, 9])
  ctx.beginPath(); ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2); ctx.stroke()
  ctx.globalAlpha = 1
  ctx.setLineDash([])
  ctx.fillStyle = schriftFarbe
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const { px } = passend(text.toUpperCase(), r * 1.35, 1, r * 0.48, 20, misstMit(ctx, 'hand'))
  ctx.font = schrift('hand', px)
  ctx.fillText(text.toUpperCase(), 0, 2, r * 1.4)
  ctx.restore()
}

/**
 * Das Logo rund auf hellem Grund, damit es auf jeder Farbe und jedem Foto lesbar bleibt, daneben der
 * Name. Ein breites Logo passt sich in den Kreis ein, statt beschnitten zu werden.
 */
function logoMarke(ctx: Ctx, logo: HTMLImageElement, name: string, mitte: number, y: number, farbe: string, breite: number) {
  const d = 128
  ctx.save()
  ctx.font = schrift('titel', 46)
  const platz = breite - 2 * 110 - d - 26
  const { px } = passend(name, platz, 1, 46, 26, misstMit(ctx, 'titel'))
  ctx.font = schrift('titel', px)
  const textB = Math.min(ctx.measureText(name).width, platz)
  const links = mitte - (d + 26 + textB) / 2
  const cx = links + d / 2
  const cy = y - px * 0.35
  ctx.shadowColor = 'rgba(0, 0, 0, .2)'
  ctx.shadowBlur = 14
  ctx.shadowOffsetY = 4
  ctx.fillStyle = '#fffdf8'
  ctx.beginPath(); ctx.arc(cx, cy, d / 2, 0, Math.PI * 2); ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.clip()
  const innen = d * 0.74
  const k = Math.min(innen / logo.naturalWidth, innen / logo.naturalHeight)
  ctx.drawImage(logo, cx - (logo.naturalWidth * k) / 2, cy - (logo.naturalHeight * k) / 2, logo.naturalWidth * k, logo.naturalHeight * k)
  ctx.restore()
  ctx.save()
  ctx.fillStyle = farbe
  ctx.font = schrift('titel', px)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(name, links + d + 26, y, platz)
  ctx.restore()
}

/** Der Name als Schriftzug mit zwei feinen Strichen, mittig – oder mit Logo, wenn es eins gibt. */
function wortmarke(ctx: Ctx, name: string, mitte: number, y: number, farbe: string, breite: number, logo?: HTMLImageElement | null) {
  if (logo) return logoMarke(ctx, logo, name, mitte, y, farbe, breite)
  ctx.save()
  ctx.fillStyle = farbe
  ctx.strokeStyle = farbe
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  const { px } = passend(name, breite - 200, 1, 50, 26, misstMit(ctx, 'titel'))
  ctx.font = schrift('titel', px)
  ctx.fillText(name, mitte, y, breite - 200)
  const halb = Math.min(ctx.measureText(name).width, breite - 200) / 2
  ctx.globalAlpha = 0.55
  ctx.lineWidth = 2.5
  for (const s of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(mitte + s * (halb + 28), y - px * 0.32)
    ctx.lineTo(mitte + s * (halb + 86), y - px * 0.32)
    ctx.stroke()
  }
  ctx.restore()
}

/** Die Adresse als Schild – das Einzige, was sich die Kundschaft merken muss. */
function adressschild(ctx: Ctx, adresse: string, mitte: number, unten: number, breite: number, grund: string, schriftFarbe: string, umriss = false, links?: number) {
  ctx.save()
  ctx.font = schrift('fett', 44)
  const textBreite = Math.min(ctx.measureText(adresse).width, breite - 120)
  const b = textBreite + 110
  // Linksbündig, wenn der Text darüber es auch ist (Foto-Layout).
  if (links !== undefined) mitte = links + b / 2
  const h = 104
  ctx.beginPath()
  ctx.roundRect(mitte - b / 2, unten - h, b, h, h / 2)
  if (umriss) { ctx.strokeStyle = grund; ctx.lineWidth = 4; ctx.stroke() } else { ctx.fillStyle = grund; ctx.fill() }
  ctx.fillStyle = schriftFarbe
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(adresse, mitte, unten - h / 2 + 3, breite - 120)
  ctx.restore()
}

/**
 * Gebäck als Gruppe: eins hinten in der Mitte, zwei davor links und rechts – wie auf einem Brett.
 * Eins allein wird groß; als Reihe (unten auf dem Plakat) nebeneinander.
 */
function gebaeckGruppe(ctx: Ctx, formen: BildForm[], mittel: Mittel, mitte: number, y: number, breite: number, hoehe: number) {
  const bilder = formen.map((f) => mittel.gebaeck(f, false)).filter((b): b is HTMLImageElement => !!b)
  if (bilder.length < 3) return gebaeckReihe(ctx, formen, mittel, false, mitte, y, breite, hoehe)
  const s = Math.min(breite / 1.9, hoehe / 1.08)
  const oben = y + (hoehe - 1.08 * s) / 2
  ctx.drawImage(bilder[0], mitte - s / 2, oben, s, s * 0.7)
  const v = s * 0.9
  ctx.drawImage(bilder[1], mitte - s * 0.5 - v / 2, oben + s * 0.45, v, v * 0.7)
  ctx.drawImage(bilder[2], mitte + s * 0.5 - v / 2, oben + s * 0.45, v, v * 0.7)
}

/** Gebäck nebeneinander, leicht versetzt; eins allein wird groß. */
function gebaeckReihe(ctx: Ctx, formen: BildForm[], mittel: Mittel, hell: boolean, mitte: number, y: number, breite: number, hoehe: number) {
  const bilder = formen.map((f) => mittel.gebaeck(f, hell)).filter((b): b is HTMLImageElement => !!b)
  if (!bilder.length) return
  const einzel = Math.min(breite / (bilder.length === 1 ? 1 : bilder.length * 0.86), hoehe / 0.7)
  const gesamt = einzel * (bilder.length === 1 ? 1 : 1 + (bilder.length - 1) * 0.86)
  bilder.forEach((bild, i) => {
    const x = mitte - gesamt / 2 + i * einzel * 0.86
    const versatz = bilder.length > 1 && i % 2 === 1 ? -einzel * 0.08 : 0
    ctx.drawImage(bild, x, y + versatz + (hoehe - einzel * 0.7) / 2, einzel, einzel * 0.7)
  })
}

interface Textblock { kicker: string; titel: string; fakten: string[] }

/** Misst Kicker, Überschrift und Fakten, damit der Block in der freien Fläche mittig stehen kann. */
function textblock(ctx: Ctx, b: Textblock, breite: number, titelMax: number, titelArt: Schrift = 'fett', etikett = false) {
  const kopf = passend(b.titel, breite, 4, titelMax, 64, misstMit(ctx, titelArt))
  // Als Etikett (Versalien, gesperrt) ist der Kicker kleiner und gehört zur Schrift der Überschrift.
  const kickerPx = etikett ? 30 : 50
  // Nebentext ≥ 44 px: am Handy (1080 px ≈ 390 pt) sind das rund 16 pt.
  const faktPx = 44
  const fakten = b.fakten.filter(Boolean).flatMap((f) => passend(f, breite, 2, faktPx, 36, misstMit(ctx, 'druck')).zeilen)
  const hoehe = (b.kicker ? kickerPx * (etikett ? 2.1 : 1.5) : 0) + kopf.zeilen.length * kopf.px * 1.06 + (fakten.length ? 34 + fakten.length * faktPx * 1.4 : 0)
  return { kopf, kickerPx, faktPx, fakten, hoehe, etikett }
}

/** Die Überschrift wird kleiner, bis der Block in die Höhe passt. */
function textblockIn(ctx: Ctx, b: Textblock, breite: number, titelMax: number, hoehe: number, titelArt: Schrift = 'fett', etikett = false) {
  let m = textblock(ctx, b, breite, titelMax, titelArt, etikett)
  for (let max = titelMax - 8; m.hoehe > hoehe && max >= 64; max -= 8) m = textblock(ctx, b, breite, max, titelArt, etikett)
  return m
}

function zeichneText(ctx: Ctx, b: Textblock, m: ReturnType<typeof textblock>, x: number, y: number, breite: number, farben: { kicker: string; titel: string; fakten: string }, titelArt: Schrift = 'fett') {
  if (b.kicker) {
    ctx.fillStyle = farben.kicker
    if (m.etikett) {
      ctx.save()
      ctx.font = schrift('fett', m.kickerPx)
      ctx.letterSpacing = `${Math.round(m.kickerPx * 0.16)}px`
      ctx.fillText(b.kicker.toLocaleUpperCase('de'), x, y + m.kickerPx, breite)
      ctx.restore()
      y += m.kickerPx * 2.1
    } else {
      ctx.font = schrift('hand', m.kickerPx)
      ctx.fillText(b.kicker, x, y + m.kickerPx, breite)
      y += m.kickerPx * 1.5
    }
  }
  ctx.fillStyle = farben.titel
  ctx.font = schrift(titelArt, m.kopf.px)
  y = zeilen(ctx, m.kopf.zeilen, x, y - m.kopf.px * 0.12, m.kopf.px, 1.06, breite) + m.kopf.px * 0.12
  if (m.fakten.length) {
    y += 34
    ctx.fillStyle = farben.fakten
    ctx.font = schrift('druck', m.faktPx)
    y = zeilen(ctx, m.fakten, x, y - m.faktPx * 0.3, m.faktPx, 1.4, breite)
  }
}

/** Die Farbe der Bäckerei als Fläche, mit Lichtschein und Korn, damit sie nicht flach wirkt. */
function grundFarbe(ctx: Ctx, w: number, h: number, farbe: string) {
  ctx.fillStyle = farbe
  ctx.fillRect(0, 0, w, h)
  const schein = ctx.createRadialGradient(w / 2, h * 0.3, 50, w / 2, h * 0.3, h * 0.8)
  schein.addColorStop(0, 'rgba(255, 255, 255, .14)')
  schein.addColorStop(1, 'rgba(0, 0, 0, .18)')
  ctx.fillStyle = schein
  ctx.fillRect(0, 0, w, h)
  korn(ctx, w, h, '#fff', 0.06)
}

function plakat(ctx: Ctx, format: BildFormat, b: Beitrag, marke: Marke, mittel: Mittel) {
  const { w, h } = BILDGROESSE[format]
  const r = RAND[format]
  grundFarbe(ctx, w, h, marke.farbe)
  // Ein feiner Rahmen wie bei einem gedruckten Aushang.
  ctx.strokeStyle = 'rgba(255, 255, 255, .35)'
  ctx.lineWidth = 3
  ctx.beginPath(); ctx.roundRect(40, format === 'story' ? r.oben - 70 : 40, w - 80, (format === 'story' ? h - r.unten + 40 : h - 40) - (format === 'story' ? r.oben - 70 : 40), 28); ctx.stroke()

  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  wortmarke(ctx, marke.name, w / 2, r.oben + 62, CREME, w, mittel.logo)
  const unten = h - r.unten - 20
  adressschild(ctx, marke.adresse, w / 2, unten, w - 2 * r.x, CREME, CREME, true)

  // Das Gebäck liegt groß und in Farbe auf einem hellen Teller: ein klarer Blickfang wie ein freigestelltes
  // Produktfoto, statt kleiner Umrisse am Rand.
  const tellerD = format === 'story' ? 560 : 400
  const tellerY = unten - 104 - 44 - tellerD
  teller(ctx, w / 2, tellerY + tellerD / 2, tellerD / 2)
  gebaeckGruppe(ctx, b.formen, mittel, w / 2, tellerY - tellerD * 0.06, tellerD * 1.3, tellerD * 1.1)

  // Der Stempel sitzt unten rechts am Teller, neben dem Gebäck statt darauf.
  if (b.sticker) sticker(ctx, w / 2 + tellerD * 0.74, tellerY + tellerD * 0.8, 88, b.sticker, CREME, marke.farbe)
  const breite = w - 2 * r.x - 40
  const oben = r.oben + 110
  const frei = tellerY - 40 - oben
  const m = textblockIn(ctx, b, breite, format === 'story' ? 168 : 150, frei)
  zeichneText(ctx, b, m, w / 2, oben + Math.max(0, (frei - m.hoehe) / 2), breite, { kicker: 'rgba(255, 255, 255, .85)', titel: CREME, fakten: 'rgba(255, 255, 255, .9)' })
}

/** Ein heller Teller von oben, mit Schatten und Rand. */
function teller(ctx: Ctx, x: number, y: number, radius: number) {
  ctx.save()
  ctx.shadowColor = 'rgba(10, 8, 4, .35)'
  ctx.shadowBlur = 50
  ctx.shadowOffsetY = 18
  ctx.fillStyle = '#f6efe2'
  ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill()
  ctx.restore()
  ctx.save()
  ctx.strokeStyle = 'rgba(120, 90, 50, .14)'
  ctx.lineWidth = 3
  ctx.beginPath(); ctx.arc(x, y, radius * 0.8, 0, Math.PI * 2); ctx.stroke()
  const innen = ctx.createRadialGradient(x, y - radius * 0.3, radius * 0.1, x, y, radius)
  innen.addColorStop(0, 'rgba(255, 255, 255, .5)')
  innen.addColorStop(1, 'rgba(160, 120, 70, .12)')
  ctx.fillStyle = innen
  ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill()
  ctx.restore()
}

function papier(ctx: Ctx, format: BildFormat, b: Beitrag, marke: Marke, mittel: Mittel, danke = false) {
  const { w, h } = BILDGROESSE[format]
  const r = RAND[format]
  ctx.fillStyle = PAPIER
  ctx.fillRect(0, 0, w, h)
  const rand = ctx.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, h * 0.75)
  rand.addColorStop(0, 'rgba(0, 0, 0, 0)')
  rand.addColorStop(1, 'rgba(120, 80, 30, .12)')
  ctx.fillStyle = rand
  ctx.fillRect(0, 0, w, h)
  korn(ctx, w, h, '#8a6a3a', 0.08)
  // Oben ein Streifen in der Farbe der Bäckerei: auf allen Beiträgen gleich, damit man sie erkennt.
  ctx.fillStyle = marke.farbe
  ctx.fillRect(0, 0, w, 18)

  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  wortmarke(ctx, marke.name, w / 2, r.oben + 62, marke.farbe, w, mittel.logo)
  const unten = h - r.unten - 20
  // Die Bitte um eine Bewertung führt zu Google, nicht in den Laden: dort keine Adresse, sie würde in die Irre führen.
  const mitAdresse = b.art !== 'bewertung'
  if (mitAdresse) adressschild(ctx, marke.adresse, w / 2, unten, w - 2 * r.x, marke.farbe, '#fff')

  const breite = w - 2 * r.x - 40
  const titelArt: Schrift = 'fett'
  const textUnten = mitAdresse ? unten - 104 - 50 : unten - 40
  const bildOben = r.oben + 110
  // Der Text bekommt höchstens die Hälfte der Fläche, das Gebäck den Rest.
  const m = textblockIn(ctx, b, breite, danke ? 230 : format === 'story' ? 150 : 132, (textUnten - bildOben) * 0.55, titelArt)
  const textOben = textUnten - m.hoehe
  const bildH = Math.max(160, Math.min(format === 'story' ? 720 : 520, textOben - 50 - bildOben))
  const bildY = bildOben + Math.max(0, (textOben - 50 - bildOben - bildH) / 2)
  gebaeckGruppe(ctx, b.formen, mittel, w / 2, bildY, w - 2 * r.x - (b.formen.length === 1 ? 140 : 40), danke ? bildH * 0.85 : bildH)
  zeichneText(ctx, b, m, w / 2, textOben, breite, { kicker: marke.farbe, titel: danke ? marke.farbe : TUSCHE, fakten: TUSCHE_LEICHT }, titelArt)
  sticker(ctx, w - r.x - 90, Math.max(bildY + 40, r.oben + 190), 112, b.sticker, marke.farbe, '#fff')
}

/** Füllend zuschneiden; die Mitte des Fotos bleibt in der Mitte der Fläche. */
function fotoFuellend(ctx: Ctx, bild: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const k = Math.max(w / bild.naturalWidth, h / bild.naturalHeight)
  const sb = w / k
  const sh = h / k
  ctx.drawImage(bild, (bild.naturalWidth - sb) / 2, (bild.naturalHeight - sh) / 2, sb, sh, x, y, w, h)
}

/** Text für Foto-Beiträge: Etikett, Überschrift und eine Zeile – die besten echten Beiträge haben nicht mehr. */
const kurz = (b: Beitrag): Beitrag => ({ ...b, fakten: b.fakten.filter(Boolean).slice(0, 1) })

/**
 * Fußzeile im Band: kleines Logo, Name und Adresse in einer Zeile. Die Marke gehört so zur Fläche, statt als
 * Schild auf dem Foto zu kleben – aufgesetzte Schilder und Stempel lasen die Prüfer als „Vorlage“.
 */
function fusszeile(ctx: Ctx, marke: Marke, x: number, grundlinie: number, breite: number, logo?: HTMLImageElement | null) {
  ctx.save()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  let tx = x
  if (logo) {
    const d = 58
    const k = Math.min(d / logo.naturalWidth, d / logo.naturalHeight)
    ctx.fillStyle = CREME
    ctx.beginPath(); ctx.arc(x + d / 2, grundlinie - 11, d / 2 + 6, 0, Math.PI * 2); ctx.fill()
    ctx.drawImage(logo, x + (d - logo.naturalWidth * k) / 2, grundlinie - 11 - logo.naturalHeight * k / 2, logo.naturalWidth * k, logo.naturalHeight * k)
    tx = x + d + 26
  }
  ctx.fillStyle = 'rgba(255, 250, 240, .92)'
  ctx.font = schrift('fett', 32)
  const name = marke.name
  ctx.fillText(name, tx, grundlinie, breite - (tx - x))
  const nameB = Math.min(ctx.measureText(name).width, breite - (tx - x))
  ctx.fillStyle = 'rgba(255, 250, 240, .7)'
  ctx.font = schrift('druck', 32)
  const rest = breite - (tx - x) - nameB - 30
  if (!marke.adresse) { /* nur der Name */ } else if (rest > 200) ctx.fillText(`· ${marke.adresse}`, tx + nameB + 14, grundlinie, rest)
  else ctx.fillText(marke.adresse, tx, grundlinie + 42, breite - (tx - x))
  ctx.restore()
}

/**
 * Das eigene Foto randlos, darunter ein Band in der Farbe der Bäckerei mit dem Text. Der Text liegt
 * nie auf der Ware: Großer Text mitten auf dem Foto senkt nachweislich die Wirkung, ein Band am Rand nicht.
 * Eine Schriftfamilie, keine Stempel, die Marke in der Fußzeile – so wirkt es aus einem Guss.
 */
function foto(ctx: Ctx, format: BildFormat, b: Beitrag, marke: Marke, mittel: Mittel, bild: HTMLImageElement) {
  const { w, h } = BILDGROESSE[format]
  const r = RAND[format]
  const story = format === 'story'
  const breite = w - 2 * r.x
  const t = kurz(b)
  // Die Fußzeile sitzt im Feed am unteren Rand, in der Story knapp über der Antwortleiste.
  const fuss = story ? h - 230 : h - 74
  const textUnten = fuss - (story ? 90 : 74)
  const m = textblockIn(ctx, t, breite, story ? 150 : 130, h * (story ? 0.24 : 0.28), 'fett', true)
  // In der Story wächst das Foto bis knapp über den Text: Grün ohne Inhalt sieht leer aus.
  const bandOben = story ? Math.min(h * 0.74, textUnten - m.hoehe - 80) : Math.min(h * 0.66, textUnten - m.hoehe - 64)
  fotoFuellend(ctx, bild, 0, 0, w, bandOben)
  ctx.fillStyle = marke.farbe
  ctx.fillRect(0, bandOben, w, h - bandOben)
  korn(ctx, w, h, '#fff', 0.03)
  ctx.textAlign = 'left'
  const textOben = bandOben + Math.max(60, (textUnten - bandOben - m.hoehe) / 2)
  zeichneText(ctx, t, m, r.x, textOben, breite, { kicker: 'rgba(255, 250, 240, .78)', titel: '#fffaf0', fakten: 'rgba(255, 250, 240, .86)' })
  // Die Bitte um eine Bewertung führt zu Google, nicht in den Laden: dort nur der Name.
  fusszeile(ctx, b.art === 'bewertung' ? { ...marke, adresse: '' } : marke, r.x, fuss, breite, mittel.logo)
}

/** Zeichnet den Beitrag; `massstab` < 1 für eine kleinere Vorschau mit demselben Aufbau. */
export function zeichneBeitrag(ctx: Ctx, format: BildFormat, b: Beitrag, marke: Marke, mittel: Mittel, massstab = 1): void {
  const { w, h } = BILDGROESSE[format]
  ctx.setTransform(massstab, 0, 0, massstab, 0, 0)
  ctx.clearRect(0, 0, w, h)
  ctx.textAlign = 'center'
  if (mittel.foto) foto(ctx, format, b, marke, mittel, mittel.foto)
  else if (b.layout === 'plakat') plakat(ctx, format, b, marke, mittel)
  else papier(ctx, format, b, marke, mittel, b.layout === 'danke')
  ctx.setTransform(1, 0, 0, 1, 0, 0)
}
