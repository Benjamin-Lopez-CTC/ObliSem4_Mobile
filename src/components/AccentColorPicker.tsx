import React from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/context/ThemeContext';
import { getAccentPalette, tokens } from '@/theme/tokens';
import type { AccentColor } from '@/types/api';

interface AccentColorPickerProps {
  value: AccentColor | null;
  onChange: (color: AccentColor | null) => void;
}

const ALLOWED_COLORS: { key: AccentColor; label: string }[] = [
  { key: 'red', label: 'Rojo' },
  { key: 'orange', label: 'Naranja' },
  { key: 'yellow', label: 'Amarillo' },
  { key: 'green', label: 'Verde' },
  { key: 'blue', label: 'Azul' },
  { key: 'purple', label: 'Violeta' },
];

export function AccentColorPicker({ value, onChange }: AccentColorPickerProps) {
  const { isDark } = useAppTheme();
  const palette = isDark ? tokens.themes.dark : tokens.themes.light;

  return (
    <View className="flex-row flex-wrap items-center gap-1.5">
      {/* Opción sin color (null) con ícono tachado */}
      <Pressable
        onPress={() => onChange(null)}
        accessibilityRole="radio"
        accessibilityState={{ checked: value === null }}
        accessibilityLabel="Sin color"
        className="h-11 w-11 items-center justify-center">
        <View
          className="h-7 w-7 items-center justify-center rounded-full bg-surface dark:bg-surface-dark"
          style={{
            borderWidth: value === null ? 2 : 1,
            borderColor: value === null ? palette.ink : palette.hairlineStrong,
          }}>
          <Ionicons
            name="ban-outline"
            size={15}
            color={value === null ? palette.ink : palette.subtext}
          />
        </View>
      </Pressable>

      {/* Los 6 colores de acento permitidos */}
      {ALLOWED_COLORS.map((item) => {
        const accent = getAccentPalette(item.key);
        const isSelected = value === item.key;

        return (
          <Pressable
            key={item.key}
            onPress={() => onChange(item.key)}
            accessibilityRole="radio"
            accessibilityState={{ checked: isSelected }}
            accessibilityLabel={item.label}
            className="h-11 w-11 items-center justify-center">
            <View
              className="h-7 w-7 items-center justify-center rounded-full"
              style={{
                borderWidth: isSelected ? 2 : 0,
                borderColor: palette.ink,
                padding: isSelected ? 2 : 0,
              }}>
              <View
                className="h-full w-full rounded-full"
                style={{ backgroundColor: accent.solid }}
              />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
