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

// 3. Enforce single-source Capacitor SPM dependency across plugins & clear stale Package.resolved
const packageResolvedPath = path.join(
  root,
  'ios',
  'App',
  'App.xcodeproj',
  'project.xcworkspace',
  'xcshareddata',
  'swiftpm',
  'Package.resolved'
);
if (fs.existsSync(packageResolvedPath)) {
  fs.rmSync(packageResolvedPath, { force: true });
  console.log('✓ Removed stale iOS SPM Package.resolved.');
}

// 3b. Ensure CapApp-SPM enables the Google Sign-In trait and links FirebaseCore + FirebaseMessaging
const capAppSpmPath = path.join(root, 'ios', 'App', 'CapApp-SPM', 'Package.swift');
if (fs.existsSync(capAppSpmPath)) {
  let spm = fs.readFileSync(capAppSpmPath, 'utf8');
  let spmModified = false;

  if (spm.includes('// swift-tools-version: 5.9')) {
    spm = spm.replace('// swift-tools-version: 5.9', '// swift-tools-version: 6.1');
    spmModified = true;
  }

  const authPkgNoTrait =
    '.package(name: "CapacitorFirebaseAuthentication", path: "../../../node_modules/@capacitor-firebase/authentication")';
  const authPkgWithTrait =
    '.package(name: "CapacitorFirebaseAuthentication", path: "../../../node_modules/@capacitor-firebase/authentication", traits: ["Google"])';
  if (spm.includes(authPkgNoTrait) && !spm.includes(authPkgWithTrait)) {
    spm = spm.replace(authPkgNoTrait, authPkgWithTrait);
    spmModified = true;
  }

  if (!spm.includes('firebase-ios-sdk.git')) {
    spm = spm.replace(
      'dependencies: [\n',
      'dependencies: [\n        .package(url: "https://github.com/firebase/firebase-ios-sdk.git", from: "13.3.0"),\n'
    );
    spmModified = true;
  }

  if (!spm.includes('name: "FirebaseMessaging"')) {
    spm = spm.replace(
      '.product(name: "Capacitor", package: "capacitor-ios"),',
      '.product(name: "Capacitor", package: "capacitor-ios"),\n                .product(name: "FirebaseCore", package: "firebase-ios-sdk"),\n                .product(name: "FirebaseMessaging", package: "firebase-ios-sdk"),'
    );
    spmModified = true;
  }

  if (spmModified) {
    fs.writeFileSync(capAppSpmPath, spm, 'utf8');
    console.log('✓ Patched ios/App/CapApp-SPM/Package.swift with Google trait & FirebaseMessaging.');
  } else {
    console.log('✓ ios/App/CapApp-SPM/Package.swift already configured.');
  }
}

const capacitorScopeDir = path.join(root, 'node_modules', '@capacitor');
if (fs.existsSync(capacitorScopeDir)) {
  for (const entry of fs.readdirSync(capacitorScopeDir)) {
    if (entry === 'ios' || entry === 'core' || entry === 'cli' || entry === 'android' || entry === 'assets') {
      continue;
    }
    const pkgSwift = path.join(capacitorScopeDir, entry, 'Package.swift');
    if (!fs.existsSync(pkgSwift)) continue;
    let swiftContent = fs.readFileSync(pkgSwift, 'utf8');
    const updated = swiftContent
      .replace(
        /\.package\(\s*url:\s*"https:\/\/github\.com\/ionic-team\/capacitor(?:-swift-pm)?(?:\.git)?\/?"[^)]*\)/gi,
        '.package(name: "capacitor-ios", path: "../ios")'
      )
      .replace(/package:\s*"(?:capacitor|capacitor-swift-pm)"/gi, 'package: "capacitor-ios"');

    if (updated !== swiftContent) {
      fs.writeFileSync(pkgSwift, updated, 'utf8');
      console.log(`✓ Rewrote @capacitor/${entry}/Package.swift to local capacitor-ios path.`);
    }
  }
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
