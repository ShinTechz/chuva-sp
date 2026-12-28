// Sobe API e front juntos, sem dependência extra. Para mexer na API com reinício automático: npm run dev:server. Ctrl+C encerra os dois.
import { spawn } from 'node:child_process';

const run = (name, command) => {
  const p = spawn(command, { stdio: 'inherit', shell: true });
  p.on('exit', (code) => { console.log(`[${name}] saiu (${code})`); process.exit(code ?? 0); });
  return p;
};
const procs = [run('api', 'node server/index.js'), run('web', 'npx vite')];
const stop = () => { for (const p of procs) p.kill(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
