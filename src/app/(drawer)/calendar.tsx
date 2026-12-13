import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { CreateTaskModal } from '@/components/CreateTaskModal';
import { FadeSlideView } from '@/components/MotionPrimitives';
import { ListSkeleton } from '@/components/SkeletonLoader';
import { TaskCard } from '@/components/TaskCard';
import { TaskDetailModal } from '@/components/TaskDetailModal';
import { useAuth } from '@/context/AuthContext';
import { useAppTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { getCurrentForegroundLocation } from '@/services/locationService';
import { projectsService } from '@/services/projectsService';
import { tasksService } from '@/services/tasksService';
import { getAccentPalette, tokens } from '@/theme/tokens';
import type { ProjectReadDTO, SubtaskReadDto, TaskReadDto } from '@/types/api';
import { ApiError } from '@/utils/errors';
import { formatDateOnly, toDateOnlyString } from '@/utils/format';

const MAX_PROJECT_LANES = 2;
const OPEN_ENDED_TAIL_DAYS = 3;

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return hex;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MONTHS_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

interface CalendarCell {
  date: Date;
  key: string;
  inCurrentMonth: boolean;
}

interface CalendarProjectSpan {
  project: ProjectReadDTO;
  startKey: string;
  endKey: string | null;
  visualEndKey: string;
  accentSolid: string;
}

interface WeekProjectSegment {
  span: CalendarProjectSpan;
  startCol: number;
  endCol: number;
  startsInWeek: boolean;
  endsInWeek: boolean;
  dayOffsets: number[];
}

function extractDateKey(raw?: string | null): string | null {
  if (!raw) return null;
  const match = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  return toDateOnlyString(parsed);
}

function addDaysToKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  return toDateOnlyString(new Date(y, m - 1, d + days));
}

function diffDaysBetweenKeys(fromKey: string, toKey: string): number {
  const [fy, fm, fd] = fromKey.split('-').map(Number);
  const [ty, tm, td] = toKey.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

function buildWeekProjectLanes(
  week: CalendarCell[],
  spans: CalendarProjectSpan[]
): { lanes: WeekProjectSegment[][]; overflowCount: number } {
  if (week.length === 0 || spans.length === 0) {
    return { lanes: [], overflowCount: 0 };
  }

  const weekStartKey = week[0].key;
  const weekEndKey = week[week.length - 1].key;

  const overlapping = spans.filter(
    (s) => s.startKey <= weekEndKey && s.visualEndKey >= weekStartKey
  );

  if (overlapping.length === 0) {
    return { lanes: [], overflowCount: 0 };
  }

  const createSegment = (
    span: CalendarProjectSpan,
    startCol: number,
    endCol: number,
    startsInWeek: boolean,
    endsInWeek: boolean
  ): WeekProjectSegment => {
    const dayOffsets: number[] = [];
    for (let col = startCol; col <= endCol; col++) {
      dayOffsets.push(diffDaysBetweenKeys(span.startKey, week[col].key));
    }
    return {
      span,
      startCol,
      endCol,
      startsInWeek,
      endsInWeek,
      dayOffsets,
    };
  };

  const visibleLanes: WeekProjectSegment[][] = [];
  let overflowCount = 0;

  for (const span of overlapping) {
    const startCol = Math.max(0, diffDaysBetweenKeys(weekStartKey, span.startKey));
    const endCol = Math.min(6, diffDaysBetweenKeys(weekStartKey, span.visualEndKey));
    const startsInWeek = span.startKey >= weekStartKey;
    const endsInWeek = span.endKey !== null && span.visualEndKey <= weekEndKey;

    // 1) Intenta ubicar el segmento completo en un carril visible libre
    let placed = false;
    for (const lane of visibleLanes) {
      const last = lane[lane.length - 1];
      if (!last || last.endCol < startCol) {
        lane.push(createSegment(span, startCol, endCol, startsInWeek, endsInWeek));
        placed = true;
        break;
      }
    }

    // 2) Si aún hay espacio para un nuevo carril visible, abre uno
    if (!placed && visibleLanes.length < MAX_PROJECT_LANES) {
      visibleLanes.push([createSegment(span, startCol, endCol, startsInWeek, endsInWeek)]);
      placed = true;
    }

    // 3) Si los carriles están llenos al inicio, busca el primer día libre en la misma semana y muestra continuación con guiones
    if (!placed) {
      let earliestLane: WeekProjectSegment[] | null = null;
      let earliestFreeCol = Number.POSITIVE_INFINITY;

      for (const lane of visibleLanes) {
        const last = lane[lane.length - 1];
        const freeCol = last ? last.endCol + 1 : 0;
        if (freeCol < earliestFreeCol) {
          earliestFreeCol = freeCol;
          earliestLane = lane;
        }
      }

      if (earliestLane && earliestFreeCol <= endCol) {
        earliestLane.push(
          createSegment(span, earliestFreeCol, endCol, false, endsInWeek)
        );
      } else {
        overflowCount++;
      }
    }
  }

  return { lanes: visibleLanes, overflowCount };
}

function buildMonthGrid(year: number, month: number): CalendarCell[] {
  const firstDay = new Date(year, month, 1);
  // Convierte domingo=0..sábado=6 a lunes=0..domingo=6
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

  const cells: CalendarCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const dayNum = i - startOffset + 1;
    const date = new Date(year, month, dayNum);
    cells.push({
      date,
      key: toDateOnlyString(date),
      inCurrentMonth: date.getMonth() === month,
    });
  }
  return cells;
}

