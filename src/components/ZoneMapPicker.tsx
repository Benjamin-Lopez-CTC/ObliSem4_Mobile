import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { WebView, type WebViewMessageEvent, type WebViewProps } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/context/ThemeContext';
import { getCurrentForegroundLocation, reverseGeocodeAddress } from '@/services/locationService';
import { tokens } from '@/theme/tokens';

type WebViewHandle = { injectJavaScript: (script: string) => void };
const LeafletWebView = WebView as unknown as React.ComponentType<
  WebViewProps & { ref?: React.Ref<WebViewHandle> }
>;

export interface ZoneValue {
  zoneLatitude: number;
  zoneLongitude: number;
  zoneRadiusMeters: number;
  zoneAddress: string;
}

interface ZoneMapPickerProps {
  value: ZoneValue | null;
  onChange: (next: ZoneValue) => void;
}

const DEFAULT_COORDS = { latitude: -34.9011, longitude: -56.1645 }; // Montevideo por defecto
const RADIUS_PRESETS = [100, 250, 500, 1000];

export function ZoneMapPicker({ value, onChange }: ZoneMapPickerProps) {
  const { isDark } = useAppTheme();
  const palette = isDark ? tokens.themes.dark : tokens.themes.light;
  const accent = tokens.accents.blue;

  const webViewRef = useRef<WebViewHandle>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  const lat = value?.zoneLatitude ?? DEFAULT_COORDS.latitude;
  const lng = value?.zoneLongitude ?? DEFAULT_COORDS.longitude;
  const radius = value?.zoneRadiusMeters ?? 250;
  const address = value?.zoneAddress ?? '';

  // Al montar sin valor previo el pin se muestra en la ubicacion del dispositivo
  useEffect(() => {
    if (!value) {
      void centerOnCurrentLocation();
    }
  }, []);

  // Actualiza el circulo y el marcado en Leaflet sin recargar el WebView
  useEffect(() => {
    webViewRef.current?.injectJavaScript(
      `window.updateZone && window.updateZone(${lat}, ${lng}, ${radius}); true;`
    );
  }, [lat, lng, radius]);

  async function centerOnCurrentLocation() {
    setIsLocating(true);
    setLocationError(null);
    try {
      const coords = await getCurrentForegroundLocation();
      const detectedAddress = await reverseGeocodeAddress(coords);
      onChange({
        zoneLatitude: coords.latitude,
        zoneLongitude: coords.longitude,
        zoneRadiusMeters: radius,
        zoneAddress: detectedAddress ?? address,
      });
    } catch (err) {
      setLocationError(
        err instanceof Error ? err.message : 'No se pudo obtener tu ubicación actual.'
      );
      if (!value) {
        onChange({
          zoneLatitude: DEFAULT_COORDS.latitude,
          zoneLongitude: DEFAULT_COORDS.longitude,
          zoneRadiusMeters: radius,
          zoneAddress: '',
        });
      }
    } finally {
      setIsLocating(false);
    }
  }

  async function handleMapMessage(event: WebViewMessageEvent) {
    try {
      const data = JSON.parse(event.nativeEvent.data) as { lat?: number; lng?: number };
      if (typeof data.lat !== 'number' || typeof data.lng !== 'number') return;

      const nextLat = Number(data.lat.toFixed(6));
      const nextLng = Number(data.lng.toFixed(6));

      onChange({
        zoneLatitude: nextLat,
        zoneLongitude: nextLng,
        zoneRadiusMeters: radius,
        zoneAddress: address,
      });

      const detectedAddress = await reverseGeocodeAddress({
        latitude: nextLat,
        longitude: nextLng,
      });

      if (detectedAddress) {
        onChange({
          zoneLatitude: nextLat,
          zoneLongitude: nextLng,
          zoneRadiusMeters: radius,
          zoneAddress: detectedAddress,
        });
      }
    } catch {
      // Este bloque ignora mensajes malformados del WebView
    }
  }

  function handleRadiusChange(nextRadius: number) {
    onChange({
      zoneLatitude: lat,
      zoneLongitude: lng,
      zoneRadiusMeters: nextRadius,
      zoneAddress: address,
    });
  }

  function handleAddressChange(nextAddress: string) {
    onChange({
      zoneLatitude: lat,
      zoneLongitude: lng,
      zoneRadiusMeters: radius,
      zoneAddress: nextAddress,
    });
  }

  // HTML de Leaflet + OpenStreetMap (se genera una sola vez, luego se actualiza por injectJavaScript)
  const mapHtml = useMemo(
    () => `<!doctype html>
                <html>
                    <head>
                        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
                        <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
                        <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
                        <style>
                            html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: ${palette.canvas}; }
                            .leaflet-control-attribution { font-size: 9px; }
                        </style>
                    </head>
                    <body>
                        <div id="map"></div>
                        <script>
                            var map = L.map('map', { zoomControl: true }).setView([${lat}, ${lng}], 15);
                            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                                maxZoom: 19,
                                attribution: '&copy; OpenStreetMap'
                            }).addTo(map);

                            var marker = L.marker([${lat}, ${lng}]).addTo(map);
                            var circle = L.circle([${lat}, ${lng}], {
                                radius: ${radius},
                                color: '${accent.solid}',
                                fillColor: '${accent.solid}',
                                fillOpacity: 0.16,
                                weight: 1.5
                            }).addTo(map);

                            window.updateZone = function(newLat, newLng, newRadius) {
                                marker.setLatLng([newLat, newLng]);
                                circle.setLatLng([newLat, newLng]);
                                circle.setRadius(newRadius);
                                map.fitBounds(circle.getBounds(), { padding: [24, 24], maxZoom: 16 });
                            };

                            map.on('click', function(e) {
                                var clickedLat = e.latlng.lat;
                                var clickedLng = e.latlng.lng;
                                marker.setLatLng([clickedLat, clickedLng]);
                                circle.setLatLng([clickedLat, clickedLng]);
                                window.ReactNativeWebView.postMessage(JSON.stringify({ lat: clickedLat, lng: clickedLng }));
                            });
                        </script>
                    </body>
                </html>`,
    []
  );

  return (
    <View className="gap-3">
      {/* Encabezado y botón para recentrar en ubicación actual */}
      <View className="flex-row items-center justify-between gap-2">
        <Text className="text-xs text-subtext dark:text-subtext-dark">
          Tocá el mapa para ubicar el pin
        </Text>
        <Pressable
          disabled={isLocating}
          onPress={() => void centerOnCurrentLocation()}
          className="min-h-[36px] flex-row items-center gap-1.5 rounded-md border border-hairline bg-surface px-2.5 active:opacity-80 dark:border-hairline-dark dark:bg-surface-dark">
          {isLocating ? (
            <ActivityIndicator size="small" color={palette.ink} />
          ) : (
            <Ionicons name="locate-outline" size={14} color={palette.ink} />
          )}
          <Text className="text-xs font-medium text-ink dark:text-ink-dark">Mi ubicación</Text>
        </Pressable>
      </View>

      {locationError && (
        <Text className="text-xs text-danger dark:text-danger-dark">{locationError}</Text>
      )}

      {/* Mapa Leaflet + OpenStreetMap */}
      <View className="h-56 w-full overflow-hidden rounded-lg border border-hairline dark:border-hairline-dark">
        <LeafletWebView
          ref={webViewRef}
          source={{ html: mapHtml }}
          onLoadEnd={() => {
            webViewRef.current?.injectJavaScript(
              `window.updateZone && window.updateZone(${lat}, ${lng}, ${radius}); true;`
            );
          }}
          onMessage={(e: WebViewMessageEvent) => void handleMapMessage(e)}
          javaScriptEnabled
          domStorageEnabled
          nestedScrollEnabled
          originWhitelist={['*']}
          style={{ flex: 1, backgroundColor: palette.canvas }}
        />
      </View>

      {/* Coordenadas actuales (solo lectura en monospace) */}
      <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
        Lat: {lat.toFixed(5)} · Lng: {lng.toFixed(5)}
      </Text>

      {/* Selector de radio permitido */}
      <View className="gap-1.5">
        <Text className="text-xs font-medium text-ink dark:text-ink-dark">Radio permitido</Text>
        <View className="flex-row gap-1.5">
          {RADIUS_PRESETS.map((preset) => {
            const active = radius === preset;
            return (
              <Pressable
                key={preset}
                onPress={() => handleRadiusChange(preset)}
                className={`min-h-[38px] flex-1 items-center justify-center rounded-md border ${
                  active
                    ? 'border-ink bg-primary-bg dark:border-ink-dark dark:bg-primary-bg-dark'
                    : 'border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark'
                }`}>
                <Text
                  className={`font-mono text-xs font-medium ${
                    active
                      ? 'text-primary-text dark:text-primary-text-dark'
                      : 'text-subtext dark:text-subtext-dark'
                  }`}>
                  {preset}m
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Dirección opcional (autocompletada por reverse geocoding, editable) */}
      <View className="gap-1.5">
        <Text className="text-xs font-medium text-ink dark:text-ink-dark">
          Dirección / referencia (opcional)
        </Text>
        <TextInput
          value={address}
          onChangeText={handleAddressChange}
          placeholder="Ej: Facultad, Av. General Flores 420"
          placeholderTextColor={palette.mutedText}
          className="min-h-[44px] rounded-md border border-hairline bg-surface px-3 text-sm text-ink dark:border-hairline-dark dark:bg-surface-dark dark:text-ink-dark"
        />
      </View>
    </View>
  );
}
