// Die Akzentfarbe einer Bäckerei. Sie steht als Hintergrund hinter weißer Schrift (Knöpfe)
// und als Schrift auf dem Papier – beides muss lesbar bleiben (WCAG: Kontrast ≥ 4,5).

export const FARB_MUSTER = /^#[0-9a-fA-F]{6}$/
/** Das Papier des Zettels (--papier in styles.css). */
export const PAPIER = '#fbf8f1'
export const MIN_KONTRAST = 4.5

const kanal = (c: number) => {
  const s = c / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

const helligkeit = (hex: string) => {
  const [r, g, b] = rgb(hex).map(kanal)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Kontrastverhältnis zweier Farben, 1 bis 21. */
export function kontrast(a: string, b: string): number {
  const [x, y] = [helligkeit(a), helligkeit(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

const zuHex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`

/**
 * Die Farbe, so wie sie veröffentlicht wird: ist sie auf dem Papier zu hell, wird sie in
 * kleinen Schritten dunkler, bis sie lesbar ist. Ungültiges wird null (dann gilt Tusche).
 */
export function lesbar(farbe: unknown, hintergrund = PAPIER): string | null {
  if (typeof farbe !== 'string' || !FARB_MUSTER.test(farbe)) return null
  let [r, g, b] = rgb(farbe)
  let hex = zuHex(r, g, b)
  for (let i = 0; i < 40 && kontrast(hex, hintergrund) < MIN_KONTRAST; i++) {
    r *= 0.9; g *= 0.9; b *= 0.9
    hex = zuHex(r, g, b)
  }
  return hex
}
