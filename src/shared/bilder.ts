// Grenzen für Bilder, gemeinsam für Browser und Functions. Die Functions bündeln src/shared mit, deshalb steht
// jede Zahl nur einmal hier.

/** Plätze für eigene Fotos des Teams (fotos/{bäckerei}/0.jpg … 23.jpg). */
export const FOTO_PLAETZE = 24

/** Größe eines Fotos in Bytes. Der Browser verkleinert auf 1800 px; so ein JPEG liegt weit darunter. */
export const FOTO_MAX_BYTES = 2 * 1024 * 1024

/** Größe eines Logos in Bytes. Dieselbe Grenze prüft storage.rules (logos/, `request.resource.size`). */
export const LOGO_MAX_BYTES = 1024 * 1024
