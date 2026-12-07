import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

// Notificaciones locales programadas (sin push remoto), según AGENTS.md
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function requestNotificationPermission(): Promise<boolean> {
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('memorias-reminders', {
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

// Programa un recordatorio local 1 hora antes del vencimiento (si todavía está en el futuro)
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

    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Recordatorio de Memorias',
        body: `Tu tarea "${title}" vence pronto.`,
        data: { taskId },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: triggerDate,
      },
    });
  } catch {
    // No bloquear la creación de la tarea si falla la programación local
  }
}

// Cancela todas las notificaciones locales al cerrar sesión
export async function cancelAllScheduledNotifications(): Promise<void> {
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch {
    // Ignorar errores en entornos sin soporte de notificaciones
  }
}
