import type { BildForm } from '../shared/beitraege'

// Die Gebäck-Zeichnungen aus `components/Gebaeck.tsx` als fertiges SVG, damit ein Canvas sie zeichnen
// kann: ohne Animation, ohne CSS-Variablen (ein Bild sieht die Seite nicht) und mit wählbaren Farben,
// hell auf dunkler Fläche oder dunkel auf Papier. Ändert sich eine Form dort, muss sie hier mit.

export interface GebaeckFarben {
  linie: string
  kruste: string
  krusteHell: string
  /** Punkte und Körner */
  punkt: string
  ribisel: string
}

export const FARBEN_PAPIER: GebaeckFarben = {
  linie: '#24211d', kruste: '#c98b47', krusteHell: '#ecc893', punkt: '#24211d', ribisel: '#b8324a',
}

const L = (d: string, extra = '') => `<path d="${d}" class="l"${extra}/>`

function motiv(form: BildForm, c: GebaeckFarben): string {
  switch (form) {
    case 'semmel':
      return `<circle cx="50" cy="38" r="25" fill="${c.krusteHell}"/>${L('M75 38a25 25 0 1 1-50 0a25 25 0 1 1 50 0')}`
        + [0, 72, 144, 216, 288].map((w) => L('M50 38q-9-9-5-22', ` transform="rotate(${w} 50 38)"`)).join('')
    case 'dinkel':
      return `<ellipse cx="50" cy="38" rx="34" ry="19" fill="${c.krusteHell}"/>`
        + [[36, 30], [44, 27], [55, 29], [63, 33], [40, 44], [58, 45]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="2.4" ry="1.3" fill="${c.punkt}" opacity=".55"/>`).join('')
        + L('M16 38c0-11 15-19 34-19s34 8 34 19-15 19-34 19-34-8-34-19z') + L('M28 42q22-14 44-4')
    case 'brezel': {
      const a = 'M50 52C38 54 16 50 18 30 20 14 40 14 46 26 52 38 46 50 36 54'
      const b = 'M50 52c12 2 34-2 32-22-2-16-22-16-28-4-6 12 0 24 10 28'
      return `<path d="${a}${b}" fill="none" stroke="${c.kruste}" stroke-width="9" stroke-linecap="round"/>${L(a)}${L(b)}`
        // Grobes Salz: schräg und ohne Umriss – mit Umriss sahen die Körner wie Ankerpunkte einer Vektorgrafik aus.
        + [[26, 22], [34, 18], [66, 20], [74, 26], [30, 44], [70, 44]].map(([x, y], i) => `<rect x="${x}" y="${y}" width="3" height="2.4" rx=".5" fill="#fff" transform="rotate(${20 + i * 23} ${x + 1.5} ${y + 1.2})"/>`).join('')
    }
    case 'flesserl':
      return `<ellipse cx="50" cy="38" rx="35" ry="16" fill="${c.krusteHell}"/>${L('M15 38c0-9 16-16 35-16s35 7 35 16-16 16-35 16-35-7-35-16z')}`
        + [24, 36, 48, 60, 72].map((x) => L(`M${x} 24q8 7 0 14q-8 7 0 14`)).join('')
        + Array.from({ length: 22 }, (_, k) => `<circle cx="${22 + ((k * 37) % 56)}" cy="${28 + ((k * 13) % 20)}" r=".9" fill="${c.punkt}"/>`).join('')
    case 'laib':
      return `<path d="M14 52Q12 16 50 13q38 3 36 39z" fill="${c.kruste}" opacity=".75"/>${L('M14 52Q12 16 50 13q38 3 36 39z')}${L('M30 34q20-12 40 0')}${L('M34 44q16-8 32 0')}`
        + [[40, 22], [58, 20], [48, 27], [66, 30], [30, 28]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.6" fill="#fff" opacity=".9"/>`).join('')
    case 'zopf':
      return [22, 36, 50, 64, 78].map((x) => `<ellipse cx="${x}" cy="38" rx="10" ry="14" fill="${c.krusteHell}"/>`).join('')
        + [22, 36, 50, 64, 78].map((x) => L(`M${x - 8} 30q8-12 16 0q2 16-8 22q-10-6-8-22`)).join('')
        + [[24, 30], [38, 28], [52, 30], [66, 28], [80, 31], [44, 40], [60, 41]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.5" fill="#fff" stroke="${c.linie}" stroke-width=".5"/>`).join('')
    case 'linzer':
      return `<rect x="18" y="24" width="64" height="28" rx="2" fill="${c.ribisel}" opacity=".8"/><rect x="18" y="48" width="64" height="5" fill="${c.krusteHell}"/>${L('M18 24h64v29H18z')}`
        + [0, 1, 2, 3].map((k) => L(`M${22 + k * 16} 24l10 28`) + L(`M${32 + k * 16} 24l-10 28`)).join('')
    case 'krapfen':
      // Rund, goldbraun, mit dem hellen Ranft um die Mitte und Staubzucker obenauf.
      return `<circle cx="50" cy="37" r="26" fill="${c.kruste}"/><path d="M24 39q26 9 52 0v5q-26 9-52 0z" fill="${c.krusteHell}"/>`
        + `<path d="M32 22q18-10 36 0q-18 6-36 0z" fill="#fff" opacity=".85"/>`
        + Array.from({ length: 14 }, (_, k) => `<circle cx="${33 + ((k * 23) % 34)}" cy="${16 + ((k * 7) % 12)}" r=".9" fill="#fff"/>`).join('')
        + L('M76 37a26 26 0 1 1-52 0a26 26 0 1 1 52 0') + L('M24 40q26 9 52 0')
    case 'pinze':
      // Die Osterpinze: hoher, glänzender Laib, oben dreimal eingeschnitten.
      return `<path d="M16 54Q14 18 50 14q36 4 34 40z" fill="${c.kruste}"/><path d="M28 30q22-14 44 0" fill="none" stroke="#fff" stroke-width="2.2" opacity=".35" stroke-linecap="round"/>`
        + L('M16 54Q14 18 50 14q36 4 34 40z')
        + `<path d="M50 34l-14 12M50 34l14 12M50 16v18" stroke="${c.krusteHell}" stroke-width="3.6" stroke-linecap="round" opacity=".9" fill="none"/>`
        + L('M50 16v18') + L('M50 34l-14 12') + L('M50 34l14 12')
    case 'schnecke':
      return `<circle cx="50" cy="38" r="24" fill="${c.krusteHell}"/>`
        + L('M50 38c0-3 5-3 5 1 0 5-8 6-10 1-3-7 5-12 11-9 8 4 7 16-2 18-11 3-18-7-15-16 4-12 21-14 28-4 8 11 1 26-13 27')
        + L('M74 38a24 24 0 1 1-48 0a24 24 0 1 1 48 0')
  }
}

/**
 * Licht und Schatten für Gebäck auf Papier: Die Kruste wird zur Mitte hin heller und am Rand dunkler, darunter liegt
 * ein weicher Schatten. Flache Flächen wirkten in der Blindbewertung wie Icons; so sieht das Gebäck nach etwas aus.
 */
function plastik(c: GebaeckFarben): { defs: string; farben: GebaeckFarben; schatten: string } {
  const verlauf = (id: string, licht: string, mitte: string, rand: string) =>
    `<radialGradient id="${id}" cx="42%" cy="32%" r="70%"><stop offset="0" stop-color="${licht}"/>`
    + `<stop offset=".55" stop-color="${mitte}"/><stop offset="1" stop-color="${rand}"/></radialGradient>`
  return {
    defs: verlauf('gk', '#e6b274', c.kruste, '#8f5a2b') + verlauf('gh', '#fbe7c2', c.krusteHell, '#c99556')
      + '<filter id="s" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="2.2"/></filter>',
    // Die Umrisse in dunklem Braun und etwas feiner: schwarze Linien lassen auch schattiertes Gebäck wie ein Symbol aussehen.
    farben: { ...c, kruste: 'url(#gk)', krusteHell: 'url(#gh)', linie: '#5b3818', punkt: '#5b3818' },
    schatten: '<ellipse cx="50" cy="60" rx="33" ry="5" fill="#3a2410" opacity=".22" filter="url(#s)"/>',
  }
}

/** Ein eigenständiges SVG (viewBox 100 × 70) in fester Pixelgröße, leicht krakelig wie von Hand. */
export function gebaeckSvg(form: BildForm, farben: GebaeckFarben = FARBEN_PAPIER, breite = 600, plastisch = farben === FARBEN_PAPIER): string {
  const hoehe = Math.round(breite * 0.7)
  const p = plastisch ? plastik(farben) : null
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 70" width="${breite}" height="${hoehe}">`
    + '<defs><filter id="k"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7"/>'
    + `<feDisplacementMap in="SourceGraphic" scale="1.6"/></filter>${p?.defs ?? ''}`
    + `<style>.l{fill:none;stroke:${p?.farben.linie ?? farben.linie};stroke-width:${p ? 1.7 : 2.2};stroke-linecap:round;stroke-linejoin:round}</style></defs>`
    + `${p?.schatten ?? ''}<g filter="url(#k)">${motiv(form, p?.farben ?? farben)}</g></svg>`
}

/** Lädt ein SVG als Bild für `drawImage`. Data-URLs gelten als gleiche Herkunft und sperren das Canvas nicht. */
export function svgBild(svg: string): Promise<HTMLImageElement> {
  return new Promise((fertig, fehler) => {
    const bild = new Image()
    bild.onload = () => fertig(bild)
    bild.onerror = fehler
    bild.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  })
}
