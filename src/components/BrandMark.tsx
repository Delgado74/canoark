import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Ellipse, Path, Polygon, Rect } from 'react-native-svg';
import { fonts, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../hooks/useTheme';

/**
 * Isotipo de CanoArk: canoa taína en ámbar madera resguardando el sol Bitcoin
 * sobre una ola turquesa caribeña. Cuando `rocking` es verdadero (p. ej. al
 * sincronizar), la canoa se mece suavemente.
 */
export function BrandMark({
  size = 40,
  rocking = false,
}: {
  size?: number;
  rocking?: boolean;
}) {
  const { colors } = useThemedStyles(createStyles);
  const tilt = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!rocking) {
      tilt.stopAnimation();
      Animated.timing(tilt, {
        toValue: 0,
        duration: 220,
        useNativeDriver: true,
      }).start();
      return;
    }

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(tilt, {
          toValue: 1,
          duration: 650,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(tilt, {
          toValue: -1,
          duration: 1300,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(tilt, {
          toValue: 0,
          duration: 650,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [rocking, tilt]);

  const rotate = tilt.interpolate({
    inputRange: [-1, 1],
    outputRange: ['-3.5deg', '3.5deg'],
  });

  const height = Math.round(size * (336 / 704));

  return (
    <View style={{ width: size, height }} accessible={false}>
      <Animated.View style={{ transform: [{ rotate }] }}>
        <Svg width={size} height={height} viewBox="160 396 704 336">
          <Path d="M 412 540 A 100 100 0 0 1 612 540 Z" fill="#F7931A" />
          <Path
            d="M 214 442 C 340 560 684 560 810 442 C 770 700 254 700 214 442 Z"
            fill="#E8A33D"
          />
          <Path
            d="M 238 468 C 352 584 672 584 786 468"
            fill="none"
            stroke="#C9822E"
            strokeWidth={10}
            strokeLinecap="round"
          />
          <Path
            d="M 230 680 Q 286 646 342 680 T 456 680 T 569 680 T 682 680 T 794 680"
            fill="none"
            stroke={colors.success}
            strokeWidth={16}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </Animated.View>
    </View>
  );
}

/**
 * Wordmark de CanoArk: «Cano» + la «A» en forma de proa cenital con remo
 * turquesa y detalle taíno + «rk».
 */
export function BrandWordmark({ size = 24 }: { size?: number }) {
  const { colors, styles } = useThemedStyles(createStyles);
  const aHeight = Math.round(size * 1.06);
  const aWidth = Math.round(aHeight * (403 / 424));

  return (
    <View
      style={styles.wordmarkRow}
      accessibilityRole="header"
      accessibilityLabel="CanoArk"
    >
      <Text style={[styles.wordmarkText, { fontSize: size }]}>Cano</Text>
      <Svg
        width={aWidth}
        height={aHeight}
        viewBox="-40 -32 403 424"
        style={styles.aMark}
      >
        <Polygon points="141.0,-9.4 182.0,9.4 20.5,361.4 -20.5,342.6" fill="#E8A33D" />
        <Polygon points="141.0,9.4 182.0,-9.4 343.5,342.6 302.5,361.4" fill="#E8A33D" />
        <Polygon
          points="146.8,-22.0 176.2,-22.0 182.0,-9.4 161.5,54.0 141.0,-9.4"
          fill="#E8A33D"
        />
        <Rect x={-8} y={246.4} width={339} height={35} rx={17.5} fill={colors.success} />
        <Ellipse cx={-8} cy={263.9} rx={26} ry={23} fill={colors.success} />
        <Ellipse cx={331} cy={263.9} rx={26} ry={23} fill={colors.success} />
        <Polygon
          points="161.5,56.3 142.1,98.6 180.9,98.6"
          fill="none"
          stroke={colors.success}
          strokeWidth={7}
          strokeLinejoin="round"
        />
        <Polygon
          points="161.5,72.2 151.8,93.3 171.2,93.3"
          fill="none"
          stroke={colors.success}
          strokeWidth={5}
          strokeLinejoin="round"
        />
      </Svg>
      <Text style={[styles.wordmarkText, { fontSize: size }]}>rk</Text>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wordmarkRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    wordmarkText: {
      color: colors.text,
      fontFamily: fonts.sans,
      fontWeight: '700',
      letterSpacing: -0.4,
    },
    aMark: {
      marginHorizontal: -1,
      marginBottom: -1,
    },
  });
