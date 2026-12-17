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
  fett: '700 {px}px "Zettel Serif", Georgia, serif',
  druck: '400 {px}px "Zettel Serif", Georgia, serif',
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
function textblock(ctx: Ctx, b: Textblock, breite: number, titelMax: number, titelArt: Schrift = 'fett') {
  const kopf = passend(b.titel, breite, 4, titelMax, 64, misstMit(ctx, titelArt))
  // Der Kicker ist ein Etikett (Versalien, gesperrt) in der Schrift der Überschrift: Handschrift als dritte Schrift
  // lasen die Prüfer als Vorlage.
  const kickerPx = 30
  // Nebentext ≥ 44 px: am Handy (1080 px ≈ 390 pt) sind das rund 16 pt.
  const faktPx = 44
  const fakten = b.fakten.filter(Boolean).flatMap((f) => passend(f, breite, 2, faktPx, 36, misstMit(ctx, 'druck')).zeilen)
  const hoehe = (b.kicker ? kickerPx * 2.1 : 0) + kopf.zeilen.length * kopf.px * 1.06 + (fakten.length ? 34 + fakten.length * faktPx * 1.4 : 0)
  return { kopf, kickerPx, faktPx, fakten, hoehe }
}

/** Die Überschrift wird kleiner, bis der Block in die Höhe passt. */
function textblockIn(ctx: Ctx, b: Textblock, breite: number, titelMax: number, hoehe: number, titelArt: Schrift = 'fett') {
  let m = textblock(ctx, b, breite, titelMax, titelArt)
  for (let max = titelMax - 8; m.hoehe > hoehe && max >= 64; max -= 8) m = textblock(ctx, b, breite, max, titelArt)
  return m
}

