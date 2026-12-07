import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { CreateProjectModal } from '@/components/CreateProjectModal';
import { CreateTaskModal } from '@/components/CreateTaskModal';
import { ProjectCard } from '@/components/ProjectCard';
import { TaskCard } from '@/components/TaskCard';
import { TaskDetailModal } from '@/components/TaskDetailModal';
import { useAuth } from '@/context/AuthContext';
import { useAppTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { getCurrentForegroundLocation } from '@/services/locationService';
import { projectsService } from '@/services/projectsService';
import { tasksService } from '@/services/tasksService';
import { getAccentPalette, tokens } from '@/theme/tokens';
import type {
  AccentColor,
  DashboardDto,
  ProjectReadDTO,
  SubtaskReadDto,
  TaskPriority,
  TaskReadDto,
} from '@/types/api';
import { ApiError } from '@/utils/errors';
import { formatTodayPill } from '@/utils/format';

type BucketKey = 'overdue' | 'today' | 'upcoming';
const ALLOWED_ACCENTS: AccentColor[] = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'];
const MAX_TASKS_VISIBLE = 3;

export default function DashboardScreen() {
  const router = useRouter();
  const { user, isAuthenticated, projectsVersion } = useAuth();
  const { isDark } = useAppTheme();
  const toast = useToast();

  const [dashboard, setDashboard] = useState<DashboardDto | null>(null);
  const [projects, setProjects] = useState<ProjectReadDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Modales
  const [isCreateTaskOpen, setIsCreateTaskOpen] = useState(false);
  const [isCreateProjectOpen, setIsCreateProjectOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<TaskReadDto | null>(null);

  // Filtros locales del tablero
  const [activeBucket, setActiveBucket] = useState<BucketKey>('today');
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | null>(null);
  const [accentFilter, setAccentFilter] = useState<AccentColor | null>(null);
  const [onlyLocation, setOnlyLocation] = useState(false);
  const [onlyAttachment, setOnlyAttachment] = useState(false);
  const [onlySubtasks, setOnlySubtasks] = useState(false);

  const [busyTaskIds, setBusyTaskIds] = useState<Record<number, boolean>>({});

  const palette = isDark ? tokens.themes.dark : tokens.themes.light;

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
        const [dashData, projData] = await Promise.all([
          tasksService.getDashboard(),
          projectsService.getAll({ isDeleted: false }),
        ]);
        setDashboard(dashData);
        setProjects(projData);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return;
        setErrorMessage(err instanceof ApiError ? err.message : 'No se pudo cargar el panel.');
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

  const getEffectiveColor = useCallback(
    (task: TaskReadDto): AccentColor | null => {
      if (task.idProject && projectsById[task.idProject]) {
        return projectsById[task.idProject].accentColor;
      }
      return task.accentColor;
    },
    [projectsById]
  );

  const matchesFilters = useCallback(
    (task: TaskReadDto) => {
      if (priorityFilter && task.priority !== priorityFilter) return false;
      if (accentFilter && getEffectiveColor(task) !== accentFilter) return false;
      if (onlyLocation && !(task.zoneLatitude !== null && task.zoneLongitude !== null))
        return false;
      if (onlyAttachment && !task.attachmentName) return false;
      if (onlySubtasks && task.subtasksCount === 0) return false;
      return true;
    },
    [priorityFilter, accentFilter, onlyLocation, onlyAttachment, onlySubtasks, getEffectiveColor]
  );

  const filteredProjects = useMemo(
    () => (accentFilter ? projects.filter((p) => p.accentColor === accentFilter) : projects),
    [projects, accentFilter]
  );

  const buckets = useMemo(
    () => ({
      overdue: (dashboard?.overdue ?? []).filter(matchesFilters),
      today: (dashboard?.today ?? []).filter(matchesFilters),
      upcoming: (dashboard?.upcoming ?? []).filter(matchesFilters),
    }),
    [dashboard, matchesFilters]
  );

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
    const patchList = (list: TaskReadDto[]) =>
      list.map((t) => {
        if (t.id !== taskId) return t;
        const subtasks = t.subtasks.map((st) =>
          st.id === subtaskId ? { ...st, isCompleted: !st.isCompleted } : st
        );
        const completedSubtasks = subtasks.filter((st) => st.isCompleted).length;
        const progressPercent =
          subtasks.length > 0 ? Math.round((completedSubtasks / subtasks.length) * 100) : 0;
        return { ...t, subtasks, completedSubtasks, progressPercent };
      });

    setDashboard((prev) =>
      prev
        ? {
            ...prev,
            overdue: patchList(prev.overdue),
            today: patchList(prev.today),
            upcoming: patchList(prev.upcoming),
          }
        : prev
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

  const activeList = buckets[activeBucket];
  const visibleTasks = activeList.slice(0, MAX_TASKS_VISIBLE);
  const hiddenCount = Math.max(0, activeList.length - visibleTasks.length);

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 96, gap: 16 }}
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
            <View className="flex-row items-center gap-2">
              <Text className="text-xl font-semibold tracking-tight text-ink dark:text-ink-dark">
                Panel
              </Text>
              <View className="rounded-full border border-hairline bg-surface px-2.5 py-0.5 dark:border-hairline-dark dark:bg-surface-dark">
                <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
                  {formatTodayPill()}
                </Text>
              </View>
            </View>
            <Text className="mt-1 text-xs text-subtext dark:text-subtext-dark">
              Vencidas, hoy y próximos 7 días.
            </Text>
          </View>

          <Pressable
            onPress={() => setIsCreateTaskOpen(true)}
            className="min-h-[44px] flex-row items-center justify-center rounded-md bg-primary-bg px-3.5 active:opacity-80 dark:bg-primary-bg-dark">
            <Text className="text-xs font-medium text-primary-text dark:text-primary-text-dark">
              + Nueva tarea
            </Text>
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

        {isLoading && !dashboard ? (
          <View className="items-center py-12">
            <ActivityIndicator size="small" color={palette.ink} />
          </View>
        ) : (
          <>
            {/* Franja de estadísticas (2x2) */}
            {dashboard?.stats ? (
              <View className="gap-3">
                <View className="flex-row gap-3">
                  <View className="flex-1 rounded-lg border border-hairline bg-surface p-3.5 dark:border-hairline-dark dark:bg-surface-dark">
                    <View className="flex-row items-center justify-between">
                      <Text className="text-[11px] font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                        Completadas
                      </Text>
                      <Text className="font-mono text-[10px] text-subtext dark:text-subtext-dark">
                        HECHAS
                      </Text>
                    </View>
                    <Text className="mt-2 font-mono text-2xl font-semibold text-ink dark:text-ink-dark">
                      {dashboard.stats.completed}
                    </Text>
                  </View>

                  <View className="flex-1 rounded-lg border border-hairline bg-surface p-3.5 dark:border-hairline-dark dark:bg-surface-dark">
                    <View className="flex-row items-center justify-between">
                      <Text className="text-[11px] font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                        Pendientes
                      </Text>
                      <Text className="font-mono text-[10px] text-subtext dark:text-subtext-dark">
                        ACTIVAS
                      </Text>
                    </View>
                    <Text className="mt-2 font-mono text-2xl font-semibold text-ink dark:text-ink-dark">
                      {dashboard.stats.pending}
                    </Text>
                  </View>
                </View>

                <View className="flex-row gap-3">
                  <View className="flex-1 rounded-lg border border-hairline bg-surface p-3.5 dark:border-hairline-dark dark:bg-surface-dark">
                    <View className="flex-row items-center justify-between gap-1">
                      <Text className="text-[11px] font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                        Vencidas
                      </Text>
                      {(() => {
                        const isAlert = dashboard.stats.overdue > 0;
                        const badgeAccent = isAlert ? tokens.accents.red : tokens.accents.green;
                        return (
                          <View
                            className="flex-row items-center gap-1 rounded px-1.5 py-0.5"
                            style={{
                              backgroundColor: badgeAccent.soft,
                              borderWidth: 1,
                              borderColor: badgeAccent.border,
                            }}>
                            <View
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: badgeAccent.solid }}
                            />
                            <Text
                              className="font-mono text-[9px]"
                              style={{
                                color: isDark ? badgeAccent.textDark : badgeAccent.textLight,
                              }}>
                              {isAlert ? 'ATENCIÓN' : 'AL DÍA'}
                            </Text>
                          </View>
                        );
                      })()}
                    </View>
                    <Text className="mt-2 font-mono text-2xl font-semibold text-ink dark:text-ink-dark">
                      {dashboard.stats.overdue}
                    </Text>
                  </View>

                  <View className="flex-1 rounded-lg border border-hairline bg-surface p-3.5 dark:border-hairline-dark dark:bg-surface-dark">
                    <View className="flex-row items-center justify-between">
                      <Text className="text-[11px] font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                        A tiempo
                      </Text>
                      <Text className="font-mono text-xs font-semibold text-ink dark:text-ink-dark">
                        {dashboard.stats.onTimePercent}%
                      </Text>
                    </View>
                    <View className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-elevated dark:bg-elevated-dark">
                      <View
                        className="h-full rounded-full bg-ink dark:bg-ink-dark"
                        style={{
                          width: `${Math.min(100, Math.max(0, dashboard.stats.onTimePercent))}%`,
                        }}
                      />
                    </View>
                  </View>
                </View>
              </View>
            ) : null}

            {/* Barra compacta de filtros */}
            <View className="gap-2.5 rounded-lg border border-hairline bg-surface p-3 dark:border-hairline-dark dark:bg-surface-dark">
              <View className="flex-row flex-wrap items-center gap-2">
                <View className="flex-row rounded-md border border-hairline bg-elevated p-0.5 dark:border-hairline-dark dark:bg-elevated-dark">
                  {(
                    [
                      { label: 'Todas', value: null },
                      { label: 'Alta', value: 'high' },
                      { label: 'Baja', value: 'low' },
                    ] as { label: string; value: TaskPriority | null }[]
                  ).map((item) => {
                    const active = priorityFilter === item.value;
                    return (
                      <Pressable
                        key={item.label}
                        onPress={() => setPriorityFilter(item.value)}
                        className={`min-h-[34px] items-center justify-center rounded border px-2.5 ${
                          active
                            ? 'border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark'
                            : 'border-transparent'
                        }`}>
                        <Text
                          className={`font-mono text-[11px] ${
                            active
                              ? 'font-medium text-ink dark:text-ink-dark'
                              : 'text-subtext dark:text-subtext-dark'
                          }`}>
                          {item.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {[
                  {
                    label: 'Ubicación',
                    active: onlyLocation,
                    toggle: () => setOnlyLocation((v) => !v),
                  },
                  {
                    label: 'Adjunto',
                    active: onlyAttachment,
                    toggle: () => setOnlyAttachment((v) => !v),
                  },
                  {
                    label: 'Subtareas',
                    active: onlySubtasks,
                    toggle: () => setOnlySubtasks((v) => !v),
                  },
                ].map((chip) => (
                  <Pressable
                    key={chip.label}
                    onPress={chip.toggle}
                    className={`min-h-[36px] items-center justify-center rounded-md border px-2.5 ${
                      chip.active
                        ? 'border-ink bg-primary-bg dark:border-ink-dark dark:bg-primary-bg-dark'
                        : 'border-hairline dark:border-hairline-dark'
                    }`}>
                    <Text
                      className={`text-xs font-medium ${
                        chip.active
                          ? 'text-primary-text dark:text-primary-text-dark'
                          : 'text-subtext dark:text-subtext-dark'
                      }`}>
                      {chip.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {/* 6 colores de acento + Todos */}
              <View
                className="flex-row items-center gap-2.5 pt-2.5"
                style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
                <Text className="text-[11px] text-subtext dark:text-subtext-dark">Color</Text>
                <Pressable
                  onPress={() => setAccentFilter(null)}
                  className={`rounded px-2 py-1 ${
                    accentFilter === null ? 'bg-primary-bg dark:bg-primary-bg-dark' : ''
                  }`}>
                  <Text
                    className={`font-mono text-[11px] ${
                      accentFilter === null
                        ? 'font-medium text-primary-text dark:text-primary-text-dark'
                        : 'text-subtext dark:text-subtext-dark'
                    }`}>
                    Todos
                  </Text>
                </Pressable>
                {ALLOWED_ACCENTS.map((color) => {
                  const accent = getAccentPalette(color);
                  const selected = accentFilter === color;
                  return (
                    <Pressable
                      key={color}
                      onPress={() => setAccentFilter(selected ? null : color)}
                      className="h-6 w-6 items-center justify-center">
                      <View
                        className="h-4 w-4 rounded-full"
                        style={{
                          backgroundColor: accent.solid,
                          borderWidth: selected ? 2 : 0,
                          borderColor: palette.ink,
                        }}
                      />
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Franja horizontal de proyectos */}
            <View className="gap-2.5">
              <View className="flex-row items-center justify-between px-0.5">
                <View className="flex-row items-center gap-2">
                  <Text className="text-xs font-semibold uppercase tracking-wider text-ink dark:text-ink-dark">
                    Proyectos
                  </Text>
                  <View className="rounded border border-hairline bg-elevated px-1.5 py-0.5 dark:border-hairline-dark dark:bg-elevated-dark">
                    <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
                      {filteredProjects.length}
                    </Text>
                  </View>
                </View>

                <View className="flex-row items-center gap-3">
                  <Pressable onPress={() => setIsCreateProjectOpen(true)}>
                    <Text className="text-xs font-medium text-ink dark:text-ink-dark">+ Nuevo</Text>
                  </Pressable>
                  <Pressable onPress={() => router.push('/(drawer)/projects' as never)}>
                    <Text className="text-xs font-medium text-subtext dark:text-subtext-dark">
                      Ver todos →
                    </Text>
                  </Pressable>
                </View>
              </View>

              {filteredProjects.length === 0 ? (
                <View className="rounded-lg border border-dashed border-hairline-strong p-5 dark:border-hairline-strong-dark">
                  <Text className="text-center font-mono text-xs text-subtext dark:text-subtext-dark">
                    Sin proyectos que coincidan
                  </Text>
                </View>
              ) : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 12 }}>
                  {filteredProjects.map((project) => (
                    <ProjectCard
                      key={project.id}
                      project={project}
                      compact
                      onPress={() => router.push(`/(drawer)/projects/${project.id}` as never)}
                    />
                  ))}
                </ScrollView>
              )}
            </View>

            {/* Pestañas segmentadas: Vencidas / Hoy / Próximas */}
            <View className="gap-3">
              <View className="flex-row rounded-lg border border-hairline bg-elevated p-1 dark:border-hairline-dark dark:bg-elevated-dark">
                {(
                  [
                    { key: 'overdue', label: 'Vencidas', count: buckets.overdue.length },
                    { key: 'today', label: 'Hoy', count: buckets.today.length },
                    { key: 'upcoming', label: 'Próximas', count: buckets.upcoming.length },
                  ] as { key: BucketKey; label: string; count: number }[]
                ).map((tab) => {
                  const active = activeBucket === tab.key;
                  return (
                    <Pressable
                      key={tab.key}
                      onPress={() => setActiveBucket(tab.key)}
                      className={`min-h-[40px] flex-1 flex-row items-center justify-center gap-1.5 rounded-md border ${
                        active
                          ? 'border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark'
                          : 'border-transparent'
                      }`}>
                      <Text
                        className={`text-xs font-medium ${
                          active
                            ? 'text-ink dark:text-ink-dark'
                            : 'text-subtext dark:text-subtext-dark'
                        }`}>
                        {tab.label}
                      </Text>
                      <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
                        {tab.count}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {visibleTasks.length === 0 ? (
                <View className="rounded-lg border border-dashed border-hairline-strong p-6 dark:border-hairline-strong-dark">
                  <Text className="text-center font-mono text-xs text-subtext dark:text-subtext-dark">
                    Sin tareas que coincidan
                  </Text>
                </View>
              ) : (
                <View className="gap-2.5">
                  {visibleTasks.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      project={task.idProject ? (projectsById[task.idProject] ?? null) : null}
                      isOverdue={activeBucket === 'overdue' && !task.completedAt}
                      isBusy={Boolean(busyTaskIds[task.id])}
                      onPress={() => setSelectedTask(task)}
                      onComplete={(t) => void handleCompleteTask(t)}
                      onToggleSubtask={(t, st) => void handleToggleSubtask(t, st)}
                    />
                  ))}

                  {hiddenCount > 0 ? (
                    <Pressable
                      onPress={() => router.push('/(drawer)/tasks' as never)}
                      className="items-center py-2">
                      <Text className="text-xs font-medium text-subtext dark:text-subtext-dark">
                        +{hiddenCount} más — Ir a Tareas para ver todas →
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              )}
            </View>
          </>
        )}
      </ScrollView>

      {/* Botón flotante solo ícono para Admin en la esquina inferior derecha */}
      {user?.role === 'Admin' ? (
        <Pressable
          onPress={() => router.push('/(drawer)/admin' as never)}
          accessibilityLabel="Panel de administración"
          className="absolute bottom-6 right-5 h-12 w-12 items-center justify-center rounded-full border border-hairline-strong bg-surface active:opacity-80 dark:border-hairline-strong-dark dark:bg-surface-dark">
          <Ionicons name="shield-checkmark-outline" size={20} color={palette.ink} />
        </Pressable>
      ) : null}

      {/* Modal de creación de tarea */}
      <CreateTaskModal
        visible={isCreateTaskOpen}
        projects={projects}
        onClose={() => setIsCreateTaskOpen(false)}
        onCreated={() => void loadData(true)}
      />

      {/* Modal de creación de proyecto */}
      <CreateProjectModal
        visible={isCreateProjectOpen}
        onClose={() => setIsCreateProjectOpen(false)}
        onCreated={() => void loadData(true)}
      />

      {/* Modal de detalle de tarea */}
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
