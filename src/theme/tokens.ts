// Tokens semánticos Swiss Precision sincronizados con design/tokens.json
// Única fuente de verdad de colores para NativeWind y componentes móviles
export const tokens = {
  themes: {
    light: {
      canvas: '#F8F9FA',
      surface: '#FFFFFF',
      elevated: '#F4F4F5',
      hairline: '#E4E4E7',
      hairlineStrong: '#D4D4D8',
      ink: '#09090B',
      subtext: '#71717A',
      mutedText: '#A1A1AA',
      primaryBg: '#09090B',
      primaryText: '#FAFAFA',
      danger: '#E11D48',
      dangerSoft: 'rgba(225, 29, 72, 0.10)',
      dangerBorder: 'rgba(244, 63, 94, 0.28)',
      scrim: 'rgba(9, 9, 11, 0.45)',
      scrimStrong: 'rgba(9, 9, 11, 0.78)',
    },
    dark: {
      canvas: '#09090B',
      surface: '#111114',
      elevated: '#18181B',
      hairline: '#242429',
      hairlineStrong: '#32323A',
      ink: '#FAFAFA',
      subtext: '#A1A1AA',
      mutedText: '#71717A',
      primaryBg: '#FAFAFA',
      primaryText: '#09090B',
      danger: '#FB7185',
      dangerSoft: 'rgba(244, 63, 94, 0.14)',
      dangerBorder: 'rgba(244, 63, 94, 0.28)',
      scrim: 'rgba(0, 0, 0, 0.72)',
      scrimStrong: 'rgba(0, 0, 0, 0.88)',
    },
  },
  accents: {
    red: {
      solid: '#F43F5E',
      soft: 'rgba(244, 63, 94, 0.12)',
      border: 'rgba(244, 63, 94, 0.28)',
      textLight: '#BE123C',
      textDark: '#FB7185',
    },
    orange: {
      solid: '#F97316',
      soft: 'rgba(249, 115, 22, 0.12)',
      border: 'rgba(249, 115, 22, 0.28)',
      textLight: '#C2410C',
      textDark: '#FB923C',
    },
    yellow: {
      solid: '#EAB308',
      soft: 'rgba(234, 179, 8, 0.14)',
      border: 'rgba(234, 179, 8, 0.32)',
      textLight: '#A16207',
      textDark: '#FACC15',
    },
    green: {
      solid: '#10B981',
      soft: 'rgba(16, 185, 129, 0.12)',
      border: 'rgba(16, 185, 129, 0.28)',
      textLight: '#047857',
      textDark: '#34D399',
    },
    blue: {
      solid: '#3B82F6',
      soft: 'rgba(59, 130, 246, 0.12)',
      border: 'rgba(59, 130, 246, 0.28)',
      textLight: '#1D4ED8',
      textDark: '#60A5FA',
    },
    purple: {
      solid: '#A855F7',
      soft: 'rgba(168, 85, 247, 0.12)',
      border: 'rgba(168, 85, 247, 0.28)',
      textLight: '#7E22CE',
      textDark: '#C084FC',
    },
    neutral: {
      solid: '#71717A',
      soft: 'rgba(113, 113, 122, 0.12)',
      border: 'rgba(113, 113, 122, 0.28)',
      textLight: '#52525B',
      textDark: '#A1A1AA',
    },
  },
} as const;

export type AccentKey = keyof typeof tokens.accents;

export function getAccentPalette(color?: string | null) {
  if (color && color in tokens.accents) {
    return tokens.accents[color as AccentKey];
  }
  return tokens.accents.neutral;
}
