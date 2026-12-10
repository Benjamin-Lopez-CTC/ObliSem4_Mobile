import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { WebView, type WebViewProps } from 'react-native-webview';
import { useAppTheme } from '@/context/ThemeContext';
import { tokens } from '@/theme/tokens';

type WebViewHandle = { injectJavaScript: (script: string) => void };
const LeafletWebView = WebView as unknown as React.ComponentType<
  WebViewProps & { ref?: React.Ref<WebViewHandle> }
>;

interface ZoneMapPreviewProps {
  latitude: number;
  longitude: number;
  radiusMeters: number;
  accentColor?: string;
  height?: number;
}

export function ZoneMapPreview({
  latitude,
  longitude,
  radiusMeters,
  accentColor = tokens.accents.blue.solid,
  height = 180,
}: ZoneMapPreviewProps) {
  const { isDark } = useAppTheme();
  const palette = isDark ? tokens.themes.dark : tokens.themes.light;

  const webViewRef = useRef<WebViewHandle>(null);
  const [isLoading, setIsLoading] = useState(true);

  const safeRadius = radiusMeters > 0 ? radiusMeters : 100;

  // Actualiza posición y radio sin recrear el WebView si cambia la tarea abierta
  useEffect(() => {
    webViewRef.current?.injectJavaScript(
      `window.setPreviewZone && window.setPreviewZone(${latitude}, ${longitude}, ${safeRadius}, '${accentColor}'); true;`
    );
  }, [latitude, longitude, safeRadius, accentColor]);

  // Mapa Leaflet de solo lectura: desactiva arrastre para no interferir con el ScrollView padre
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
            var map = L.map('map', {
              zoomControl: true,
              dragging: false,
              touchZoom: false,
              scrollWheelZoom: false,
              boxZoom: false,
              keyboard: false
            }).setView([${latitude}, ${longitude}], 15);

            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
              maxZoom: 19,
              attribution: '&copy; OpenStreetMap'
            }).addTo(map);

            var marker = L.marker([${latitude}, ${longitude}]).addTo(map);
            var circle = L.circle([${latitude}, ${longitude}], {
              radius: ${safeRadius},
              color: '${accentColor}',
              fillColor: '${accentColor}',
              fillOpacity: 0.16,
              weight: 1.5
            }).addTo(map);

            map.fitBounds(circle.getBounds(), { padding: [22, 22], maxZoom: 16 });

            window.setPreviewZone = function(newLat, newLng, newRadius, newColor) {
              marker.setLatLng([newLat, newLng]);
              circle.setLatLng([newLat, newLng]);
              circle.setRadius(newRadius);
              if (newColor) {
                circle.setStyle({ color: newColor, fillColor: newColor });
              }
              map.fitBounds(circle.getBounds(), { padding: [22, 22], maxZoom: 16 });
            };
          </script>
        </body>
      </html>`,
    []
  );

  return (
    <View
      className="w-full overflow-hidden rounded-lg border border-hairline dark:border-hairline-dark"
      style={{ height, backgroundColor: palette.canvas }}>
      <LeafletWebView
        ref={webViewRef}
        source={{ html: mapHtml }}
        onLoadEnd={() => {
          setIsLoading(false);
          webViewRef.current?.injectJavaScript(
            `window.setPreviewZone && window.setPreviewZone(${latitude}, ${longitude}, ${safeRadius}, '${accentColor}'); true;`
          );
        }}
        javaScriptEnabled
        domStorageEnabled
        originWhitelist={['*']}
        style={{ flex: 1, backgroundColor: palette.canvas }}
      />

      {isLoading ? (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: palette.canvas,
            },
          ]}>
          <ActivityIndicator size="small" color={palette.subtext} />
        </View>
      ) : null}
    </View>
  );
}
