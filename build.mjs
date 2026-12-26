// src/ → dist/index.html（1ファイルで動く）
import { build } from 'esbuild'; import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const out = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'esm', write: false });
const code = out.outputFiles[0].text.replaceAll('</script', '<\\/script');
const html = readFileSync('src/page.html', 'utf8').replace('/*MESH*/', () => readFileSync('src/model.bin').toString('base64')).replace('/*CODE*/', () => code);
mkdirSync('dist', { recursive: true }); writeFileSync('dist/index.html', html); console.log('dist/index.html', (html.length / 1e6).toFixed(1), 'MB');
