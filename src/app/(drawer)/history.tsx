import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  FadeSlideView,
  ScalePressable,
  triggerCollapsibleLayout,
} from '@/components/MotionPrimitives';
import { ListSkeleton } from '@/components/SkeletonLoader';
import { TaskDetailModal } from '@/components/TaskDetailModal';
import { useAuth } from '@/context/AuthContext';
import { useAppTheme } from '@/context/ThemeContext';
import { projectsService } from '@/services/projectsService';
import { tasksService } from '@/services/tasksService';
import { getAccentPalette, tokens } from '@/theme/tokens';
import type { AccentColor, ProjectReadDTO, TaskReadDto } from '@/types/api';
import { ApiError } from '@/utils/errors';
import { formatDateRange, toDateOnlyString } from '@/utils/format';

type HistoryFilter = 'all' | 'done' | 'gps' | 'created' | 'project';
type HistoryEventKind = 'done' | 'gps' | 'created' | 'project';

interface HistoryEventItem {
  id: string;
  kind: HistoryEventKind;
  timestamp: string;
  timeMs: number;
  dayKey: string;
  timeLabel: string;
  tagLabel: string;
  title: string;
  description: string | null;
  detailText: string;
  projectName: string | null;
  accentColor: AccentColor | null;
  task?: TaskReadDto;
  project?: ProjectReadDTO;
}

interface HistoryDayGroup {
  dayKey: string;
  heading: string;
  isToday: boolean;
  events: HistoryEventItem[];
}

