import latin from './fonts/inter-latin.woff2?inline'
import cyrillic from './fonts/inter-cyrillic.woff2?inline'

// Use the same offline bytes in the workspace and in isolated custom views.
// Neither document needs permission to fetch fonts. See public/Inter-OFL.txt.
for (const source of [latin, cyrillic]) {
  const bytes = Uint8Array.from(atob(source.split(',')[1]), c => c.charCodeAt(0))
  document.fonts.add(new FontFace('Inter', bytes, {weight:'100 900'}))
}
