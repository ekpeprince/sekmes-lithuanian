/**
 * Patches generated Capacitor native projects (`ios/App/App/Info.plist` and
 * `android/app/src/main/AndroidManifest.xml`) with the mandatory microphone and
 * speech recognition permissions required for Aistė's live voice tutor.
 *
 * Run right after `npx cap add ios` / `npx cap add android`:
 *   node scripts/apply-native-permissions.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

// 1. Patch iOS Info.plist
const iosPlistPath = path.join(root, 'ios', 'App', 'App', 'Info.plist');
if (fs.existsSync(iosPlistPath)) {
  let plist = fs.readFileSync(iosPlistPath, 'utf8');
  const iosAdditions = [
    {
      key: 'NSMicrophoneUsageDescription',
      value:
        'LabasApp uses your microphone for live Lithuanian speaking practice and NŠA oral exam simulations with Aistė.',
    },
    {
      key: 'NSSpeechRecognitionUsageDescription',
      value:
        'LabasApp uses speech recognition to transcribe your Lithuanian pronunciation and provide real-time feedback.',
    },
  ];

  let modified = false;
  for (const entry of iosAdditions) {
    if (!plist.includes(`<key>${entry.key}</key>`)) {
      const snippet = `\t<key>${entry.key}</key>\n\t<string>${entry.value}</string>\n</dict>`;
      plist = plist.replace(/<\/dict>\s*<\/plist>/, `${snippet}\n</plist>`);
      modified = true;
    }
  }

  if (modified) {
    fs.writeFileSync(iosPlistPath, plist, 'utf8');
    console.log('✓ Patched ios/App/App/Info.plist with Microphone & Speech permissions.');
  } else {
    console.log('✓ ios/App/App/Info.plist already contains Microphone & Speech permissions.');
  }
} else {
  console.log('ℹ ios/App/App/Info.plist not found yet. Run "npx cap add ios" then re-run this script.');
}

// 2. Patch Android AndroidManifest.xml
const androidManifestPath = path.join(
  root,
  'android',
  'app',
  'src',
  'main',
  'AndroidManifest.xml'
);
if (fs.existsSync(androidManifestPath)) {
  let manifest = fs.readFileSync(androidManifestPath, 'utf8');
  const permissions = [
    '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
    '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
  ];

  let modified = false;
  for (const perm of permissions) {
    if (!manifest.includes(perm)) {
      manifest = manifest.replace(
        /<manifest([^>]*)>/,
        `<manifest$1>\n    ${perm}`
      );
      modified = true;
    }
  }

  if (modified) {
    fs.writeFileSync(androidManifestPath, manifest, 'utf8');
    console.log('✓ Patched android/app/src/main/AndroidManifest.xml with RECORD_AUDIO permissions.');
  } else {
    console.log('✓ AndroidManifest.xml already contains RECORD_AUDIO permissions.');
  }
} else {
  console.log('ℹ AndroidManifest.xml not found yet. Run "npx cap add android" then re-run this script.');
}
