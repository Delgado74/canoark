import { Card, Paragraph, SectionLabel } from '../../components/ui';
import { SettingsScreen } from '../../components/SettingsScreen';
import { t } from '../../lib/i18n';

export default function NotificationsSettingsScreen() {
  return (
    <SettingsScreen title={t("Notificaciones")}>
      <SectionLabel>{t("Dirección Lightning")}</SectionLabel>
      <Card>
        <Paragraph muted>
          {t("Puedes generar una factura para un importe concreto o compartir tu Lightning Address. Las facturas pueden llegar incluso si la app está cerrada; para recibir con tu Lightning Address, la billetera debe permanecer abierta y escuchando pagos.")}
        </Paragraph>
      </Card>

      <SectionLabel>{t("Notificaciones push")}</SectionLabel>
      <Card>
        <Paragraph muted>
          {t("Las notificaciones push todavía no están disponibles. Cuando lleguen, avisarán de pagos recibidos y de otros eventos de la billetera aunque la app esté cerrada.")}
        </Paragraph>
      </Card>
    </SettingsScreen>
  );
}
