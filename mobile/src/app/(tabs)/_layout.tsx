import { Tabs } from 'expo-router/tabs'
import { Box, Images, LayoutDashboard, Map as MapIcon, Sofa } from 'lucide-react-native'
import { useResponsive } from '@/hooks/useResponsive'
import { useTheme } from '@/theme'

/** Navegação principal: abas inferiores (substituem a barra lateral e a barra superior da web). */
export default function TabsLayout() {
  const { colors } = useTheme()
  const { isTablet } = useResponsive()
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTitleStyle: { color: colors.text },
        headerShadowVisible: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        tabBarLabelPosition: isTablet ? 'beside-icon' : 'below-icon',
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Planta',
          headerShown: false,
          tabBarIcon: ({ color, size }) => <MapIcon color={color} size={size} />,
          tabBarButtonTestID: 'tab-plan',
        }}
      />
      <Tabs.Screen
        name="viewer"
        options={{
          title: '3D',
          headerShown: false,
          tabBarIcon: ({ color, size }) => <Box color={color} size={size} />,
          tabBarButtonTestID: 'tab-3d',
        }}
      />
      <Tabs.Screen
        name="library"
        options={{
          title: 'Biblioteca',
          tabBarIcon: ({ color, size }) => <Sofa color={color} size={size} />,
          tabBarButtonTestID: 'tab-library',
        }}
      />
      <Tabs.Screen
        name="photos"
        options={{
          title: 'Fotos',
          tabBarIcon: ({ color, size }) => <Images color={color} size={size} />,
          tabBarButtonTestID: 'tab-photos',
        }}
      />
      <Tabs.Screen
        name="project"
        options={{
          title: 'Projeto',
          tabBarIcon: ({ color, size }) => <LayoutDashboard color={color} size={size} />,
          tabBarButtonTestID: 'tab-project',
        }}
      />
    </Tabs>
  )
}
