import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../hooks/useTheme';

export type IconName = ComponentProps<typeof Ionicons>['name'];
type IconColor = NonNullable<ComponentProps<typeof Ionicons>['color']>;

/**
 * Icono vectorial único de la app. Los iconos son decorativos: el significado
 * lo aporta el texto o `accessibilityLabel` del control que los contiene.
 */
export function Icon({
  name,
  size = 20,
  color,
}: {
  name: IconName;
  size?: number;
  color?: ColorValue;
}) {
  const { colors } = useTheme();
  return (
    <Ionicons
      name={name}
      size={size}
      color={(color ?? colors.text) as IconColor}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}
