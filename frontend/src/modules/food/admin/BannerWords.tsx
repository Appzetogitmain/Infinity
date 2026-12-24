import { bannerTextPositions, type AdminBannerDto } from '@shared/contracts/food'
import { box, Field } from '../../../admin/look'
import { photoUrl } from '../../../shell/session'
import { fromBox, toBox } from './schedule'

export type Banner = Omit<AdminBannerDto, 'id'>

const across = { left: 'items-start text-left', center: 'items-center text-center', right: 'items-end text-right' }
const down = { top: 'justify-start', center: 'justify-center', bottom: 'justify-end' }
/** The app's own colour, used while none is chosen. */
const OWN_COLOUR = '#E23744'

/** Roughly what the app draws: the picture, darkened, with the words on it. */
function Preview({ banner }: { banner: Banner }) {
  const [vertical, horizontal] = banner.textPosition.split('-') as [keyof typeof down, keyof typeof across]
  const accent = { backgroundColor: banner.accentColor || OWN_COLOUR }
  return (
    <div className="relative aspect-[1.92/1] w-full max-w-lg overflow-hidden rounded-2xl bg-slate-200">
      {banner.image ? (
        <img src={photoUrl(banner.image)} alt="" className="absolute inset-0 size-full object-cover" />
      ) : (
        <p className="absolute inset-x-0 bottom-2 z-10 text-center text-xs text-white">Choose a picture to see it here</p>
      )}
      <div className={`absolute inset-0 flex flex-col gap-1.5 bg-black/40 p-4 text-white ${down[vertical]} ${across[horizontal]}`}>
        {banner.badge && (
          <span className="rounded px-2 py-0.5 text-[10px] font-extrabold tracking-widest" style={accent}>
            {banner.badge}
          </span>
        )}
        {banner.title && <span className="text-lg leading-snug font-extrabold">{banner.title}</span>}
        {banner.subtitle && <span className="text-xs font-medium">{banner.subtitle}</span>}
        {banner.ctaText && banner.linkType !== 'none' && (
          <span className="mt-0.5 rounded-full px-3 py-1.5 text-xs font-extrabold" style={accent}>
            {banner.ctaText} →
          </span>
        )}
      </div>
    </div>
  )
}

/** The words on a banner, where they stand and when it shows, with a preview beside them. */
export function BannerWords({ banner, onChange }: { banner: Banner; onChange: (change: Partial<Banner>) => void }) {
  const canHaveButton = banner.linkType !== 'none'
  return (
    <div className="grid gap-6 rounded-xl border border-slate-200 bg-slate-50/60 p-4 lg:grid-cols-2">
      <div className="space-y-4">
        <h3 className="text-sm font-bold text-slate-800">Words on the banner</h3>
        <Field label="Subtext">
          <input maxLength={120} placeholder="One short line under the heading" value={banner.subtitle} onChange={(e) => onChange({ subtitle: e.target.value })} className={box} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Badge (small tag)">
            <input maxLength={24} placeholder="BIRYANI FEST" value={banner.badge} onChange={(e) => onChange({ badge: e.target.value })} className={box} />
          </Field>
          <Field label="Button text" note={canHaveButton ? undefined : 'A button needs somewhere to go: choose what a tap opens.'}>
            <input maxLength={20} placeholder="Order now" disabled={!canHaveButton} value={banner.ctaText} onChange={(e) => onChange({ ctaText: e.target.value })} className={box} />
          </Field>
        </div>
        <div className="flex flex-wrap items-start gap-6">
          <div className="space-y-2 text-sm font-medium text-slate-700">
            <p>Where the words sit</p>
            <div className="inline-grid grid-cols-3 gap-1.5 rounded-lg border border-slate-200 bg-white p-1.5">
              {bannerTextPositions.map((position) => (
                <button
                  key={position}
                  type="button"
                  title={position.replace('-', ' ')}
                  aria-label={position.replace('-', ' ')}
                  aria-pressed={banner.textPosition === position}
                  onClick={() => onChange({ textPosition: position })}
                  className={`h-7 w-10 rounded border text-[10px] font-bold ${banner.textPosition === position ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100'}`}
                >
                  {position === 'center-center' ? 'C' : position.split('-').map((side) => side.charAt(0).toUpperCase()).join('')}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <Field label="Badge and button colour">
              <input
                type="color"
                value={banner.accentColor || OWN_COLOUR}
                onChange={(e) => onChange({ accentColor: e.target.value.toUpperCase() })}
                className="h-10 w-28 cursor-pointer rounded-lg border border-slate-300 bg-white p-1"
              />
            </Field>
            {banner.accentColor && (
              <button type="button" onClick={() => onChange({ accentColor: '' })} className="text-xs text-slate-500 underline">
                Use the app’s own colour
              </button>
            )}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Offer starts (optional)">
            <input type="datetime-local" value={toBox(banner.startsAt)} onChange={(e) => onChange({ startsAt: fromBox(e.target.value) })} className={box} />
          </Field>
          <Field label="Offer ends (optional)">
            <input type="datetime-local" value={toBox(banner.endsAt)} onChange={(e) => onChange({ endsAt: fromBox(e.target.value) })} className={box} />
          </Field>
        </div>
        <p className="text-xs text-slate-500">After the end time the banner leaves the app by itself.</p>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium text-slate-700">Preview</p>
        <Preview banner={banner} />
        <p className="text-xs text-slate-500">
          Best picture: about 1080 × 560, nearly twice as wide as high. Keep the busy part of the photo away from the words.
        </p>
      </div>
    </div>
  )
}
