import { Button, Paragraph } from '../../components/ui';
import { SettingsScreen } from '../../components/SettingsScreen';
import { openExternalUrl } from '../../lib/device';
import { t } from '../../lib/i18n';

const REPO_URL = 'https://github.com/Delgado74/canoark';

export default function SupportSettingsScreen() {
  return (
    <SettingsScreen title={t("Soporte")}>
      <Paragraph muted>{t("Reporta problemas o consulta el código fuente en GitHub.")}</Paragraph>
      <Button
        title={t("Abrir GitHub")}
        variant="secondary"
        onPress={() => {
          void openExternalUrl(REPO_URL);
        }}
      />
    </SettingsScreen>
  );
}
