import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  LayoutAnimation,
  Platform,
  Pressable,
  Text,
  UIManager,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useAppTheme } from '@/context/ThemeContext';
import { tokens } from '@/theme/tokens';

// Habilita LayoutAnimation en arquitecturas Android heredadas si corresponde
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  try {
    UIManager.setLayoutAnimationEnabledExperimental(true);
  } catch {
    // En New Architecture (Fabric) es un no-op
  }
}

/**
 * Transición nativa rápida para secciones colapsables (filtros, subtareas, grupos de fecha).
 * Solo debe llamarse ante toques discretos del usuario, nunca durante scroll.
 */
export function triggerCollapsibleLayout() {
  LayoutAnimation.configureNext({
    duration: 200,
    create: {
      type: LayoutAnimation.Types.easeInEaseOut,
      property: LayoutAnimation.Properties.opacity,
    },
    update: {
      type: LayoutAnimation.Types.easeInEaseOut,
    },
    delete: {
      type: LayoutAnimation.Types.easeInEaseOut,
      property: LayoutAnimation.Properties.opacity,
    },
  });
}

interface FadeSlideViewProps {
  triggerKey: string | number;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  className?: string;
}

/**
 * Contenedor liviano (100% GPU) que aplica un fade + desplazamiento sutil de 6px
 * al cambiar de pestaña o fecha seleccionada.
 */
export function FadeSlideView({ triggerKey, children, style, className }: FadeSlideViewProps) {
  const opacity = useRef(new Animated.Value(1)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    opacity.setValue(0);
    translateY.setValue(6);

    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 160,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [triggerKey, opacity, translateY]);

  return (
    <Animated.View
      className={className}
      style={[{ opacity, transform: [{ translateY }] }, style]}>
      {children}
    </Animated.View>
  );
}

interface AnimatedProgressBarProps {
  progress: number;
  color: string;
  trackColor: string;
  height?: number;
}

/**
 * Barra de progreso animada en GPU usando translateX dentro de overflow-hidden,
 * evitando recalcular layout por frame y manteniendo bordes redondeados nítidos.
 */
export function AnimatedProgressBar({
  progress,
  color,
  trackColor,
  height = 6,
}: AnimatedProgressBarProps) {
  const clamped = Math.min(100, Math.max(0, progress || 0));
  const [trackWidth, setTrackWidth] = useState(0);
  const animatedX = useRef(new Animated.Value(0)).current;
  const initializedRef = useRef(false);

  useEffect(() => {
    if (trackWidth <= 0) return;
    const targetX = -trackWidth * (1 - clamped / 100);

    if (!initializedRef.current) {
      initializedRef.current = true;
      animatedX.setValue(targetX);
      return;
    }

    Animated.timing(animatedX, {
      toValue: targetX,
      duration: 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [clamped, trackWidth, animatedX]);

  return (
    <View
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && w !== trackWidth) {
          setTrackWidth(w);
        }
      }}
      style={{
        height,
        width: '100%',
        overflow: 'hidden',
        borderRadius: height / 2,
        backgroundColor: trackColor,
      }}>
      {trackWidth > 0 ? (
        <Animated.View
          style={{
            height: '100%',
            width: trackWidth,
            borderRadius: height / 2,
            backgroundColor: color,
            transform: [{ translateX: animatedX }],
          }}
        />
      ) : (
        <View
          style={{
            height: '100%',
            width: `${clamped}%`,
            borderRadius: height / 2,
            backgroundColor: color,
          }}
        />
      )}
    </View>
  );
}

interface ScreenTransitionProps {
  navigation?: {
    addListener?: (event: 'focus', cb: () => void) => () => void;
  };
  children: React.ReactNode;
}

/**
 * Transición de entrada (fade + desplazamiento + escala sutil) cada vez que una pantalla del Drawer toma foco.
 * Incluye un pequeño desfase para que siga siendo visible mientras termina de cerrarse el drawer.
 */
export function ScreenTransition({ navigation, children }: ScreenTransitionProps) {
  const opacity = useRef(new Animated.Value(1)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!navigation?.addListener) return;

    return navigation.addListener('focus', () => {
      opacity.stopAnimation();
      translateY.stopAnimation();
      scale.stopAnimation();

      opacity.setValue(0);
      translateY.setValue(16);
      scale.setValue(0.982);

      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration: 240,
          delay: 60,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: 0,
          duration: 280,
          delay: 60,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 1,
          duration: 280,
          delay: 60,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    });
  }, [navigation, opacity, translateY, scale]);

  return (
    <Animated.View
      renderToHardwareTextureAndroid
      style={{ flex: 1, opacity, transform: [{ translateY }, { scale }] }}>
      {children}
    </Animated.View>
  );
}

