/**
 * setup.js — One-time setup: point chart to XAUUSD 5M and inject Pine strategy
 */
import http from 'http';
import WebSocket from 'ws';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function cdpGet(p) {
  return new Promise((res, rej) => {
    http.get({ hostname: 'localhost', port: 9222, path: p }, r => {
      let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch { res(d); } });
    }).on('error', rej);
  });
}

function evaluate(ws, expression) {
  return new Promise((resolve) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
    const handler = (data) => {
      try {
        const res = JSON.parse(data);
        if (res.id === id) { ws.off('message', handler); resolve(res.result?.result?.value ?? null); }
      } catch {}
    };
    ws.on('message', handler);
    setTimeout(() => { ws.off('message', handler); resolve('TIMEOUT'); }, 15000);
  });
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  console.log('🔌 Connecting to TradingView CDP...');
  const targets = await cdpGet('/json/list');
  const target = targets.find(t => t.type === 'page' && t.url.includes('tradingview'));
  if (!target) throw new Error('No TradingView page found. Is it running with --remote-debugging-port=9222?');
  console.log('✅ Target:', target.title);

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise(r => ws.once('open', r));
  console.log('✅ WebSocket connected\n');

  // ── Step 1: Set XAUUSD 5M ───────────────────────────────────────────────
  console.log('📊 Setting chart to XAUUSD @ 5M...');
  const chartSet = await evaluate(ws, `
    (async function() {
      try {
        var chart = window.TradingViewApi._activeChartWidgetWV.value();
        await new Promise(function(r) { chart.setSymbol('FOREXCOM:XAUUSD', r); setTimeout(r, 3000); });
        await new Promise(function(r) { setTimeout(r, 1500); });
        chart.setResolution('5', function() {});
        await new Promise(function(r) { setTimeout(r, 2000); });
        return 'OK: ' + chart.symbol() + ' @ ' + chart.resolution();
      } catch(e) { return 'ERROR: ' + e.message; }
    })()
  `);
  console.log('  Chart result:', chartSet);
  await sleep(2000);

  // ── Step 2: Inject Pine Strategy via MCP server helper ─────────────────
  console.log('\n📝 Injecting Pine Script strategy...');
  const pine = readFileSync(path.join(__dirname, 'gold_scalp_strategy.pine'), 'utf8');
  
  // Use the MCP server's own pine module
  let pineResult;
  try {
    const { setPineSource } = await import('./src/core/pine.js');
    pineResult = await setPineSource({ source: pine });
    console.log('  Pine MCP result:', JSON.stringify(pineResult));
  } catch (e) {
    console.log('  MCP pine failed:', e.message, '— trying direct CDP...');
    // Direct CDP fallback: open editor and use Monaco
    const editorOpen = await evaluate(ws, `
      (async function() {
        // Click Pine Script editor button
        var btns = document.querySelectorAll('button');
        for (var b of btns) {
          if (b.getAttribute('aria-label') && b.getAttribute('aria-label').toLowerCase().includes('pine')) {
            b.click(); return 'clicked pine btn';
          }
        }
        // Try data-name
        var pineBtn = document.querySelector('[data-name="open-script-editor"]');
        if (pineBtn) { pineBtn.click(); return 'clicked editor btn'; }
        return 'no pine btn found';
      })()
    `);
    console.log('  Editor open:', editorOpen);
    await sleep(2000);
    pineResult = 'fallback-attempted';
  }

  // ── Step 3: Read current chart state ────────────────────────────────────
  console.log('\n🔍 Reading chart state...');
  const state = await evaluate(ws, `
    (function() {
      try {
        var chart = window.TradingViewApi._activeChartWidgetWV.value();
        var studies = chart.getAllStudies();
        return JSON.stringify({
          symbol: chart.symbol(),
          resolution: chart.resolution(),
          studyCount: studies.length,
          studies: studies.map(function(s) { return s.name; })
        });
      } catch(e) { return JSON.stringify({ error: e.message }); }
    })()
  `);
  console.log('  State:', state);

  // ── Step 4: Check paper trading broker ─────────────────────────────────
  console.log('\n💰 Checking paper trading panel...');
  const brokerCheck = await evaluate(ws, `
    (function() {
      try {
        // Check for paper trading broker elements
        var paperBtn = document.querySelector('[data-name="paper-trading"]') ||
                       document.querySelector('[data-broker-name="paperTrade"]') ||
                       document.querySelector('[class*="paperTrad"]') ||
                       document.querySelector('[aria-label*="Paper"]');
        if (paperBtn) { return 'paper-trading-found: ' + (paperBtn.textContent || paperBtn.className); }
        
        // Check broker panel
        var brokerPanel = document.querySelector('[data-name="broker-button"]') ||
                          document.querySelector('[class*="brokerButton"]');
        if (brokerPanel) { return 'broker-panel: ' + (brokerPanel.textContent || '').trim().substring(0,50); }
        
        return 'no-paper-ui-detected';
      } catch(e) { return 'error: ' + e.message; }
    })()
  `);
  console.log('  Broker panel:', brokerCheck);

  // ── Step 5: Get latest OHLCV data ───────────────────────────────────────
  console.log('\n📈 Fetching latest price bars...');
  const priceData = await evaluate(ws, `
    (function() {
      try {
        var chart = window.TradingViewApi._activeChartWidgetWV.value();
        var quote = null;
        try {
          var q = window.TradingViewApi._quotesProvider || window.quotesProvider;
          quote = q ? 'provider-found' : null;
        } catch(e) {}
        
        // Try to get last price from DOM
        var priceEl = document.querySelector('.chart-container .price-axis [class*="lastValue"]') ||
                      document.querySelector('[class*="lastPrice"]') ||
                      document.querySelector('[data-name="legend-value-item"]');
        var domPrice = priceEl ? priceEl.textContent : 'n/a';
        
        return JSON.stringify({ symbol: chart.symbol(), domPrice: domPrice });
      } catch(e) { return JSON.stringify({ error: e.message }); }
    })()
  `);
  console.log('  Price data:', priceData);

  ws.close();
  console.log('\n✅ Setup complete! Run "node bot.js" to start the auto-trader.\n');
}

main().catch(e => { console.error('❌ Fatal:', e.message); process.exit(1); });