function zeichneText(ctx: Ctx, b: Textblock, m: ReturnType<typeof textblock>, x: number, y: number, breite: number, farben: { kicker: string; titel: string; fakten: string }, titelArt: Schrift = 'fett') {
  if (b.kicker) {
    ctx.fillStyle = farben.kicker
    ctx.save()
    ctx.font = schrift('fett', m.kickerPx)
    ctx.letterSpacing = `${Math.round(m.kickerPx * 0.16)}px`
    ctx.fillText(b.kicker.toLocaleUpperCase('de'), x, y + m.kickerPx, breite)
    ctx.restore()
    y += m.kickerPx * 2.1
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
  const story = format === 'story'
  grundFarbe(ctx, w, h, marke.farbe)
  // Ein feiner Rahmen wie bei einem gedruckten Aushang.
  const rahmenOben = story ? r.oben - 70 : 40
  const rahmenUnten = story ? h - r.unten + 40 : h - 40
  ctx.strokeStyle = 'rgba(255, 255, 255, .35)'
  ctx.lineWidth = 3
  ctx.beginPath(); ctx.roundRect(40, rahmenOben, w - 80, rahmenUnten - rahmenOben, 28); ctx.stroke()

  const breite = w - 2 * r.x - 40
  const fuss = rahmenUnten - 64
  fusszeile(ctx, marke, r.x, fuss, w - 2 * r.x, mittel.logo, FUSS_HELL, true)

  // Erst der Text, dann bekommt der Teller den Rest: so bleibt zwischen Überschrift und Gebäck keine leere Fläche.
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  const oben = rahmenOben + 70
  const m = textblockIn(ctx, b, breite, story ? 168 : 150, (fuss - 90 - oben) * 0.5)
  const tellerD = Math.max(360, Math.min(story ? 680 : 540, fuss - 90 - (oben + m.hoehe + 70)))
  const tellerY = fuss - 90 - tellerD
  // Das Gebäck liegt groß und in Farbe auf einem hellen Teller: ein klarer Blickfang wie ein freigestelltes
  // Produktfoto, statt kleiner Umrisse am Rand.
  teller(ctx, w / 2, tellerY + tellerD / 2, tellerD / 2)
  gebaeckGruppe(ctx, b.formen, mittel, w / 2, tellerY - tellerD * 0.06, tellerD * 1.3, tellerD * 1.1)
  const frei = tellerY - 50 - oben
  zeichneText(ctx, b, m, w / 2, oben + Math.max(0, (frei - m.hoehe) / 2), breite, { kicker: 'rgba(255, 255, 255, .8)', titel: CREME, fakten: 'rgba(255, 255, 255, .9)' })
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

  // Die Bitte um eine Bewertung führt zu Google, nicht in den Laden: dort keine Adresse, sie würde in die Irre führen.
  const fuss = h - r.unten - 10
  fusszeile(ctx, b.art === 'bewertung' ? { ...marke, adresse: '' } : marke, r.x, fuss, w - 2 * r.x, mittel.logo,
    { name: marke.farbe, adresse: TUSCHE_LEICHT, kreis: '#fffdf8' }, true)

  const breite = w - 2 * r.x - 40
  const textUnten = fuss - 110
  const bildOben = r.oben + 30
  // Der Text bekommt höchstens die Hälfte der Fläche, das Gebäck den Rest.
  const m = textblockIn(ctx, b, breite, danke ? 230 : format === 'story' ? 150 : 132, (textUnten - bildOben) * 0.55)
  const textOben = textUnten - m.hoehe
  const bildH = Math.max(160, Math.min(format === 'story' ? 760 : 560, textOben - 60 - bildOben))
  const bildY = bildOben + Math.max(0, (textOben - 60 - bildOben - bildH) / 2)
  gebaeckGruppe(ctx, b.formen, mittel, w / 2, bildY, w - 2 * r.x - (b.formen.length === 1 ? 140 : 40), danke ? bildH * 0.85 : bildH)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  zeichneText(ctx, b, m, w / 2, textOben, breite, { kicker: marke.farbe, titel: danke ? marke.farbe : TUSCHE, fakten: TUSCHE_LEICHT })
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

interface FussFarben { name: string; adresse: string; kreis: string }
const FUSS_HELL: FussFarben = { name: 'rgba(255, 250, 240, .92)', adresse: 'rgba(255, 250, 240, .7)', kreis: CREME }

/**
 * Fußzeile: kleines Logo, Name und Adresse in einer Zeile, auf allen Beiträgen gleich. Die Marke gehört so zur
 * Fläche, statt als Schild aufzuliegen – aufgesetzte Schilder und Stempel lasen die Prüfer als „Vorlage“.
 * `mittig` für die Grafik-Beiträge, deren Text in der Mitte steht.
 */
function fusszeile(ctx: Ctx, marke: Marke, x: number, grundlinie: number, breite: number, logo: HTMLImageElement | null | undefined, farben: FussFarben = FUSS_HELL, mittig = false) {
  ctx.save()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  const d = 58
  const logoB = logo ? d + 26 : 0
  ctx.font = schrift('fett', 32)
  const nameB = Math.min(ctx.measureText(marke.name).width, breite - logoB)
  ctx.font = schrift('druck', 32)
  const adresse = marke.adresse ? `· ${marke.adresse}` : ''
  const adresseB = adresse ? ctx.measureText(adresse).width + 14 : 0
  const eineZeile = logoB + nameB + adresseB <= breite
  const start = mittig ? x + (breite - (eineZeile ? logoB + nameB + adresseB : logoB + nameB)) / 2 : x
  if (logo) {
    const k = Math.min(d / logo.naturalWidth, d / logo.naturalHeight)
    ctx.fillStyle = farben.kreis
    ctx.beginPath(); ctx.arc(start + d / 2, grundlinie - 11, d / 2 + 6, 0, Math.PI * 2); ctx.fill()
    ctx.drawImage(logo, start + (d - logo.naturalWidth * k) / 2, grundlinie - 11 - logo.naturalHeight * k / 2, logo.naturalWidth * k, logo.naturalHeight * k)
  }
  const tx = start + logoB
  ctx.fillStyle = farben.name
  ctx.font = schrift('fett', 32)
  ctx.fillText(marke.name, tx, grundlinie, breite - logoB)
  if (marke.adresse) {
    ctx.fillStyle = farben.adresse
    ctx.font = schrift('druck', 32)
    if (eineZeile) ctx.fillText(adresse, tx + nameB + 14, grundlinie)
    else {
      ctx.textAlign = mittig ? 'center' : 'left'
      ctx.fillText(marke.adresse, mittig ? x + breite / 2 : tx, grundlinie + 44, breite)
    }
  }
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
  const m = textblockIn(ctx, t, breite, story ? 150 : 130, h * (story ? 0.24 : 0.28))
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
