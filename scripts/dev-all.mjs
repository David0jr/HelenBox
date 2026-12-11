import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

function launch(label, color, folder) {
  const child = spawn(npmCmd, ['run', 'dev'], {
    cwd: folder,
    stdio: ['inherit', 'pipe', 'pipe'],
    shell: isWin,
  });

  const prefix = `\x1b[${color}m[${label}]\x1b[0m `;

  child.stdout.on('data', (chunk) => {
    const lines = chunk.toString().split(/\r?\n/);
    for (const line of lines) {
      if (line.trim()) process.stdout.write(`${prefix}${line}\n`);
    }
  });

  child.stderr.on('data', (chunk) => {
    const lines = chunk.toString().split(/\r?\n/);
    for (const line of lines) {
      if (line.trim()) process.stderr.write(`${prefix}${line}\n`);
    }
  });

  child.on('exit', (code) => {
    process.stdout.write(`${prefix}encerrado (código ${code ?? 0})\n`);
  });

  return child;
}

console.log('Iniciando HelenBox: Backend (:3333) + Frontend (:5173)...\n');
const backend = launch('BACKEND ', '36', 'backend');
const frontend = launch('FRONTEND', '35', 'frontend');

function shutdown() {
  backend.kill('SIGINT');
  frontend.kill('SIGINT');
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
