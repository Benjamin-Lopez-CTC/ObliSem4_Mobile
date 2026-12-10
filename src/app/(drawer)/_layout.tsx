import React from "react";
import { Drawer } from 'expo-router/drawer';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppDrawerContent } from '@/components/AppDrawerContent';
import { ScreenTransition } from '@/components/MotionPrimitives';
import { useAppTheme } from "@/context/ThemeContext";
import { tokens } from "@/theme/tokens";

function renderDrawerContent(props: React.ComponentProps<typeof AppDrawerContent>) {
    return <AppDrawerContent {...props} />;
}

export default function DrawerLayout() {
    const { isDark } = useAppTheme();
    const insets = useSafeAreaInsets();
    const palette = isDark ? tokens.themes.dark : tokens.themes.light;

    return (
        <Drawer
            drawerContent={renderDrawerContent}
            screenLayout={({ navigation, children }) => (
                <ScreenTransition navigation={navigation}>{children}</ScreenTransition>
            )}
            screenOptions={{
                drawerType: 'front',
                swipeEdgeWidth: 40,
                swipeMinDistance: 15,
                overlayColor: palette.scrim,
                headerShown: true,
                headerStyle: {
                    backgroundColor: palette.surface,
                    borderBottomWidth: 1,
                    borderBottomColor: palette.hairline,
                    elevation: 0,
                    shadowOpacity: 0,
                },
                headerTintColor: palette.ink,
                headerTitleStyle: {
                    fontSize: 16,
                    fontWeight: 600,
                },
                drawerStyle: {
                    backgroundColor: palette.surface,
                    width: 280,
                    borderRightWidth: 1,
                    borderRightColor: palette.hairline,
                },
                sceneStyle: {
                    backgroundColor: palette.canvas,
                    paddingBottom: insets.bottom,
                },
            }}>
            <Drawer.Screen name="index" options={{ title: 'Panel' }} />
            <Drawer.Screen name="tasks" options={{ title: 'Todas las tareas' }} />
            <Drawer.Screen name="calendar" options={{ title: 'Calendario' }} />
            <Drawer.Screen name="projects/index" options={{ title: 'Proyectos' }} />
            <Drawer.Screen name="projects/[id]" options={{ title: 'Detalle de proyecto' }} />
            <Drawer.Screen name="history" options={{ title: 'Historial' }} />
            <Drawer.Screen name="trash" options={{ title: 'Papelera' }} />
            <Drawer.Screen name="admin" options={{ title: 'Administración' }} />
        </Drawer>
    )
}