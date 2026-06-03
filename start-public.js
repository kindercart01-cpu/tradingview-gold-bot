import localtunnel from 'localtunnel';
import { fork } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// 1. Start the existing dashboard server in the background
console.log('Starting local dashboard server on port 3000...');
const serverProcess = fork(path.join(__dirname, 'dashboard-server.js'));

// 2. Open the permanent public tunnel
(async () => {
  try {
    const tunnel = await localtunnel({ port: 3000, subdomain: 'my-gold-scalper' });
    console.log('\n=========================================');
    console.log('✅ PUBLIC DASHBOARD LIVE!');
    console.log(`👉 ${tunnel.url}`);
    console.log('=========================================\n');

    tunnel.on('close', () => {
      console.log('Tunnel closed.');
      process.exit(1);
    });
  } catch (err) {
    console.error('Error starting localtunnel:', err.message);
    process.exit(1);
  }
})();
