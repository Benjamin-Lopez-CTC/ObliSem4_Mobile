import { Linking, PermissionsAndroid, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import notifee, {
  AndroidCategory,
  AndroidImportance,
  AndroidVisibility,
  TriggerType,
  type TimestampTrigger,
} from '@notifee/react-native';
import {
  getMessaging,
  getToken,
  onMessage,
  onTokenRefresh,
  type RemoteMessage,
} from '@react-native-firebase/messaging';
import { usersService } from '@/services/usersService';
import { tokens } from '@/theme/tokens';
import { parseUtcDate } from '@/utils/format';
import type { ProjectReadDTO, TaskPriority, TaskReadDto } from '@/types/api';

const CHANNEL_HIGH_ID = 'memorias-high-priority';
const CHANNEL_DEFAULT_ID = 'memorias-default';
const SENT_PROJECT_END_KEY = 'memorias_sent_project_end_alerts';
const NOTIFICATION_ICON_PROPS = {
  smallIcon: 'ic_notification',
  color: tokens.themes.light.ink,
} as const;

let sentProjectEndCache: Set<number> | null = null;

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

export async function ensureNotificationChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;

  await notifee.createChannel({
    id: CHANNEL_HIGH_ID,
    name: 'Alertas prioritarias de Memorias',
    importance: AndroidImportance.HIGH,
    visibility: AndroidVisibility.PUBLIC,
    sound: 'default',
    vibration: true,
  });

  await notifee.createChannel({
    id: CHANNEL_DEFAULT_ID,
    name: 'Recordatorios de Memorias',
    importance: AndroidImportance.DEFAULT,
    sound: 'default',
  });
}

export async function requestNotificationPermission(): Promise<boolean> {
  try {
    await ensureNotificationChannels();

    if (Platform.OS === 'android' && Platform.Version >= 33) {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
      );
      if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
        return false;
      }
    }

    const settings = await notifee.requestPermission();
    return settings.authorizationStatus >= 1;
  } catch {
    return false;
  }
}

/**
 * Muestra una notificación con Notifee a partir de un payload data-only de FCM (tareas o proyectos).
 * Si la tarea tiene prioridad "high", usa fullScreenAction para cubrir la pantalla en Android.
 */
export async function displayIncomingTaskNotification(
  remoteMessage: RemoteMessage
): Promise<void> {
  const data = remoteMessage.data ?? {};
  const type = typeof data.type === 'string' ? data.type : 'task_due';
  const title =
    typeof data.title === 'string' && data.title ? data.title : 'Recordatorio de Memorias';
  const description = typeof data.description === 'string' ? data.description : '';

  await ensureNotificationChannels();

  if (type === 'project_due') {
    const projectId = typeof data.projectId === 'string' ? data.projectId : '';
    const numericId = Number(projectId);
    if (!Number.isNaN(numericId) && numericId > 0) {
      await markProjectEndAlertSent(numericId);
    }

    await notifee.displayNotification({
      id: projectId ? `fcm-project-${projectId}` : undefined,
      title: `Proyecto por vencer: ${title}`,
      body: description || 'Quedan menos de 24 horas para finalizar este proyecto.',
      data: { projectId, type },
      android: {
        ...NOTIFICATION_ICON_PROPS,
        channelId: CHANNEL_HIGH_ID,
        importance: AndroidImportance.HIGH,
        visibility: AndroidVisibility.PUBLIC,
        category: AndroidCategory.REMINDER,
        autoCancel: true,
        pressAction: { id: 'default' },
      },
    });
    return;
  }

  const priority = data.priority === 'high' ? 'high' : 'low';
  const taskId = typeof data.taskId === 'string' ? data.taskId : '';
  const isHigh = priority === 'high';
  const body = description
    ? description
    : isHigh
      ? 'Tenés una tarea de prioridad alta por vencer.'
      : 'Tenés una tarea pendiente por vencer.';

  await notifee.displayNotification({
    id: taskId ? `fcm-task-${taskId}` : undefined,
    title: isHigh ? `Prioridad alta: ${title}` : title,
    body,
    data: {
      taskId,
      priority,
    },
    android: {
      ...NOTIFICATION_ICON_PROPS,
      channelId: isHigh ? CHANNEL_HIGH_ID : CHANNEL_DEFAULT_ID,
      importance: isHigh ? AndroidImportance.HIGH : AndroidImportance.DEFAULT,
      visibility: isHigh ? AndroidVisibility.PUBLIC : AndroidVisibility.PRIVATE,
      category: isHigh ? AndroidCategory.ALARM : AndroidCategory.REMINDER,
      autoCancel: true,
      pressAction: { id: 'default' },
      ...(isHigh ? { fullScreenAction: { id: 'default' } } : {}),
    },
  });
}

/**
 * Cancela tanto el trigger local como la notificación activa en bandeja de una tarea completada/eliminada.
 */
export async function cancelTaskNotification(taskId: number): Promise<void> {
  try {
    await Promise.all([
      notifee.cancelNotification(`local-task-${taskId}`),
      notifee.cancelNotification(`fcm-task-${taskId}`),
    ]);
  } catch {
    // Ignorar errores en entornos sin soporte
  }
}

/**
 * Cancela notificaciones activas o programadas de un proyecto completado, archivado o eliminado.
 */
export async function cancelProjectNotifications(projectId: number): Promise<void> {
  try {
    await Promise.all([
      notifee.cancelNotification(`project-start-${projectId}`),
      notifee.cancelNotification(`project-end-${projectId}`),
      notifee.cancelNotification(`fcm-project-${projectId}`),
    ]);
  } catch {
    // Ignorar errores en entornos sin soporte
  }
}

