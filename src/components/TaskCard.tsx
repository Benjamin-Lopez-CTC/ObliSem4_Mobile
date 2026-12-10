import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AnimatedProgressBar, triggerCollapsibleLayout } from '@/components/MotionPrimitives';
import { useAppTheme } from '@/context/ThemeContext';
import { getAccentPalette, tokens } from '@/theme/tokens';
import type { ProjectReadDTO, SubtaskReadDto, TaskReadDto } from '@/types/api';
import { formatShortDate } from '@/utils/format';

interface TaskCardProps {
  task: TaskReadDto;
  project?: ProjectReadDTO | null;
  creatorEmail?: string | null;
  isOverdue?: boolean;
  isBusy?: boolean;
  readOnly?: boolean;
  onPress?: () => void;
  onComplete?: (task: TaskReadDto) => void;
  onToggleSubtask?: (task: TaskReadDto, subtask: SubtaskReadDto) => void;
  footerSlot?: React.ReactNode;
}

function TaskCardBase({
  task,
  project = null,
  creatorEmail = null,
  isOverdue,
  isBusy = false,
  readOnly = false,
  onPress,
  onComplete,
  onToggleSubtask,
  footerSlot,
}: TaskCardProps) {
  const { isDark } = useAppTheme();
  const palette = isDark ? tokens.themes.dark : tokens.themes.light;

  const [isExpanded, setIsExpanded] = useState(false);

  const effectiveColor = project ? project.accentColor : task.accentColor;
  const accent = getAccentPalette(effectiveColor);
  const isDone = Boolean(task.completedAt);
  const isHigh = task.priority === 'high';
  const hasZone = task.zoneLatitude !== null && task.zoneLongitude !== null;
  const clampedProgress = Math.min(100, Math.max(0, task.progressPercent || 0));

  // Micro-pop táctil al marcar o desmarcar la tarea
  const checkScale = useRef(new Animated.Value(1)).current;
  const prevDoneRef = useRef(isDone);
  useEffect(() => {
    if (prevDoneRef.current !== isDone) {
      prevDoneRef.current = isDone;
      checkScale.setValue(0.84);
      Animated.sequence([
        Animated.timing(checkScale, {
          toValue: 1.12,
          duration: 110,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(checkScale, {
          toValue: 1,
          duration: 100,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [isDone, checkScale]);

  // Rotación suave del indicador de subtareas
  const chevronAnim = useRef(new Animated.Value(0)).current;
  const chevronRotate = chevronAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '90deg'],
  });

  const handleToggleExpand = () => {
    const next = !isExpanded;
    triggerCollapsibleLayout();
    setIsExpanded(next);
    Animated.timing(chevronAnim, {
      toValue: next ? 1 : 0,
      duration: 180,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  };

  // Respuesta táctil sutil de la tarjeta completa al tocar para abrir el detalle
  const cardScale = useRef(new Animated.Value(1)).current;
  const handleCardPressIn = () => {
    if (!onPress) return;
    Animated.timing(cardScale, {
      toValue: 0.982,
      duration: 90,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  };
  const handleCardPressOut = () => {
    if (!onPress) return;
    Animated.spring(cardScale, {
      toValue: 1,
      speed: 30,
      bounciness: 3,
      useNativeDriver: true,
    }).start();
  };

  // Si el padre no pasa isOverdue explícito, lo calculamos según la fecha límite
  const computedOverdue =
    isOverdue !== undefined
      ? isOverdue
      : !isDone && Boolean(task.dueDate) && new Date(task.dueDate as string).getTime() < Date.now();

  return (
    <Animated.View
      style={{ transform: [{ scale: cardScale }] }}
      className={`rounded-lg border border-hairline bg-surface p-3.5 dark:border-hairline-dark dark:bg-surface-dark ${
        isDone ? 'opacity-65' : ''
      }`}>
      {/* Fila principal: checkbox + cuerpo clicable para abrir detalle */}
      <View className="flex-row items-start gap-3">
        {!readOnly && onComplete ? (
          <Pressable
            disabled={isBusy}
            onPress={() => onComplete(task)}
            hitSlop={10}
            accessibilityLabel={
              isDone ? 'Marcar tarea como pendiente' : 'Marcar tarea como completada'
            }>
            <Animated.View
              style={{ transform: [{ scale: checkScale }] }}
              className={`mt-0.5 h-5 w-5 items-center justify-center rounded border ${
                isDone
                  ? 'border-ink bg-primary-bg dark:border-ink-dark dark:bg-primary-bg-dark'
                  : 'border-hairline-strong dark:border-hairline-strong-dark'
              }`}>
              {isBusy ? (
                <ActivityIndicator size="small" color={palette.ink} />
              ) : isDone ? (
                <Ionicons name="checkmark" size={13} color={palette.primaryText} />
              ) : null}
            </Animated.View>
          </Pressable>
        ) : (
          <View
            className="mt-1.5 h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: accent.solid }}
          />
        )}

        <Pressable
          disabled={!onPress}
          onPress={onPress}
          onPressIn={handleCardPressIn}
          onPressOut={handleCardPressOut}
          className="flex-1 gap-1 active:opacity-85">
          <View className="flex-row items-start justify-between gap-2">
            <View className="flex-1 flex-row items-center gap-2">
              {!readOnly && onComplete ? (
                <View className="h-2 w-2 rounded-full" style={{ backgroundColor: accent.solid }} />
              ) : null}
              <Text
                numberOfLines={2}
                className={`flex-1 text-sm font-medium text-ink dark:text-ink-dark ${
                  isDone ? 'text-subtext line-through dark:text-subtext-dark' : ''
                }`}>
                {task.title}
              </Text>
            </View>

            {isHigh ? (
              <View
                className="flex-row items-center gap-1 rounded px-1.5 py-0.5"
                style={{
                  backgroundColor: tokens.accents.red.soft,
                  borderWidth: 1,
                  borderColor: tokens.accents.red.border,
                }}>
                <View
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: tokens.accents.red.solid }}
                />
                <Text
                  className="font-mono text-[10px]"
                  style={{
                    color: isDark ? tokens.accents.red.textDark : tokens.accents.red.textLight,
                  }}>
                  Alta
                </Text>
              </View>
            ) : (
              <View className="rounded border border-hairline bg-elevated px-1.5 py-0.5 dark:border-hairline-dark dark:bg-elevated-dark">
                <Text className="font-mono text-[10px] text-subtext dark:text-subtext-dark">
                  Baja
                </Text>
              </View>
            )}
          </View>

          {task.description ? (
            <Text
              numberOfLines={2}
              className="text-xs leading-5 text-subtext dark:text-subtext-dark">
              {task.description}
            </Text>
          ) : null}

          {/* Chips de metadatos */}
          <View className="mt-2 flex-row flex-wrap items-center gap-1.5">
            <View className="rounded border border-hairline px-1.5 py-0.5 dark:border-hairline-dark">
              <Text
                className={`font-mono text-[11px] ${
                  computedOverdue
                    ? 'text-danger dark:text-danger-dark'
                    : 'text-subtext dark:text-subtext-dark'
                }`}>
                {formatShortDate(task.dueDate)}
              </Text>
            </View>

            {project ? (
              <View
                className="rounded px-2 py-0.5"
                style={{
                  backgroundColor: accent.soft,
                  borderWidth: 1,
                  borderColor: accent.border,
                }}>
                <Text
                  className="text-[11px] font-medium"
                  style={{ color: isDark ? accent.textDark : accent.textLight }}>
                  {project.name}
                </Text>
              </View>
            ) : task.idProject === null ? (
              <View className="rounded border border-dashed border-hairline-strong px-1.5 py-0.5 dark:border-hairline-strong-dark">
                <Text className="font-mono text-[10px] text-subtext dark:text-subtext-dark">
                  Sin proyecto
                </Text>
              </View>
            ) : null}

            {creatorEmail ? (
              <View className="flex-row items-center gap-1 rounded border border-hairline bg-elevated px-1.5 py-0.5 dark:border-hairline-dark dark:bg-elevated-dark">
                <Ionicons name="person-outline" size={11} color={palette.subtext} />
                <Text
                  numberOfLines={1}
                  className="max-w-[160px] font-mono text-[10px] text-subtext dark:text-subtext-dark">
                  {creatorEmail}
                </Text>
              </View>
            ) : null}

            {hasZone ? (
              <View className="max-w-full rounded border border-hairline bg-elevated px-2 py-1 dark:border-hairline-dark dark:bg-elevated-dark">
                <View className="flex-row items-center gap-1">
                  <Ionicons name="location-outline" size={12} color={palette.subtext} />
                  <Text className="font-mono text-[10px] font-medium text-subtext dark:text-subtext-dark">
                    Zona ({task.zoneRadiusMeters}m)
                  </Text>
                </View>
                {task.zoneAddress ? (
                  <Text className="mt-0.5 font-mono text-[10px] leading-4 text-subtext dark:text-subtext-dark">
                    {task.zoneAddress}
                  </Text>
                ) : null}
              </View>
            ) : null}

            {task.attachmentName ? (
              <View className="flex-row items-center gap-1 rounded border border-hairline bg-elevated px-1.5 py-0.5 dark:border-hairline-dark dark:bg-elevated-dark">
                <Ionicons name="attach-outline" size={12} color={palette.subtext} />
                <Text
                  numberOfLines={1}
                  className="max-w-[140px] font-mono text-[10px] text-subtext dark:text-subtext-dark">
                  {task.attachmentName}
                </Text>
              </View>
            ) : null}
          </View>
        </Pressable>
      </View>

      {/* Subtareas colapsables */}
      {task.subtasksCount > 0 ? (
        <View
          className="mt-3 pl-8 pt-2.5"
          style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
          <Pressable
            onPress={handleToggleExpand}
            className="flex-row items-center justify-between py-1">
            <View className="flex-row items-center gap-1.5">
              <Animated.View style={{ transform: [{ rotate: chevronRotate }] }}>
                <Ionicons name="chevron-forward" size={12} color={palette.subtext} />
              </Animated.View>
              <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
                Subtareas {task.completedSubtasks}/{task.subtasksCount}
              </Text>
            </View>
            <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
              {clampedProgress}%
            </Text>
          </Pressable>

          <View className="mt-1.5">
            <AnimatedProgressBar
              progress={clampedProgress}
              color={accent.solid}
              trackColor={palette.elevated}
              height={4}
            />
          </View>

          {isExpanded ? (
            <View className="mt-2.5 gap-2">
              {task.subtasks.map((st) => (
                <Pressable
                  key={st.id}
                  disabled={readOnly || !onToggleSubtask}
                  onPress={() => onToggleSubtask?.(task, st)}
                  className="flex-row items-center gap-2.5 py-0.5">
                  <View
                    className={`h-4 w-4 items-center justify-center rounded border ${
                      st.isCompleted
                        ? 'border-ink bg-primary-bg dark:border-ink-dark dark:bg-primary-bg-dark'
                        : 'border-hairline-strong dark:border-hairline-strong-dark'
                    }`}>
                    {st.isCompleted ? (
                      <Ionicons name="checkmark" size={11} color={palette.primaryText} />
                    ) : null}
                  </View>
                  <Text
                    className={`flex-1 text-xs ${
                      st.isCompleted
                        ? 'text-muted-text line-through dark:text-muted-text-dark'
                        : 'text-ink dark:text-ink-dark'
                    }`}>
                    {st.description}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Acciones extra opcionales (ej. Papelera o Admin) */}
      {footerSlot ? (
        <View className="mt-3 pt-3" style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
          {footerSlot}
        </View>
      ) : null}
    </Animated.View>
  );
}

// Memoización por datos para evitar re-renderizar listas completas al abrir/cerrar modales
export const TaskCard = React.memo(TaskCardBase, (prev, next) => {
  if (prev.footerSlot || next.footerSlot) return false;
  return (
    prev.task === next.task &&
    prev.project === next.project &&
    prev.creatorEmail === next.creatorEmail &&
    prev.isOverdue === next.isOverdue &&
    prev.isBusy === next.isBusy &&
    prev.readOnly === next.readOnly
  );
});
