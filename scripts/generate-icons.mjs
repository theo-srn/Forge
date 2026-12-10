// Génère les icônes de la PWA dans public/ à partir d'un dessin SVG unique.
// Usage : npm run icons
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const OUT = new URL('../public/', import.meta.url);
const BG = '#0d0e10';
const ACCENT = '#ff6b2c';

/** Haltère inclinée, centrée dans un carré de 512. */
function glyph(scale) {
  return `
  <g transform="translate(256 256) scale(${scale}) rotate(-35) translate(-256 -256)" fill="${ACCENT}">
    <rect x="136" y="240" width="240" height="32" rx="8"/>
    <rect x="148" y="162" width="52" height="188" rx="16"/>
    <rect x="312" y="162" width="52" height="188" rx="16"/>
    <rect x="100" y="194" width="40" height="124" rx="14"/>
    <rect x="372" y="194" width="40" height="124" rx="14"/>
    <rect x="74" y="234" width="20" height="44" rx="8"/>
    <rect x="418" y="234" width="20" height="44" rx="8"/>
  </g>`;
}

function svg({ radius, scale }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${radius}" fill="${BG}"/>${glyph(scale)}
</svg>
`;
}

const rounded = svg({ radius: 112, scale: 1 });
// Icône « maskable » : fond plein cadre, dessin dans la zone de sécurité centrale.
const maskable = svg({ radius: 0, scale: 0.8 });
// iOS arrondit lui-même les coins : fond plein cadre.
const apple = svg({ radius: 0, scale: 0.92 });

async function png(source, size, name) {
  await sharp(Buffer.from(source), { density: 300 }).resize(size, size).png().toFile(fileURLToPath(new URL(name, OUT)));
  console.log('✓', name);
}

await mkdir(OUT, { recursive: true });
await writeFile(new URL('icon.svg', OUT), rounded);
console.log('✓ icon.svg');
await png(rounded, 64, 'pwa-64x64.png');
await png(rounded, 192, 'pwa-192x192.png');
await png(rounded, 512, 'pwa-512x512.png');
await png(maskable, 512, 'maskable-icon-512x512.png');
await png(apple, 180, 'apple-touch-icon-180x180.png');
