import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const exe = process.platform === 'win32' ? 'taleward.exe' : 'taleward';

let tauriDriver: ChildProcess | undefined;
let exiting = false;

export const config = {
  host: '127.0.0.1',
  port: 4444,
  specs: ['./specs/**/*.e2e.ts'],
  maxInstances: 1,
  capabilities: [
    {
      maxInstances: 1,
      'tauri:options': { application: path.join(root, 'src-tauri', 'target', 'debug', exe) },
    },
  ],
  reporters: ['spec'],
  framework: 'mocha',
  mochaOpts: { ui: 'bdd', timeout: 120_000 },

  // The frontend is built with the E2E folder-picker seam enabled (see pickFolder.ts).
  onPrepare: () => {
    const build = spawnSync('pnpm', ['tauri', 'build', '--debug', '--no-bundle'], {
      cwd: root,
      stdio: 'inherit',
      shell: true,
      env: { ...process.env, VITE_E2E: '1' },
    });
    if (build.status !== 0) throw new Error('App build failed');
  },

  beforeSession: () => {
    const driver = path.join(os.homedir(), '.cargo', 'bin', 'tauri-driver');
    tauriDriver = spawn(driver, [], { stdio: [null, process.stdout, process.stderr] });
    tauriDriver.on('error', (error) => {
      console.error('tauri-driver error:', error);
      process.exit(1);
    });
    tauriDriver.on('exit', (code) => {
      if (!exiting) {
        console.error('tauri-driver exited with code:', code);
        process.exit(1);
      }
    });
  },

  afterSession: () => closeTauriDriver(),
};

function closeTauriDriver() {
  exiting = true;
  tauriDriver?.kill();
}

for (const signal of ['exit', 'SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) {
  process.on(signal, () => {
    closeTauriDriver();
    process.exit();
  });
}
