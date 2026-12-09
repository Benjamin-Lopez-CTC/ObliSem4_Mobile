import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/context/ThemeContext';
import { isProjectOverdue, projectsService } from '@/services/projectsService';
import { tasksService } from '@/services/tasksService';
import { usersService } from '@/services/usersService';
import { tokens } from '@/theme/tokens';
import type { ProjectReadDTO, ProjectStatus, TaskAdminReadDto, UserReadDto } from '@/types/api';
import { ApiError } from '@/utils/errors';

interface AdminStatsPanelProps {
  refreshKey?: number;
  onSelectUserTasks?: (userId: number) => void;
}

interface BarRowProps {
  label: string;
  count: number;
  total: number;
  color: string;
  dotColor?: string;
  sublabel?: string;
}

function clampPct(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((numerator / denominator) * 100)));
}

async function fetchAllAdminTasksByDeleted(isDeleted: boolean): Promise<TaskAdminReadDto[]> {
  const first = await tasksService.getAllAdmin({
    isDeleted,
    page: 1,
    pageSize: 100,
    sortBy: 'createdAt',
    sortDesc: true,
  });

  if (first.totalPagina <= 1) {
    return first.items;
  }

  const promises = [];
  for (let p = 2; p <= first.totalPagina; p++) {
    promises.push(
      tasksService.getAllAdmin({
        isDeleted,
        page: p,
        pageSize: 100,
        sortBy: 'createdAt',
        sortDesc: true,
      })
    );
  }
  const rest = await Promise.all(promises);
  return first.items.concat(...rest.map((r) => r.items));
}

function HorizontalBarRow({ label, count, total, color, dotColor, sublabel }: BarRowProps) {
  const pct = clampPct(count, total);

  return (
    <View className="gap-1.5">
      <View className="flex-row items-center justify-between gap-2">
        <View className="flex-1 flex-row items-center gap-2">
          {dotColor ? (
            <View className="h-2 w-2 rounded-full" style={{ backgroundColor: dotColor }} />
          ) : null}
          <Text numberOfLines={1} className="text-xs font-medium text-ink dark:text-ink-dark">
            {label}
          </Text>
          {sublabel ? (
            <Text className="font-mono text-[10px] text-subtext dark:text-subtext-dark">
              {sublabel}
            </Text>
          ) : null}
        </View>

        <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
          <Text className="font-semibold text-ink dark:text-ink-dark">{count}</Text> · {pct}%
        </Text>
      </View>

      <View className="h-1.5 w-full overflow-hidden rounded-full bg-elevated dark:bg-elevated-dark">
        <View
          className="h-full rounded-full"
          style={{
            width: `${pct}%`,
            backgroundColor: color,
          }}
        />
      </View>
    </View>
  );
}

