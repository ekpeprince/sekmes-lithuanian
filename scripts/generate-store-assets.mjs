/**
 * Generates flagship store-ready icon & splash source PNGs in `assets/`
 * for `@capacitor/assets` using LabasApp's brand icon (`public/icons/icon-512.png`).
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const assetsDir = path.join(root, 'assets');
const sourceIconPath = path.join(root, 'public', 'icons', 'icon-512.png');

const EMERALD_HEX = '#059669';
const DARK_SLATE_HEX = '#0F172A';

async function main() {
  if (!fs.existsSync(sourceIconPath)) {
    throw new Error(`Source icon not found at ${sourceIconPath}`);
  }
  fs.mkdirSync(assetsDir, { recursive: true });

  // 1. assets/icon-only.png (1024x1024, NO transparency for iOS App Store)
  await sharp(sourceIconPath)
    .resize(1024, 1024, { fit: 'cover' })
    .flatten({ background: EMERALD_HEX })
    .png({ compressionLevel: 9 })
    .toFile(path.join(assetsDir, 'icon-only.png'));
  console.log('✓ Created assets/icon-only.png (1024x1024, opaque)');

  // 2. assets/icon-background.png (1024x1024, solid Emerald #059669)
  await sharp({
    create: {
      width: 1024,
      height: 1024,
      channels: 3,
      background: EMERALD_HEX,
    },
  })
    .png({ compressionLevel: 9 })
    .toFile(path.join(assetsDir, 'icon-background.png'));
  console.log('✓ Created assets/icon-background.png (1024x1024, #059669)');

  // 3. assets/icon-foreground.png (1024x1024, centered with Android adaptive icon safe-zone padding)
  const fgMark = await sharp(sourceIconPath)
    .resize(660, 660, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();

  await sharp({
    create: {
      width: 1024,
      height: 1024,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{ input: fgMark, gravity: 'center' }])
    .png({ compressionLevel: 9 })
    .toFile(path.join(assetsDir, 'icon-foreground.png'));
  console.log('✓ Created assets/icon-foreground.png (1024x1024, adaptive safe zone)');

  // Rounded crisp brand mark for Splash screens (680x680)
  const splashMarkRaw = await sharp(sourceIconPath)
    .resize(680, 680, { fit: 'cover' })
    .png()
    .toBuffer();

  const roundedMask = Buffer.from(
    `<svg width="680" height="680"><rect x="0" y="0" width="680" height="680" rx="156" ry="156" fill="#fff"/></svg>`
  );

  const splashMark = await sharp(splashMarkRaw)
    .composite([{ input: roundedMask, blend: 'dest-in' }])
    .png()
    .toBuffer();

  // 4. assets/splash.png (2732x2732, centered mark on Emerald #059669)
  await sharp({
    create: {
      width: 2732,
      height: 2732,
      channels: 3,
      background: EMERALD_HEX,
    },
  })
    .composite([{ input: splashMark, gravity: 'center' }])
    .png({ compressionLevel: 9 })
    .toFile(path.join(assetsDir, 'splash.png'));
  console.log('✓ Created assets/splash.png (2732x2732, #059669)');

  // 5. assets/splash-dark.png (2732x2732, centered mark on Dark Slate #0F172A)
  await sharp({
    create: {
      width: 2732,
      height: 2732,
      channels: 3,
      background: DARK_SLATE_HEX,
    },
  })
    .composite([{ input: splashMark, gravity: 'center' }])
    .png({ compressionLevel: 9 })
    .toFile(path.join(assetsDir, 'splash-dark.png'));
  console.log('✓ Created assets/splash-dark.png (2732x2732, #0F172A)');
}

main().catch((err) => {
  console.error('Asset generation failed:', err);
  process.exit(1);
});
