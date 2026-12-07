import * as Location from 'expo-location';

// Ubicación exclusivamente en primer plano (foreground), según límites de AGENTS.md
export interface Coordinates {
  latitude: number;
  longitude: number;
}

export async function getCurrentForegroundLocation(): Promise<Coordinates> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') {
    throw new Error('Se necesita permiso de ubicación para usar zonas geográficas.');
  }

  const position = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  });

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
