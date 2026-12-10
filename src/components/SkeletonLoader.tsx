import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, Text, View } from 'react-native';
import { useAppTheme } from '@/context/ThemeContext';
import { tokens } from '@/theme/tokens';

/**
 * Pulso compartido de baja carga (1 solo Animated.Value en GPU por grupo de skeleton).
 */
function useSkeletonPulse() {
  const opacity = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.85,
          duration: 750,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.45,
          duration: 750,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return opacity;
}

/**
 * Pantalla liviana de arranque mientras se hidrata la sesión guardada.
 */
export function BootLoadingScreen() {
  const { isDark } = useAppTheme();
  const palette = isDark ? tokens.themes.dark : tokens.themes.light;
  const barTranslate = useRef(new Animated.Value(-80)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(barTranslate, {
        toValue: 140,
        duration: 1000,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [barTranslate]);

  return (
    <View
      className="flex-1 items-center justify-center px-6"
      style={{ backgroundColor: palette.canvas }}>
      <View className="items-center gap-4">
        <Image
          source={require('../../assets/images/memoriasLogo512.png')}
          style={{ width: 52, height: 52, borderRadius: 12 }}
          resizeMode="contain"
        />
        <Text className="text-lg font-semibold tracking-tight text-ink dark:text-ink-dark">
          Memorias
        </Text>
        <View
          className="overflow-hidden rounded-full"
          style={{ width: 120, height: 2, backgroundColor: palette.hairline }}>
          <Animated.View
            style={{
              width: 56,
              height: '100%',
              borderRadius: 1,
              backgroundColor: palette.ink,
              transform: [{ translateX: barTranslate }],
            }}
          />
        </View>
      </View>
    </View>
  );
}

interface ListSkeletonProps {
  count?: number;
}

/**
 * Placeholder minimalista para listas de tareas, proyectos, historial o papelera.
 */
export function ListSkeleton({ count = 4 }: ListSkeletonProps) {
  const { isDark } = useAppTheme();
  const palette = isDark ? tokens.themes.dark : tokens.themes.light;
  const pulse = useSkeletonPulse();

  return (
    <Animated.View style={{ opacity: pulse, gap: 10 }}>
      {Array.from({ length: count }, (_, idx) => (
        <View
          key={idx}
          className="rounded-lg p-4"
          style={{
            backgroundColor: palette.surface,
            borderWidth: 1,
            borderColor: palette.hairline,
            gap: 10,
          }}>
          <View className="flex-row items-center justify-between gap-3">
            <View
              style={{
                height: 14,
                width: idx % 2 === 0 ? '62%' : '50%',
                borderRadius: 4,
                backgroundColor: palette.elevated,
              }}
            />
            <View
              style={{
                height: 18,
                width: 64,
                borderRadius: 4,
                backgroundColor: palette.elevated,
              }}
            />
          </View>
          <View
            style={{
              height: 10,
              width: '82%',
              borderRadius: 4,
              backgroundColor: palette.elevated,
            }}
          />
          <View className="flex-row items-center gap-2">
            <View
              style={{
                height: 10,
                width: 72,
                borderRadius: 4,
                backgroundColor: palette.elevated,
              }}
            />
            <View
              style={{
                height: 10,
                width: 56,
                borderRadius: 4,
                backgroundColor: palette.elevated,
              }}
            />
          </View>
        </View>
      ))}
    </Animated.View>
  );
}

/**
 * Placeholder minimalista para la vista de Dashboard (KPIs + tarjetas).
 */
export function DashboardSkeleton() {
  const { isDark } = useAppTheme();
  const palette = isDark ? tokens.themes.dark : tokens.themes.light;
  const pulse = useSkeletonPulse();

  return (
    <Animated.View style={{ opacity: pulse, gap: 16 }}>
      {/* Grilla 2x2 de KPIs */}
      <View className="flex-row flex-wrap gap-2.5">
        {[0, 1, 2, 3].map((idx) => (
          <View
            key={idx}
            className="min-w-[47%] flex-1 rounded-lg p-3.5"
            style={{
              backgroundColor: palette.surface,
              borderWidth: 1,
              borderColor: palette.hairline,
              gap: 8,
            }}>
            <View
              style={{
                height: 10,
                width: 70,
                borderRadius: 4,
                backgroundColor: palette.elevated,
              }}
            />
            <View
              style={{
                height: 24,
                width: 48,
                borderRadius: 4,
                backgroundColor: palette.elevated,
              }}
            />
          </View>
        ))}
      </View>

      {/* Tarjetas de tareas */}
      <View style={{ gap: 10 }}>
        {[0, 1, 2].map((idx) => (
          <View
            key={idx}
            className="rounded-lg p-4"
            style={{
              backgroundColor: palette.surface,
              borderWidth: 1,
              borderColor: palette.hairline,
              gap: 10,
            }}>
            <View
              style={{
                height: 14,
                width: idx === 1 ? '55%' : '68%',
                borderRadius: 4,
                backgroundColor: palette.elevated,
              }}
            />
            <View
              style={{
                height: 10,
                width: '40%',
                borderRadius: 4,
                backgroundColor: palette.elevated,
              }}
            />
          </View>
        ))}
      </View>
    </Animated.View>
  );
}
