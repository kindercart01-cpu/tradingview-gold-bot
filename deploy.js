/**
 * deploy.js  — Deploys the Pine Script strategy to TradingView chart using
 *              the MCP server's own connection & pine modules.
 *
 * Run: node deploy.js
 */
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Use MCP's own connection + pine core
import { getClient, evaluate } from './src/connection.js';
import * as chart from './src/core/chart.js';
import * as pine  from './src/core/pine.js';
import * as health from './src/core/health.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  console.log('\n╔══════════════════════════════════════════╗');
  console.log('║  🥇 GOLD SCALPER — DEPLOY TO TRADINGVIEW ║');
  console.log('╚══════════════════════════════════════════╝\n');

  // ── 1. Health check ──────────────────────────────────────────────────────
  console.log('🔌 Checking CDP connection...');
  const hc = await health.healthCheck();
  console.log(`   cdp_connected : ${hc.cdp_connected}`);
  console.log(`   api_available : ${hc.api_available}`);
  console.log(`   current symbol: ${hc.chart_symbol} @ ${hc.chart_resolution}`);

  if (!hc.cdp_connected) throw new Error('CDP not connected. Launch TradingView first.');

  // ── 2. Set XAUUSD 5M ─────────────────────────────────────────────────────
  console.log('\n📊 Switching to FOREXCOM:XAUUSD @ 5M...');
  try {
    await chart.setSymbol({ symbol: 'FOREXCOM:XAUUSD' });
    await sleep(2000);
    await chart.setTimeframe({ timeframe: '5' });
    await sleep(2000);
    console.log('   ✅ Symbol + timeframe set');
  } catch (e) {
    console.log(`   ⚠️  chart set: ${e.message} (may already be set)`);
  }

  // ── 3. Read the Pine strategy ────────────────────────────────────────────
  const source = readFileSync(path.join(__dirname, 'gold_scalp_strategy.pine'), 'utf8');
  console.log(`\n📝 Pine script loaded (${source.split('\n').length} lines)`);

  // ── 4. Inject into Pine editor ───────────────────────────────────────────
  console.log('   Injecting into Pine Editor...');
  const setRes = await pine.setSource({ source });
  console.log('   set_source result:', JSON.stringify(setRes));
  await sleep(1500);

  // ── 5. Compile & add to chart ────────────────────────────────────────────
  console.log('\n⚙️  Compiling and adding to chart...');
  const compileRes = await pine.smartCompile();
  console.log('   compile result:', JSON.stringify(compileRes));
  await sleep(2000);

  // ── 6. Verify strategy on chart ──────────────────────────────────────────
  console.log('\n🔍 Verifying chart state...');
  const state = await health.healthCheck();
  console.log(`   symbol     : ${state.chart_symbol}`);
  console.log(`   resolution : ${state.chart_resolution}`);
  console.log(`   api_avail  : ${state.api_available}`);

  const studies = await evaluate(`
    (function() {
      try {
        var chart = window.TradingViewApi._activeChartWidgetWV.value();
        return JSON.stringify(chart.getAllStudies().map(function(s){ return s.name; }));
      } catch(e) { return '[]'; }
    })()
  `);
  console.log(`   studies    : ${studies}`);

  // ── 7. Setup paper trading broker ────────────────────────────────────────
  console.log('\n💰 Opening Paper Trading broker...');
  const paperResult = await evaluate(`
    (async function() {
      // Look for the trading panel / broker button at bottom
      var selectors = [
        '[data-name="trading-panel-open"]',
        '[data-name="paper-trading"]',
        'button[class*="brokerButton"]',
        '[class*="js-broker-connect"]',
        '[data-broker-name]',
        'button[id*="paper"]',
      ];
      for (var sel of selectors) {
        var el = document.querySelector(sel);
        if (el) { el.click(); await new Promise(r => setTimeout(r, 800)); return 'clicked: ' + sel; }
      }
      // Search all buttons for Paper Trading text
      var allBtns = Array.from(document.querySelectorAll('button, [role="button"]'));
      for (var btn of allBtns) {
        var txt = (btn.textContent || btn.getAttribute('aria-label') || '').trim().toLowerCase();
        if (txt.includes('paper') || txt.includes('broker')) {
          btn.click();
          await new Promise(r => setTimeout(r, 800));
          return 'clicked btn with text: ' + txt.substring(0, 40);
        }
      }
      return 'no paper trading button found';
    })()
  `);
  console.log('   Paper broker:', paperResult);

  console.log('\n✅ Deployment complete!');
  console.log('   Next: run  node bot.js  to start automated paper trading\n');
}

main().catch(e => { console.error('\n❌ Fatal:', e.message); process.exit(1); });
