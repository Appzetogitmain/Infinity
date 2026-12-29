import { HomeHeader } from '../../../../../../HomeHeader'

/** The top of the first page, in the look of Infinity's own home page. */
export default function Header({ location, onLocationClick, onSearchClick }: { location?: string; onLocationClick: () => void; onSearchClick: () => void }) {
  const [area, city] = (location && location !== '...' ? location : 'Select Location').split(',').map((part) => part.trim())
  return <HomeHeader onPlace={onLocationClick} onSearch={onSearchClick} place={[area, city].filter(Boolean).join(', ')} />
}
