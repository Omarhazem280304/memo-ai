import { cpSync, mkdirSync, readdirSync } from 'node:fs';
for (const f of readdirSync('src/renderer')) if (f.endsWith('.html')) cpSync(`src/renderer/${f}`, `dist/renderer/${f}`);
mkdirSync('dist/main', { recursive: true });
cpSync('src/main/computer-use.ps1', 'dist/main/computer-use.ps1');
mkdirSync('dist/renderer/assets', { recursive: true });
cpSync('assets/sprites/girl_spritesheet.png', 'dist/renderer/assets/girl_spritesheet.png');
console.log('copied renderer html');
