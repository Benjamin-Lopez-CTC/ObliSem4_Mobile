/** @type {import('tailwindcss').Config} */
// Tokens locales sincronizados con design/tokens.json (requerido para builds aislados como EAS)
const designTokens = require('./src/theme/tokens.json');

module.exports = {
  content: ['./src/**/*.{js,ts,tsx}'],
  darkMode: 'class',
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        canvas: {
          DEFAULT: designTokens.themes.light.canvas,
          dark: designTokens.themes.dark.canvas,
        },
        surface: {
          DEFAULT: designTokens.themes.light.surface,
          dark: designTokens.themes.dark.surface,
        },
        elevated: {
          DEFAULT: designTokens.themes.light.elevated,
          dark: designTokens.themes.dark.elevated,
        },
        hairline: {
          DEFAULT: designTokens.themes.light.hairline,
          dark: designTokens.themes.dark.hairline,
        },
        'hairline-strong': {
          DEFAULT: designTokens.themes.light.hairlineStrong,
          dark: designTokens.themes.dark.hairlineStrong,
        },
        ink: {
          DEFAULT: designTokens.themes.light.ink,
          dark: designTokens.themes.dark.ink,
        },
        subtext: {
          DEFAULT: designTokens.themes.light.subtext,
          dark: designTokens.themes.dark.subtext,
        },
        'muted-text': {
          DEFAULT: designTokens.themes.light.mutedText,
          dark: designTokens.themes.dark.mutedText,
        },
        'primary-bg': {
          DEFAULT: designTokens.themes.light.primaryBg,
          dark: designTokens.themes.dark.primaryBg,
        },
        'primary-text': {
          DEFAULT: designTokens.themes.light.primaryText,
          dark: designTokens.themes.dark.primaryText,
        },
        danger: {
          DEFAULT: designTokens.themes.light.danger,
          dark: designTokens.themes.dark.danger,
        },
        'danger-soft': {
          DEFAULT: designTokens.themes.light.dangerSoft,
          dark: designTokens.themes.dark.dangerSoft,
        },
      },
    },
  },
  plugins: [],
};
