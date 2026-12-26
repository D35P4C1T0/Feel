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

export type ThemeRole = typeof themeRoles[number]
export type ThemePalette = Record<ThemeRole, string>

export const DEFAULT_LIGHT_BG = '#fff8f7'
export const DEFAULT_DARK_BG = '#1a1110'

// Exact precomputed Material 3 SchemeTonalSpot palettes for the 6 built-in swatches
// Eliminates loading 81 KB @material/material-color-utilities for all preset colors.
export const presetPalettes: Record<string, { light: ThemePalette; dark: ThemePalette }> = {
  '#cd7c54': {
    light: {
      background: '#fff8f6',
      foreground: '#221a16',
      card: '#ffffff',
      primary: '#8d4d2d',
      'primary-foreground': '#ffffff',
      muted: '#fceae3',
      'muted-foreground': '#52443d',
      accent: '#ffdbcc',
      'accent-foreground': '#703718',
      border: '#f1dbd2',
      input: '#d7c2b9',
      ring: '#8d4d2d',
      destructive: '#ba1a1a',
      'hero-start': '#ffeae1',
      'hero-end': '#fff5b9',
    },
    dark: {
      background: '#1a120e',
      foreground: '#f0dfd8',
      card: '#221a16',
      primary: '#ffb693',
      'primary-foreground': '#542104',
      muted: '#322824',
      'muted-foreground': '#d7c2b9',
      accent: '#703718',
      'accent-foreground': '#ffdbcc',
      border: '#4b3d37',
      input: '#75655d',
      ring: '#ffb693',
      destructive: '#ffb4ab',
      'hero-start': '#511f03',
      'hero-end': '#282400',
    },
  },
  '#6c8459': {
    light: {
      background: '#f9faef',
      foreground: '#191d16',
      card: '#ffffff',
      primary: '#476730',
      'primary-foreground': '#ffffff',
      muted: '#edefe4',
      'muted-foreground': '#44483e',
      accent: '#c7eea8',
      'accent-foreground': '#304f1a',
      border: '#dde1d3',
      input: '#c4c8bb',
      ring: '#476730',
      destructive: '#ba1a1a',
      'hero-start': '#d3fab3',
      'hero-end': '#ccfdfc',
    },
    dark: {
      background: '#11140e',
      foreground: '#e1e4d9',
      card: '#191d16',
      primary: '#acd28f',
      'primary-foreground': '#1a3705',
      muted: '#282b24',
      'muted-foreground': '#c4c8bb',
      accent: '#304f1a',
      'accent-foreground': '#c7eea8',
      border: '#3d4137',
      input: '#656a5e',
      ring: '#acd28f',
      destructive: '#ffb4ab',
      'hero-start': '#183503',
      'hero-end': '#002929',
    },
  },
  '#4d8185': {
    light: {
      background: '#f4fafb',
      foreground: '#161d1d',
      card: '#ffffff',
      primary: '#00696f',
      'primary-foreground': '#ffffff',
      muted: '#e9efef',
      'muted-foreground': '#3f4849',
      accent: '#9cf0f7',
      'accent-foreground': '#004f54',
      border: '#d8e2e2',
      input: '#bec8c9',
      ring: '#00696f',
      destructive: '#ba1a1a',
      'hero-start': '#b6faff',
      'hero-end': '#f0f3ff',
    },
    dark: {
      background: '#0e1415',
      foreground: '#dde4e4',
      card: '#161d1d',
      primary: '#80d4da',
      'primary-foreground': '#00373a',
      muted: '#252b2c',
      'muted-foreground': '#bec8c9',
      accent: '#004f54',
      'accent-foreground': '#9cf0f7',
      border: '#384242',
      input: '#606a6b',
      ring: '#80d4da',
      destructive: '#ffb4ab',
      'hero-start': '#003437',
      'hero-end': '#12243f',
    },
  },
  '#8a72b3': {
    light: {
      background: '#fef7ff',
      foreground: '#1d1b20',
      card: '#ffffff',
      primary: '#69548d',
      'primary-foreground': '#ffffff',
      muted: '#f3ecf4',
      'muted-foreground': '#49454e',
      accent: '#ecdcff',
      'accent-foreground': '#513c74',
      border: '#e5dde8',
      input: '#cbc4cf',
      ring: '#69548d',
      destructive: '#ba1a1a',
      'hero-start': '#f5eaff',
      'hero-end': '#fff0f2',
    },
    dark: {
      background: '#151218',
      foreground: '#e7e0e8',
      card: '#1d1b20',
      primary: '#d4bbfc',
      'primary-foreground': '#39255b',
      muted: '#2c292f',
      'muted-foreground': '#cbc4cf',
      accent: '#513c74',
      'accent-foreground': '#ecdcff',
      border: '#423e47',
      input: '#6b6670',
      ring: '#d4bbfc',
      destructive: '#ffb4ab',
      'hero-start': '#372359',
      'hero-end': '#3b1822',
    },
  },
  '#b76586': {
    light: {
      background: '#fff8f8',
      foreground: '#21191c',
      card: '#ffffff',
      primary: '#8a4a64',
      'primary-foreground': '#ffffff',
      muted: '#faeaed',
      'muted-foreground': '#514347',
      accent: '#ffd9e4',
      'accent-foreground': '#6f334c',
      border: '#efdbe0',
      input: '#d5c2c7',
      ring: '#8a4a64',
      destructive: '#ba1a1a',
      'hero-start': '#ffe8ee',
      'hero-end': '#fff1e9',
    },
    dark: {
      background: '#191114',
      foreground: '#eedfe2',
      card: '#21191c',
      primary: '#ffb0cd',
      'primary-foreground': '#531d35',
      muted: '#30282a',
      'muted-foreground': '#d5c2c7',
      accent: '#6f334c',
      'accent-foreground': '#ffd9e4',
      border: '#4a3c40',
      input: '#736469',
      ring: '#ffb0cd',
      destructive: '#ffb4ab',
      'hero-start': '#511b33',
      'hero-end': '#391c03',
    },
  },
}

let themeColorMeta: HTMLMetaElement | null | undefined

function setMetaThemeColor(color: string) {
  if (themeColorMeta === undefined) {
    themeColorMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  }
  themeColorMeta?.setAttribute('content', color)
}

export function applyPalette(palette: ThemePalette) {
  const root = document.documentElement
  const style = root.style
  for (let i = 0; i < themeRoles.length; i += 1) {
    const role = themeRoles[i]
    style.setProperty(`--${role}`, palette[role])
  }
  setMetaThemeColor(palette.background)
}

export function clearPresetTheme(dark: boolean) {
  const root = document.documentElement
  const style = root.style
  for (let i = 0; i < themeRoles.length; i += 1) {
    style.removeProperty(`--${themeRoles[i]}`)
  }
  setMetaThemeColor(dark ? DEFAULT_DARK_BG : DEFAULT_LIGHT_BG)
}

export function hasPresetTheme(seed: string): boolean {
  return seed.toLowerCase() in presetPalettes
}

export function applyPresetTheme(seed: string, dark: boolean): boolean {
  const entry = presetPalettes[seed.toLowerCase()]
  if (!entry) return false
  applyPalette(dark ? entry.dark : entry.light)
  return true
}
