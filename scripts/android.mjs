// Monta o app Android (APK de teste) apontando para este PC. Precisa do Android SDK e do JDK 21: veja o README.
import { execSync } from 'node:child_process';
import { networkInterfaces } from 'node:os';

const port = process.env.PORT || 8787;
const lan = Object.values(networkInterfaces()).flat().find((n) => n.family === 'IPv4' && !n.internal && /^(192\.168|10)\./.test(n.address))?.address;
const server = process.env.VITE_SERVER || (lan ? `http://${lan}:${port}` : '');
console.log(`[android] endereço do PC: ${server || 'não achei; digite no app'}`);
const run = (command, cwd = '.') => execSync(command, { cwd, stdio: 'inherit', env: { ...process.env, VITE_SERVER: server } });
run('npx vite build');
run('npx cap sync android');
run(process.platform === 'win32' ? '.\\gradlew.bat assembleDebug' : './gradlew assembleDebug', 'android');
console.log('[android] pronto: android/app/build/outputs/apk/debug/app-debug.apk');
