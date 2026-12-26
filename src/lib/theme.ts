import { argbFromHex, Hct, hexFromArgb, SchemeTonalSpot } from '@material/material-color-utilities'
import { applyPalette, clearPresetTheme, themeRoles } from './theme-presets'
import type { ThemePalette } from './theme-presets'

export { themeRoles }

const computedCache = new Map<string, ThemePalette>()

export function clearTheme(dark = document.documentElement.classList.contains('dark')) {
  document.getElementById('feel-theme')?.remove()
  clearPresetTheme(dark)
}

export function applyTheme(seed: string, dark: boolean) {
  const cacheKey = `${seed.toLowerCase()}|${dark ? '1' : '0'}`
  let palette = computedCache.get(cacheKey)
  if (!palette) {
    const scheme = new SchemeTonalSpot(Hct.fromInt(argbFromHex(seed)), dark, 0)
    palette = {
      background: hexFromArgb(scheme.neutralPalette.tone(dark ? 6 : 98)),
      foreground: hexFromArgb(scheme.onSurface),
      card: hexFromArgb(dark ? scheme.surfaceContainerLow : scheme.surfaceContainerLowest),
      primary: hexFromArgb(scheme.primary),
      'primary-foreground': hexFromArgb(scheme.onPrimary),
      muted: hexFromArgb(dark ? scheme.surfaceContainerHigh : scheme.surfaceContainer),
      'muted-foreground': hexFromArgb(scheme.onSurfaceVariant),
      accent: hexFromArgb(scheme.primaryContainer),
      'accent-foreground': hexFromArgb(scheme.onPrimaryContainer),
      border: hexFromArgb(scheme.neutralVariantPalette.tone(dark ? 27 : 89)),
      input: hexFromArgb(dark ? scheme.neutralVariantPalette.tone(44) : scheme.outlineVariant),
      ring: hexFromArgb(scheme.primary),
      destructive: hexFromArgb(scheme.error),
      'hero-start': hexFromArgb(scheme.primaryPalette.tone(dark ? 19 : 94)),
      'hero-end': hexFromArgb(scheme.tertiaryPalette.tone(dark ? 14 : 96)),
    }
    if (computedCache.size < 32) computedCache.set(cacheKey, palette)
  }
  document.getElementById('feel-theme')?.remove()
  applyPalette(palette)
}
