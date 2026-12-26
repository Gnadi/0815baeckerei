// Wird nachgeladen: die Animations-Features von Motion ohne Layout-Animationen (domAnimation statt domMax).
// Die einzige Layout-Animation, das Papier unter dem Liefertag-Reiter, macht CSS; das spart gut 15 KB gzip
// auf dem Weg zum Zettel.
export { domAnimation as default } from 'motion/react'
