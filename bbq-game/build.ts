// Bundles the game into one self-contained play.html that opens with a double click.
import { watch } from 'node:fs';

async function build() {
  const out = await Bun.build({ entrypoints: ['src/main.js'], minify: true, target: 'browser' });
  if (!out.success) { console.error(out.logs.join('\n')); return false; }
  const js = (await out.outputs[0].text()).replaceAll('</script', '<\\/script');
  const faces = [['Karantina', 'karantina', 700], ['Rubik', 'rubik', 500], ['Rubik', 'rubik', 700]] as const;
  let css = '';
  for (const [family, id, weight] of faces) for (const [set, range] of [['latin', 'U+0-2FF,U+2000-206F'], ['hebrew', 'U+590-5FF,U+20AA,U+FB1D-FB4F']]) {
    const f = Buffer.from(await Bun.file(`node_modules/@fontsource/${id}/files/${id}-${set}-${weight}-normal.woff2`).arrayBuffer()).toString('base64');
    css += `@font-face{font-family:${family};font-weight:${weight};unicode-range:${range};src:url(data:font/woff2;base64,${f}) format("woff2")}\n`;
  }
  css += await Bun.file('src/style.css').text();
  const html = (await Bun.file('index.html').text()).replace('/*CSS*/', () => css).replace('/*JS*/', () => js);
  await Bun.write('play.html', html);
  console.log(`play.html ${(html.length / 1024).toFixed(0)} KB`);
  return true;
}
const ok = await build();
if (process.argv.includes('--serve')) {
  Bun.serve({ hostname: '127.0.0.1', port: 5199, fetch: () => new Response(Bun.file('play.html'), { headers: { 'cache-control': 'no-store' } }) });
  console.log('http://localhost:5199');
  let timer: Timer; for (const p of ['src', 'index.html']) watch(p, () => { clearTimeout(timer); timer = setTimeout(build, 150); });
} else if (!ok) process.exit(1);
