import { argbFromHex, Hct, hexFromArgb, SchemeTonalSpot } from '@material/material-color-utilities'

export const themeRoles = [
  'background',
  'foreground',
  'card',
  'primary',
  'primary-foreground',
  'muted',
  'muted-foreground',
  'accent',
  'accent-foreground',
  'border',
  'input',
  'ring',
  'destructive',
  'hero-start',
  'hero-end',
] as const

export function clearTheme() {
  const root = document.documentElement
  document.getElementById('feel-theme')?.remove()
  for (const role of themeRoles) root.style.removeProperty(`--${role}`)
  const background = getComputedStyle(root).getPropertyValue('--background').trim()
  if (background) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background)
}

export function applyTheme(seed: string, dark: boolean) {
  const scheme = new SchemeTonalSpot(Hct.fromInt(argbFromHex(seed)), dark, 0)
  const roles: Record<typeof themeRoles[number], number> = {
    background: scheme.neutralPalette.tone(dark ? 6 : 98),
    foreground: scheme.onSurface,
    card: dark ? scheme.surfaceContainerLow : scheme.surfaceContainerLowest,
    primary: scheme.primary,
    'primary-foreground': scheme.onPrimary,
    muted: dark ? scheme.surfaceContainerHigh : scheme.surfaceContainer,
    'muted-foreground': scheme.onSurfaceVariant,
    accent: scheme.primaryContainer,
    'accent-foreground': scheme.onPrimaryContainer,
    border: scheme.neutralVariantPalette.tone(dark ? 27 : 89),
    input: dark ? scheme.neutralVariantPalette.tone(44) : scheme.outlineVariant,
    ring: scheme.primary,
    destructive: scheme.error,
    'hero-start': scheme.primaryPalette.tone(dark ? 19 : 94),
    'hero-end': scheme.tertiaryPalette.tone(dark ? 14 : 96),
  }
  const root = document.documentElement
  document.getElementById('feel-theme')?.remove()
  for (const [key, role] of Object.entries(roles)) {
    root.style.setProperty(`--${key}`, hexFromArgb(role))
  }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', hexFromArgb(roles.background))
}
