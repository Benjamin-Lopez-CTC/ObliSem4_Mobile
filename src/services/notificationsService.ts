import { Linking, PermissionsAndroid, Platform } from 'react-native';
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

const CHANNEL_HIGH_ID = 'memorias-high-priority';
const CHANNEL_DEFAULT_ID = 'memorias-default';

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
 * Muestra una notificación con Notifee a partir de un payload data-only de FCM.
 * Si la prioridad es "high", usa fullScreenAction para cubrir la pantalla en Android.
 */
export async function displayIncomingTaskNotification(
  remoteMessage: RemoteMessage
): Promise<void> {
  const data = remoteMessage.data ?? {};
  const title =
    typeof data.title === 'string' && data.title ? data.title : 'Recordatorio de Memorias';
  const description = typeof data.description === 'string' ? data.description : '';
  const priority = data.priority === 'high' ? 'high' : 'low';
  const taskId = typeof data.taskId === 'string' ? data.taskId : '';

  await ensureNotificationChannels();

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

// Respaldo local con Notifee 1 hora antes del vencimiento (mantiene compatibilidad con CreateTaskModal)
export async function scheduleTaskReminder(
  taskId: number,
  title: string,
  dueDateIso?: string | null
): Promise<void> {
  if (!dueDateIso) return;

  const dueDate = new Date(dueDateIso);
  if (Number.isNaN(dueDate.getTime())) return;

  const reminderTime = new Date(dueDate.getTime() - 60 * 60 * 1000);
  const triggerDate = reminderTime > new Date() ? reminderTime : dueDate;
  if (triggerDate <= new Date()) return;

  try {
    const granted = await requestNotificationPermission();
    if (!granted) return;

    const trigger: TimestampTrigger = {
      type: TriggerType.TIMESTAMP,
      timestamp: triggerDate.getTime(),
    };

    await notifee.createTriggerNotification(
      {
        id: `local-task-${taskId}`,
        title: 'Recordatorio de Memorias',
        body: `Tu tarea "${title}" vence pronto.`,
        data: { taskId: String(taskId) },
        android: {
          channelId: CHANNEL_DEFAULT_ID,
          pressAction: { id: 'default' },
        },
      },
      trigger
    );
  } catch {
    // No bloquear la creación de la tarea si falla el recordatorio local
  }
}

export async function cancelAllScheduledNotifications(): Promise<void> {
  try {
    await notifee.cancelAllNotifications();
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