interface ScalePressableProps extends PressableProps {
  pressedScale?: number;
  pressedOpacity?: number;
  containerStyle?: StyleProp<ViewStyle>;
  containerClassName?: string;
}

/**
 * Pressable con respuesta táctil sutil en GPU (escala + opacidad) para tarjetas y CTAs.
 */
export function ScalePressable({
  pressedScale = 0.97,
  pressedOpacity = 0.88,
  containerStyle,
  containerClassName,
  onPressIn,
  onPressOut,
  disabled,
  children,
  ...rest
}: ScalePressableProps) {
  const scale = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(1)).current;

  const handlePressIn: PressableProps['onPressIn'] = (e) => {
    if (!disabled) {
      Animated.parallel([
        Animated.timing(scale, {
          toValue: pressedScale,
          duration: 90,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: pressedOpacity,
          duration: 90,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start();
    }
    onPressIn?.(e);
  };

  const handlePressOut: PressableProps['onPressOut'] = (e) => {
    Animated.parallel([
      Animated.spring(scale, {
        toValue: 1,
        speed: 28,
        bounciness: 4,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 130,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();
    onPressOut?.(e);
  };

  return (
    <Animated.View
      className={containerClassName}
      style={[{ transform: [{ scale }], opacity }, containerStyle]}>
      <Pressable
        disabled={disabled}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        {...rest}>
        {children}
      </Pressable>
    </Animated.View>
  );
}

export interface SegmentedOption<T> {
  key: string;
  value: T;
  label: string;
  badge?: string | number;
}

interface SegmentedControlProps<T> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  compact?: boolean;
  variant?: 'surface' | 'primary';
}

/**
 * Control segmentado con indicador deslizante 100% GPU (translateX).
 */
export function SegmentedControl<T>({
  options,
  value,
  onChange,
  compact = false,
  variant = 'surface',
}: SegmentedControlProps<T>) {
  const { isDark } = useAppTheme();
  const palette = isDark ? tokens.themes.dark : tokens.themes.light;

  const [trackWidth, setTrackWidth] = useState(0);
  const activeIndex = Math.max(
    0,
    options.findIndex((opt) => opt.value === value)
  );
  const translateX = useRef(new Animated.Value(0)).current;
  const initializedRef = useRef(false);

  const padding = compact ? 2 : 4;
  const segmentWidth = trackWidth > 0 ? (trackWidth - padding * 2) / options.length : 0;

  useEffect(() => {
    if (segmentWidth <= 0) return;
    const targetX = activeIndex * segmentWidth;

    if (!initializedRef.current) {
      initializedRef.current = true;
      translateX.setValue(targetX);
      return;
    }

    Animated.spring(translateX, {
      toValue: targetX,
      speed: 24,
      bounciness: 2,
      useNativeDriver: true,
    }).start();
  }, [activeIndex, segmentWidth, translateX]);

  const isPrimary = variant === 'primary';

  return (
    <View
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && w !== trackWidth) {
          setTrackWidth(w);
        }
      }}
      className={`relative flex-row items-center border border-hairline dark:border-hairline-dark ${
        compact ? 'rounded-md' : 'rounded-lg'
      } ${
        isPrimary
          ? 'bg-surface dark:bg-surface-dark'
          : 'bg-elevated dark:bg-elevated-dark'
      }`}
      style={{ padding }}>
      {/* Píldora activa deslizante */}
      {segmentWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: padding,
            bottom: padding,
            left: padding,
            width: segmentWidth,
            borderRadius: compact ? 4 : 6,
            backgroundColor: isPrimary ? palette.primaryBg : palette.surface,
            borderWidth: 1,
            borderColor: isPrimary ? palette.primaryBg : palette.hairline,
            transform: [{ translateX }],
          }}
        />
      ) : null}

      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.key}
            onPress={() => onChange(opt.value)}
            className={`flex-1 flex-row items-center justify-center gap-1.5 ${
              compact ? 'min-h-[34px] px-2.5' : 'min-h-[40px] px-2'
            }`}>
            <Text
              numberOfLines={1}
              className={`${compact ? 'font-mono text-[11px]' : 'text-xs'} font-medium ${
                active
                  ? isPrimary
                    ? 'text-primary-text dark:text-primary-text-dark'
                    : 'text-ink dark:text-ink-dark'
                  : 'text-subtext dark:text-subtext-dark'
              }`}>
              {opt.label}
            </Text>
            {opt.badge !== undefined ? (
              <Text
                className={`font-mono text-[11px] ${
                  active && isPrimary
                    ? 'text-primary-text opacity-85 dark:text-primary-text-dark'
                    : 'text-subtext dark:text-subtext-dark'
                }`}>
                {opt.badge}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}