function formatTimeHHMM(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return d.toLocaleTimeString('es-UY', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatDayHeading(dayKey: string, todayKey: string, yesterdayKey: string): string {
  const parts = dayKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dayKey;
  const local = new Date(parts[0], parts[1] - 1, parts[2]);
  const formatted = local.toLocaleDateString('es-UY', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const capitalized = formatted.charAt(0).toUpperCase() + formatted.slice(1);

  if (dayKey === todayKey) return `Hoy · ${capitalized}`;
  if (dayKey === yesterdayKey) return `Ayer · ${capitalized}`;
  return capitalized;
}

function computeCompletionStreaks(
  completedDayKeys: Set<string>,
  today: Date
): { current: number; best: number } {
  if (completedDayKeys.size === 0) return { current: 0, best: 0 };

  // Mejor racha histórica ordenando los días únicos con tareas completadas
  const sorted = Array.from(completedDayKeys).sort();
  let best = 1;
  let running = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prevParts = sorted[i - 1].split('-').map(Number);
    const currParts = sorted[i].split('-').map(Number);
    const prevDate = new Date(prevParts[0], prevParts[1] - 1, prevParts[2]);
    const currDate = new Date(currParts[0], currParts[1] - 1, currParts[2]);
    const diffDays = Math.round((currDate.getTime() - prevDate.getTime()) / (24 * 60 * 60 * 1000));
    if (diffDays === 1) {
      running++;
      if (running > best) best = running;
    } else if (diffDays > 1) {
      running = 1;
    }
  }

  // Racha activa (cuenta desde hoy, o desde ayer si hoy aún no completó ninguna)
  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!completedDayKeys.has(toDateOnlyString(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }

  let current = 0;
  while (completedDayKeys.has(toDateOnlyString(cursor))) {
    current++;
    cursor.setDate(cursor.getDate() - 1);
  }

  return { current, best: Math.max(best, current) };
}

interface CollapsibleDayGroupProps {
  group: HistoryDayGroup;
  isCollapsed: boolean;
  onToggle: () => void;
  isDark: boolean;
  palette: typeof tokens.themes.light | typeof tokens.themes.dark;
  getEventTagPalette: (kind: HistoryEventKind) => (typeof tokens.accents)[keyof typeof tokens.accents];
  onSelectEvent: (ev: HistoryEventItem) => void;
}

function CollapsibleDayGroup({
  group,
  isCollapsed,
  onToggle,
  isDark,
  palette,
  getEventTagPalette,
  onSelectEvent,
}: CollapsibleDayGroupProps) {
  const [rendered, setRendered] = useState(!isCollapsed);
  const renderedRef = useRef(rendered);
  renderedRef.current = rendered;

  const chevronAnim = useRef(new Animated.Value(isCollapsed ? 0 : 1)).current;
  const contentOpacity = useRef(new Animated.Value(isCollapsed ? 0 : 1)).current;
  const contentTranslateY = useRef(new Animated.Value(isCollapsed ? -6 : 0)).current;

  useEffect(() => {
    Animated.timing(chevronAnim, {
      toValue: isCollapsed ? 0 : 1,
      duration: 180,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();

    if (!isCollapsed) {
      if (!renderedRef.current) {
        triggerCollapsibleLayout();
        setRendered(true);
      }
      contentOpacity.stopAnimation();
      contentTranslateY.stopAnimation();
      contentOpacity.setValue(0);
      contentTranslateY.setValue(-8);

      Animated.parallel([
        Animated.timing(contentOpacity, {
          toValue: 1,
          duration: 200,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(contentTranslateY, {
          toValue: 0,
          duration: 220,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    } else if (renderedRef.current) {
      Animated.parallel([
        Animated.timing(contentOpacity, {
          toValue: 0,
          duration: 130,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(contentTranslateY, {
          toValue: -6,
          duration: 130,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) {
          triggerCollapsibleLayout();
          setRendered(false);
        }
      });
    }
  }, [isCollapsed, chevronAnim, contentOpacity, contentTranslateY]);

  const chevronRotate = chevronAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '90deg'],
  });

  return (
    <View className="gap-3">
      {/* Nodo y etiqueta clicable del día para expandir/contraer */}
      <View className="relative flex-row items-center">
        <View
          style={{
            position: 'absolute',
            left: -22,
            width: 12,
            height: 12,
            borderRadius: 999,
            backgroundColor: group.isToday ? tokens.accents.green.solid : palette.ink,
            borderWidth: 2,
            borderColor: palette.canvas,
          }}
        />

        <ScalePressable
          pressedScale={0.96}
          hitSlop={6}
          onPress={onToggle}
          containerStyle={{ maxWidth: '100%' }}
          accessibilityLabel={
            isCollapsed
              ? `Expandir eventos de ${group.heading}`
              : `Contraer eventos de ${group.heading}`
          }
          className="min-h-[34px] flex-row items-center gap-2 rounded-full border border-hairline-strong bg-surface px-3 py-1 dark:border-hairline-strong-dark dark:bg-surface-dark">
          <Animated.View style={{ transform: [{ rotate: chevronRotate }] }}>
            <Ionicons name="chevron-forward" size={13} color={palette.subtext} />
          </Animated.View>
          <Text
            numberOfLines={1}
            style={{ flexShrink: 1 }}
            className="text-xs font-semibold text-ink dark:text-ink-dark">
            {group.heading}
          </Text>
          <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
            · {group.events.length}
          </Text>
        </ScalePressable>
      </View>

      {/* Tarjetas de eventos del día con animación suave al desplegar/contraer */}
      {rendered ? (
        <Animated.View
          className="gap-2.5"
          style={{ opacity: contentOpacity, transform: [{ translateY: contentTranslateY }] }}>
          {group.events.map((ev) => {
            const tagAccent = getEventTagPalette(ev.kind);
            const projAccent = getAccentPalette(ev.accentColor);

            return (
              <ScalePressable
                key={ev.id}
                pressedScale={0.982}
                pressedOpacity={0.9}
                onPress={() => onSelectEvent(ev)}
                className="gap-2 rounded-lg border border-hairline bg-surface p-3.5 dark:border-hairline-dark dark:bg-surface-dark">
                <View className="flex-row items-center justify-between gap-2">
                  <View
                    className="rounded px-2 py-0.5"
                    style={{
                      backgroundColor: tagAccent.soft,
                      borderWidth: 1,
                      borderColor: tagAccent.border,
                    }}>
                    <Text
                      className="font-mono text-[10px] font-semibold"
                      style={{
                        color: isDark ? tagAccent.textDark : tagAccent.textLight,
                      }}>
                      {ev.tagLabel}
                    </Text>
                  </View>

                  <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
                    {ev.timeLabel}
                  </Text>
                </View>

                <Text
                  numberOfLines={2}
                  className="text-sm font-semibold leading-5 text-ink dark:text-ink-dark">
                  {ev.title}
                </Text>

                {ev.description ? (
                  <Text
                    numberOfLines={2}
                    className="text-xs leading-5 text-subtext dark:text-subtext-dark">
                    {ev.description}
                  </Text>
                ) : null}

                <View className="mt-0.5 flex-row flex-wrap items-center gap-2">
                  {ev.projectName ? (
                    <View className="flex-row items-center gap-1.5 rounded border border-hairline bg-elevated px-2 py-0.5 dark:border-hairline-dark dark:bg-elevated-dark">
                      <View
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: projAccent.solid }}
                      />
                      <Text className="text-[11px] font-medium text-ink dark:text-ink-dark">
                        {ev.projectName}
                      </Text>
                    </View>
                  ) : null}

                  <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
                    {ev.detailText}
                  </Text>
                </View>
              </ScalePressable>
            );
          })}
        </Animated.View>
      ) : null}
    </View>
  );
}

export default function HistoryScreen() {
  const router = useRouter();
  const { isAuthenticated, projectsVersion } = useAuth();
  const { isDark } = useAppTheme();
  const palette = isDark ? tokens.themes.dark : tokens.themes.light;

  const [tasks, setTasks] = useState<TaskReadDto[]>([]);
  const [projects, setProjects] = useState<ProjectReadDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [activeFilter, setActiveFilter] = useState<HistoryFilter>('all');
  const [searchInput, setSearchInput] = useState('');
  const [selectedTask, setSelectedTask] = useState<TaskReadDto | null>(null);
  const [collapsedDays, setCollapsedDays] = useState<Record<string, boolean>>({});

  const projectsById = useMemo(() => {
    const map: Record<number, ProjectReadDTO> = {};
    for (const p of projects) map[p.id] = p;
    return map;
  }, [projects]);

  const loadHistoryData = useCallback(
    async (refresh = false) => {
      if (!isAuthenticated) return;
      if (refresh) setIsRefreshing(true);
      else setIsLoading(true);
      setErrorMessage(null);

      try {
        const [firstTasksPage, projList] = await Promise.all([
          tasksService.getAll({
            isDeleted: false,
            sortBy: 'createdAt',
            sortDesc: true,
            page: 1,
            pageSize: 100,
          }),
          projectsService.getAll({ isDeleted: false }),
        ]);

        let allTasks = [...firstTasksPage.items];
        if (firstTasksPage.totalPagina > 1) {
          const rest = await Promise.all(
            Array.from({ length: firstTasksPage.totalPagina - 1 }, (_, idx) =>
              tasksService.getAll({
                isDeleted: false,
                sortBy: 'createdAt',
                sortDesc: true,
                page: idx + 2,
                pageSize: 100,
              })
            )
          );
          for (const pageRes of rest) {
            allTasks = allTasks.concat(pageRes.items);
          }
        }

        setTasks(allTasks);
        setProjects(projList);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return;
        setErrorMessage(err instanceof ApiError ? err.message : 'No se pudo cargar el historial.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [isAuthenticated]
  );

  useEffect(() => {
    void loadHistoryData(false);
  }, [loadHistoryData, projectsVersion]);

  // Resumen personal (alineado con el panel lateral de la Opción 2)
  const summary = useMemo(() => {
    const completed = tasks.filter((t) => Boolean(t.completedAt));
    const completedWithDue = completed.filter((t) => Boolean(t.dueDate));
    const onTimeCount = completedWithDue.filter(
      (t) => new Date(t.completedAt as string).getTime() <= new Date(t.dueDate as string).getTime()
    ).length;
    const onTimePercent =
      completedWithDue.length === 0 ? 0 : Math.floor((onTimeCount * 100) / completedWithDue.length);

    const gpsCheckins = completed.filter(
      (t) => t.zoneLatitude !== null && t.zoneLongitude !== null
    ).length;

    const completionRate =
      tasks.length === 0 ? 0 : Math.round((completed.length / tasks.length) * 100);

    const completedDays = new Set<string>();
    for (const t of completed) {
      const d = new Date(t.completedAt as string);
      if (!Number.isNaN(d.getTime())) {
        completedDays.add(toDateOnlyString(d));
      }
    }
    const streaks = computeCompletionStreaks(completedDays, new Date());

    return {
      completedCount: completed.length,
      totalTasks: tasks.length,
      onTimePercent,
      gpsCheckins,
      completionRate,
      currentStreak: streaks.current,
      bestStreak: streaks.best,
    };
  }, [tasks]);

  // Construcción cronológica de todos los eventos del usuario
  const allEvents = useMemo<HistoryEventItem[]>(() => {
    const list: HistoryEventItem[] = [];

    for (const task of tasks) {
      const proj = task.idProject ? (projectsById[task.idProject] ?? null) : null;
      const effectiveColor: AccentColor | null = proj ? proj.accentColor : task.accentColor;
      const hasZone = task.zoneLatitude !== null && task.zoneLongitude !== null;

      // Evento 1: Creación de la tarea
      const createdDate = new Date(task.createdAt);
      if (!Number.isNaN(createdDate.getTime())) {
        const metaParts: string[] = [
          task.priority === 'high' ? 'Prioridad Alta' : 'Prioridad Baja',
        ];
        if (task.subtasksCount > 0) metaParts.push(`${task.subtasksCount} subtareas`);
        if (hasZone) metaParts.push(`Zona ${task.zoneRadiusMeters}m`);
        if (task.attachmentName) metaParts.push('Con adjunto');

        list.push({
          id: `task-created-${task.id}`,
          kind: 'created',
          timestamp: task.createdAt,
          timeMs: createdDate.getTime(),
          dayKey: toDateOnlyString(createdDate),
          timeLabel: formatTimeHHMM(task.createdAt),
          tagLabel: 'Tarea creada',
          title: task.title,
          description: task.description,
          detailText: metaParts.join(' · '),
          projectName: proj?.name ?? null,
          accentColor: effectiveColor,
          task,
        });
      }

      // Evento 2: Finalización de la tarea (o Check-in GPS si tenía zona)
      if (task.completedAt) {
        const doneDate = new Date(task.completedAt);
        if (!Number.isNaN(doneDate.getTime())) {
          const wasOnTime = task.dueDate
            ? doneDate.getTime() <= new Date(task.dueDate).getTime()
            : null;

          const doneParts: string[] = [];
          if (hasZone) {
            doneParts.push(`Radio ${task.zoneRadiusMeters}m verificado`);
          }
          if (wasOnTime === true) doneParts.push('A tiempo');
          else if (wasOnTime === false) doneParts.push('Completada tras vencer');
          if (task.subtasksCount > 0) {
            doneParts.push(`${task.completedSubtasks}/${task.subtasksCount} subtareas`);
          }

          list.push({
            id: `task-done-${task.id}`,
            kind: hasZone ? 'gps' : 'done',
            timestamp: task.completedAt,
            timeMs: doneDate.getTime(),
            dayKey: toDateOnlyString(doneDate),
            timeLabel: formatTimeHHMM(task.completedAt),
            tagLabel: hasZone ? 'Check-in GPS' : 'Completada',
            title: task.title,
            description: hasZone && task.zoneAddress ? task.zoneAddress : task.description,
            detailText: doneParts.join(' · ') || 'Finalizada',
            projectName: proj?.name ?? null,
            accentColor: effectiveColor,
            task,
          });
        }
      }
    }

    // Evento 3: Hitos de proyectos
    for (const proj of projects) {
      const createdDate = new Date(proj.createdAt);
      if (!Number.isNaN(createdDate.getTime())) {
        const isCompletedProj = proj.status === 'Completado';
        list.push({
          id: `project-${proj.id}`,
          kind: 'project',
          timestamp: proj.createdAt,
          timeMs: createdDate.getTime(),
          dayKey: toDateOnlyString(createdDate),
          timeLabel: formatTimeHHMM(proj.createdAt),
          tagLabel: isCompletedProj ? 'Proyecto completado' : `Proyecto · ${proj.status}`,
          title: proj.name,
          description: proj.description,
          detailText: `${proj.completeTasks}/${proj.tasksCount} tareas (${proj.progressPercent}%) · ${formatDateRange(proj.startDate, proj.endDate)}`,
          projectName: proj.name,
          accentColor: proj.accentColor,
          project: proj,
        });
      }
    }

    return list.sort((a, b) => b.timeMs - a.timeMs);
  }, [tasks, projects, projectsById]);

  const filterCounts = useMemo(() => {
    const counts: Record<HistoryFilter, number> = {
      all: allEvents.length,
      done: 0,
      gps: 0,
      created: 0,
      project: 0,
    };
    for (const ev of allEvents) {
      if (ev.kind === 'done' || ev.kind === 'gps') counts.done++;
      if (ev.kind === 'gps') counts.gps++;
      if (ev.kind === 'created') counts.created++;
      if (ev.kind === 'project') counts.project++;
    }
    return counts;
  }, [allEvents]);

  // Agrupación por día sobre el eje vertical izquierdo
  const dayGroups = useMemo<HistoryDayGroup[]>(() => {
    const q = searchInput.trim().toLowerCase();

    const filtered = allEvents.filter((ev) => {
      if (activeFilter === 'done' && ev.kind !== 'done' && ev.kind !== 'gps') return false;
      if (activeFilter === 'gps' && ev.kind !== 'gps') return false;
      if (activeFilter === 'created' && ev.kind !== 'created') return false;
      if (activeFilter === 'project' && ev.kind !== 'project') return false;

      if (q) {
        const hay = [ev.title, ev.description ?? '', ev.projectName ?? '', ev.tagLabel]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const now = new Date();
    const todayKey = toDateOnlyString(now);
    const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const yesterdayKey = toDateOnlyString(yest);

    const groupsMap = new Map<string, HistoryEventItem[]>();
    for (const ev of filtered) {
      const bucket = groupsMap.get(ev.dayKey);
      if (bucket) bucket.push(ev);
      else groupsMap.set(ev.dayKey, [ev]);
    }

    return Array.from(groupsMap.entries()).map(([dayKey, events]) => ({
      dayKey,
      heading: formatDayHeading(dayKey, todayKey, yesterdayKey),
      isToday: dayKey === todayKey,
      events,
    }));
  }, [allEvents, activeFilter, searchInput]);

  function getEventTagPalette(kind: HistoryEventKind) {
    switch (kind) {
      case 'done':
        return tokens.accents.green;
      case 'gps':
        return tokens.accents.orange;
      case 'project':
        return tokens.accents.purple;
      case 'created':
      default:
        return tokens.accents.blue;
    }
  }

  const filterChips: { key: HistoryFilter; label: string }[] = [
    { key: 'all', label: 'Todo' },
    { key: 'done', label: 'Completadas' },
    { key: 'gps', label: 'Check-in GPS' },
    { key: 'created', label: 'Creadas' },
    { key: 'project', label: 'Proyectos' },
  ];

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 16 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void loadHistoryData(true)}
            tintColor={palette.ink}
          />
        }>
        {/* Encabezado */}
        <View
          className="pb-4"
          style={{ borderBottomWidth: 1, borderBottomColor: palette.hairline }}>
          <View className="flex-row items-center gap-2">
            <Text className="text-xl font-semibold tracking-tight text-ink dark:text-ink-dark">
              Historial
            </Text>
            <View className="rounded border border-hairline bg-surface px-2 py-0.5 dark:border-hairline-dark dark:bg-surface-dark">
              <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                {allEvents.length}
              </Text>
            </View>
          </View>
          <Text className="mt-1 text-xs text-subtext dark:text-subtext-dark">
            Línea de tiempo cronológica de tus tareas, check-ins y proyectos.
          </Text>
        </View>

        {errorMessage ? (
          <View className="flex-row items-center justify-between gap-3 rounded-md border border-danger bg-danger-soft px-3 py-2.5 dark:border-danger-dark dark:bg-danger-soft-dark">
            <Text className="flex-1 text-xs text-danger dark:text-danger-dark">{errorMessage}</Text>
            <Pressable onPress={() => void loadHistoryData(false)}>
              <Text className="font-mono text-xs font-medium text-danger underline dark:text-danger-dark">
                Reintentar
              </Text>
            </Pressable>
          </View>
        ) : null}

        {/* Tarjeta de resumen personal (2x2 + barra global) */}
        <View className="gap-3 rounded-xl border border-hairline bg-surface p-3.5 dark:border-hairline-dark dark:bg-surface-dark">
          <View className="flex-row gap-2.5">
            <View className="flex-1 rounded-lg border border-hairline bg-elevated p-2.5 dark:border-hairline-dark dark:bg-elevated-dark">
              <Text className="text-[11px] text-subtext dark:text-subtext-dark">Completadas</Text>
              <Text className="mt-1 font-mono text-lg font-semibold text-ink dark:text-ink-dark">
                {summary.completedCount}
              </Text>
            </View>

            <View className="flex-1 rounded-lg border border-hairline bg-elevated p-2.5 dark:border-hairline-dark dark:bg-elevated-dark">
              <Text className="text-[11px] text-subtext dark:text-subtext-dark">A tiempo</Text>
              <Text className="mt-1 font-mono text-lg font-semibold text-ink dark:text-ink-dark">
                {summary.onTimePercent}%
              </Text>
            </View>
          </View>

          <View className="flex-row gap-2.5">
            <View className="flex-1 rounded-lg border border-hairline bg-elevated p-2.5 dark:border-hairline-dark dark:bg-elevated-dark">
              <Text className="text-[11px] text-subtext dark:text-subtext-dark">Racha activa</Text>
              <View className="mt-1 flex-row items-baseline justify-between">
                <Text className="font-mono text-lg font-semibold text-ink dark:text-ink-dark">
                  {summary.currentStreak}d
                </Text>
                <Text className="font-mono text-[10px] text-subtext dark:text-subtext-dark">
                  Mejor: {summary.bestStreak}d
                </Text>
              </View>
            </View>

            <View className="flex-1 rounded-lg border border-hairline bg-elevated p-2.5 dark:border-hairline-dark dark:bg-elevated-dark">
              <Text className="text-[11px] text-subtext dark:text-subtext-dark">Check-in GPS</Text>
              <Text className="mt-1 font-mono text-lg font-semibold text-ink dark:text-ink-dark">
                {summary.gpsCheckins}
              </Text>
            </View>
          </View>

          <View className="gap-1.5 pt-0.5">
            <View className="flex-row items-center justify-between">
              <Text className="text-xs text-subtext dark:text-subtext-dark">
                Tasa global completada
              </Text>
              <Text className="font-mono text-xs font-semibold text-ink dark:text-ink-dark">
                {summary.completionRate}% ({summary.completedCount}/{summary.totalTasks})
              </Text>
            </View>
            <View className="h-1.5 w-full overflow-hidden rounded-full bg-elevated dark:bg-elevated-dark">
              <View
                className="h-full rounded-full"
                style={{
                  width: `${summary.completionRate}%`,
                  backgroundColor: tokens.accents.green.solid,
                }}
              />
            </View>
          </View>
        </View>

        {/* Buscador + chips de filtro de actividad */}
        <View className="gap-2.5">
          <View className="min-h-[44px] flex-row items-center rounded-lg border border-hairline bg-surface px-3 dark:border-hairline-dark dark:bg-surface-dark">
            <Ionicons name="search-outline" size={17} color={palette.mutedText} />
            <TextInput
              value={searchInput}
              onChangeText={setSearchInput}
              placeholder="Buscar en tu historial..."
              placeholderTextColor={palette.mutedText}
              returnKeyType="search"
              className="flex-1 px-2 text-sm text-ink dark:text-ink-dark"
            />
            {searchInput.length > 0 ? (
              <Pressable hitSlop={8} onPress={() => setSearchInput('')}>
                <Ionicons name="close-circle" size={17} color={palette.mutedText} />
              </Pressable>
            ) : null}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}>
            {filterChips.map((chip) => {
              const active = activeFilter === chip.key;
              return (
                <ScalePressable
                  key={chip.key}
                  pressedScale={0.95}
                  onPress={() => setActiveFilter(chip.key)}
                  className={`min-h-[36px] flex-row items-center gap-1.5 rounded-md border px-3 ${
                    active
                      ? 'border-ink bg-primary-bg dark:border-ink-dark dark:bg-primary-bg-dark'
                      : 'border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark'
                  }`}>
                  <Text
                    className={`text-xs font-medium ${
                      active
                        ? 'text-primary-text dark:text-primary-text-dark'
                        : 'text-subtext dark:text-subtext-dark'
                    }`}>
                    {chip.label}
                  </Text>
                  <Text
                    className={`font-mono text-[11px] ${
                      active
                        ? 'text-primary-text opacity-80 dark:text-primary-text-dark'
                        : 'text-muted-text dark:text-muted-text-dark'
                    }`}>
                    {filterCounts[chip.key]}
                  </Text>
                </ScalePressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Línea de tiempo vertical con un único eje a la izquierda */}
        {isLoading && allEvents.length === 0 ? (
          <ListSkeleton count={4} />
        ) : (
          <FadeSlideView triggerKey={activeFilter}>
          {dayGroups.length === 0 ? (
          <View className="items-center gap-2 rounded-lg border border-dashed border-hairline-strong px-6 py-10 dark:border-hairline-strong-dark">
            <Ionicons name="time-outline" size={26} color={palette.mutedText} />
            <Text className="text-center font-mono text-xs text-subtext dark:text-subtext-dark">
              No hay actividad que coincida con los filtros seleccionados.
            </Text>
          </View>
        ) : (
          <View className="gap-3">
            {dayGroups.length > 1 ? (
              <View className="flex-row items-center justify-end">
                {(() => {
                  const allCollapsed = dayGroups.every((g) => Boolean(collapsedDays[g.dayKey]));
                  return (
                    <ScalePressable
                      pressedScale={0.95}
                      onPress={() => {
                        if (allCollapsed) {
                          setCollapsedDays({});
                        } else {
                          const next: Record<string, boolean> = {};
                          for (const g of dayGroups) next[g.dayKey] = true;
                          setCollapsedDays(next);
                        }
                      }}
                      className="flex-row items-center gap-1 rounded-md border border-hairline bg-surface px-2.5 py-1.5 dark:border-hairline-dark dark:bg-surface-dark">
                      <Ionicons
                        name={allCollapsed ? 'chevron-down-outline' : 'chevron-up-outline'}
                        size={13}
                        color={palette.subtext}
                      />
                      <Text className="font-mono text-[11px] font-medium text-subtext dark:text-subtext-dark">
                        {allCollapsed ? 'Expandir fechas' : 'Contraer fechas'}
                      </Text>
                    </ScalePressable>
                  );
                })()}
              </View>
            ) : null}

            <View className="relative pl-6">
              {/* Eje continuo vertical izquierdo */}
              <View
                style={{
                  position: 'absolute',
                  left: 7,
                  top: 12,
                  bottom: 10,
                  width: 2,
                  backgroundColor: palette.hairlineStrong,
                }}
              />

              <View className="gap-5">
                {dayGroups.map((group) => (
                  <CollapsibleDayGroup
                    key={group.dayKey}
                    group={group}
                    isCollapsed={Boolean(collapsedDays[group.dayKey])}
                    onToggle={() =>
                      setCollapsedDays((prev) => ({
                        ...prev,
                        [group.dayKey]: !prev[group.dayKey],
                      }))
                    }
                    isDark={isDark}
                    palette={palette}
                    getEventTagPalette={getEventTagPalette}
                    onSelectEvent={(ev) => {
                      if (ev.task) {
                        setSelectedTask(ev.task);
                      } else if (ev.project) {
                        router.push(`/(drawer)/projects/${ev.project.id}` as never);
                      }
                    }}
                  />
                ))}
              </View>
            </View>
          </View>
        )}
          </FadeSlideView>
        )}
      </ScrollView>

      {/* Tocar cualquier evento de tarea abre su ficha de detalle */}
      <TaskDetailModal
        visible={selectedTask !== null}
        task={selectedTask}
        project={selectedTask?.idProject ? (projectsById[selectedTask.idProject] ?? null) : null}
        onClose={() => setSelectedTask(null)}
        onChanged={() => void loadHistoryData(true)}
      />
    </View>
  );
}
