import puppeteer from 'puppeteer';
import { spawn } from 'node:child_process';

const port = Number(process.argv[2] ?? 4173);
const timeoutMs = Number(process.argv[3] ?? 15000);
const targetUrl = `http://127.0.0.1:${port}`;

const errors = [];
const warnings = [];

function startServer(portNumber) {
  return new Promise((resolve, reject) => {
    let resolved = false;
    const server = spawn('live-server', [`--no-browser`, `--port=${portNumber}`], {
      cwd: process.cwd(),
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });

    const onReady = (data) => {
      const text = data.toString();
      if (!resolved && text.includes('Serving')) {
        resolved = true;
        server.stdout.off('data', onReady);
        resolve(server);
      }
    };

    server.stdout.on('data', onReady);
    server.stderr.on('data', (data) => {
      if (!resolved) {
        reject(new Error(`live-server stderr: ${data.toString()}`));
      }
    });
    server.on('error', reject);
    server.on('exit', (code) => {
      if (!resolved) {
        reject(new Error(`live-server exited with code ${code}`));
      }
    });
  });
}

async function stopServer(serverProcess) {
  return new Promise((resolve) => {
    serverProcess.once('exit', () => resolve());
    serverProcess.kill();
    setTimeout(resolve, 2000);
  });
}

const serverProcess = await startServer(port);
const browser = await puppeteer.launch({ headless: true });

try {
  const page = await browser.newPage();

  page.on('console', (message) => {
    const entry = {
      type: message.type(),
      text: message.text(),
      location: message.location(),
    };
    if (message.type() === 'error') {
      errors.push(entry);
    } else if (message.type() === 'warning') {
      warnings.push(entry);
    }
  });

  page.on('pageerror', (error) => {
    errors.push({ type: 'pageerror', text: error.message, stack: error.stack });
  });

  await page.goto(targetUrl, { waitUntil: 'networkidle0', timeout: timeoutMs });
  await page.waitForTimeout(2000);

  console.log(JSON.stringify({ errors, warnings }, null, 2));
} catch (error) {
  console.error('Fallo al evaluar la consola del navegador:', error);
  process.exitCode = 1;
} finally {
  await browser.close();
  await stopServer(serverProcess);
}
