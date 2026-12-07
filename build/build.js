const path = require('path');
const fs = require('fs');

const tauriSrcPath = path.join(__dirname, '..', 'src-tauri');
const tauriAssetsPath = path.join(tauriSrcPath, 'assets');
const tauriIconsPath = path.join(tauriSrcPath, 'icons');

const copyIcon = (isDev) => {

  const devIconPath = path.join(tauriAssetsPath, 'debug_icon.icns');
  const releaseIconPath = path.join(tauriAssetsPath, 'icon.icns');
  const disIconPath = path.join(tauriIconsPath, 'icon.icns');

  if (fs.existsSync(disIconPath)) {
    fs.rmSync(disIconPath);
  }

  if (isDev) {
    fs.cpSync(devIconPath, disIconPath);
  } else {
    fs.cpSync(releaseIconPath, disIconPath);
  }
}

const run = (isDev = false) => {
  copyIcon(isDev);
}

module.exports = run;
