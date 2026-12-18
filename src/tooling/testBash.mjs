import { existsSync } from 'node:fs';
import path from 'node:path';

// System32's bash.exe starts WSL and does not run our Windows fixtures.
function shell() {
  if (process.env.GEV_TEST_BASH) return process.env.GEV_TEST_BASH;
  if (process.platform !== 'win32') return 'bash';
  const roots = [
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs'),
  ];
  for (const root of roots.filter(Boolean)) {
    const file = path.join(root, 'Git', 'bin', 'bash.exe');
    if (existsSync(file)) return file;
  }
  throw new Error('Install Git Bash or set GEV_TEST_BASH to its executable.');
}

export const testBash = shell();
