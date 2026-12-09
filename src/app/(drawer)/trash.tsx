import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ConfirmModal } from '@/components/ConfirmModal';
import { ProjectCard } from '@/components/ProjectCard';
import { TaskCard } from '@/components/TaskCard';
import { TaskDetailModal } from '@/components/TaskDetailModal';
import { useAuth } from '@/context/AuthContext';
import { useAppTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { projectsService } from '@/services/projectsService';
import { tasksService } from '@/services/tasksService';
import { tokens } from '@/theme/tokens';
import type { PagedResult, ProjectReadDTO, TaskReadDto } from '@/types/api';
import { ApiError } from '@/utils/errors';

type TrashTab = 'tasks' | 'projects';

const PAGE_SIZE_OPTIONS = [10, 20, 50] as const;

export default function TrashScreen() {
  const { user, isAuthenticated, notifyProjectsChanged } = useAuth();
  const { isDark } = useAppTheme();
  const toast = useToast();
  const palette = isDark ? tokens.themes.dark : tokens.themes.light;

  const isAdmin = user?.role === 'Admin';

  const [activeTab, setActiveTab] = useState<TrashTab>('tasks');

  // Búsqueda con debounce para tareas y filtrado local para proyectos
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  // Tareas en papelera (paginadas)
  const [tasksPaged, setTasksPaged] = useState<PagedResult<TaskReadDto> | null>(null);
  const [tasksPage, setTasksPage] = useState(1);
  const [tasksPageSize, setTasksPageSize] = useState<number>(10);
  const [isLoadingTasks, setIsLoadingTasks] = useState(true);

  // Proyectos en papelera + proyectos activos para mostrar el chip de proyecto en tareas
  const [deletedProjects, setDeletedProjects] = useState<ProjectReadDTO[]>([]);
  const [activeProjects, setActiveProjects] = useState<ProjectReadDTO[]>([]);
  const [isLoadingProjects, setIsLoadingProjects] = useState(true);

  // Estado general y modales
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busyTaskIds, setBusyTaskIds] = useState<Record<number, boolean>>({});
  const [busyProjectIds, setBusyProjectIds] = useState<Record<number, boolean>>({});
  const [selectedTask, setSelectedTask] = useState<TaskReadDto | null>(null);
  const [taskToHardDelete, setTaskToHardDelete] = useState<TaskReadDto | null>(null);
  const [projectToHardDelete, setProjectToHardDelete] = useState<ProjectReadDTO | null>(null);
  const [isHardDeleting, setIsHardDeleting] = useState(false);
  const [confirmRestoreAllOpen, setConfirmRestoreAllOpen] = useState(false);
  const [isRestoringAll, setIsRestoringAll] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = searchInput.trim();
      setDebouncedSearch((prev) => {
        if (prev !== trimmed) setTasksPage(1);
        return trimmed;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadDeletedTasks = useCallback(async () => {
    if (!isAuthenticated) return;
    setIsLoadingTasks(true);
    setErrorMessage(null);
    try {
      const res = await tasksService.getAll({
        isDeleted: true,
        search: debouncedSearch || undefined,
        page: tasksPage,
        pageSize: tasksPageSize,
      });
      setTasksPaged(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setErrorMessage(
        err instanceof ApiError ? err.message : 'No se pudieron cargar las tareas eliminadas.'
      );
    } finally {
      setIsLoadingTasks(false);
    }
  }, [isAuthenticated, debouncedSearch, tasksPage, tasksPageSize]);

  const loadProjects = useCallback(async () => {
    if (!isAuthenticated) return;
    setIsLoadingProjects(true);
    setErrorMessage(null);
    try {
      const [trashed, active] = await Promise.all([
        projectsService.getAll({ isDeleted: true }),
        projectsService.getAll({ isDeleted: false }),
      ]);
      setDeletedProjects(trashed);
      setActiveProjects(active);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setErrorMessage(
        err instanceof ApiError ? err.message : 'No se pudieron cargar los proyectos eliminados.'
      );
    } finally {
      setIsLoadingProjects(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    void loadDeletedTasks();
  }, [loadDeletedTasks]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([loadDeletedTasks(), loadProjects()]);
    } finally {
      setIsRefreshing(false);
    }
  };

  // Mapa para resolver el nombre/color del proyecto en cada tarea
  const projectMap = useMemo(() => {
    const map = new Map<number, ProjectReadDTO>();
    for (const p of activeProjects) map.set(p.id, p);
    for (const p of deletedProjects) map.set(p.id, p);
    return map;
  }, [activeProjects, deletedProjects]);

  // Filtro local por nombre o descripción para los proyectos eliminados
  const filteredDeletedProjects = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    if (!q) return deletedProjects;
    return deletedProjects.filter(
      (p) => p.name.toLowerCase().includes(q) || (p.description ?? '').toLowerCase().includes(q)
    );
  }, [deletedProjects, searchInput]);

  async function handleRestoreTask(task: TaskReadDto) {
    if (busyTaskIds[task.id]) return;
    setBusyTaskIds((prev) => ({ ...prev, [task.id]: true }));
    try {
      await tasksService.restore(task.id);
      if (task.idProject) {
        await projectsService.reconcileById(task.idProject);
        notifyProjectsChanged();
      }
      toast.showSuccess('Tarea restaurada.');
      await loadDeletedTasks();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      toast.showError(err instanceof ApiError ? err.message : 'No se pudo restaurar la tarea.');
    } finally {
      setBusyTaskIds((prev) => {
        const next = { ...prev };
        delete next[task.id];
        return next;
      });
    }
  }

  async function handleRestoreProject(project: ProjectReadDTO) {
    if (busyProjectIds[project.id]) return;
    setBusyProjectIds((prev) => ({ ...prev, [project.id]: true }));
    try {
      await projectsService.restore(project.id);
      notifyProjectsChanged();
      toast.showSuccess('Proyecto restaurado.');
      await loadProjects();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      toast.showError(err instanceof ApiError ? err.message : 'No se pudo restaurar el proyecto.');
    } finally {
      setBusyProjectIds((prev) => {
        const next = { ...prev };
        delete next[project.id];
        return next;
      });
    }
  }

  async function handleConfirmHardDeleteTask() {
    if (!taskToHardDelete || isHardDeleting) return;
    setIsHardDeleting(true);
    try {
      await tasksService.hardDelete(taskToHardDelete.id);
      setTaskToHardDelete(null);
      toast.showSuccess('Tarea eliminada permanentemente.');
      await loadDeletedTasks();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      toast.showError(
        err instanceof ApiError ? err.message : 'No se pudo eliminar la tarea permanentemente.'
      );
    } finally {
      setIsHardDeleting(false);
    }
  }

  async function handleConfirmHardDeleteProject() {
    if (!projectToHardDelete || isHardDeleting) return;
    setIsHardDeleting(true);
    try {
      await projectsService.hardDelete(projectToHardDelete.id);
      setProjectToHardDelete(null);
      notifyProjectsChanged();
      toast.showSuccess('Proyecto eliminado permanentemente.');
      await loadProjects();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      toast.showError(
        err instanceof ApiError ? err.message : 'No se pudo eliminar el proyecto permanentemente.'
      );
    } finally {
      setIsHardDeleting(false);
    }
  }

  async function handleConfirmRestoreAll() {
    if (isRestoringAll) return;
    setIsRestoringAll(true);
    try {
      if (activeTab === 'tasks') {
        const first = await tasksService.getAll({ isDeleted: true, page: 1, pageSize: 100 });
        let allTrashed = [...first.items];
        if (first.totalPagina > 1) {
          const restPages = await Promise.all(
            Array.from({ length: first.totalPagina - 1 }, (_, i) =>
              tasksService.getAll({ isDeleted: true, page: i + 2, pageSize: 100 })
            )
          );
          for (const rp of restPages) allTrashed = allTrashed.concat(rp.items);
        }

        await Promise.all(allTrashed.map((t) => tasksService.restore(t.id)));

        const affectedProjects = Array.from(
          new Set(
            allTrashed
              .map((t) => t.idProject)
              .filter((pid): pid is number => pid !== null)
          )
        );
        await Promise.all(affectedProjects.map((pid) => projectsService.reconcileById(pid)));
        if (affectedProjects.length > 0) notifyProjectsChanged();

        setConfirmRestoreAllOpen(false);
        setTasksPage(1);
        toast.showSuccess('Todas las tareas fueron restauradas.');
        await loadDeletedTasks();
      } else {
        await Promise.all(deletedProjects.map((p) => projectsService.restore(p.id)));
        await Promise.all(deletedProjects.map((p) => projectsService.reconcileById(p.id)));
        notifyProjectsChanged();
        setConfirmRestoreAllOpen(false);
        toast.showSuccess('Todos los proyectos fueron restaurados.');
        await loadProjects();
      }
    } catch (err) {
      setConfirmRestoreAllOpen(false);
      if (err instanceof ApiError && err.status === 401) return;
      toast.showError(
        err instanceof ApiError ? err.message : 'No se pudieron restaurar todos los elementos.'
      );
    } finally {
      setIsRestoringAll(false);
    }
  }

  const tasksTotal = tasksPaged?.total ?? 0;
  const projectsTotal = deletedProjects.length;
  const totalPages = Math.max(1, tasksPaged?.totalPagina ?? 1);
  const taskItems = tasksPaged?.items ?? [];
  const currentPageNum = tasksPaged?.page ?? tasksPage;
  const currentPageSize = tasksPaged?.pageSize ?? tasksPageSize;
  const startItem = tasksTotal === 0 ? 0 : (currentPageNum - 1) * currentPageSize + 1;
  const endItem = Math.min(currentPageNum * currentPageSize, tasksTotal);
  const canRestoreAll = activeTab === 'tasks' ? tasksTotal > 0 : projectsTotal > 0;

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 14 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={palette.ink}
          />
        }>
        {/* Encabezado */}
        <View className="gap-1">
          <View className="flex-row items-center gap-2">
            <Text className="text-xl font-semibold tracking-tight text-ink dark:text-ink-dark">
              Papelera
            </Text>
            <View className="rounded-full border border-hairline bg-surface px-2 py-0.5 dark:border-hairline-dark dark:bg-surface-dark">
              <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                {tasksTotal + projectsTotal}
              </Text>
            </View>
          </View>
          <Text className="text-xs text-subtext dark:text-subtext-dark">
            Revisá tus tareas y proyectos eliminados y restauralos cuando los necesites.
          </Text>
        </View>

        {/* Pestañas: Tareas | Proyectos */}
        <View className="flex-row gap-2">
          {(
            [
              { key: 'tasks', label: 'Tareas', count: tasksTotal },
              { key: 'projects', label: 'Proyectos', count: projectsTotal },
            ] as { key: TrashTab; label: string; count: number }[]
          ).map((tab) => {
            const active = activeTab === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setActiveTab(tab.key)}
                className={`min-h-[44px] flex-1 flex-row items-center justify-center gap-2 rounded-md border px-3 ${
                  active
                    ? 'border-ink bg-primary-bg dark:border-ink-dark dark:bg-primary-bg-dark'
                    : 'border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark'
                }`}>
                <Text
                  className={`text-sm font-medium ${
                    active
                      ? 'text-primary-text dark:text-primary-text-dark'
                      : 'text-subtext dark:text-subtext-dark'
                  }`}>
                  {tab.label}
                </Text>
                <Text
                  className={`font-mono text-xs ${
                    active
                      ? 'text-primary-text dark:text-primary-text-dark'
                      : 'text-muted-text dark:text-muted-text-dark'
                  }`}>
                  {tab.count}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Buscador + acción masiva Restaurar todas/todos */}
        <View className="flex-row items-center gap-2">
          <View className="min-h-[44px] flex-1 flex-row items-center gap-2 rounded-md border border-hairline bg-surface px-3 dark:border-hairline-dark dark:bg-surface-dark">
            <Ionicons name="search-outline" size={16} color={palette.subtext} />
            <TextInput
              value={searchInput}
              onChangeText={setSearchInput}
              placeholder={
                activeTab === 'tasks'
                  ? 'Buscar tareas eliminadas...'
                  : 'Buscar proyectos eliminados...'
              }
              placeholderTextColor={palette.mutedText}
              className="flex-1 py-2 text-sm text-ink dark:text-ink-dark"
            />
            {searchInput.length > 0 ? (
              <Pressable onPress={() => setSearchInput('')} hitSlop={8}>
                <Ionicons name="close-circle" size={16} color={palette.mutedText} />
              </Pressable>
            ) : null}
          </View>

          {canRestoreAll ? (
            <Pressable
              disabled={isRestoringAll}
              onPress={() => setConfirmRestoreAllOpen(true)}
              className="min-h-[44px] flex-row items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 active:opacity-80 dark:border-hairline-dark dark:bg-surface-dark">
              <Ionicons name="refresh-outline" size={15} color={palette.ink} />
              <Text className="text-xs font-medium text-ink dark:text-ink-dark">
                {activeTab === 'tasks' ? 'Restaurar todas' : 'Restaurar todos'}
              </Text>
            </Pressable>
          ) : null}
        </View>

        {/* Mensaje de error */}
        {errorMessage ? (
          <View
            className="rounded-lg p-3"
            style={{
              backgroundColor: palette.dangerSoft,
              borderWidth: 1,
              borderColor: palette.dangerBorder,
            }}>
            <Text className="text-xs text-danger dark:text-danger-dark">{errorMessage}</Text>
          </View>
        ) : null}

        {/* Contenido pestaña Tareas */}
        {activeTab === 'tasks' ? (
          isLoadingTasks ? (
            <View className="items-center py-10">
              <ActivityIndicator size="small" color={palette.ink} />
              <Text className="mt-2 font-mono text-xs text-subtext dark:text-subtext-dark">
                Cargando tareas eliminadas...
              </Text>
            </View>
          ) : taskItems.length === 0 ? (
            <View className="items-center rounded-lg border border-dashed border-hairline-strong bg-surface p-8 dark:border-hairline-strong-dark dark:bg-surface-dark">
              <Ionicons name="trash-outline" size={24} color={palette.mutedText} />
              <Text className="mt-2 text-sm font-medium text-ink dark:text-ink-dark">
                No hay tareas en la papelera
              </Text>
              <Text className="mt-1 text-center text-xs text-subtext dark:text-subtext-dark">
                Las tareas que elimines aparecerán aquí para poder restaurarlas.
              </Text>
            </View>
          ) : (
            <View className="gap-3">
              {taskItems.map((task) => {
                const isBusy = Boolean(busyTaskIds[task.id]);
                const project = task.idProject ? (projectMap.get(task.idProject) ?? null) : null;
                return (
                  <TaskCard
                    key={task.id}
                    task={task}
                    project={project}
                    readOnly
                    onPress={() => setSelectedTask(task)}
                    footerSlot={
                      <View className="flex-row items-center justify-end gap-2">
                        <Pressable
                          disabled={isBusy}
                          onPress={() => void handleRestoreTask(task)}
                          className="min-h-[40px] flex-row items-center gap-1.5 rounded-md border border-hairline bg-elevated px-3 active:opacity-80 dark:border-hairline-dark dark:bg-elevated-dark">
                          {isBusy ? (
                            <ActivityIndicator size="small" color={palette.ink} />
                          ) : (
                            <Ionicons name="refresh-outline" size={15} color={palette.ink} />
                          )}
                          <Text className="text-xs font-medium text-ink dark:text-ink-dark">
                            Restaurar
                          </Text>
                        </Pressable>

                        {isAdmin ? (
                          <Pressable
                            disabled={isBusy}
                            onPress={() => setTaskToHardDelete(task)}
                            className="min-h-[40px] flex-row items-center gap-1.5 rounded-md px-3 active:opacity-80"
                            style={{
                              backgroundColor: palette.dangerSoft,
                              borderWidth: 1,
                              borderColor: palette.dangerBorder,
                            }}>
                            <Ionicons name="trash-outline" size={15} color={palette.danger} />
                            <Text className="text-xs font-medium text-danger dark:text-danger-dark">
                              Eliminar definitivo
                            </Text>
                          </Pressable>
                        ) : null}
                      </View>
                    }
                  />
                );
              })}

              {/* Resumen de rango, tamaño de página y paginación */}
              {tasksTotal > 0 ? (
                <View className="mt-1 gap-2.5 rounded-md border border-hairline bg-surface px-3 py-2.5 dark:border-hairline-dark dark:bg-surface-dark">
                  <View className="flex-row flex-wrap items-center justify-between gap-2">
                    <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                      Mostrando {startItem}–{endItem} de {tasksTotal}
                    </Text>

                    <View className="flex-row items-center gap-1 rounded-md border border-hairline bg-elevated p-0.5 dark:border-hairline-dark dark:bg-elevated-dark">
                      {PAGE_SIZE_OPTIONS.map((opt) => {
                        const active = tasksPageSize === opt;
                        return (
                          <Pressable
                            key={opt}
                            onPress={() => {
                              if (tasksPageSize !== opt) {
                                setTasksPageSize(opt);
                                setTasksPage(1);
                              }
                            }}
                            className={`min-h-[28px] items-center justify-center rounded px-2 ${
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
                    <View
                      className="flex-row items-center justify-between pt-2"
                      style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
                      <Pressable
                        disabled={tasksPage <= 1}
                        onPress={() => setTasksPage((p) => Math.max(1, p - 1))}
                        className="min-h-[40px] items-center justify-center rounded border border-hairline px-3 dark:border-hairline-dark"
                        style={{ opacity: tasksPage <= 1 ? 0.4 : 1 }}>
                        <Text className="text-xs font-medium text-ink dark:text-ink-dark">
                          Anterior
                        </Text>
                      </Pressable>

                      <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                        Página {tasksPage} / {totalPages}
                      </Text>

                      <Pressable
                        disabled={tasksPage >= totalPages}
                        onPress={() => setTasksPage((p) => Math.min(totalPages, p + 1))}
                        className="min-h-[40px] items-center justify-center rounded border border-hairline px-3 dark:border-hairline-dark"
                        style={{ opacity: tasksPage >= totalPages ? 0.4 : 1 }}>
                        <Text className="text-xs font-medium text-ink dark:text-ink-dark">
                          Siguiente
                        </Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>
          )
        ) : /* Contenido pestaña Proyectos */ isLoadingProjects ? (
          <View className="items-center py-10">
            <ActivityIndicator size="small" color={palette.ink} />
            <Text className="mt-2 font-mono text-xs text-subtext dark:text-subtext-dark">
              Cargando proyectos eliminados...
            </Text>
          </View>
        ) : filteredDeletedProjects.length === 0 ? (
          <View className="items-center rounded-lg border border-dashed border-hairline-strong bg-surface p-8 dark:border-hairline-strong-dark dark:bg-surface-dark">
            <Ionicons name="folder-outline" size={24} color={palette.mutedText} />
            <Text className="mt-2 text-sm font-medium text-ink dark:text-ink-dark">
              No hay proyectos en la papelera
            </Text>
            <Text className="mt-1 text-center text-xs text-subtext dark:text-subtext-dark">
              Los proyectos que elimines aparecerán aquí para poder restaurarlos.
            </Text>
          </View>
        ) : (
          <View className="gap-3">
            {filteredDeletedProjects.map((project) => {
              const isBusy = Boolean(busyProjectIds[project.id]);
              return (
                <View key={project.id} className="gap-2">
                  <ProjectCard project={project} isBusy={isBusy} />
                  <View className="flex-row items-center justify-end gap-2">
                    <Pressable
                      disabled={isBusy}
                      onPress={() => void handleRestoreProject(project)}
                      className="min-h-[40px] flex-row items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 active:opacity-80 dark:border-hairline-dark dark:bg-surface-dark">
                      {isBusy ? (
                        <ActivityIndicator size="small" color={palette.ink} />
                      ) : (
                        <Ionicons name="refresh-outline" size={15} color={palette.ink} />
                      )}
                      <Text className="text-xs font-medium text-ink dark:text-ink-dark">
                        Restaurar proyecto
                      </Text>
                    </Pressable>

                    {isAdmin ? (
                      <Pressable
                        disabled={isBusy}
                        onPress={() => setProjectToHardDelete(project)}
                        className="min-h-[40px] flex-row items-center gap-1.5 rounded-md px-3 active:opacity-80"
                        style={{
                          backgroundColor: palette.dangerSoft,
                          borderWidth: 1,
                          borderColor: palette.dangerBorder,
                        }}>
                        <Ionicons name="trash-outline" size={15} color={palette.danger} />
                        <Text className="text-xs font-medium text-danger dark:text-danger-dark">
                          Eliminar definitivo
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Detalle de tarea en modo solo lectura */}
      <TaskDetailModal
        visible={Boolean(selectedTask)}
        task={selectedTask}
        project={selectedTask?.idProject ? (projectMap.get(selectedTask.idProject) ?? null) : null}
        readOnly
        onClose={() => setSelectedTask(null)}
        onChanged={() => void loadDeletedTasks()}
      />

      {/* Confirmación de borrado definitivo de tarea (solo Admin) */}
      <ConfirmModal
        visible={Boolean(taskToHardDelete)}
        title="Eliminar tarea permanentemente"
        message={`¿Seguro que querés eliminar "${taskToHardDelete?.title ?? ''}" de forma definitiva? Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar definitivo"
        variant="danger"
        isLoading={isHardDeleting}
        onConfirm={() => void handleConfirmHardDeleteTask()}
        onCancel={() => setTaskToHardDelete(null)}
      />

      {/* Confirmación de restauración masiva */}
      <ConfirmModal
        visible={confirmRestoreAllOpen}
        title={
          activeTab === 'tasks' ? 'Restaurar todas las tareas' : 'Restaurar todos los proyectos'
        }
        message={
          activeTab === 'tasks'
            ? `¿Querés restaurar las ${tasksTotal} tareas que están en la papelera?`
            : `¿Querés restaurar los ${projectsTotal} proyectos que están en la papelera?`
        }
        confirmLabel={activeTab === 'tasks' ? 'Restaurar todas' : 'Restaurar todos'}
        variant="primary"
        isLoading={isRestoringAll}
        onConfirm={() => void handleConfirmRestoreAll()}
        onCancel={() => setConfirmRestoreAllOpen(false)}
      />

      {/* Confirmación de borrado definitivo de proyecto (solo Admin) */}
      <ConfirmModal
        visible={Boolean(projectToHardDelete)}
        title="Eliminar proyecto permanentemente"
        message={`¿Seguro que querés eliminar "${projectToHardDelete?.name ?? ''}" de forma definitiva? Sus tareas quedarán sin proyecto.`}
        confirmLabel="Eliminar definitivo"
        variant="danger"
        isLoading={isHardDeleting}
        onConfirm={() => void handleConfirmHardDeleteProject()}
        onCancel={() => setProjectToHardDelete(null)}
      />
    </View>
  );
}
