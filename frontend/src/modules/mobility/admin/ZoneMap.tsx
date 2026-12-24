type Point = { latitude: number; longitude: number }
type Shape = { id: string; name: string; polygon: Point[] }
type Dot = Point & { id: string; label: string; tone?: 'busy' | 'free' | 'heat' }

const SIZE = 480
const tones = { free: 'fill-emerald-500', busy: 'fill-amber-500', heat: 'fill-red-500/30' }

/** Zones and places drawn to scale, without a map service. North is up. */
export function ZoneMap({ zones, dots = [] }: { zones: Shape[]; dots?: Dot[] }) {
  const all = [...zones.flatMap((zone) => zone.polygon), ...dots]
  if (!all.length) return <p className="text-sm text-neutral-500">Nothing to show yet.</p>
  const latitudes = all.map((point) => point.latitude)
  const longitudes = all.map((point) => point.longitude)
  const [south, north] = [Math.min(...latitudes), Math.max(...latitudes)]
  const [west, east] = [Math.min(...longitudes), Math.max(...longitudes)]
  // A degree of longitude is shorter away from the equator.
  const squeeze = Math.cos((((south + north) / 2) * Math.PI) / 180)
  const span = Math.max(north - south, (east - west) * squeeze, 0.005) * 1.1
  const x = (longitude: number) => SIZE / 2 + (((longitude - (west + east) / 2) * squeeze) / span) * SIZE
  const y = (latitude: number) => SIZE / 2 - ((latitude - (south + north) / 2) / span) * SIZE

  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label="Map of the zones" className="max-h-[70vh] w-full rounded-xl border border-neutral-200 bg-neutral-50">
      {zones.map(({ id, name, polygon }) => (
        <g key={id}>
          <polygon
            points={polygon.map((point) => `${x(point.longitude)},${y(point.latitude)}`).join(' ')}
            className="fill-sky-500/10 stroke-sky-600"
          />
          {polygon[0] && (
            <text x={x(polygon[0].longitude) + 4} y={y(polygon[0].latitude) - 4} className="fill-sky-800 text-[10px]">
              {name}
            </text>
          )}
        </g>
      ))}
      {dots.map(({ id, label, latitude, longitude, tone = 'free' }) => (
        <circle key={id} cx={x(longitude)} cy={y(latitude)} r={tone === 'heat' ? 9 : 5} className={tones[tone]}>
          <title>{label}</title>
        </circle>
      ))}
    </svg>
  )
}
