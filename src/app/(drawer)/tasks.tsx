import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { CreateTaskModal } from '@/components/CreateTaskModal';
import { triggerCollapsibleLayout } from '@/components/MotionPrimitives';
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
import type {
  AccentColor,
  PagedResult,
  ProjectReadDTO,
  SubtaskReadDto,
  TaskPriority,
  TaskReadDto,
  TaskSortBy,
} from '@/types/api';
import { ApiError } from '@/utils/errors';
import { formatDateOnly, toDateOnlyString } from '@/utils/format';

const ALLOWED_ACCENTS: AccentColor[] = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'];
const PAGE_SIZE_OPTIONS = [10, 20, 50] as const;
const SORT_OPTIONS: { key: TaskSortBy; label: string }[] = [
  { key: 'name', label: 'Título' },
  { key: 'priority', label: 'Prioridad' },
  { key: 'createdAt', label: 'Creación' },
  { key: 'dueDate', label: 'Vencimiento' },
  { key: 'completedAt', label: 'Completada' },
];

export default function TasksScreen() {
  const { q } = useLocalSearchParams<{ q?: string }>();
  const { isAuthenticated, projectsVersion, notifyProjectsChanged } = useAuth();
  const { isDark } = useAppTheme();
  const toast = useToast();
  const palette = isDark ? tokens.themes.dark : tokens.themes.light;

  const [projects, setProjects] = useState<ProjectReadDTO[]>([]);
  const [paged, setPaged] = useState<PagedResult<TaskReadDto> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Búsqueda en vivo (sincronizada con el buscador rápido del menú lateral)
  const [searchInput, setSearchInput] = useState(typeof q === 'string' ? q : '');
  const [debouncedSearch, setDebouncedSearch] = useState(typeof q === 'string' ? q : '');

  // Filtros colapsables
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [projectIdFilter, setProjectIdFilter] = useState<number | null>(null);
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | null>(null);
  const [accentFilter, setAccentFilter] = useState<AccentColor | null>(null);
  const [dueDateFilter, setDueDateFilter] = useState<Date | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [onlyLocation, setOnlyLocation] = useState(false);
  const [onlyAttachment, setOnlyAttachment] = useState(false);
  const [onlySubtasks, setOnlySubtasks] = useState(false);

  // Ordenamiento
  const [sortBy, setSortBy] = useState<TaskSortBy>('createdAt');
  const [sortDesc, setSortDesc] = useState(true);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [busyTaskIds, setBusyTaskIds] = useState<Record<number, boolean>>({});

  // Modales
  const [isCreateTaskOpen, setIsCreateTaskOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<TaskReadDto | null>(null);

  const projectsById = useMemo(() => {
    const map: Record<number, ProjectReadDTO> = {};
    for (const p of projects) map[p.id] = p;
    return map;
  }, [projects]);

  // Si llega un término nuevo desde el buscador del Drawer, lo aplica de inmediato
  useEffect(() => {
    if (typeof q === 'string') {
      setSearchInput(q);
      setDebouncedSearch(q.trim());
      setPage(1);
    }
  }, [q]);

  // Debounce de 300ms para buscar mientras el usuario escribe
  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = searchInput.trim();
      setDebouncedSearch((prev) => {
        if (prev !== trimmed) {
          setPage(1);
        }
        return trimmed;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Carga proyectos activos para los filtros y etiquetas de color
  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    projectsService
      .getAll({ isDeleted: false })
      .then((list) => {
        if (active) setProjects(list);
      })
      .catch(() => {
        // Silencioso; la lista de tareas sigue funcionando
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated, projectsVersion]);

  const loadTasks = useCallback(
    async (refresh = false) => {
      if (!isAuthenticated) return;
      if (refresh) setIsRefreshing(true);
      else setIsLoading(true);
      setErrorMessage(null);

      try {
        const result = await tasksService.getAll({
          search: debouncedSearch || undefined,
          projectId: projectIdFilter ?? undefined,
          priority: priorityFilter ?? undefined,
          accentColor: accentFilter ?? undefined,
          dueDate: dueDateFilter ? toDateOnlyString(dueDateFilter) : undefined,
          hasLocation: onlyLocation || undefined,
          hasAttachment: onlyAttachment || undefined,
          hasSubtasks: onlySubtasks || undefined,
          sortBy,
          sortDesc,
          isDeleted: false,
          page,
          pageSize,
        });
        setPaged(result);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return;
        setErrorMessage(
          err instanceof ApiError ? err.message : 'No se pudieron cargar las tareas.'
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [
      isAuthenticated,
      debouncedSearch,
      projectIdFilter,
      priorityFilter,
      accentFilter,
      dueDateFilter,
      onlyLocation,
      onlyAttachment,
      onlySubtasks,
      sortBy,
      sortDesc,
      page,
      pageSize,
    ]
  );

  useEffect(() => {
    void loadTasks(false);
  }, [loadTasks]);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (projectIdFilter !== null) count++;
    if (priorityFilter !== null) count++;
    if (accentFilter !== null) count++;
    if (dueDateFilter !== null) count++;
    if (onlyLocation) count++;
    if (onlyAttachment) count++;
    if (onlySubtasks) count++;
    return count;
  }, [
    projectIdFilter,
    priorityFilter,
    accentFilter,
    dueDateFilter,
    onlyLocation,
    onlyAttachment,
    onlySubtasks,
  ]);

  const clearAllFilters = () => {
    setProjectIdFilter(null);
    setPriorityFilter(null);
    setAccentFilter(null);
    setDueDateFilter(null);
    setOnlyLocation(false);
    setOnlyAttachment(false);
    setOnlySubtasks(false);
    setPage(1);
  };

  const handleDateChange = (event: DateTimePickerEvent, selected?: Date) => {
    if (Platform.OS === 'android') {
      setShowDatePicker(false);
    }
    if (event.type === 'dismissed' || !selected) return;
    setDueDateFilter(selected);
    setPage(1);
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
      await loadTasks(true);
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
    setPaged((prev) => {
      if (!prev) return prev;
      const items = prev.items.map((t) => {
        if (t.id !== taskId) return t;
        const subtasks = t.subtasks.map((st) =>
          st.id === subtaskId ? { ...st, isCompleted: !st.isCompleted } : st
        );
        const completedSubtasks = subtasks.filter((st) => st.isCompleted).length;
        const progressPercent =
          subtasks.length > 0 ? Math.round((completedSubtasks / subtasks.length) * 100) : 0;
        return { ...t, subtasks, completedSubtasks, progressPercent };
      });
      return { ...prev, items };
    });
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

  const items = paged?.items ?? [];
  const totalPages = Math.max(1, paged?.totalPagina ?? 1);
  const totalCount = paged?.total ?? 0;
  const currentPageNum = paged?.page ?? page;
  const currentPageSize = paged?.pageSize ?? pageSize;
  const startItem = totalCount === 0 ? 0 : (currentPageNum - 1) * currentPageSize + 1;
  const endItem = Math.min(currentPageNum * currentPageSize, totalCount);

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 14 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void loadTasks(true)}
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
                Tareas
              </Text>
              <View className="rounded border border-hairline bg-surface px-2 py-0.5 dark:border-hairline-dark dark:bg-surface-dark">
                <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                  {totalCount}
                </Text>
              </View>
            </View>
            <Text className="mt-1 text-xs text-subtext dark:text-subtext-dark">
              Buscá, filtrá y gestioná todas tus tareas activas.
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

        {/* Barra de búsqueda en vivo + botón de filtros */}
        <View className="flex-row items-center gap-2">
          <View className="min-h-[46px] flex-1 flex-row items-center rounded-lg border border-hairline bg-surface px-3 dark:border-hairline-dark dark:bg-surface-dark">
            <Ionicons name="search-outline" size={18} color={palette.mutedText} />
            <TextInput
              value={searchInput}
              onChangeText={setSearchInput}
              placeholder="Buscar por título o descripción..."
              placeholderTextColor={palette.mutedText}
              returnKeyType="search"
              className="flex-1 px-2.5 text-sm text-ink dark:text-ink-dark"
            />
            {searchInput.length > 0 ? (
              <Pressable
                hitSlop={8}
                onPress={() => {
                  setSearchInput('');
                  setDebouncedSearch('');
                  setPage(1);
                }}>
                <Ionicons name="close-circle" size={18} color={palette.mutedText} />
              </Pressable>
            ) : null}
          </View>

          <Pressable
            onPress={() => {
              triggerCollapsibleLayout();
              setFiltersOpen((v) => !v);
            }}
            className={`min-h-[46px] flex-row items-center justify-center gap-1.5 rounded-lg border px-3.5 ${
              filtersOpen || activeFiltersCount > 0
                ? 'border-ink bg-primary-bg dark:border-ink-dark dark:bg-primary-bg-dark'
                : 'border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark'
            }`}>
            <Ionicons
              name="options-outline"
              size={18}
              color={filtersOpen || activeFiltersCount > 0 ? palette.primaryText : palette.ink}
            />
            {activeFiltersCount > 0 ? (
              <Text className="font-mono text-xs font-semibold text-primary-text dark:text-primary-text-dark">
                {activeFiltersCount}
              </Text>
            ) : null}
          </Pressable>
        </View>

        {/* Barra de ordenamiento (campo + dirección Asc/Desc) */}
        <View className="flex-row items-center gap-2">
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            className="flex-1"
            contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
            {SORT_OPTIONS.map((opt) => {
              const active = sortBy === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => {
                    if (active) {
                      setSortDesc((prev) => !prev);
                    } else {
                      setSortBy(opt.key);
                      setSortDesc(opt.key === 'createdAt' || opt.key === 'priority');
                    }
                    setPage(1);
                  }}
                  className={`min-h-[36px] flex-row items-center justify-center gap-1 rounded-md border px-2.5 active:opacity-80 ${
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
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Pressable
            onPress={() => {
              setSortDesc((prev) => !prev);
              setPage(1);
            }}
            accessibilityLabel={sortDesc ? 'Orden descendente' : 'Orden ascendente'}
            className="min-h-[36px] flex-row items-center gap-1 rounded-md border border-hairline bg-surface px-2.5 dark:border-hairline-dark dark:bg-surface-dark">
            <Ionicons
              name={sortDesc ? 'arrow-down-outline' : 'arrow-up-outline'}
              size={14}
              color={palette.ink}
            />
            <Text className="font-mono text-[11px] font-medium text-ink dark:text-ink-dark">
              {sortDesc ? 'Desc' : 'Asc'}
            </Text>
          </Pressable>
        </View>

        {/* Panel colapsable de filtros */}
        {filtersOpen ? (
          <View className="gap-3.5 rounded-lg border border-hairline bg-surface p-3.5 dark:border-hairline-dark dark:bg-surface-dark">
            {/* Prioridad + Fecha límite */}
            <View className="flex-row flex-wrap items-center justify-between gap-2">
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
                      onPress={() => {
                        setPriorityFilter(item.value);
                        setPage(1);
                      }}
                      className={`min-h-[34px] items-center justify-center rounded border px-2.5 active:opacity-80 ${
                        active
                          ? 'border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark'
                          : 'border-transparent'
                      }`}>
                      <Text
                        className={`font-mono text-xs ${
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

              <Pressable
                onPress={() => setShowDatePicker(true)}
                className="min-h-[38px] flex-row items-center gap-1.5 rounded-md border border-hairline bg-elevated px-3 dark:border-hairline-dark dark:bg-elevated-dark">
                <Ionicons name="calendar-outline" size={14} color={palette.subtext} />
                <Text className="font-mono text-xs text-ink dark:text-ink-dark">
                  {dueDateFilter ? formatDateOnly(toDateOnlyString(dueDateFilter)) : 'Fecha'}
                </Text>
                {dueDateFilter ? (
                  <Pressable
                    hitSlop={8}
                    onPress={() => {
                      setDueDateFilter(null);
                      setPage(1);
                    }}>
                    <Ionicons name="close-circle" size={15} color={palette.mutedText} />
                  </Pressable>
                ) : null}
              </Pressable>
            </View>

            {showDatePicker ? (
              <View>
                <DateTimePicker
                  value={dueDateFilter ?? new Date()}
                  mode="date"
                  display={Platform.OS === 'ios' ? 'inline' : 'default'}
                  onChange={handleDateChange}
                />
                {Platform.OS === 'ios' ? (
                  <Pressable
                    onPress={() => setShowDatePicker(false)}
                    className="mt-1 self-end rounded-md border border-hairline bg-elevated px-3 py-1.5 dark:border-hairline-dark dark:bg-elevated-dark">
                    <Text className="text-xs font-medium text-ink dark:text-ink-dark">Listo</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {/* Proyecto */}
            {projects.length > 0 ? (
              <View className="gap-1.5">
                <Text className="text-[11px] font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                  Proyecto
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8 }}>
                  <Pressable
                    onPress={() => {
                      setProjectIdFilter(null);
                      setPage(1);
                    }}
                    className={`min-h-[34px] items-center justify-center rounded-md border px-3 ${
                      projectIdFilter === null
                        ? 'border-ink bg-primary-bg dark:border-ink-dark dark:bg-primary-bg-dark'
                        : 'border-hairline bg-elevated dark:border-hairline-dark dark:bg-elevated-dark'
                    }`}>
                    <Text
                      className={`text-xs font-medium ${
                        projectIdFilter === null
                          ? 'text-primary-text dark:text-primary-text-dark'
                          : 'text-subtext dark:text-subtext-dark'
                      }`}>
                      Todos
                    </Text>
                  </Pressable>

                  {projects.map((proj) => {
                    const active = projectIdFilter === proj.id;
                    const accent = getAccentPalette(proj.accentColor);
                    return (
                      <Pressable
                        key={proj.id}
                        onPress={() => {
                          setProjectIdFilter(active ? null : proj.id);
                          setPage(1);
                        }}
                        className={`min-h-[34px] flex-row items-center gap-1.5 rounded-md border px-3 ${
                          active
                            ? 'border-ink bg-primary-bg dark:border-ink-dark dark:bg-primary-bg-dark'
                            : 'border-hairline bg-elevated dark:border-hairline-dark dark:bg-elevated-dark'
                        }`}>
                        <View
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: accent.solid }}
                        />
                        <Text
                          className={`text-xs font-medium ${
                            active
                              ? 'text-primary-text dark:text-primary-text-dark'
                              : 'text-ink dark:text-ink-dark'
                          }`}>
                          {proj.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}

            {/* Flags */}
            <View className="flex-row flex-wrap items-center gap-2">
              {[
                {
                  label: 'Ubicación',
                  active: onlyLocation,
                  toggle: () => {
                    setOnlyLocation((v) => !v);
                    setPage(1);
                  },
                },
                {
                  label: 'Adjunto',
                  active: onlyAttachment,
                  toggle: () => {
                    setOnlyAttachment((v) => !v);
                    setPage(1);
                  },
                },
                {
                  label: 'Subtareas',
                  active: onlySubtasks,
                  toggle: () => {
                    setOnlySubtasks((v) => !v);
                    setPage(1);
                  },
                },
              ].map((chip) => (
                <Pressable
                  key={chip.label}
                  onPress={chip.toggle}
                  className={`min-h-[36px] items-center justify-center rounded-md border px-3 ${
                    chip.active
                      ? 'border-ink bg-primary-bg dark:border-ink-dark dark:bg-primary-bg-dark'
                      : 'border-hairline bg-elevated dark:border-hairline-dark dark:bg-elevated-dark'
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

            {/* Color de acento + Limpiar */}
            <View
              className="flex-row flex-wrap items-center justify-between gap-2 pt-2.5"
              style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
              <View className="flex-row items-center gap-2">
                <Pressable
                  onPress={() => {
                    setAccentFilter(null);
                    setPage(1);
                  }}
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
                      onPress={() => {
                        setAccentFilter(selected ? null : color);
                        setPage(1);
                      }}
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

              {activeFiltersCount > 0 ? (
                <Pressable onPress={clearAllFilters}>
                  <Text className="font-mono text-xs font-medium text-danger dark:text-danger-dark">
                    Limpiar
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}

        {errorMessage ? (
          <View className="flex-row items-center justify-between gap-3 rounded-md border border-danger bg-danger-soft px-3 py-2.5 dark:border-danger-dark dark:bg-danger-soft-dark">
            <Text className="flex-1 text-xs text-danger dark:text-danger-dark">{errorMessage}</Text>
            <Pressable onPress={() => void loadTasks(false)}>
              <Text className="font-mono text-xs font-medium text-danger underline dark:text-danger-dark">
                Reintentar
              </Text>
            </Pressable>
          </View>
        ) : null}

        {/* Listado de tareas */}
        {isLoading && !paged ? (
          <ListSkeleton count={4} />
        ) : items.length === 0 ? (
          <View className="items-center gap-2 rounded-lg border border-dashed border-hairline-strong px-6 py-10 dark:border-hairline-strong-dark">
            <Ionicons name="checkbox-outline" size={26} color={palette.mutedText} />
            <Text className="text-center font-mono text-xs text-subtext dark:text-subtext-dark">
              No se encontraron tareas con esos criterios.
            </Text>
            {activeFiltersCount > 0 || debouncedSearch ? (
              <Pressable
                onPress={() => {
                  setSearchInput('');
                  setDebouncedSearch('');
                  clearAllFilters();
                }}
                className="mt-1 rounded-md border border-hairline bg-surface px-3 py-1.5 dark:border-hairline-dark dark:bg-surface-dark">
                <Text className="text-xs font-medium text-ink dark:text-ink-dark">
                  Restablecer filtros
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <View className="gap-2.5">
            {items.map((task) => (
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

        {/* Resumen de rango, tamaño de página y paginación */}
        {totalCount > 0 ? (
          <View
            className="mt-2 gap-3 pt-3"
            style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
            <View className="flex-row flex-wrap items-center justify-between gap-2">
              <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                Mostrando {startItem}–{endItem} de {totalCount}
              </Text>

              <View className="flex-row items-center gap-1 rounded-md border border-hairline bg-surface p-0.5 dark:border-hairline-dark dark:bg-surface-dark">
                {PAGE_SIZE_OPTIONS.map((opt) => {
                  const active = pageSize === opt;
                  return (
                    <Pressable
                      key={opt}
                      onPress={() => {
                        if (pageSize !== opt) {
                          setPageSize(opt);
                          setPage(1);
                        }
                      }}
                      className={`min-h-[30px] items-center justify-center rounded px-2.5 ${
                        active ? 'bg-primary-bg dark:bg-primary-bg-dark' : ''
                      }`}>
                      <Text
                        className={`font-mono text-[11px] ${
                          active
                            ? 'font-semibold text-primary-text dark:text-primary-text-dark'
                            : 'text-subtext dark:text-subtext-dark'
                        }`}>
                        {opt}/pág
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {totalPages > 1 ? (
              <View className="flex-row items-center justify-between">
                <Pressable
                  disabled={page <= 1 || isLoading}
                  onPress={() => setPage((p) => Math.max(1, p - 1))}
                  className="min-h-[44px] flex-row items-center gap-1 rounded-md border border-hairline bg-surface px-3.5 dark:border-hairline-dark dark:bg-surface-dark"
                  style={{ opacity: page <= 1 ? 0.45 : 1 }}>
                  <Ionicons name="chevron-back" size={16} color={palette.ink} />
                  <Text className="text-xs font-medium text-ink dark:text-ink-dark">Anterior</Text>
                </Pressable>

                <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                  Página {page} de {totalPages}
                </Text>

                <Pressable
                  disabled={page >= totalPages || isLoading}
                  onPress={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="min-h-[44px] flex-row items-center gap-1 rounded-md border border-hairline bg-surface px-3.5 dark:border-hairline-dark dark:bg-surface-dark"
                  style={{ opacity: page >= totalPages ? 0.45 : 1 }}>
                  <Text className="text-xs font-medium text-ink dark:text-ink-dark">
                    Siguiente
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color={palette.ink} />
                </Pressable>
              </View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      {/* Modal de creación */}
      <CreateTaskModal
        visible={isCreateTaskOpen}
        projects={projects}
        defaultProjectId={projectIdFilter}
        onClose={() => setIsCreateTaskOpen(false)}
        onCreated={() => void loadTasks(true)}
      />

      {/* Modal de detalle */}
      <TaskDetailModal
        visible={selectedTask !== null}
        task={selectedTask}
        project={selectedTask?.idProject ? (projectsById[selectedTask.idProject] ?? null) : null}
        onClose={() => setSelectedTask(null)}
        onChanged={() => void loadTasks(true)}
      />
    </View>
  );
}
