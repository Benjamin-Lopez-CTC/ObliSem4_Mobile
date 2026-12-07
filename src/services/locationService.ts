import * as Location from 'expo-location';

// Ubicación exclusivamente en primer plano (foreground), según límites de AGENTS.md
export interface Coordinates {
  latitude: number;
  longitude: number;
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

export async function getCurrentForegroundLocation(): Promise<Coordinates> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') {
    throw new Error('Se necesita permiso de ubicación para usar zonas geográficas.');
  }

  const servicesEnabled = await Location.hasServicesEnabledAsync();
  if (!servicesEnabled) {
    throw new Error('Activá la ubicación (GPS) en tu teléfono para continuar.');
  }

  // En Android en interiores, getCurrentPositionAsync puede quedar colgado buscando satélites:
  // primero intentamos la última ubicación conocida (instantánea) y si no hay, pedimos una nueva con timeout.
  try {
    const lastKnown = await Location.getLastKnownPositionAsync({
      maxAge: 5 * 60 * 1000,
    });
    if (lastKnown) {
      return {
        latitude: lastKnown.coords.latitude,
        longitude: lastKnown.coords.longitude,
      };
    }
  } catch {
    // Continuar con obtención activa
  }

  const position = await withTimeout(
    Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Low,
    }),
    10000,
    'No se pudo obtener el GPS a tiempo. Probá tocar "Mi ubicación" de nuevo o tocá el mapa manualmente.'
  );

  return {
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
  };
}

export async function reverseGeocodeAddress(coords: Coordinates): Promise<string | null> {
  try {
    const results = await Location.reverseGeocodeAsync(coords);
    const first = results[0];
    if (!first) return null;

    const parts = [first.street, first.streetNumber, first.city].filter(Boolean);
    return parts.length > 0 ? parts.join(' ') : null;
  } catch {
    return null;
  }
}
