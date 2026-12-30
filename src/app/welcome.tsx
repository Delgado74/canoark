import { Image, StyleSheet, Text, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { Badge, Button, Notice, Screen } from '../components/ui';
import { HelpTip } from '../components/HelpTip';
import { Icon, type IconName } from '../components/Icon';
import { spacing, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../hooks/useTheme';
import { useWallet } from '../hooks/useWallet';import { t } from "../lib/i18n";

function Bullet({
  icon,
  title,
  text




}: {icon: IconName;title: string;text: string;}) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <View style={styles.bullet}>
      <View style={styles.bulletIcon}>
        <Icon name={icon} size={20} color={colors.primary} />
      </View>
      <View style={styles.bulletBody}>
        <View style={styles.bulletTitleRow}>
          <Text style={styles.bulletTitle}>{title}</Text>
          <HelpTip text={text} title={title} />
        </View>
      </View>
    </View>);

}

export default function WelcomeScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const { status, network } = useWallet();

  if (status === 'unlocked') return <Redirect href="/(tabs)" />;
  if (status === 'locked') return <Redirect href="/unlock" />;

  return (
    <Screen>
      <View style={styles.hero}>
        <Image
          source={require('../../assets/icon.png')}
          style={styles.logo}
          resizeMode="cover"
          accessibilityLabel={t("Icono de CanoArk")}
        />
        <Text style={styles.title} accessibilityRole="header">
          CanoArk
        </Text>
        <HelpTip
          text={t("Billetera Arkade sin custodia para Bitcoin y Lightning, con tus llaves siempre en este dispositivo.")}
          title="CanoArk"
        />
        <Badge label={network.label} tone="primary" />
      </View>

      <View style={styles.bullets}>
        <Bullet
          icon="flash-outline"
          title={t("Pagos dentro de Arkade")}
          text={t("Al enviar a una dirección Arkade, el destinatario puede recibir sin esperar confirmaciones de Bitcoin.")}
        />
        <Bullet
          icon="key-outline"
          title={t("Tus llaves, tu billetera")}
          text={t("CanoArk cifra la frase de recuperación en este dispositivo. Guárdala fuera del teléfono y nunca la compartas.")}
        />
        <Bullet
          icon="layers-outline"
          title={t("Salidas virtuales")}
          text={t("Tus sats viven dentro de Arkade como salidas virtuales: se gastan al instante y se liquidan en Bitcoin por lotes.")}
        />
        <Bullet
          icon="globe-outline"
          title={t("Lightning y onchain")}
          text={t("Paga facturas Lightning con solvers. Para enviar bitcoin onchain, CanoArk coordina una salida con el operador; para recibirlo, usa tu dirección de depósito.")}
        />
      </View>

      <View style={styles.actions}>
        <Button
          title={t("Crear billetera")}
          onPress={() => router.push('/create')}
        />
        <Button
          title={t("Ya tengo una billetera")}
          variant="secondary"
          onPress={() => router.push('/restore')}
        />
      </View>

      <Notice tone="info">
        {network.isMainnet ? t("Esta compilación usa Bitcoin mainnet: son fondos reales. Verifica direcciones y comisiones.") : t("Esta compilación usa Mutinynet: bitcoin de prueba. No envíes fondos reales a estas direcciones.")

        }
      </Notice>

      <Text style={styles.footnote}>{t("Al continuar aceptas que CanoArk es software experimental y que eres el único responsable de tu frase de recuperación.")}


      </Text>
    </Screen>);

}

const createStyles = (colors: ThemeColors) =>
StyleSheet.create({
  hero: {
    alignItems: 'center',
    gap: spacing.md,
    paddingTop: spacing.lg
  },
  logo: {
    width: 104,
    height: 104,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: colors.border
  },
  title: {
    color: colors.text,
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.5
  },
  subtitle: {
    color: colors.textMuted,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    maxWidth: 340
  },
  bullets: {
    gap: spacing.sm
  },
  bullet: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.md
  },
  bulletIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceAlt
  },
  bulletBody: {
    flex: 1,
    gap: 2
  },
  bulletTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs
  },
  bulletTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700'
  },
  bulletText: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 18
  },
  actions: {
    gap: spacing.sm
  },
  footnote: {
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center'
  }
});
