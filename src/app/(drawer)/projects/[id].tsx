import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AccentColorPicker } from '@/components/AccentColorPicker';
import { ConfirmModal } from '@/components/ConfirmModal';
import { CreateTaskModal } from '@/components/CreateTaskModal';
import {
  AnimatedProgressBar,
  FadeSlideView,
  ScalePressable,
} from '@/components/MotionPrimitives';
import { ListSkeleton } from '@/components/SkeletonLoader';
import { TaskCard } from '@/components/TaskCard';
import { TaskDetailModal } from '@/components/TaskDetailModal';
import { useAuth } from '@/context/AuthContext';
import { useAppTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { getCurrentForegroundLocation } from '@/services/locationService';
import {
  cancelProjectNotifications,
  scheduleProjectReminder,
} from '@/services/notificationsService';
import { isProjectOverdue, projectsService } from '@/services/projectsService';
import { tasksService } from '@/services/tasksService';
import { getAccentPalette, tokens } from '@/theme/tokens';
import type {
  AccentColor,
  ProjectReadDTO,
  ProjectStatus,
  SubtaskReadDto,
  TaskReadDto,
} from '@/types/api';
import { ApiError } from '@/utils/errors';
import { formatDateRange } from '@/utils/format';

function getStatusAccent(status: ProjectStatus) {
  switch (status) {
    case 'En progreso':
      return tokens.accents.blue;
    case 'Completado':
      return tokens.accents.green;
    case 'Archivado':
    case 'Pendiente':
    default:
      return tokens.accents.neutral;
  }
}

export default function ProjectDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const projectId = Number(id);

  const { isAuthenticated, notifyProjectsChanged } = useAuth();
  const { isDark } = useAppTheme();
  const toast = useToast();
  const palette = isDark ? tokens.themes.dark : tokens.themes.light;

  const [project, setProject] = useState<ProjectReadDTO | null>(null);
  const [allProjects, setAllProjects] = useState<ProjectReadDTO[]>([]);
  const [tasks, setTasks] = useState<TaskReadDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [isUpdatingMeta, setIsUpdatingMeta] = useState(false);
  const [busyTaskIds, setBusyTaskIds] = useState<Record<number, boolean>>({});
  const [isCreateTaskOpen, setIsCreateTaskOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<TaskReadDto | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadData = useCallback(
    async (refresh = false) => {
      if (!isAuthenticated || !Number.isFinite(projectId) || projectId <= 0) return;
      if (refresh) setIsRefreshing(true);
      else setIsLoading(true);
      setErrorMessage(null);

      try {
        const [proj, tasksRes, projList] = await Promise.all([
          projectsService.getById(projectId),
          tasksService.getAll({
            projectId,
            search: debouncedSearch || undefined,
            isDeleted: false,
            page: 1,
            pageSize: 100,
          }),
          projectsService.getAll({ isDeleted: false }),
        ]);
        setProject(proj);
        setTasks(tasksRes.items);
        setAllProjects(projList);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return;
        setErrorMessage(err instanceof ApiError ? err.message : 'No se pudo cargar el proyecto.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [isAuthenticated, projectId, debouncedSearch]
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const handleToggleArchive = async () => {
    if (!project || isUpdatingMeta) return;
    setIsUpdatingMeta(true);
    try {
      if (project.status === 'Archivado') {
        const restored = await projectsService.unarchive(project);
        setProject((prev) => (prev ? { ...prev, status: restored } : prev));
        void scheduleProjectReminder({ ...project, status: restored });
        toast.showSuccess(`Proyecto desarchivado (${restored}).`);
      } else {
        await projectsService.updateStatus(project.id, 'Archivado');
        setProject((prev) => (prev ? { ...prev, status: 'Archivado' } : prev));
        void cancelProjectNotifications(project.id);
        toast.showSuccess('Proyecto archivado.');
      }
      notifyProjectsChanged();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      toast.showError(err instanceof ApiError ? err.message : 'No se pudo actualizar el estado.');
    } finally {
      setIsUpdatingMeta(false);
    }
  };

  const handleColorChange = async (nextColor: AccentColor | null) => {
    if (!project || project.accentColor === nextColor || isUpdatingMeta) return;
    setIsUpdatingMeta(true);
    try {
      await projectsService.updateColor(project.id, nextColor);
      setProject((prev) => (prev ? { ...prev, accentColor: nextColor } : prev));
      notifyProjectsChanged();
      toast.showSuccess('Color del proyecto actualizado.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      toast.showError(err instanceof ApiError ? err.message : 'No se pudo actualizar el color.');
    } finally {
      setIsUpdatingMeta(false);
    }
  };

  const handleDeleteProject = async () => {
    if (!project || isDeleting) return;
    setIsDeleting(true);
    try {
      await projectsService.softDelete(project.id);
      void cancelProjectNotifications(project.id);
      setConfirmDeleteOpen(false);
      notifyProjectsChanged();
      toast.showSuccess('Proyecto movido a la papelera.');
      router.replace('/(drawer)/projects' as never);
    } catch (err) {
      setConfirmDeleteOpen(false);
      if (err instanceof ApiError && err.status === 401) return;
      toast.showError(
        err instanceof ApiError ? err.message : 'No se pudo mover el proyecto a la papelera.'
      );
    } finally {
      setIsDeleting(false);
    }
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
      toast.showSuccess(wasDone ? 'Tarea marcada como pendiente.' : 'Tarea completada.');
      notifyProjectsChanged();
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

  const accent = getAccentPalette(project?.accentColor);
  const statusAccent = getStatusAccent(project?.status ?? 'Pendiente');
  const isArchived = project?.status === 'Archivado';
  const projectOverdue = project ? isProjectOverdue(project) : false;
  const clampedProgress = Math.min(100, Math.max(0, project?.progressPercent || 0));

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 16 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void loadData(true)}
            tintColor={palette.ink}
          />
        }>
        {/* Barra superior: volver + archivar + papelera */}
        <View className="flex-row items-center justify-between gap-2">
          <ScalePressable
            pressedScale={0.95}
            onPress={() => router.back()}
            className="min-h-[40px] flex-row items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 dark:border-hairline-dark dark:bg-surface-dark">
            <Ionicons name="arrow-back" size={16} color={palette.ink} />
            <Text className="text-xs font-medium text-ink dark:text-ink-dark">Volver</Text>
          </ScalePressable>

          {project ? (
            <View className="flex-row items-center gap-2">
              <ScalePressable
                pressedScale={0.95}
                disabled={isUpdatingMeta}
                onPress={() => void handleToggleArchive()}
                className="min-h-[40px] flex-row items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 dark:border-hairline-dark dark:bg-surface-dark">
                <Ionicons
                  name={isArchived ? 'refresh-outline' : 'archive-outline'}
                  size={15}
                  color={palette.ink}
                />
                <Text className="text-xs font-medium text-ink dark:text-ink-dark">
                  {isArchived ? 'Desarchivar' : 'Archivar'}
                </Text>
              </ScalePressable>

              <ScalePressable
                pressedScale={0.95}
                onPress={() => setConfirmDeleteOpen(true)}
                className="min-h-[40px] flex-row items-center gap-1.5 rounded-md px-3"
                style={{
                  backgroundColor: palette.dangerSoft,
                  borderWidth: 1,
                  borderColor: palette.dangerBorder,
                }}>
                <Ionicons name="trash-outline" size={15} color={palette.danger} />
                <Text className="text-xs font-medium text-danger dark:text-danger-dark">
                  Papelera
                </Text>
              </ScalePressable>
            </View>
          ) : null}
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

        {isLoading && !project ? (
          <ListSkeleton count={3} />
        ) : project ? (
          <FadeSlideView triggerKey={project.id} className="gap-4">
            {/* Ficha del proyecto */}
            <View className="overflow-hidden rounded-xl border border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark">
              <View className="h-1.5 w-full" style={{ backgroundColor: accent.solid }} />

              <View className="gap-4 p-4">
                <View className="gap-1.5">
                  <Text className="text-xl font-semibold tracking-tight text-ink dark:text-ink-dark">
                    {project.name}
                  </Text>
                  {project.description ? (
                    <Text className="text-sm leading-5 text-subtext dark:text-subtext-dark">
                      {project.description}
                    </Text>
                  ) : null}
                  <Text
                    className={`mt-1 font-mono text-xs ${
                      projectOverdue
                        ? 'font-medium text-danger dark:text-danger-dark'
                        : 'text-subtext dark:text-subtext-dark'
                    }`}>
                    {formatDateRange(project.startDate, project.endDate)}
                  </Text>
                </View>

                {/* Progreso */}
                <View className="gap-1.5">
                  <View className="flex-row items-center justify-between">
                    <Text className="text-xs font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                      Progreso
                    </Text>
                    <Text className="font-mono text-xs font-semibold text-ink dark:text-ink-dark">
                      {project.completeTasks}/{project.tasksCount} tareas · {clampedProgress}%
                    </Text>
                  </View>
                  <AnimatedProgressBar
                    progress={clampedProgress}
                    color={accent.solid}
                    trackColor={palette.elevated}
                    height={8}
                  />
                </View>

                {/* Estado actual (automático) + aviso de plazo vencido */}
                <View
                  className="gap-2 pt-3"
                  style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
                  <View className="flex-row flex-wrap items-center justify-between gap-2">
                    <Text className="text-xs font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                      Estado actual
                    </Text>

                    <View className="flex-row items-center gap-1.5">
                      {projectOverdue ? (
                        <View
                          className="flex-row items-center gap-1 rounded px-2 py-0.5"
                          style={{
                            backgroundColor: palette.dangerSoft,
                            borderWidth: 1,
                            borderColor: palette.dangerBorder,
                          }}>
                          <Ionicons name="alert-circle-outline" size={13} color={palette.danger} />
                          <Text className="font-mono text-xs font-semibold text-danger dark:text-danger-dark">
                            Plazo vencido
                          </Text>
                        </View>
                      ) : null}

                      <View
                        className="rounded px-2.5 py-1"
                        style={{
                          backgroundColor: statusAccent.soft,
                          borderWidth: 1,
                          borderColor: statusAccent.border,
                          borderStyle: isArchived ? 'dashed' : 'solid',
                        }}>
                        <Text
                          className="font-mono text-xs font-semibold"
                          style={{
                            color: isDark ? statusAccent.textDark : statusAccent.textLight,
                          }}>
                          {project.status}
                        </Text>
                      </View>
                    </View>
                  </View>

                  {projectOverdue ? (
                    <Text className="text-xs leading-5 text-danger dark:text-danger-dark">
                      La fecha de fin ya pasó y todavía quedan tareas pendientes por completar.
                    </Text>
                  ) : (
                    <Text className="text-xs leading-5 text-subtext dark:text-subtext-dark">
                      El estado cambia automáticamente según la fecha de inicio y las tareas
                      completadas.
                    </Text>
                  )}
                </View>

                {/* Selector de color de acento */}
                <View
                  className="gap-2 pt-3"
                  style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
                  <Text className="text-xs font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                    Color de acento
                  </Text>
                  <AccentColorPicker
                    value={project.accentColor}
                    onChange={(color) => void handleColorChange(color)}
                  />
                </View>
              </View>
            </View>

            {/* Sección de tareas del proyecto */}
            <View className="gap-3">
              <View className="flex-row items-center justify-between gap-2">
                <View className="flex-row items-center gap-2">
                  <Text className="text-sm font-semibold uppercase tracking-wider text-ink dark:text-ink-dark">
                    Tareas del proyecto
                  </Text>
                  <View className="rounded border border-hairline bg-surface px-1.5 py-0.5 dark:border-hairline-dark dark:bg-surface-dark">
                    <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                      {tasks.length}
                    </Text>
                  </View>
                </View>

                <Pressable
                  onPress={() => setIsCreateTaskOpen(true)}
                  className="min-h-[40px] items-center justify-center rounded-md bg-primary-bg px-3 active:opacity-80 dark:bg-primary-bg-dark">
                  <Text className="text-xs font-medium text-primary-text dark:text-primary-text-dark">
                    + Nueva tarea
                  </Text>
                </Pressable>
              </View>

              {/* Buscador en vivo dentro del proyecto */}
              <View className="min-h-[44px] flex-row items-center rounded-lg border border-hairline bg-surface px-3 dark:border-hairline-dark dark:bg-surface-dark">
                <Ionicons name="search-outline" size={17} color={palette.mutedText} />
                <TextInput
                  value={searchInput}
                  onChangeText={setSearchInput}
                  placeholder="Buscar tareas en este proyecto..."
                  placeholderTextColor={palette.mutedText}
                  returnKeyType="search"
                  className="flex-1 px-2 text-sm text-ink dark:text-ink-dark"
                />
                {searchInput.length > 0 ? (
                  <Pressable
                    hitSlop={8}
                    onPress={() => {
                      setSearchInput('');
                      setDebouncedSearch('');
                    }}>
                    <Ionicons name="close-circle" size={17} color={palette.mutedText} />
                  </Pressable>
                ) : null}
              </View>

              {tasks.length === 0 ? (
                <View className="items-center gap-1.5 rounded-lg border border-dashed border-hairline-strong p-6 dark:border-hairline-strong-dark">
                  <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                    {debouncedSearch
                      ? 'Sin tareas que coincidan con la búsqueda.'
                      : 'Este proyecto todavía no tiene tareas.'}
                  </Text>
                </View>
              ) : (
                <View className="gap-2.5">
                  {tasks.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      project={project}
                      isBusy={Boolean(busyTaskIds[task.id])}
                      onPress={() => setSelectedTask(task)}
                      onComplete={(t) => void handleCompleteTask(t)}
                      onToggleSubtask={(t, st) => void handleToggleSubtask(t, st)}
                    />
                  ))}
                </View>
              )}
            </View>
          </FadeSlideView>
        ) : null}
      </ScrollView>

      <CreateTaskModal
        visible={isCreateTaskOpen}
        projects={allProjects}
        defaultProjectId={project?.id ?? null}
        onClose={() => setIsCreateTaskOpen(false)}
        onCreated={() => {
          notifyProjectsChanged();
          void loadData(true);
        }}
      />

      <TaskDetailModal
        visible={selectedTask !== null}
        task={selectedTask}
        project={project}
        onClose={() => setSelectedTask(null)}
        onChanged={() => {
          notifyProjectsChanged();
          void loadData(true);
        }}
      />

      <ConfirmModal
        visible={confirmDeleteOpen}
        title="Mover proyecto a la papelera"
        message={
          project ? `"${project.name}" se moverá a la papelera. Sus tareas seguirán intactas.` : ''
        }
        confirmLabel="Mover a papelera"
        variant="danger"
        isLoading={isDeleting}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => void handleDeleteProject()}
      />
    </View>
  );
}
