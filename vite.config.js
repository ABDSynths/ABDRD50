import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { createSynthViteConfig } from '../ABDShared/Components/StandaloneHost/createSynthViteConfig.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(createSynthViteConfig({
  synthRoot: __dirname,
  devPort: 5355,
  bankModelId: 'roland-d50',
  sharedAssets: [
    'models/roland-d50.webp', 'models/thumbs/roland-d50.webp', 'models/roland-d550.webp',
    'fx/models/roland_tone_eq.webp', 'fx/models/roland_multi_chorus.webp',
    'fx/models/roland_boss_reverb.webp', 'fx/models/roland_mt32_reverb.webp',
    'fx/models/thumbs/roland_tone_eq.webp', 'fx/models/thumbs/roland_multi_chorus.webp',
    'fx/models/thumbs/roland_boss_reverb.webp', 'fx/models/thumbs/roland_mt32_reverb.webp',
    'backgrounds/bg_tile512.webp', 'bender.png',
  ],
  extraBanks: [{ src: 'Tests/fixtures/Roland_D50.abdbank', dest: 'Roland_D50.abdbank' }],
}));