function formatSelectedHeading(dateKey: string): string {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateKey;
  const local = new Date(parts[0], parts[1] - 1, parts[2]);
  const raw = local.toLocaleDateString('es-UY', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export default function CalendarScreen() {
  const router = useRouter();
  const { isAuthenticated, projectsVersion, notifyProjectsChanged } = useAuth();
  const { isDark } = useAppTheme();
  const toast = useToast();
  const palette = isDark ? tokens.themes.dark : tokens.themes.light;

  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => toDateOnlyString(today), [today]);

  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedKey, setSelectedKey] = useState(todayKey);

  // Deslizamiento horizontal sutil al cambiar de mes (100% GPU)
  const monthDirectionRef = useRef<-1 | 0 | 1>(0);
  const monthSlideX = useRef(new Animated.Value(0)).current;
  const monthOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const dir = monthDirectionRef.current;
    if (dir === 0) return;
    monthDirectionRef.current = 0;

    monthSlideX.stopAnimation();
    monthOpacity.stopAnimation();
    monthSlideX.setValue(dir * 22);
    monthOpacity.setValue(0.35);

    Animated.parallel([
      Animated.timing(monthSlideX, {
        toValue: 0,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(monthOpacity, {
        toValue: 1,
        duration: 160,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();
  }, [viewYear, viewMonth, monthSlideX, monthOpacity]);

  const [tasks, setTasks] = useState<TaskReadDto[]>([]);
  const [projects, setProjects] = useState<ProjectReadDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [busyTaskIds, setBusyTaskIds] = useState<Record<number, boolean>>({});
  const [isCreateTaskOpen, setIsCreateTaskOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<TaskReadDto | null>(null);

  const projectsById = useMemo(() => {
    const map: Record<number, ProjectReadDTO> = {};
    for (const p of projects) map[p.id] = p;
    return map;
  }, [projects]);

  const loadData = useCallback(
    async (refresh = false) => {
      if (!isAuthenticated) return;
      if (refresh) setIsRefreshing(true);
      else setIsLoading(true);
      setErrorMessage(null);

      try {
        const [firstPage, projData] = await Promise.all([
          tasksService.getAll({ isDeleted: false, page: 1, pageSize: 100 }),
          projectsService.getAll({ isDeleted: false }),
        ]);

        let allTasks = [...firstPage.items];
        if (firstPage.totalPagina > 1) {
          const extraRequests = [];
          for (let p = 2; p <= firstPage.totalPagina; p++) {
            extraRequests.push(tasksService.getAll({ isDeleted: false, page: p, pageSize: 100 }));
          }
          const extraPages = await Promise.all(extraRequests);
          for (const res of extraPages) {
            allTasks = allTasks.concat(res.items);
          }
        }

        setTasks(allTasks);
        setProjects(projData);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return;
        setErrorMessage(err instanceof ApiError ? err.message : 'No se pudo cargar el calendario.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [isAuthenticated]
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData, projectsVersion]);

  const tasksByDay = useMemo(() => {
    const map: Record<string, TaskReadDto[]> = {};
    for (const task of tasks) {
      if (!task.dueDate) continue;
      const date = new Date(task.dueDate);
      if (Number.isNaN(date.getTime())) continue;
      const key = toDateOnlyString(date);
      if (!map[key]) map[key] = [];
      map[key].push(task);
    }
    return map;
  }, [tasks]);

  const cells = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);
  // Divide las celdas en filas exactas de 7 columnas (Lun..Dom) para evitar desbordes por redondeo
  const weeks = useMemo(() => {
    const rows: CalendarCell[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      rows.push(cells.slice(i, i + 7));
    }
    return rows;
  }, [cells]);
  const selectedTasks = tasksByDay[selectedKey] ?? [];

  // Proyectos activos con fecha de inicio para dibujar barras continuas por semana
  const projectSpans = useMemo<CalendarProjectSpan[]>(() => {
    const spans: CalendarProjectSpan[] = [];
    for (const project of projects) {
      if (project.isDeleted || project.status === 'Archivado') continue;
      const startKey = extractDateKey(project.startDate);
      if (!startKey) continue;
      const rawEndKey = extractDateKey(project.endDate);
      const endKey = rawEndKey && rawEndKey >= startKey ? rawEndKey : null;
      const visualEndKey = endKey ?? addDaysToKey(startKey, OPEN_ENDED_TAIL_DAYS - 1);

      spans.push({
        project,
        startKey,
        endKey,
        visualEndKey,
        accentSolid: getAccentPalette(project.accentColor).solid,
      });
    }
    // Orden estable por fecha de inicio y luego ID para mantener consistencia entre semanas
    spans.sort((a, b) => a.startKey.localeCompare(b.startKey) || a.project.id - b.project.id);
    return spans;
  }, [projects]);

  const weekProjectLanes = useMemo(
    () => weeks.map((week) => buildWeekProjectLanes(week, projectSpans)),
    [weeks, projectSpans]
  );

  // Proyectos activos en el día seleccionado (los sin fecha fin figuran desde su inicio si no están completados)
  const activeProjectsForSelectedDay = useMemo(() => {
    return projectSpans.filter((span) => {
      if (selectedKey < span.startKey) return false;
      if (span.endKey !== null) return selectedKey <= span.endKey;
      if (span.project.status === 'Completado') return selectedKey <= span.visualEndKey;
      return true;
    });
  }, [projectSpans, selectedKey]);

  // Fecha preseleccionada (18:00 local, o 23:59 si es hoy y ya pasaron las 18:00) al crear tarea desde el calendario
  const selectedDefaultDueDate = useMemo(() => {
    const parts = selectedKey.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
    const candidate = new Date(parts[0], parts[1] - 1, parts[2], 18, 0, 0, 0);
    if (selectedKey === todayKey && candidate.getTime() < Date.now()) {
      return new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 0, 0);
    }
    return candidate;
  }, [selectedKey, todayKey]);

  const goToPrevMonth = () => {
    monthDirectionRef.current = -1;
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goToNextMonth = () => {
    monthDirectionRef.current = 1;
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToToday = () => {
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    setSelectedKey(todayKey);
  };

  async function handleCompleteTask(task: TaskReadDto) {
    if (busyTaskIds[task.id]) return;

    const wasDone = Boolean(task.completedAt);
    setBusyTaskIds((prev) => ({ ...prev, [task.id]: true }));
    try {
      const hasZone = task.zoneLatitude !== null && task.zoneLongitude !== null;
      if (!wasDone && hasZone) {
        toast.showInfo('Obteniendo ubicación GPS...');
        const coords = await getCurrentForegroundLocation();
        await tasksService.complete(task.id, {
          zoneLatitude: coords.latitude,
          zoneLongitude: coords.longitude,
        });
      } else {
        await tasksService.complete(task.id);
      }
      if (task.idProject) {
        await projectsService.reconcileById(task.idProject);
        notifyProjectsChanged();
      }
      toast.showSuccess(wasDone ? 'Tarea marcada como pendiente.' : 'Tarea completada.');
      await loadData(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      toast.showError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : wasDone
            ? 'No se pudo desmarcar la tarea.'
            : 'No se pudo completar la tarea.'
      );
    } finally {
      setBusyTaskIds((prev) => {
        const next = { ...prev };
        delete next[task.id];
        return next;
      });
    }
  }

  function updateTaskSubtaskLocally(taskId: number, subtaskId: number) {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        const subtasks = t.subtasks.map((st) =>
          st.id === subtaskId ? { ...st, isCompleted: !st.isCompleted } : st
        );
        const completedSubtasks = subtasks.filter((st) => st.isCompleted).length;
        const progressPercent =
          subtasks.length > 0 ? Math.round((completedSubtasks / subtasks.length) * 100) : 0;
        return { ...t, subtasks, completedSubtasks, progressPercent };
      })
    );
  }

  async function handleToggleSubtask(task: TaskReadDto, subtask: SubtaskReadDto) {
    updateTaskSubtaskLocally(task.id, subtask.id);
    try {
      await tasksService.toggleSubtask(task.id, subtask.id);
    } catch (err) {
      updateTaskSubtaskLocally(task.id, subtask.id);
      if (err instanceof ApiError && err.status === 401) return;
      toast.showError(err instanceof ApiError ? err.message : 'No se pudo actualizar la subtarea.');
    }
  }

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 16 }}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void loadData(true)}
            tintColor={palette.ink}
          />
        }>
        {/* Encabezado */}
        <View
          className="flex-row items-center justify-between gap-2 pb-4"
          style={{ borderBottomWidth: 1, borderBottomColor: palette.hairline }}>
          <View className="flex-1">
            <Text className="text-xl font-semibold tracking-tight text-ink dark:text-ink-dark">
              Calendario
            </Text>
            <Text className="mt-1 text-xs text-subtext dark:text-subtext-dark">
              Visualizá tus tareas y rangos de proyectos por fecha.
            </Text>
          </View>

          <Pressable
            onPress={goToToday}
            className="min-h-[40px] items-center justify-center rounded-md border border-hairline bg-surface px-3.5 dark:border-hairline-dark dark:bg-surface-dark">
            <Text className="font-mono text-xs font-medium text-ink dark:text-ink-dark">Hoy</Text>
          </Pressable>
        </View>

        {errorMessage ? (
          <View className="flex-row items-center justify-between gap-3 rounded-md border border-danger bg-danger-soft px-3 py-2.5 dark:border-danger-dark dark:bg-danger-soft-dark">
            <Text className="flex-1 text-xs text-danger dark:text-danger-dark">{errorMessage}</Text>
            <Pressable onPress={() => void loadData(false)}>
              <Text className="font-mono text-xs font-medium text-danger underline dark:text-danger-dark">
                Reintentar
              </Text>
            </Pressable>
          </View>
        ) : null}

        {/* Tarjeta del calendario mensual */}
        <View className="rounded-xl border border-hairline bg-surface p-3.5 dark:border-hairline-dark dark:bg-surface-dark">
          {/* Navegación de mes */}
          <View className="mb-3 flex-row items-center justify-between">
            <Pressable
              onPress={goToPrevMonth}
              accessibilityLabel="Mes anterior"
              className="h-10 w-10 items-center justify-center rounded-md border border-hairline bg-elevated dark:border-hairline-dark dark:bg-elevated-dark">
              <Ionicons name="chevron-back" size={18} color={palette.ink} />
            </Pressable>

            <Text className="text-base font-semibold text-ink dark:text-ink-dark">
              {MONTHS_ES[viewMonth]} {viewYear}
            </Text>

            <Pressable
              onPress={goToNextMonth}
              accessibilityLabel="Mes siguiente"
              className="h-10 w-10 items-center justify-center rounded-md border border-hairline bg-elevated dark:border-hairline-dark dark:bg-elevated-dark">
              <Ionicons name="chevron-forward" size={18} color={palette.ink} />
            </Pressable>
          </View>

          {/* Días de la semana (7 columnas iguales con flex-1) */}
          <View className="mb-1.5 flex-row">
            {WEEKDAYS.map((day) => (
              <View key={day} className="flex-1 items-center py-1">
                <Text className="font-mono text-[11px] font-medium uppercase text-subtext dark:text-subtext-dark">
                  {day}
                </Text>
              </View>
            ))}
          </View>

          {/* Grilla de días agrupada por semanas de 7 columnas exactas */}
          <Animated.View
            className="gap-1.5"
            style={{ opacity: monthOpacity, transform: [{ translateX: monthSlideX }] }}>
            {weeks.map((week, weekIdx) => {
              const { lanes, overflowCount } = weekProjectLanes[weekIdx] ?? {
                lanes: [],
                overflowCount: 0,
              };

              return (
                <View key={week[0]?.key ?? weekIdx} className="gap-1">
                  <View className="flex-row">
                    {week.map((cell) => {
                      const dayTasks = tasksByDay[cell.key] ?? [];
                      const isSelected = cell.key === selectedKey;
                      const isToday = cell.key === todayKey;

                      // Hasta 3 puntos de color por día
                      const dots = dayTasks.slice(0, 3).map((t) => {
                        const effColor =
                          t.idProject && projectsById[t.idProject]
                            ? projectsById[t.idProject].accentColor
                            : t.accentColor;
                        const isOverdue =
                          !t.completedAt && t.dueDate
                            ? new Date(t.dueDate).getTime() < Date.now()
                            : false;
                        if (isOverdue && !effColor) return palette.danger;
                        return getAccentPalette(effColor).solid;
                      });

                      return (
                        <Pressable
                          key={cell.key}
                          onPress={() => {
                            setSelectedKey(cell.key);
                            if (!cell.inCurrentMonth) {
                              setViewYear(cell.date.getFullYear());
                              setViewMonth(cell.date.getMonth());
                            }
                          }}
                          className="flex-1 items-center py-0.5">
                          <View
                            className="h-10 w-10 items-center justify-center"
                            style={{
                              borderRadius: 8,
                              backgroundColor: isSelected ? palette.primaryBg : 'transparent',
                              borderWidth: !isSelected && isToday ? 1.5 : 0,
                              borderColor: !isSelected && isToday ? palette.ink : 'transparent',
                            }}>
                            <Text
                              className={`font-mono text-xs font-medium ${
                                isSelected
                                  ? 'text-primary-text dark:text-primary-text-dark'
                                  : cell.inCurrentMonth
                                    ? 'text-ink dark:text-ink-dark'
                                    : 'text-muted-text opacity-45 dark:text-muted-text-dark'
                              }`}>
                              {cell.date.getDate()}
                            </Text>

                            {/* Puntos indicadores de tareas */}
                            <View className="mt-0.5 h-1.5 flex-row items-center gap-0.5">
                              {dots.map((dotColor, idx) => (
                                <View
                                  key={idx}
                                  className="h-1.5 w-1.5 rounded-full"
                                  style={{
                                    backgroundColor: isSelected ? palette.primaryText : dotColor,
                                  }}
                                />
                              ))}
                            </View>
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>

                  {/* Líneas continuas finas de duración de proyectos para esta semana */}
                  {lanes.length > 0 ? (
                    <View style={{ gap: 3, paddingBottom: 2 }}>
                      {lanes.map((lane, laneIdx) => (
                        <View key={laneIdx} className="relative w-full" style={{ height: 5 }}>
                          {lane.map((seg) => {
                            const leftPct = (seg.startCol / 7) * 100;
                            const widthPct = ((seg.endCol - seg.startCol + 1) / 7) * 100;
                            const isOpenEnded = seg.span.endKey === null;
                            const wrapsFromPrev = !seg.startsInWeek;
                            const wrapsToNext = !seg.endsInWeek && !isOpenEnded;

                            return (
                              <View
                                key={seg.span.project.id}
                                pointerEvents="none"
                                style={{
                                  position: 'absolute',
                                  top: 0,
                                  bottom: 0,
                                  left: `${leftPct}%`,
                                  width: `${widthPct}%`,
                                  paddingLeft: seg.startsInWeek ? 4 : 0,
                                  paddingRight: seg.endsInWeek ? 4 : 0,
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                }}>
                                {/* Tope vertical al inicio real del proyecto */}
                                {seg.startsInWeek ? (
                                  <View
                                    style={{
                                      width: 1.5,
                                      height: 5,
                                      borderRadius: 0.75,
                                      backgroundColor: seg.span.accentSolid,
                                    }}
                                  />
                                ) : null}

                                {/* Guiones de continuación si viene de la semana anterior */}
                                {wrapsFromPrev ? (
                                  <View
                                    style={{
                                      flexDirection: 'row',
                                      alignItems: 'center',
                                      gap: 2,
                                      marginRight: 2,
                                    }}>
                                    {[0.45, 0.7, 0.9].map((op, i) => (
                                      <View
                                        key={i}
                                        style={{
                                          width: 3,
                                          height: 1.5,
                                          borderRadius: 0.75,
                                          backgroundColor: seg.span.accentSolid,
                                          opacity: op,
                                        }}
                                      />
                                    ))}
                                  </View>
                                ) : null}

                                {/* Tramo principal (1.5px de grosor) o degradado nativo continuo sin fecha fin */}
                                {isOpenEnded ? (
                                  (() => {
                                    const firstOffset = seg.dayOffsets[0] ?? 0;
                                    const lastOffset =
                                      seg.dayOffsets[seg.dayOffsets.length - 1] ?? firstOffset;
                                    const startAlpha = 1 - firstOffset / OPEN_ENDED_TAIL_DAYS;
                                    const endAlpha = 1 - (lastOffset + 1) / OPEN_ENDED_TAIL_DAYS;
                                    const gradient = `linear-gradient(to right, ${hexToRgba(seg.span.accentSolid, startAlpha)} 0%, ${hexToRgba(seg.span.accentSolid, endAlpha)} 100%)`;
                                    return (
                                      <View
                                        className="flex-1"
                                        style={{
                                          height: 1.5,
                                          backgroundImage: gradient,
                                        }}
                                      />
                                    );
                                  })()
                                ) : (
                                  <View
                                    className="flex-1"
                                    style={{
                                      height: 1.5,
                                      backgroundColor: seg.span.accentSolid,
                                    }}
                                  />
                                )}

                                {/* Guiones de continuación si sigue en la semana siguiente */}
                                {wrapsToNext ? (
                                  <View
                                    style={{
                                      flexDirection: 'row',
                                      alignItems: 'center',
                                      gap: 2,
                                      marginLeft: 2,
                                    }}>
                                    {[0.9, 0.7, 0.45].map((op, i) => (
                                      <View
                                        key={i}
                                        style={{
                                          width: 3,
                                          height: 1.5,
                                          borderRadius: 0.75,
                                          backgroundColor: seg.span.accentSolid,
                                          opacity: op,
                                        }}
                                      />
                                    ))}
                                  </View>
                                ) : null}

                                {/* Tope vertical al fin real del proyecto */}
                                {seg.endsInWeek ? (
                                  <View
                                    style={{
                                      width: 1.5,
                                      height: 5,
                                      borderRadius: 0.75,
                                      backgroundColor: seg.span.accentSolid,
                                    }}
                                  />
                                ) : null}
                              </View>
                            );
                          })}
                        </View>
                      ))}

                      {overflowCount > 0 ? (
                        <Text className="text-right font-mono text-[9px] text-subtext dark:text-subtext-dark">
                          +{overflowCount} más
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </Animated.View>
        </View>

        {/* Tareas y proyectos del día seleccionado */}
        <FadeSlideView triggerKey={selectedKey} className="gap-3">
          <View className="flex-row items-center justify-between gap-2">
            <View className="flex-1 flex-row items-center gap-2">
              <Text className="text-sm font-semibold text-ink dark:text-ink-dark">
                {formatSelectedHeading(selectedKey)}
              </Text>
              <View className="rounded border border-hairline bg-surface px-1.5 py-0.5 dark:border-hairline-dark dark:bg-surface-dark">
                <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
                  {selectedTasks.length}
                </Text>
              </View>
            </View>

            <Pressable
              onPress={() => setIsCreateTaskOpen(true)}
              className="min-h-[38px] items-center justify-center rounded-md bg-primary-bg px-3 active:opacity-80 dark:bg-primary-bg-dark">
              <Text className="text-xs font-medium text-primary-text dark:text-primary-text-dark">
                + Nueva tarea
              </Text>
            </Pressable>
          </View>

          {/* Proyectos activos en el día seleccionado */}
          {activeProjectsForSelectedDay.length > 0 ? (
            <View className="gap-1.5">
              <Text className="text-[11px] font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                Proyectos activos ({activeProjectsForSelectedDay.length})
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8 }}>
                {activeProjectsForSelectedDay.map(({ project, startKey, endKey, accentSolid }) => {
                  const accent = getAccentPalette(project.accentColor);
                  return (
                    <Pressable
                      key={project.id}
                      onPress={() => router.push(`/(drawer)/projects/${project.id}`)}
                      className="flex-row items-center gap-2 rounded-lg border px-2.5 py-1.5 active:opacity-75"
                      style={{
                        backgroundColor: accent.soft,
                        borderColor: accent.border,
                      }}>
                      <View
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: accentSolid }}
                      />
                      <View>
                        <Text
                          numberOfLines={1}
                          className="max-w-[160px] text-xs font-semibold"
                          style={{ color: isDark ? accent.textDark : accent.textLight }}>
                          {project.name}
                        </Text>
                        <Text className="font-mono text-[10px] text-subtext dark:text-subtext-dark">
                          {formatDateOnly(startKey)} → {endKey ? formatDateOnly(endKey) : 'Sin fin'}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          {isLoading && tasks.length === 0 ? (
            <ListSkeleton count={3} />
          ) : selectedTasks.length === 0 ? (
            <View className="items-center gap-1.5 rounded-lg border border-dashed border-hairline-strong p-6 dark:border-hairline-strong-dark">
              <Ionicons name="calendar-clear-outline" size={22} color={palette.mutedText} />
              <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                Sin tareas para este día
              </Text>
            </View>
          ) : (
            <View className="gap-2.5">
              {selectedTasks.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  project={task.idProject ? (projectsById[task.idProject] ?? null) : null}
                  isBusy={Boolean(busyTaskIds[task.id])}
                  onPress={() => setSelectedTask(task)}
                  onComplete={(t) => void handleCompleteTask(t)}
                  onToggleSubtask={(t, st) => void handleToggleSubtask(t, st)}
                />
              ))}
            </View>
          )}
        </FadeSlideView>
      </ScrollView>

      <CreateTaskModal
        visible={isCreateTaskOpen}
        projects={projects}
        defaultDueDate={selectedDefaultDueDate}
        onClose={() => setIsCreateTaskOpen(false)}
        onCreated={() => void loadData(true)}
      />

      <TaskDetailModal
        visible={selectedTask !== null}
        task={selectedTask}
        project={selectedTask?.idProject ? (projectsById[selectedTask.idProject] ?? null) : null}
        onClose={() => setSelectedTask(null)}
        onChanged={() => void loadData(true)}
      />
    </View>
  );
}
