import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser } from '@wdio/globals';

const root = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const artifacts = path.join(root, 'e2e', 'artifacts');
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

  // The overlay lets msedgedriver attach to WebView2; VITE_E2E enables the folder-picker seam (see pickFolder.ts).
  onPrepare: () => {
    const build = spawnSync(
      'pnpm',
      ['tauri', 'build', '--debug', '--no-bundle', '--config', 'e2e/tauri.e2e.conf.json'],
      {
        cwd: root,
        stdio: 'inherit',
        shell: true,
        env: { ...process.env, VITE_E2E: '1' },
      },
    );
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

  // CI has no screen to look at: keep what the window showed when a test failed.
  afterTest: async (
    test: { parent: string; title: string },
    _context: unknown,
    result: { passed: boolean },
  ) => {
    if (result.passed) return;
    const name = `${test.parent} ${test.title}`.replace(/[^\w-]+/g, '_').slice(0, 120);
    fs.mkdirSync(artifacts, { recursive: true });
    try {
      await browser.saveScreenshot(path.join(artifacts, `${name}.png`));
      const text = await browser.execute(() => document.body.innerText);
      fs.writeFileSync(path.join(artifacts, `${name}.txt`), text);
    } catch (error) {
      console.error('Could not save the failure snapshot:', error);
    }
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
