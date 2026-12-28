// Monta o app Android (APK) e o deixa em release/, de onde o servidor publica. Precisa do Android SDK e do JDK 21: veja o README.
// `npm run android` só monta; `npm run android -- --nova "O que mudou"` aumenta a versão: é o que faz os celulares pedirem para atualizar.
import { execSync } from 'node:child_process';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';

const INFO = 'release/app.json', APK = 'release/chuva-sp.apk';
const server = process.env.VITE_SERVER || 'https://chuva-santos.onrender.com';
const i = process.argv.indexOf('--nova');
if (i > 0) {
  const notes = process.argv[i + 1];
  if (!notes) throw new Error('Diga o que mudou: npm run android -- --nova "O que mudou"');
  const code = JSON.parse(readFileSync(INFO, 'utf8')).code + 1;
  writeFileSync(INFO, `${JSON.stringify({ code, name: `1.${code}`, notes }, null, 2)}\n`);
}
console.log(`[android] servidor: ${server}`);
const run = (command, cwd = '.') => execSync(command, { cwd, stdio: 'inherit', env: { ...process.env, VITE_SERVER: server } });
run('npx vite build');
run('npx cap sync android');
run(process.platform === 'win32' ? '.\\gradlew.bat assembleDebug' : './gradlew assembleDebug', 'android');
// o APK de teste (servidor local) não vai para release/
if (!process.env.VITE_SERVER) copyFileSync('android/app/build/outputs/apk/debug/app-debug.apk', APK);
console.log(`[android] pronto: ${process.env.VITE_SERVER ? 'android/app/build/outputs/apk/debug/app-debug.apk' : APK}`);
