import {
  BookOpen, Calendar, ChartColumn, LayoutGrid, Map, Network, PanelsTopLeft, SquareCheckBig, Star, type LucideIcon
} from 'lucide-react'

// Metadata can select a local icon without loading an asset or running code.
const icons: Record<string, LucideIcon> = {
  'panels-top-left': PanelsTopLeft,
  'square-check-big': SquareCheckBig,
  network: Network,
  'book-open': BookOpen,
  calendar: Calendar,
  'layout-grid': LayoutGrid,
  map: Map,
  'chart-column': ChartColumn,
  star: Star
}

export const viewIcons = Object.keys(icons)
export function viewIcon(name?:string) {
  return name && Object.hasOwn(icons,name) ? icons[name] : PanelsTopLeft
}
