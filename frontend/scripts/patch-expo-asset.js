const fs = require('fs');
const path = require('path');

const targetPath = path.join(__dirname, '..', 'node_modules', 'expo-asset', 'build', 'ExpoAsset.js');

if (fs.existsSync(targetPath)) {
  let content = fs.readFileSync(targetPath, 'utf8');
  if (content.includes("requireNativeModule('ExpoAsset')")) {
    content = content.replace(
      "import { requireNativeModule } from 'expo-modules-core';",
      "import { requireOptionalNativeModule } from 'expo-modules-core';"
    );
    content = content.replace(
      "const AssetModule = requireNativeModule('ExpoAsset');",
      "const AssetModule = requireOptionalNativeModule('ExpoAsset');"
    );
    fs.writeFileSync(targetPath, content, 'utf8');
    console.log('Successfully patched ExpoAsset.js for Expo Go compatibility.');
  }
}
