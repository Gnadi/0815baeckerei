import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { DEMO_BAECKEREI } from '../demo/demoDaten'
import { Seitenblatt } from '../components/Seitenblatt'
import type { BaeckereiSeite } from '../shared/typen'

/** Impressum der Bäckerei (ECG § 5), aus ihrer öffentlichen Seite. */
export default function ImpressumSeite({ slug, demo }: { slug: string; demo: boolean }) {
  const { t } = useTranslation('shop')
  const { t: tc } = useTranslation('common')
  const [b, setB] = useState<BaeckereiSeite | null | undefined>(demo ? DEMO_BAECKEREI : undefined)

  useEffect(() => {
    if (demo) return
    import('../services/baeckereien').then(({ ladeBaeckereiSeite }) => ladeBaeckereiSeite(slug)).then(setB).catch((f: unknown) => { console.warn('Impressum nicht geladen', f); setB(null) })
  }, [slug, demo])
  useEffect(() => { document.title = `${t('impressum.titel')}${b ? ` · ${b.name}` : ''}` }, [t, b])

  if (b === undefined) return <Seitenblatt><p className="hand kuli" role="status">{tc('laedt')}</p></Seitenblatt>
  const k = b?.kontakt
  return (
    <Seitenblatt kopf={b ? <p className="formular-konto"><strong>{b.name}</strong></p> : null}>
      <div className="formular-inhalt">
        <h1>{t('impressum.titel')}</h1>
        {!k ? <p className="unterzeile">{t('impressum.fehlt')}</p> : (
          <dl className="abriss-daten impressum">
            {k.firma && (<><dt>{t('impressum.firma')}</dt><dd>{k.firma}</dd></>)}
            {(k.strasse || k.ort) && (<><dt>{t('impressum.anschrift')}</dt><dd>{k.strasse}{k.strasse && <br />}{k.plz} {k.ort}</dd></>)}
            {(k.telefon || k.email) && (
              <>
                <dt>{t('impressum.kontakt')}</dt>
                <dd>
                  {k.telefon && <a href={`tel:${k.telefon.replace(/\s/g, '')}`}>{k.telefon}</a>}
                  {k.telefon && k.email && <br />}
                  {k.email && <a href={`mailto:${k.email}`}>{k.email}</a>}
                </dd>
              </>
            )}
            {k.uid && (<><dt>{t('impressum.uid')}</dt><dd>{k.uid}</dd></>)}
            {k.firmenbuch && (<><dt>{t('impressum.firmenbuch')}</dt><dd>{k.firmenbuch}</dd></>)}
            {k.behoerde && (<><dt>{t('impressum.behoerde')}</dt><dd>{k.behoerde}</dd></>)}
          </dl>
        )}
        <p className="feld-hilfe">{t('impressum.plattform')}</p>
        <Link className="link-knopf" to="/">{t('bestellung.zumZettel')}</Link>
      </div>
    </Seitenblatt>
  )
}
