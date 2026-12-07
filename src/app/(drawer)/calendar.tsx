import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CreateTaskModal } from '@/components/CreateTaskModal';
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
import { toDateOnlyString } from '@/utils/format';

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
  const { isAuthenticated, projectsVersion } = useAuth();
  const { isDark } = useAppTheme();
  const toast = useToast();
  const palette = isDark ? tokens.themes.dark : tokens.themes.light;

  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => toDateOnlyString(today), [today]);

  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedKey, setSelectedKey] = useState(todayKey);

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
  const selectedTasks = tasksByDay[selectedKey] ?? [];

  const goToPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goToNextMonth = () => {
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
    if (task.completedAt || busyTaskIds[task.id]) return;

    setBusyTaskIds((prev) => ({ ...prev, [task.id]: true }));
    try {
      const hasZone = task.zoneLatitude !== null && task.zoneLongitude !== null;
      if (hasZone) {
        toast.showInfo('Obteniendo ubicación GPS...');
        const coords = await getCurrentForegroundLocation();
        await tasksService.complete(task.id, {
          zoneLatitude: coords.latitude,
          zoneLongitude: coords.longitude,
        });
      } else {
        await tasksService.complete(task.id);
      }
      toast.showSuccess('Tarea completada.');
      await loadData(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      toast.showError(
        err instanceof ApiError || err instanceof Error
          ? err.message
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
              Visualizá tus tareas por fecha límite.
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

          {/* Días de la semana */}
          <View className="mb-1.5 flex-row">
            {WEEKDAYS.map((day) => (
              <View key={day} className="w-[14.2857%] items-center py-1">
                <Text className="font-mono text-[11px] font-medium uppercase text-subtext dark:text-subtext-dark">
                  {day}
                </Text>
              </View>
            ))}
          </View>

          {/* Grilla de días */}
          <View className="flex-row flex-wrap">
            {cells.map((cell) => {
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
                  !t.completedAt && t.dueDate ? new Date(t.dueDate).getTime() < Date.now() : false;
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
                  className="w-[14.2857%] items-center py-1">
                  <View
                    className={`h-11 w-11 items-center justify-center rounded-lg ${
                      isSelected ? 'bg-primary-bg dark:bg-primary-bg-dark' : ''
                    }`}
                    style={
                      !isSelected && isToday
                        ? { borderWidth: 1.5, borderColor: palette.ink }
                        : undefined
                    }>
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
                    <View className="mt-1 h-1.5 flex-row items-center gap-0.5">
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
        </View>

        {/* Tareas del día seleccionado */}
        <View className="gap-3">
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

          {isLoading && tasks.length === 0 ? (
            <View className="items-center py-8">
              <ActivityIndicator size="small" color={palette.ink} />
            </View>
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
        </View>
      </ScrollView>

      <CreateTaskModal
        visible={isCreateTaskOpen}
        projects={projects}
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
