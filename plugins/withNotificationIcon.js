const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('@expo/config-plugins');

/**
 * Copia assets/images/notification-icon.png hacia res/drawable-xxxhdpi/ic_notification.png
 * durante `expo prebuild` (EAS Build) para que Notifee use un ícono monocromo válido en la barra.
 */
module.exports = function withNotificationIcon(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const projectRoot = cfg.modRequest.projectRoot;
      const sourceIcon = path.join(projectRoot, 'assets', 'images', 'notification-icon.png');
      if (!fs.existsSync(sourceIcon)) {
        console.warn('[withNotificationIcon] No se encontró assets/images/notification-icon.png');
        return cfg;
      }

      const resDir = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res');
      for (const folder of ['drawable', 'drawable-xxxhdpi']) {
        const destDir = path.join(resDir, folder);
        fs.mkdirSync(destDir, { recursive: true });
        fs.copyFileSync(sourceIcon, path.join(destDir, 'ic_notification.png'));
      }

      return cfg;
    },
  ]);
};