export function AdminStatsPanel({ refreshKey = 0, onSelectUserTasks }: AdminStatsPanelProps) {
  const { isDark } = useAppTheme();
  const palette = isDark ? tokens.themes.dark : tokens.themes.light;

  const [users, setUsers] = useState<UserReadDto[]>([]);
  const [activeTasks, setActiveTasks] = useState<TaskAdminReadDto[]>([]);
  const [deletedTasks, setDeletedTasks] = useState<TaskAdminReadDto[]>([]);
  const [projects, setProjects] = useState<ProjectReadDTO[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadStatsData = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const [usersRes, activeTasksRes, deletedTasksRes, projectsRes] = await Promise.all([
        usersService.getAllAdmin(),
        fetchAllAdminTasksByDeleted(false),
        fetchAllAdminTasksByDeleted(true),
        projectsService.getAllAdmin(),
      ]);

      setUsers(usersRes);
      setActiveTasks(activeTasksRes);
      setDeletedTasks(deletedTasksRes);
      setProjects(projectsRes);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setErrorMessage(
        err instanceof ApiError ? err.message : 'No se pudieron cargar las estadísticas.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatsData();
  }, [loadStatsData, refreshKey]);

  const metrics = useMemo(() => {
    const now = Date.now();
    const ms7d = 7 * 24 * 60 * 60 * 1000;
    const ms30d = 30 * 24 * 60 * 60 * 1000;

    // 1. Usuarios
    const totalUsers = users.length;
    const blockedUsers = users.filter((u) => u.isBlocked).length;
    const activeUsers = totalUsers - blockedUsers;
    const adminUsers = users.filter((u) => u.role === 'Admin').length;

    const themeSystem = users.filter((u) => u.theme === null).length;
    const themeLight = users.filter((u) => u.theme === 'light').length;
    const themeDark = users.filter((u) => u.theme === 'dark').length;

    // 2. Tareas
    const allTasksCount = activeTasks.length + deletedTasks.length;
    const completedTasks = activeTasks.filter((t) => Boolean(t.completedAt));
    const pendingTasks = activeTasks.filter((t) => !t.completedAt);
    const overdueTasks = pendingTasks.filter(
      (t) => Boolean(t.dueDate) && new Date(t.dueDate as string).getTime() < now
    );

    const completionRate = clampPct(completedTasks.length, activeTasks.length);

    // Fórmula idéntica a TasksService.GetDashboardAsync
    const completedWithDue = completedTasks.filter((t) => Boolean(t.dueDate));
    const onTimeCount = completedWithDue.filter(
      (t) => new Date(t.completedAt as string).getTime() <= new Date(t.dueDate as string).getTime()
    ).length;
    const onTimePercent =
      completedWithDue.length === 0 ? 0 : Math.floor((onTimeCount * 100) / completedWithDue.length);

    const highPrioTasks = activeTasks.filter((t) => t.priority === 'high');
    const lowPrioTasks = activeTasks.filter((t) => t.priority === 'low');
    const highPrioOverdue = highPrioTasks.filter(
      (t) => !t.completedAt && Boolean(t.dueDate) && new Date(t.dueDate as string).getTime() < now
    ).length;

    const withLocation = activeTasks.filter(
      (t) => t.zoneLatitude !== null && t.zoneLongitude !== null
    ).length;
    const withAttachment = activeTasks.filter((t) =>
      Boolean(t.attachmentName || t.attachmentKey)
    ).length;
    const withSubtasks = activeTasks.filter((t) => t.subtasksCount > 0).length;
    const totalSubtasks = activeTasks.reduce((acc, t) => acc + (t.subtasksCount || 0), 0);
    const doneSubtasks = activeTasks.reduce((acc, t) => acc + (t.completedSubtasks || 0), 0);
    const subtasksCompletionPct = clampPct(doneSubtasks, totalSubtasks);

    const inProject = activeTasks.filter((t) => t.idProject !== null).length;
    const withoutProject = activeTasks.length - inProject;

    const remindersSent = [...activeTasks, ...deletedTasks].filter(
      (t) => t.priority === 'high' && t.dueEmailSent
    ).length;

    // 3. Proyectos
    const activeProjects = projects.filter((p) => !p.isDeleted);
    const deletedProjects = projects.filter((p) => p.isDeleted);
    const projectStatusCounts: Record<ProjectStatus, number> = {
      Pendiente: 0,
      'En progreso': 0,
      Completado: 0,
      Archivado: 0,
    };
    for (const p of activeProjects) {
      if (p.status in projectStatusCounts) {
        projectStatusCounts[p.status]++;
      }
    }
    const avgProjectProgress =
      activeProjects.length === 0
        ? 0
        : Math.round(
            activeProjects.reduce((acc, p) => acc + (p.progressPercent || 0), 0) /
              activeProjects.length
          );
    const overdueProjects = activeProjects.filter((p) => isProjectOverdue(p)).length;

    // 4. Leaderboard por usuario (cruzado por email normalizado)
    const tasksByEmail = new Map<string, TaskAdminReadDto[]>();
    for (const t of activeTasks) {
      const key = (t.creatorEmail || '').trim().toLowerCase();
      const bucket = tasksByEmail.get(key);
      if (bucket) bucket.push(t);
      else tasksByEmail.set(key, [t]);
    }

    const leaderboard = users
      .map((u) => {
        const userTasks = tasksByEmail.get(u.email.trim().toLowerCase()) ?? [];
        const total = userTasks.length;
        const done = userTasks.filter((t) => Boolean(t.completedAt)).length;
        const pending = total - done;
        const overdue = userTasks.filter(
          (t) =>
            !t.completedAt && Boolean(t.dueDate) && new Date(t.dueDate as string).getTime() < now
        ).length;
        const pct = clampPct(done, total);
        return { user: u, total, done, pending, overdue, pct };
      })
      .sort((a, b) => b.total - a.total || b.pct - a.pct);

    const mostActiveUser =
      leaderboard.length > 0 && leaderboard[0].total > 0 ? leaderboard[0] : null;

    const usersWithTasks = leaderboard.filter((row) => row.total > 0);
    const bestCompletionUser =
      usersWithTasks.length > 0
        ? [...usersWithTasks].sort((a, b) => b.pct - a.pct || b.done - a.done)[0]
        : null;

    // 5. Actividad reciente (7d y 30d)
    const allTasks = [...activeTasks, ...deletedTasks];
    const tasks7d = allTasks.filter((t) => now - new Date(t.createdAt).getTime() <= ms7d).length;
    const tasks30d = allTasks.filter((t) => now - new Date(t.createdAt).getTime() <= ms30d).length;
    const projects7d = projects.filter((p) => now - new Date(p.createdAt).getTime() <= ms7d).length;
    const projects30d = projects.filter(
      (p) => now - new Date(p.createdAt).getTime() <= ms30d
    ).length;

    return {
      totalUsers,
      activeUsers,
      blockedUsers,
      adminUsers,
      themeSystem,
      themeLight,
      themeDark,
      allTasksCount,
      activeTasksCount: activeTasks.length,
      deletedTasksCount: deletedTasks.length,
      completedCount: completedTasks.length,
      pendingCount: pendingTasks.length,
      overdueCount: overdueTasks.length,
      completionRate,
      onTimePercent,
      onTimeCount,
      completedWithDueCount: completedWithDue.length,
      highPrioCount: highPrioTasks.length,
      lowPrioCount: lowPrioTasks.length,
      highPrioOverdue,
      withLocation,
      withAttachment,
      withSubtasks,
      totalSubtasks,
      doneSubtasks,
      subtasksCompletionPct,
      inProject,
      withoutProject,
      remindersSent,
      totalProjects: projects.length,
      activeProjectsCount: activeProjects.length,
      deletedProjectsCount: deletedProjects.length,
      projectStatusCounts,
      avgProjectProgress,
      overdueProjects,
      leaderboard,
      mostActiveUser,
      bestCompletionUser,
      tasks7d,
      tasks30d,
      projects7d,
      projects30d,
    };
  }, [users, activeTasks, deletedTasks, projects]);

  if (isLoading && users.length === 0 && activeTasks.length === 0) {
    return (
      <View className="items-center py-12">
        <ActivityIndicator size="small" color={palette.ink} />
        <Text className="mt-2 font-mono text-xs text-subtext dark:text-subtext-dark">
          Calculando métricas globales...
        </Text>
      </View>
    );
  }

  if (errorMessage) {
    return (
      <View className="flex-row items-center justify-between gap-3 rounded-md border border-danger bg-danger-soft px-3 py-2.5 dark:border-danger-dark dark:bg-danger-soft-dark">
        <Text className="flex-1 text-xs text-danger dark:text-danger-dark">{errorMessage}</Text>
        <Pressable onPress={() => void loadStatsData()}>
          <Text className="font-mono text-xs font-medium text-danger underline dark:text-danger-dark">
            Reintentar
          </Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View className="gap-4">
      {/* ==================== 1. RESUMEN GLOBAL (2x2 KPI GRID) ==================== */}
      <View className="gap-3">
        <View className="flex-row gap-3">
          {/* Usuarios totales */}
          <View className="flex-1 rounded-lg border border-hairline bg-surface p-3.5 dark:border-hairline-dark dark:bg-surface-dark">
            <View className="flex-row items-center justify-between">
              <Text className="text-[11px] font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                Usuarios
              </Text>
              <Ionicons name="people-outline" size={14} color={palette.subtext} />
            </View>
            <Text className="mt-1.5 font-mono text-2xl font-semibold text-ink dark:text-ink-dark">
              {metrics.totalUsers}
            </Text>
            <Text className="mt-1 font-mono text-[10px] text-subtext dark:text-subtext-dark">
              {metrics.activeUsers} act · {metrics.blockedUsers} bloq · {metrics.adminUsers} adm
            </Text>
          </View>

          {/* Tareas totales */}
          <View className="flex-1 rounded-lg border border-hairline bg-surface p-3.5 dark:border-hairline-dark dark:bg-surface-dark">
            <View className="flex-row items-center justify-between">
              <Text className="text-[11px] font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                Tareas
              </Text>
              <Ionicons name="checkbox-outline" size={14} color={palette.subtext} />
            </View>
            <Text className="mt-1.5 font-mono text-2xl font-semibold text-ink dark:text-ink-dark">
              {metrics.allTasksCount}
            </Text>
            <Text className="mt-1 font-mono text-[10px] text-subtext dark:text-subtext-dark">
              {metrics.activeTasksCount} activas · {metrics.deletedTasksCount} papelera
            </Text>
          </View>
        </View>

        <View className="flex-row gap-3">
          {/* Tasa de completado global */}
          <View className="flex-1 rounded-lg border border-hairline bg-surface p-3.5 dark:border-hairline-dark dark:bg-surface-dark">
            <View className="flex-row items-center justify-between">
              <Text className="text-[11px] font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                Completado
              </Text>
              <Text className="font-mono text-xs font-semibold text-ink dark:text-ink-dark">
                {metrics.completionRate}%
              </Text>
            </View>
            <View className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-elevated dark:bg-elevated-dark">
              <View
                className="h-full rounded-full"
                style={{
                  width: `${metrics.completionRate}%`,
                  backgroundColor: tokens.accents.green.solid,
                }}
              />
            </View>
            <Text className="mt-2 font-mono text-[10px] text-subtext dark:text-subtext-dark">
              {metrics.completedCount} hechas · {metrics.pendingCount} pend.
            </Text>
          </View>

          {/* A tiempo (%) */}
          <View className="flex-1 rounded-lg border border-hairline bg-surface p-3.5 dark:border-hairline-dark dark:bg-surface-dark">
            <View className="flex-row items-center justify-between">
              <Text className="text-[11px] font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                A tiempo
              </Text>
              <Text className="font-mono text-xs font-semibold text-ink dark:text-ink-dark">
                {metrics.onTimePercent}%
              </Text>
            </View>
            <View className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-elevated dark:bg-elevated-dark">
              <View
                className="h-full rounded-full bg-ink dark:bg-ink-dark"
                style={{ width: `${metrics.onTimePercent}%` }}
              />
            </View>
            <Text className="mt-2 font-mono text-[10px] text-subtext dark:text-subtext-dark">
              {metrics.onTimeCount}/{metrics.completedWithDueCount} con vencimiento
            </Text>
          </View>
        </View>
      </View>

      {/* ==================== 2. DESGLOSE DE TAREAS ==================== */}
      <View className="gap-3.5 rounded-xl border border-hairline bg-surface p-4 dark:border-hairline-dark dark:bg-surface-dark">
        <Text className="text-xs font-semibold uppercase tracking-wider text-ink dark:text-ink-dark">
          Desglose de tareas
        </Text>

        {/* Por estado */}
        <View className="gap-2.5">
          <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
            Por estado (sobre {metrics.allTasksCount} totales)
          </Text>
          <HorizontalBarRow
            label="Completadas"
            count={metrics.completedCount}
            total={metrics.allTasksCount}
            color={tokens.accents.green.solid}
            dotColor={tokens.accents.green.solid}
          />
          <HorizontalBarRow
            label="Pendientes"
            count={metrics.pendingCount}
            total={metrics.allTasksCount}
            color={tokens.accents.blue.solid}
            dotColor={tokens.accents.blue.solid}
          />
          <HorizontalBarRow
            label="Vencidas (sin completar)"
            count={metrics.overdueCount}
            total={metrics.allTasksCount}
            color={palette.danger}
            dotColor={palette.danger}
          />
          <HorizontalBarRow
            label="En papelera"
            count={metrics.deletedTasksCount}
            total={metrics.allTasksCount}
            color={tokens.accents.neutral.solid}
            dotColor={tokens.accents.neutral.solid}
          />
        </View>

        {/* Por prioridad */}
        <View
          className="gap-2.5 pt-3"
          style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
          <View className="flex-row items-center justify-between">
            <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
              Por prioridad (activas)
            </Text>
            {metrics.highPrioOverdue > 0 ? (
              <View
                className="rounded px-2 py-0.5"
                style={{
                  backgroundColor: palette.dangerSoft,
                  borderWidth: 1,
                  borderColor: palette.dangerBorder,
                }}>
                <Text className="font-mono text-[10px] font-semibold text-danger dark:text-danger-dark">
                  {metrics.highPrioOverdue} Alta vencidas
                </Text>
              </View>
            ) : null}
          </View>

          <HorizontalBarRow
            label="Prioridad Alta"
            count={metrics.highPrioCount}
            total={metrics.activeTasksCount}
            color={tokens.accents.red.solid}
            dotColor={tokens.accents.red.solid}
          />
          <HorizontalBarRow
            label="Prioridad Baja"
            count={metrics.lowPrioCount}
            total={metrics.activeTasksCount}
            color={tokens.accents.neutral.solid}
            dotColor={tokens.accents.neutral.solid}
          />
        </View>

        {/* Uso de funciones */}
        <View
          className="gap-2.5 pt-3"
          style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
          <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
            Uso de funciones (sobre {metrics.activeTasksCount} activas)
          </Text>
          <HorizontalBarRow
            label="Con zona geográfica (GPS)"
            count={metrics.withLocation}
            total={metrics.activeTasksCount}
            color={tokens.accents.orange.solid}
          />
          <HorizontalBarRow
            label="Con archivo adjunto"
            count={metrics.withAttachment}
            total={metrics.activeTasksCount}
            color={tokens.accents.purple.solid}
          />
          <HorizontalBarRow
            label="Con subtareas"
            sublabel={
              metrics.totalSubtasks > 0
                ? `(${metrics.doneSubtasks}/${metrics.totalSubtasks} hechas · ${metrics.subtasksCompletionPct}%)`
                : undefined
            }
            count={metrics.withSubtasks}
            total={metrics.activeTasksCount}
            color={tokens.accents.blue.solid}
          />
          <HorizontalBarRow
            label="Asignadas a proyecto"
            sublabel={`(${metrics.withoutProject} sin proyecto)`}
            count={metrics.inProject}
            total={metrics.activeTasksCount}
            color={tokens.accents.green.solid}
          />
        </View>
      </View>

      {/* ==================== 3. DESGLOSE DE PROYECTOS ==================== */}
      <View className="gap-3.5 rounded-xl border border-hairline bg-surface p-4 dark:border-hairline-dark dark:bg-surface-dark">
        <View className="flex-row items-center justify-between gap-2">
          <Text className="text-xs font-semibold uppercase tracking-wider text-ink dark:text-ink-dark">
            Desglose de proyectos
          </Text>
          <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
            {metrics.activeProjectsCount} activos · {metrics.deletedProjectsCount} papelera
          </Text>
        </View>

        {/* Progreso promedio + vencidos */}
        <View className="flex-row gap-2.5">
          <View className="flex-1 rounded-lg border border-hairline bg-elevated p-3 dark:border-hairline-dark dark:bg-elevated-dark">
            <Text className="text-[11px] text-subtext dark:text-subtext-dark">
              Progreso promedio
            </Text>
            <Text className="mt-1 font-mono text-lg font-semibold text-ink dark:text-ink-dark">
              {metrics.avgProjectProgress}%
            </Text>
          </View>

          <View className="flex-1 rounded-lg border border-hairline bg-elevated p-3 dark:border-hairline-dark dark:bg-elevated-dark">
            <Text className="text-[11px] text-subtext dark:text-subtext-dark">Fuera de plazo</Text>
            <Text
              className={`mt-1 font-mono text-lg font-semibold ${
                metrics.overdueProjects > 0
                  ? 'text-danger dark:text-danger-dark'
                  : 'text-ink dark:text-ink-dark'
              }`}>
              {metrics.overdueProjects}
            </Text>
          </View>
        </View>

        {/* Estados de proyectos activos */}
        <View className="gap-2.5">
          <HorizontalBarRow
            label="Pendiente"
            count={metrics.projectStatusCounts.Pendiente}
            total={metrics.activeProjectsCount}
            color={tokens.accents.neutral.solid}
            dotColor={tokens.accents.neutral.solid}
          />
          <HorizontalBarRow
            label="En progreso"
            count={metrics.projectStatusCounts['En progreso']}
            total={metrics.activeProjectsCount}
            color={tokens.accents.blue.solid}
            dotColor={tokens.accents.blue.solid}
          />
          <HorizontalBarRow
            label="Completado"
            count={metrics.projectStatusCounts.Completado}
            total={metrics.activeProjectsCount}
            color={tokens.accents.green.solid}
            dotColor={tokens.accents.green.solid}
          />
          <HorizontalBarRow
            label="Archivado"
            count={metrics.projectStatusCounts.Archivado}
            total={metrics.activeProjectsCount}
            color={tokens.accents.yellow.solid}
            dotColor={tokens.accents.yellow.solid}
          />
        </View>
      </View>

      {/* ==================== 4. ACTIVIDAD POR USUARIO (LEADERBOARD) ==================== */}
      <View className="gap-3.5 rounded-xl border border-hairline bg-surface p-4 dark:border-hairline-dark dark:bg-surface-dark">
        <View className="gap-0.5">
          <Text className="text-xs font-semibold uppercase tracking-wider text-ink dark:text-ink-dark">
            Actividad por usuario
          </Text>
          <Text className="text-[11px] text-subtext dark:text-subtext-dark">
            Desglose de tareas activas por cuenta (tocá un usuario para ver sus tareas).
          </Text>
        </View>

        {/* Tarjetas destacadas */}
        {metrics.mostActiveUser || metrics.bestCompletionUser ? (
          <View className="flex-row gap-2.5">
            {metrics.mostActiveUser ? (
              <View
                className="flex-1 gap-1 rounded-lg p-3"
                style={{
                  backgroundColor: tokens.accents.blue.soft,
                  borderWidth: 1,
                  borderColor: tokens.accents.blue.border,
                }}>
                <Text
                  className="font-mono text-[10px] font-semibold uppercase"
                  style={{
                    color: isDark ? tokens.accents.blue.textDark : tokens.accents.blue.textLight,
                  }}>
                  Más activo
                </Text>
                <Text
                  numberOfLines={1}
                  className="text-xs font-semibold text-ink dark:text-ink-dark">
                  {metrics.mostActiveUser.user.email}
                </Text>
                <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
                  {metrics.mostActiveUser.total} tareas
                </Text>
              </View>
            ) : null}

            {metrics.bestCompletionUser ? (
              <View
                className="flex-1 gap-1 rounded-lg p-3"
                style={{
                  backgroundColor: tokens.accents.green.soft,
                  borderWidth: 1,
                  borderColor: tokens.accents.green.border,
                }}>
                <Text
                  className="font-mono text-[10px] font-semibold uppercase"
                  style={{
                    color: isDark ? tokens.accents.green.textDark : tokens.accents.green.textLight,
                  }}>
                  Mejor cumplimiento
                </Text>
                <Text
                  numberOfLines={1}
                  className="text-xs font-semibold text-ink dark:text-ink-dark">
                  {metrics.bestCompletionUser.user.email}
                </Text>
                <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
                  {metrics.bestCompletionUser.pct}% ({metrics.bestCompletionUser.done}/
                  {metrics.bestCompletionUser.total})
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Lista de usuarios */}
        <View className="gap-2.5">
          {metrics.leaderboard.map((row) => {
            const isUserAdmin = row.user.role === 'Admin';
            return (
              <Pressable
                key={row.user.id}
                disabled={!onSelectUserTasks}
                onPress={() => onSelectUserTasks?.(row.user.id)}
                className="gap-2 rounded-lg border border-hairline bg-elevated p-3 dark:border-hairline-dark dark:bg-elevated-dark">
                <View className="flex-row items-center justify-between gap-2">
                  <Text
                    numberOfLines={1}
                    className="flex-1 text-xs font-semibold text-ink dark:text-ink-dark">
                    {row.user.email}
                  </Text>

                  <View className="flex-row items-center gap-1.5">
                    {row.user.isBlocked ? (
                      <View
                        className="rounded px-1.5 py-0.5"
                        style={{
                          backgroundColor: palette.dangerSoft,
                          borderWidth: 1,
                          borderColor: palette.dangerBorder,
                        }}>
                        <Text className="font-mono text-[9px] font-semibold text-danger dark:text-danger-dark">
                          Bloq.
                        </Text>
                      </View>
                    ) : null}

                    <View
                      className="rounded px-1.5 py-0.5"
                      style={{
                        backgroundColor: isUserAdmin
                          ? tokens.accents.purple.soft
                          : tokens.accents.neutral.soft,
                        borderWidth: 1,
                        borderColor: isUserAdmin
                          ? tokens.accents.purple.border
                          : tokens.accents.neutral.border,
                      }}>
                      <Text
                        className="font-mono text-[9px] font-medium"
                        style={{
                          color: isUserAdmin
                            ? isDark
                              ? tokens.accents.purple.textDark
                              : tokens.accents.purple.textLight
                            : isDark
                              ? tokens.accents.neutral.textDark
                              : tokens.accents.neutral.textLight,
                        }}>
                        {row.user.role}
                      </Text>
                    </View>
                  </View>
                </View>

                <View className="flex-row items-center justify-between">
                  <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
                    {row.total} tot · {row.done} hechas · {row.pending} pend ·{' '}
                    <Text
                      className={
                        row.overdue > 0
                          ? 'text-danger dark:text-danger-dark'
                          : 'text-subtext dark:text-subtext-dark'
                      }>
                      {row.overdue} venc
                    </Text>
                  </Text>
                  <Text className="font-mono text-[11px] font-semibold text-ink dark:text-ink-dark">
                    {row.pct}%
                  </Text>
                </View>

                <View className="h-1 w-full overflow-hidden rounded-full bg-surface dark:bg-surface-dark">
                  <View
                    className="h-full rounded-full"
                    style={{
                      width: `${row.pct}%`,
                      backgroundColor: tokens.accents.green.solid,
                    }}
                  />
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* ==================== 5. EXTRAS (ACTIVIDAD RECIENTE, TEMAS Y CORREOS) ==================== */}
      <View className="gap-3.5 rounded-xl border border-hairline bg-surface p-4 dark:border-hairline-dark dark:bg-surface-dark">
        <Text className="text-xs font-semibold uppercase tracking-wider text-ink dark:text-ink-dark">
          Actividad reciente y sistema
        </Text>

        {/* Últimos 7 y 30 días */}
        <View className="flex-row gap-2.5">
          <View className="flex-1 rounded-lg border border-hairline bg-elevated p-3 dark:border-hairline-dark dark:bg-elevated-dark">
            <Text className="font-mono text-[10px] uppercase text-subtext dark:text-subtext-dark">
              Últimos 7 días
            </Text>
            <Text className="mt-1 font-mono text-xs font-medium text-ink dark:text-ink-dark">
              {metrics.tasks7d} tareas · {metrics.projects7d} proy.
            </Text>
          </View>

          <View className="flex-1 rounded-lg border border-hairline bg-elevated p-3 dark:border-hairline-dark dark:bg-elevated-dark">
            <Text className="font-mono text-[10px] uppercase text-subtext dark:text-subtext-dark">
              Últimos 30 días
            </Text>
            <Text className="mt-1 font-mono text-xs font-medium text-ink dark:text-ink-dark">
              {metrics.tasks30d} tareas · {metrics.projects30d} proy.
            </Text>
          </View>
        </View>

        {/* Preferencia de tema */}
        <View
          className="gap-2.5 pt-3"
          style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
          <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
            Preferencia de tema ({metrics.totalUsers} usuarios)
          </Text>
          <HorizontalBarRow
            label="Sistema (automático)"
            count={metrics.themeSystem}
            total={metrics.totalUsers}
            color={tokens.accents.blue.solid}
          />
          <HorizontalBarRow
            label="Claro"
            count={metrics.themeLight}
            total={metrics.totalUsers}
            color={tokens.accents.yellow.solid}
          />
          <HorizontalBarRow
            label="Oscuro"
            count={metrics.themeDark}
            total={metrics.totalUsers}
            color={tokens.accents.purple.solid}
          />
        </View>

        {/* Recordatorios por correo enviados */}
        <View
          className="flex-row items-center justify-between pt-3"
          style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
          <View className="flex-1 flex-row items-center gap-2 pr-2">
            <Ionicons name="mail-outline" size={16} color={palette.subtext} />
            <Text className="text-xs text-subtext dark:text-subtext-dark">
              Recordatorios por correo enviados (prioridad alta)
            </Text>
          </View>
          <Text className="font-mono text-sm font-semibold text-ink dark:text-ink-dark">
            {metrics.remindersSent}
          </Text>
        </View>
      </View>
    </View>
  );
}
