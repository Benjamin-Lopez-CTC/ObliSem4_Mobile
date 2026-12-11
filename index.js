import notifee from '@notifee/react-native';
import { getMessaging, setBackgroundMessageHandler } from '@react-native-firebase/messaging';
import { displayIncomingTaskNotification } from './src/services/notificationsService';

// Recibe pushes data-only con la app en segundo plano o cerrada
setBackgroundMessageHandler(getMessaging(), async (remoteMessage) => {
  await displayIncomingTaskNotification(remoteMessage);
});

// Necesario para que Notifee no muestre advertencias al interactuar en segundo plano
notifee.onBackgroundEvent(async () => {});

import 'expo-router/entry';