/**
 * Registra el token FCM del dispositivo en ObliSem4Api y escucha mensajes en primer plano + refrescos.
 */
export async function registerDeviceForPushNotifications(): Promise<() => void> {
  const granted = await requestNotificationPermission();
  if (!granted) return () => {};

  try {
    const messaging = getMessaging();
    const token = await getToken(messaging);
    if (token) {
      await usersService.updateFcmToken(token).catch(() => {});
    }

    const unsubMessage = onMessage(messaging, async (remoteMessage) => {
      await displayIncomingTaskNotification(remoteMessage);
    });

    const unsubRefresh = onTokenRefresh(messaging, async (nextToken) => {
      if (nextToken) {
        await usersService.updateFcmToken(nextToken).catch(() => {});
      }
    });

    return () => {
      unsubMessage();
      unsubRefresh();
    };
  } catch (err) {
    console.warn('[notificationsService] Error al registrar FCM:', err);
    return () => {};
  }
}

/**
 * Limpia el token FCM en la API (mientras el JWT siga vigente) y cancela notificaciones locales.
 */
export async function unregisterDeviceForPushNotifications(): Promise<void> {
  await Promise.all([
    usersService.updateFcmToken(null).catch(() => {}),
    cancelAllScheduledNotifications(),
  ]);
}

// Respaldo local con Notifee 1 hora antes del vencimiento (o al vencimiento si falta menos de 1h)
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

    const trigger: TimestampTrigger = {
      type: TriggerType.TIMESTAMP,
      timestamp: triggerDate.getTime(),
    };

    const isHigh = priority === 'high';
    await notifee.createTriggerNotification(
      {
        id: `local-task-${taskId}`,
        title: isHigh ? `Prioridad alta: ${title}` : 'Recordatorio de Memorias',
        body: isHigh
          ? `Tu tarea prioritaria "${title}" vence pronto.`
          : `Tu tarea "${title}" vence pronto.`,
        data: { taskId: String(taskId), priority },
        android: {
          ...NOTIFICATION_ICON_PROPS,
          channelId: isHigh ? CHANNEL_HIGH_ID : CHANNEL_DEFAULT_ID,
          importance: isHigh ? AndroidImportance.HIGH : AndroidImportance.DEFAULT,
          pressAction: { id: 'default' },
        },
      },
      trigger
    );
  } catch {
    // No bloquear la creación de la tarea si falla el recordatorio local
  }
}

/**
 * Programa recordatorios de inicio y cierre de un proyecto activo con Notifee.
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
        const trigger: TimestampTrigger = {
          type: TriggerType.TIMESTAMP,
          timestamp: startAtNine.getTime(),
        };
        await notifee.createTriggerNotification(
          {
            id: `project-start-${project.id}`,
            title: `Inicio de proyecto: ${project.name}`,
            body: `Hoy comienza tu proyecto "${project.name}".`,
            data: { projectId: String(project.id), type: 'project_start' },
            android: {
              ...NOTIFICATION_ICON_PROPS,
              channelId: CHANNEL_DEFAULT_ID,
              pressAction: { id: 'default' },
            },
          },
          trigger
        );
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
          const trigger: TimestampTrigger = {
            type: TriggerType.TIMESTAMP,
            timestamp: oneDayBefore.getTime(),
          };
          await notifee.createTriggerNotification(
            {
              id: endId,
              title: `Proyecto por vencer: ${project.name}`,
              body: `El proyecto "${project.name}" finaliza mañana.`,
              data: { projectId: String(project.id), type: 'project_due' },
              android: {
                ...NOTIFICATION_ICON_PROPS,
                channelId: CHANNEL_HIGH_ID,
                importance: AndroidImportance.HIGH,
                pressAction: { id: 'default' },
              },
            },
            trigger
          );
        } else {
          // Falta menos de 24h: mostrar aviso de inmediato sin esperar a las 09:00 del endDate
          const sentIds = await loadSentProjectEndIds();
          if (!sentIds.has(project.id)) {
            await notifee.displayNotification({
              id: `fcm-project-${project.id}`,
              title: `Proyecto por vencer: ${project.name}`,
              body: `Quedan menos de 24 horas para finalizar "${project.name}".`,
              data: { projectId: String(project.id), type: 'project_due' },
              android: {
                ...NOTIFICATION_ICON_PROPS,
                channelId: CHANNEL_HIGH_ID,
                importance: AndroidImportance.HIGH,
                visibility: AndroidVisibility.PUBLIC,
                category: AndroidCategory.REMINDER,
                autoCancel: true,
                pressAction: { id: 'default' },
              },
            });
            await markProjectEndAlertSent(project.id);
          }
        }
      }
    }
  } catch {
    // No bloquear el flujo si falla el recordatorio local
  }
}

/**
 * Sincroniza recordatorios y limpia notificaciones vivas de tareas/proyectos ya cerrados o eliminados.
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

export async function cancelAllScheduledNotifications(): Promise<void> {
  sentProjectEndCache = new Set();
  try {
    await Promise.all([
      notifee.cancelAllNotifications(),
      SecureStore.deleteItemAsync(SENT_PROJECT_END_KEY),
    ]);
  } catch {
    // Ignorar errores en entornos sin soporte
  }
}

/**
 * Abre la pantalla del sistema Android para habilitar notificaciones en pantalla completa (Android 14+).
 */
export async function openFullScreenNotificationSettings(): Promise<void> {
  if (Platform.OS !== 'android') return;

  try {
    await Linking.sendIntent('android.settings.MANAGE_APP_USE_FULL_SCREEN_INTENT');
  } catch {
    await Linking.openSettings();
  }
}
