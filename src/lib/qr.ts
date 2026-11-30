import qrcode from 'qrcode-generator'

// QR-Codes für Flyer und Aushänge. Gezeichnet wird als SVG-Pfad aus den Modulen der Bibliothek,
// nicht als Bild: So bleibt der Code beim Drucken scharf, und die CSP braucht keine data:-URLs.

/** Ein SVG-Pfad (ein Quadrat pro dunklem Modul) und die Kantenlänge in Modulen, ohne Rand. */
export function qrPfad(text: string): { d: string; groesse: number } {
  // „M“ hält etwa 15 % Beschädigung aus – genug für einen geknickten Flyer, ohne den Code zu vergrößern.
  const qr = qrcode(0, 'M')
  qr.addData(text, 'Byte')
  qr.make()
  const n = qr.getModuleCount()
  const teile: string[] = []
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) if (qr.isDark(r, c)) teile.push(`M${c} ${r}h1v1h-1z`)
  }
  return { d: teile.join(''), groesse: n }
}
