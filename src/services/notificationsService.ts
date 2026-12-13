import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { parseUtcDate } from '@/utils/format';
import type { ProjectReadDTO, TaskPriority, TaskReadDto } from '@/types/api';

const CHANNEL_HIGH_ID = 'memorias-high-priority';
const CHANNEL_DEFAULT_ID = 'memorias-reminders';
const SENT_PROJECT_END_KEY = 'memorias_sent_project_end_alerts';

let sentProjectEndCache: Set<number> | null = null;

// Notificaciones locales/en vivo en Expo Go (stand-in sin push remoto en rama master)
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

async function loadSentProjectEndIds(): Promise<Set<number>> {
  if (sentProjectEndCache) return sentProjectEndCache;
  try {
    const raw = await SecureStore.getItemAsync(SENT_PROJECT_END_KEY);
    const parsed = raw ? (JSON.parse(raw) as number[]) : [];
    sentProjectEndCache = new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    sentProjectEndCache = new Set();
  }
  return sentProjectEndCache;
}

async function markProjectEndAlertSent(projectId: number): Promise<void> {
  const set = await loadSentProjectEndIds();
  if (set.has(projectId)) return;
  set.add(projectId);
  try {
    await SecureStore.setItemAsync(SENT_PROJECT_END_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // Ignorar errores de persistencia
  }
}

function parseLocalDateOnly(dateOnly?: string | null): { y: number; m: number; d: number } | null {
  if (!dateOnly) return null;
  const match = dateOnly.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

export async function requestNotificationPermission(): Promise<boolean> {
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL_HIGH_ID, {
        name: 'Alertas prioritarias de Memorias',
        importance: Notifications.AndroidImportance.HIGH,
      });
      await Notifications.setNotificationChannelAsync(CHANNEL_DEFAULT_ID, {
        name: 'Recordatorios de Memorias',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }

    const existing = await Notifications.getPermissionsAsync();
    if (existing.status === 'granted') {
      return true;
    }

    const requested = await Notifications.requestPermissionsAsync();
    return requested.status === 'granted';
  } catch {
    return false;
  }
}

export async function cancelTaskNotification(taskId: number): Promise<void> {
  const id = `task-${taskId}`;
  try {
    await Notifications.cancelScheduledNotificationAsync(id);
    await Notifications.dismissNotificationAsync(id);
  } catch {
    // Ignorar si no existe o no está soportado
  }
}

export async function cancelProjectNotifications(projectId: number): Promise<void> {
  const ids = [`project-start-${projectId}`, `project-end-${projectId}`];
  for (const id of ids) {
    try {
      await Notifications.cancelScheduledNotificationAsync(id);
      await Notifications.dismissNotificationAsync(id);
    } catch {
      // Ignorar si no existe
    }
  }
}

// Programa un recordatorio local 1 hora antes del vencimiento (o al vencimiento si falta menos de 1h)
export async function scheduleTaskReminder(
  taskId: number,
  title: string,
  dueDateIso?: string | null,
  priority: TaskPriority = 'low'
): Promise<void> {
  if (!dueDateIso) return;

  const dueDate = parseUtcDate(dueDateIso);
  if (!dueDate) return;

  const now = new Date();
  const reminderTime = new Date(dueDate.getTime() - 60 * 60 * 1000);
  const triggerDate = reminderTime > now ? reminderTime : dueDate;
  if (triggerDate <= now) return;

  try {
    const granted = await requestNotificationPermission();
    if (!granted) return;

    const identifier = `task-${taskId}`;
    await Notifications.cancelScheduledNotificationAsync(identifier).catch(() => {});

    const isHigh = priority === 'high';
    await Notifications.scheduleNotificationAsync({
      identifier,
      content: {
        title: isHigh ? `Prioridad alta: ${title}` : 'Recordatorio de Memorias',
        body: isHigh
          ? `Tu tarea prioritaria "${title}" vence pronto.`
          : `Tu tarea "${title}" vence pronto.`,
        data: { taskId, priority },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: triggerDate,
        ...(Platform.OS === 'android'
          ? { channelId: isHigh ? CHANNEL_HIGH_ID : CHANNEL_DEFAULT_ID }
          : {}),
      },
    });
  } catch {
    // No bloquear la creación de la tarea si falla la programación local
  }
}

/**
 * Programa recordatorios de inicio y cierre de un proyecto activo.
 * Si falta menos de 24h para endDate y todavía no se envió el aviso, se dispara de inmediato (ASAP).
 */
export async function scheduleProjectReminder(
  project: Pick<ProjectReadDTO, 'id' | 'name' | 'status' | 'startDate' | 'endDate' | 'isDeleted'>
): Promise<void> {
  if (project.isDeleted || project.status === 'Completado' || project.status === 'Archivado') {
    await cancelProjectNotifications(project.id);
    return;
  }

  try {
    const granted = await requestNotificationPermission();
    if (!granted) return;

    const now = new Date();

    // 1. Recordatorio de fecha de inicio (09:00 local)
    const startParts = parseLocalDateOnly(project.startDate);
    if (startParts) {
      const startAtNine = new Date(startParts.y, startParts.m - 1, startParts.d, 9, 0, 0);
      if (startAtNine > now) {
        const startId = `project-start-${project.id}`;
        await Notifications.cancelScheduledNotificationAsync(startId).catch(() => {});
        await Notifications.scheduleNotificationAsync({
          identifier: startId,
          content: {
            title: `Inicio de proyecto: ${project.name}`,
            body: `Hoy comienza tu proyecto "${project.name}".`,
            data: { projectId: project.id, type: 'project_start' },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: startAtNine,
            ...(Platform.OS === 'android' ? { channelId: CHANNEL_DEFAULT_ID } : {}),
          },
        });
      }
    }

    // 2. Recordatorio de fecha límite (24h antes, o inmediato si falta < 24h y no se envió aún)
    const endParts = parseLocalDateOnly(project.endDate);
    if (endParts) {
      const endOfDay = new Date(endParts.y, endParts.m - 1, endParts.d, 23, 59, 59);
      if (now <= endOfDay) {
        const oneDayBefore = new Date(endParts.y, endParts.m - 1, endParts.d - 1, 9, 0, 0);
        const endId = `project-end-${project.id}`;

        if (oneDayBefore > now) {
          await Notifications.cancelScheduledNotificationAsync(endId).catch(() => {});
          await Notifications.scheduleNotificationAsync({
            identifier: endId,
            content: {
              title: `Proyecto por vencer: ${project.name}`,
              body: `El proyecto "${project.name}" finaliza mañana.`,
              data: { projectId: project.id, type: 'project_due' },
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: oneDayBefore,
              ...(Platform.OS === 'android' ? { channelId: CHANNEL_HIGH_ID } : {}),
            },
          });
        } else {
          // Falta menos de 24h: disparar en 1.5s sobre el canal HIGH sin esperar a las 09:00 del endDate
          const sentIds = await loadSentProjectEndIds();
          if (!sentIds.has(project.id)) {
            await Notifications.scheduleNotificationAsync({
              identifier: endId,
              content: {
                title: `Proyecto por vencer: ${project.name}`,
                body: `Quedan menos de 24 horas para finalizar "${project.name}".`,
                data: { projectId: project.id, type: 'project_due' },
              },
              trigger: {
                type: Notifications.SchedulableTriggerInputTypes.DATE,
                date: new Date(Date.now() + 1500),
                ...(Platform.OS === 'android' ? { channelId: CHANNEL_HIGH_ID } : {}),
              },
            });
            await markProjectEndAlertSent(project.id);
          }
        }
      }
    }
  } catch {
    // No interrumpir el flujo si falla el recordatorio local
  }
}

/**
 * Sincroniza recordatorios locales con las tareas y proyectos actuales (incluyendo los creados desde Web).
 * Cancela automáticamente avisos de tareas completadas/eliminadas y proyectos completados/archivados.
 */
export async function syncLocalReminders(
  tasks: TaskReadDto[],
  projects: ProjectReadDTO[]
): Promise<void> {
  try {
    const granted = await requestNotificationPermission();
    if (!granted) return;

    for (const task of tasks) {
      if (task.completedAt || task.isDeleted || !task.dueDate) {
        await cancelTaskNotification(task.id);
      } else {
        await scheduleTaskReminder(task.id, task.title, task.dueDate, task.priority);
      }
    }

    for (const project of projects) {
      await scheduleProjectReminder(project);
    }
  } catch {
    // Sincronización silenciosa
  }
}

// Cancela todas las notificaciones locales al cerrar sesión
export async function cancelAllScheduledNotifications(): Promise<void> {
  sentProjectEndCache = new Set();
  try {
    await Promise.all([
      Notifications.cancelAllScheduledNotificationsAsync(),
      Notifications.dismissAllNotificationsAsync(),
      SecureStore.deleteItemAsync(SENT_PROJECT_END_KEY),
    ]);
  } catch {
    // Ignorar errores en entornos sin soporte de notificaciones
  }
}
