/** Bietet einen Text als Datei zum Speichern an. */
export function herunterladen(name: string, inhalt: string, art = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([inhalt], { type: art }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  // Erst später freigeben: Firefox und Safari brechen den Download sonst ab.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
