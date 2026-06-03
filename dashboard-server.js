/**
 * dashboard-server.js
 * Serves a live trading dashboard on http://localhost:3000
 * Reads bot_trades.json + polls live quote from TradingView CDP
 */
import http from 'http';
import { readFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;
const LOG_FILE = path.join(__dirname, 'bot_trades.json');
const STATE_FILE = path.join(__dirname, 'bot_state.json');

function getBotState() {
  if (!existsSync(STATE_FILE)) return { quote: null, health: {}, bars: [] };
  try { return JSON.parse(readFileSync(STATE_FILE, 'utf8')); } catch(e) { return { quote: null, health: {}, bars: [] }; }
}

function getTradeLog() {
  if (!existsSync(LOG_FILE)) return { account: { balance: 50000, equity: 50000, pnl: 0 }, trades: [], stats: { wins: 0, losses: 0, maxDD: 0, peakEquity: 50000 } };
  return JSON.parse(readFileSync(LOG_FILE, 'utf8'));
}

function formatNum(n, decimals = 2) {
  if (n == null) return '—';
  return Number(n).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function apiData(req, res) {
  const log = getTradeLog();
  const state = getBotState();
  const payload = {
    account: log.account,
    stats: log.stats,
    trades: log.trades,
    openPosition: log.openPosition || null,
    quote: state.quote,
    health: state.health,
    timestamp: new Date().toISOString(),
  };
  res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(payload));
}

function apiChart(req, res) {
  const state = getBotState();
  res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(state.bars));
}

function serveDashboard(req, res) {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>🥇 Gold Scalper — Live Paper Trading Dashboard</title>
<link rel="preconnect" href="https://fonts.googleapis.com"/>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet"/>
<style>
  :root {
    --bg:       #080c14;
    --bg2:      #0d1220;
    --bg3:      #111827;
    --border:   rgba(255,255,255,0.07);
    --gold:     #f5c842;
    --gold2:    #e8a800;
    --green:    #22c55e;
    --red:      #ef4444;
    --blue:     #3b82f6;
    --purple:   #8b5cf6;
    --text:     #f1f5f9;
    --muted:    #64748b;
    --card:     rgba(255,255,255,0.04);
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: var(--bg); color: var(--text); font-family: 'Inter', sans-serif; min-height: 100vh; }

  /* Animated gradient background */
  body::before {
    content: '';
    position: fixed; inset: 0; z-index: 0;
    background: radial-gradient(ellipse at 20% 20%, rgba(245,200,66,0.06) 0%, transparent 60%),
                radial-gradient(ellipse at 80% 80%, rgba(59,130,246,0.05) 0%, transparent 60%);
    pointer-events: none;
  }

  .wrap { position: relative; z-index: 1; max-width: 1300px; margin: 0 auto; padding: 24px 20px; }

  /* Header */
  header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 32px; flex-wrap: wrap; gap: 16px; }
  .logo { display: flex; align-items: center; gap: 12px; }
  .logo-icon { font-size: 2rem; filter: drop-shadow(0 0 12px rgba(245,200,66,0.6)); }
  .logo-text h1 { font-size: 1.4rem; font-weight: 800; background: linear-gradient(135deg, var(--gold), #fff8dc); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
  .logo-text p { font-size: 0.75rem; color: var(--muted); margin-top: 2px; }
  .status-pill { display: flex; align-items: center; gap: 8px; padding: 8px 16px; border-radius: 100px; background: var(--card); border: 1px solid var(--border); font-size: 0.78rem; font-weight: 600; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--green); box-shadow: 0 0 8px var(--green); animation: pulse 2s infinite; }
  @keyframes pulse { 0%,100%{opacity:1;} 50%{opacity:0.4;} }

  /* Price ticker */
  .ticker { background: var(--bg2); border: 1px solid var(--border); border-radius: 16px; padding: 20px 28px; margin-bottom: 28px; display: flex; align-items: center; gap: 32px; flex-wrap: wrap; }
  .ticker-symbol { font-size: 0.85rem; font-weight: 700; color: var(--muted); letter-spacing: 0.1em; }
  .ticker-price { font-family: 'JetBrains Mono', monospace; font-size: 2.4rem; font-weight: 600; color: var(--gold); letter-spacing: -0.02em; }
  .ticker-meta { display: flex; gap: 24px; flex-wrap: wrap; }
  .ticker-item { display: flex; flex-direction: column; gap: 2px; }
  .ticker-item label { font-size: 0.7rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.08em; }
  .ticker-item span { font-family: 'JetBrains Mono', monospace; font-size: 0.9rem; font-weight: 500; }
  .ticker-right { margin-left: auto; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
  .session-badge { padding: 5px 14px; border-radius: 100px; font-size: 0.72rem; font-weight: 700; letter-spacing: 0.06em; }
  .session-active { background: rgba(34,197,94,0.15); color: var(--green); border: 1px solid rgba(34,197,94,0.3); }
  .session-closed { background: rgba(239,68,68,0.15); color: var(--red); border: 1px solid rgba(239,68,68,0.3); }
  .last-update { font-size: 0.7rem; color: var(--muted); }

  /* Stats grid */
  .stats-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 28px; }
  .stat-card {
    background: var(--card); border: 1px solid var(--border); border-radius: 16px;
    padding: 20px 24px; position: relative; overflow: hidden; transition: transform 0.2s, border-color 0.2s;
  }
  .stat-card:hover { transform: translateY(-2px); border-color: rgba(245,200,66,0.2); }
  .stat-card::before { content:''; position:absolute; inset:0; opacity:0.03; background: linear-gradient(135deg, var(--gold), transparent); }
  .stat-label { font-size: 0.72rem; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 10px; display: flex; align-items: center; gap: 8px; }
  .stat-value { font-family: 'JetBrains Mono', monospace; font-size: 1.6rem; font-weight: 700; letter-spacing: -0.02em; }
  .stat-sub { font-size: 0.73rem; color: var(--muted); margin-top: 6px; }
  .positive { color: var(--green); }
  .negative { color: var(--red); }
  .neutral  { color: var(--gold); }

  /* Win rate ring */
  .wr-ring { position: relative; display: inline-flex; align-items: center; justify-content: center; }
  .wr-ring svg { transform: rotate(-90deg); }
  .wr-ring-text { position: absolute; font-family: 'JetBrains Mono', monospace; font-size: 1.1rem; font-weight: 700; color: var(--green); }

  /* Sections */
  .section { margin-bottom: 28px; }
  .section-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; }
  .section-title { font-size: 0.9rem; font-weight: 700; color: var(--text); letter-spacing: 0.02em; }
  .badge { padding: 3px 10px; border-radius: 100px; font-size: 0.68rem; font-weight: 700; }
  .badge-blue { background: rgba(59,130,246,0.15); color: var(--blue); border: 1px solid rgba(59,130,246,0.3); }

  /* Position card */
  .position-card { background: var(--bg2); border: 1px solid rgba(245,200,66,0.2); border-radius: 16px; padding: 24px; }
  .position-none { text-align: center; padding: 32px; color: var(--muted); font-size: 0.85rem; }
  .position-none .icon { font-size: 2rem; margin-bottom: 8px; }
  .pos-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 16px; }
  .pos-item label { font-size: 0.7rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.08em; display: block; margin-bottom: 4px; }
  .pos-item span { font-family: 'JetBrains Mono', monospace; font-size: 1rem; font-weight: 600; }
  .pos-side { display: inline-block; padding: 4px 16px; border-radius: 6px; font-size: 0.8rem; font-weight: 800; letter-spacing: 0.1em; }
  .pos-long  { background: rgba(34,197,94,0.2);  color: var(--green); }
  .pos-short { background: rgba(239,68,68,0.2);  color: var(--red); }

  /* Trades table */
  .trades-wrap { background: var(--bg2); border: 1px solid var(--border); border-radius: 16px; overflow: hidden; }
  table { width: 100%; border-collapse: collapse; font-size: 0.8rem; }
  thead th { background: rgba(255,255,255,0.03); padding: 14px 18px; text-align: left; font-size: 0.68rem; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: 0.08em; border-bottom: 1px solid var(--border); }
  tbody tr { border-bottom: 1px solid rgba(255,255,255,0.04); transition: background 0.15s; }
  tbody tr:hover { background: rgba(255,255,255,0.03); }
  tbody tr:last-child { border-bottom: none; }
  td { padding: 13px 18px; font-family: 'JetBrains Mono', monospace; font-size: 0.79rem; }
  .side-long  { color: var(--green); font-weight: 700; }
  .side-short { color: var(--red);   font-weight: 700; }
  .pnl-pos { color: var(--green); font-weight: 700; }
  .pnl-neg { color: var(--red);   font-weight: 700; }
  .reason-tp { color: var(--green); }
  .reason-sl { color: var(--red); }
  .empty-trades { text-align: center; padding: 48px; color: var(--muted); }
  .empty-trades .icon { font-size: 2.5rem; margin-bottom: 12px; }
  .empty-trades p { font-size: 0.85rem; }
  .empty-trades small { font-size: 0.75rem; opacity: 0.6; }

  /* Equity progress bar */
  .equity-bar-wrap { margin-top: 8px; background: rgba(255,255,255,0.06); border-radius: 100px; height: 6px; overflow: hidden; }
  .equity-bar { height: 100%; border-radius: 100px; background: linear-gradient(90deg, var(--gold2), var(--gold)); transition: width 0.8s ease; }

  /* Refresh indicator */
  .refresh-bar { position: fixed; top: 0; left: 0; height: 2px; background: linear-gradient(90deg, var(--gold), var(--gold2)); transition: width 10s linear; z-index: 100; }

  /* Chart container */
  .chart-section { background: var(--bg2); border: 1px solid var(--border); border-radius: 16px; padding: 20px; margin-bottom: 28px; height: 500px; display: flex; flex-direction: column; position: relative; }
  .chart-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
  #tvchart { flex: 1; min-height: 0; width: 100%; border-radius: 8px; overflow: hidden; background: #000; border: 1px solid rgba(255,255,255,0.04); }

  /* Strategy info */
  .strategy-tags { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
  .tag { padding: 4px 12px; border-radius: 100px; font-size: 0.68rem; font-weight: 600; background: rgba(255,255,255,0.06); border: 1px solid var(--border); color: var(--muted); }

  @media(max-width:600px){
    .ticker-price{font-size:1.8rem;}
    .stat-value{font-size:1.3rem;}
    .ticker{gap:16px;}
  }
</style>
</head>
<body>
<div id="refresh-bar" class="refresh-bar" style="width:0%"></div>
<div class="wrap">

  <header>
    <div class="logo">
      <div class="logo-icon">🥇</div>
      <div class="logo-text">
        <h1>Gold Scalper Dashboard</h1>
        <p>FOREXCOM:XAUUSD · 5M · $50,000 Paper Account</p>
      </div>
    </div>
    <div class="status-pill">
      <div class="dot" id="dot"></div>
      <span id="conn-status">Connecting...</span>
    </div>
  </header>

  <!-- Ticker -->
  <div class="ticker">
    <div>
      <div class="ticker-symbol" id="ticker-sym">XAU / USD · GOLD</div>
      <div class="ticker-price" id="price">—</div>
    </div>
    <div class="ticker-meta">
      <div class="ticker-item"><label>Today High</label><span id="high">—</span></div>
      <div class="ticker-item"><label>Today Low</label><span id="low">—</span></div>
      <div class="ticker-item"><label>Timeframe</label><span id="ticker-tf">5M</span></div>
      <div class="ticker-item"><label>Exchange</label><span id="ticker-exc">FOREXCOM</span></div>
    </div>
    <div class="ticker-right">
      <div class="session-badge session-active" id="session-badge">⚡ ACTIVE SESSION</div>
      <div class="last-update" id="last-update">Updating...</div>
    </div>
  </div>

  <!-- Chart -->
  <div class="chart-section">
    <div class="chart-header">
      <div class="section-title" style="margin:0">Live Chart</div>
      <div class="badge badge-blue">FOREXCOM:XAUUSD · 5M</div>
    </div>
    <div id="tvchart"></div>
  </div>

  <!-- Stats -->
  <div class="stats-grid">
    <div class="stat-card">
      <div class="stat-label">💵 Account Balance</div>
      <div class="stat-value neutral">$50,000</div>
      <div class="stat-sub">Initial paper capital</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">📈 Current Equity</div>
      <div class="stat-value" id="equity">—</div>
      <div class="equity-bar-wrap"><div class="equity-bar" id="equity-bar" style="width:100%"></div></div>
    </div>
    <div class="stat-card">
      <div class="stat-label">📊 Net P&amp;L</div>
      <div class="stat-value" id="pnl">—</div>
      <div class="stat-sub" id="pnl-pct">—</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">🏆 Win Rate</div>
      <div class="stat-value" id="winrate">—</div>
      <div class="stat-sub" id="wl">0W / 0L</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">📅 Trades Today</div>
      <div class="stat-value" id="today-trades">0/100</div>
      <div class="stat-sub">Max 100 per day</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">📉 Max Drawdown</div>
      <div class="stat-value negative" id="maxdd">$0.00</div>
      <div class="stat-sub" id="maxdd-pct">0.00% of peak</div>
    </div>
  </div>

  <!-- Open Position -->
  <div class="section">
    <div class="section-header">
      <div class="section-title">📍 Open Position</div>
      <div class="badge badge-blue" id="pos-badge">FLAT</div>
    </div>
    <div class="position-card" id="position-card">
      <div class="position-none">
        <div class="icon">⏳</div>
        <p>No open position</p>
        <small>Bot is scanning for High-Probability ATR pullbacks...</small>
      </div>
    </div>
  </div>

  <!-- Trade History -->
  <div class="section">
    <div class="section-header">
      <div class="section-title">📋 Trade History</div>
      <div class="badge badge-blue" id="trade-count-badge">0 trades</div>
    </div>
    <div class="trades-wrap">
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Side</th>
            <th>Entry</th>
            <th>Close</th>
            <th>SL</th>
            <th>TP</th>
            <th>Qty</th>
            <th>P&amp;L</th>
            <th>Result</th>
            <th>Equity After</th>
            <th>Time</th>
          </tr>
        </thead>
        <tbody id="trades-body">
          <tr>
            <td colspan="11">
              <div class="empty-trades">
                <div class="icon">🔍</div>
                <p>Waiting for first trade signal...</p>
                <small>Bot scans every 15s — EMA 50/200 + StochRSI Pullbacks</small>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>

  <!-- Strategy Info -->
  <div class="section">
    <div class="section-header"><div class="section-title">⚙️ Strategy Configuration</div></div>
    <div class="position-card">
      <div class="pos-grid" style="gap:24px">
        <div class="pos-item"><label>Strategy</label><span style="font-family:Inter;font-size:0.85rem">StochRSI Pullback</span></div>
        <div class="pos-item"><label>Instrument</label><span>XAUUSD</span></div>
        <div class="pos-item"><label>Timeframe</label><span>5 Minutes</span></div>
        <div class="pos-item"><label>Risk/Trade</label><span>1.0%</span></div>
        <div class="pos-item"><label>SL</label><span>1.5× ATR</span></div>
        <div class="pos-item"><label>TP</label><span>3.0× ATR (2:1 RRR)</span></div>
        <div class="pos-item"><label>Max Daily</label><span>100 trades</span></div>
        <div class="pos-item"><label>Sessions</label><span>London + NY</span></div>
      </div>
      <div class="strategy-tags">
        <span class="tag">EMA 50 & 200</span><span class="tag">StochRSI(14,3,3)</span><span class="tag">ATR Targets</span>
        <span class="tag">RSI 14</span><span class="tag">MACD 12/26/9</span>
        <span class="tag">08:00–22:00 UTC</span><span class="tag">Paper Trading</span>
      </div>
    </div>
  </div>

<script src="/lightweight-charts.js"></script>
<script>
const fmt = (n, d=2) => n == null ? '—' : Number(n).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const fmtTime = iso => iso ? new Date(iso).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',second:'2-digit',day:'2-digit',month:'short'}) : '—';

// Init Chart
let chart, candleSeries;
let isChartInit = false;
let entryLine = null;
let slLine = null;
let tpLine = null;

try {
  chart = LightweightCharts.createChart(document.getElementById('tvchart'), {
    layout: { background: { type: 'solid', color: '#0d1220' }, textColor: '#64748b' },
    grid: { vertLines: { color: 'rgba(255,255,255,0.03)' }, horzLines: { color: 'rgba(255,255,255,0.03)' } },
    crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
    rightPriceScale: { borderColor: 'rgba(255,255,255,0.1)' },
    timeScale: { borderColor: 'rgba(255,255,255,0.1)', timeVisible: true }
  });

  candleSeries = chart.addCandlestickSeries({
    upColor: '#22c55e', downColor: '#ef4444', borderVisible: false,
    wickUpColor: '#22c55e', wickDownColor: '#ef4444'
  });
} catch(e) {
  console.error("Chart Initialization Error:", e);
  document.getElementById('tvchart').innerHTML = '<div style="color:var(--red);padding:20px;text-align:center;">Failed to load chart canvas: ' + e.message + '</div>';
}

async function updateChart() {
  if (!candleSeries) return;
  try {
    const res = await fetch('/api/chart');
    const bars = await res.json();
    if (bars && bars.length) {
      const formatted = bars.map(b => {
        let t = b.time;
        if (t > 2000000000) t = Math.floor(t / 1000); // ms to s
        return { time: t, open: b.open, high: b.high, low: b.low, close: b.close };
      });
      // LightweightCharts strictly requires unique strictly ascending times
      // We'll filter out any identical times just in case TV API returned duplicates
      const unique = [];
      let lastTime = -1;
      for (const f of formatted) {
        if (f.time > lastTime) { unique.push(f); lastTime = f.time; }
      }
      
      if (!isChartInit) {
        candleSeries.setData(unique);
        isChartInit = true;
      } else {
        unique.forEach(f => { try { candleSeries.update(f); } catch(e){} });
      }
    }
  } catch(e) { console.error("Update chart error", e); }
}

async function refresh() {
  try {
    const res = await fetch('/api');
    const d = await res.json();

    // Connection status
    const connected = d.health && d.health.cdp_connected;
    document.getElementById('conn-status').textContent = connected ? 'LIVE · CDP Connected' : 'Reconnecting...';
    document.getElementById('dot').style.background = connected ? '#22c55e' : '#f59e0b';
    document.getElementById('dot').style.boxShadow = connected ? '0 0 8px #22c55e' : '0 0 8px #f59e0b';

    // Price
    const price = d.quote && (d.quote.last || d.quote.close);
    document.getElementById('price').textContent = price ? '$' + fmt(price) : '—';
    document.getElementById('high').textContent  = d.quote && d.quote.high  ? '$' + fmt(d.quote.high)  : '—';
    document.getElementById('low').textContent   = d.quote && d.quote.low   ? '$' + fmt(d.quote.low)   : '—';
    
    // Dynamic Ticker
    if (d.health && d.health.symbol) {
       document.getElementById('ticker-sym').textContent = d.health.symbol.replace(/.*:/,'') + ' · ACTIVE TAB';
       document.getElementById('ticker-exc').textContent = d.health.symbol.split(':')[0] || 'UNKNOWN';
       document.getElementById('ticker-tf').textContent = d.health.resolution + 'M';
    }

    // Session
    const now = new Date();
    const utcMin = now.getUTCHours() * 60 + now.getUTCMinutes();
    const inSess = (utcMin >= 480 && utcMin < 1020) || (utcMin >= 780 && utcMin < 1320);
    const sb = document.getElementById('session-badge');
    sb.textContent = inSess ? '⚡ SESSION ACTIVE' : '💤 SESSION CLOSED';
    sb.className = 'session-badge ' + (inSess ? 'session-active' : 'session-closed');

    document.getElementById('last-update').textContent = 'Updated ' + new Date().toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'});

    // Account
    const acct = d.account || {};
    const equity = acct.equity || 50000;
    const pnl    = acct.pnl || 0;
    const pnlPct = (pnl / 50000 * 100).toFixed(2);

    document.getElementById('equity').textContent = '$' + fmt(equity);
    document.getElementById('equity').className = 'stat-value ' + (pnl >= 0 ? 'neutral' : 'negative');
    const barW = Math.max(10, Math.min(100, (equity / 60000) * 100));
    document.getElementById('equity-bar').style.width = barW + '%';
    document.getElementById('equity-bar').style.background = pnl >= 0 ? 'linear-gradient(90deg,#e8a800,#f5c842)' : 'linear-gradient(90deg,#dc2626,#ef4444)';

    document.getElementById('pnl').textContent = (pnl >= 0 ? '+' : '') + '$' + fmt(pnl);
    document.getElementById('pnl').className = 'stat-value ' + (pnl >= 0 ? 'positive' : 'negative');
    document.getElementById('pnl-pct').textContent = (pnl >= 0 ? '+' : '') + pnlPct + '% return';

    // Stats
    const stats = d.stats || {};
    const wins = stats.wins || 0;
    const losses = stats.losses || 0;
    const total = wins + losses;
    const wr = total > 0 ? (wins / total * 100).toFixed(1) : '0.0';
    document.getElementById('winrate').textContent = wr + '%';
    document.getElementById('winrate').className = 'stat-value ' + (parseFloat(wr) >= 50 ? 'positive' : 'negative');
    document.getElementById('wl').textContent = wins + 'W / ' + losses + 'L · ' + total + ' total';

    const maxdd = stats.maxDD || 0;
    const maxddPct = (maxdd / (stats.peakEquity || 50000) * 100).toFixed(2);
    document.getElementById('maxdd').textContent = '-$' + fmt(maxdd);
    document.getElementById('maxdd-pct').textContent = maxddPct + '% of peak equity';

    // Today count (from trades today)
    const today = new Date().toDateString();
    const todayTrades = (d.trades || []).filter(t => new Date(t.closedAt).toDateString() === today).length;
    document.getElementById('today-trades').textContent = todayTrades + '/100';

    const pb = document.getElementById('pos-badge');
    const pc = document.getElementById('position-card');
    const pos = d.openPosition;
    
    if (pos) {
      pb.textContent = pos.side + ' ACTIVE';
      pb.className = 'badge ' + (pos.side === 'LONG' ? 'pos-long' : 'pos-short');
      pc.innerHTML = '<div class="pos-grid">' +
        '<div class="pos-item"><label>Side</label><span class="pos-side ' + (pos.side === 'LONG' ? 'pos-long' : 'pos-short') + '">' + pos.side + '</span></div>' +
        '<div class="pos-item"><label>Entry Price</label><span>$' + fmt(pos.entry) + '</span></div>' +
        '<div class="pos-item"><label>Stop Loss</label><span style="color:var(--red)">$' + fmt(pos.sl) + '</span></div>' +
        '<div class="pos-item"><label>Take Profit</label><span style="color:var(--green)">$' + fmt(pos.tp) + '</span></div>' +
        '<div class="pos-item"><label>Quantity</label><span>' + pos.qty + '</span></div>' +
      '</div>';
    } else {
      pb.textContent = 'SCANNING';
      pb.className = 'badge badge-blue';
      pc.innerHTML = '<div class="position-none"><div class="icon">🔍</div><p>No open position right now</p><small>Bot scans for StochRSI pullbacks every 15 seconds - Gold at $' + (price ? fmt(price) : '-') + '</small></div>';
    }

    // Chart Lines
    try {
      if (pos && candleSeries) {
        let titleStr = 'ENTRY';
        if (price) {
          const livePnl = (price - pos.entry) * pos.qty * (pos.side === 'LONG' ? 1 : -1);
          titleStr = 'ENTRY (' + (livePnl >= 0 ? '+' : '') + '$' + livePnl.toFixed(2) + ')';
        }
        if (!entryLine) entryLine = candleSeries.createPriceLine({ price: pos.entry, color: '#3b82f6', lineWidth: 2, lineStyle: 2, title: titleStr });
        else entryLine.applyOptions({ price: pos.entry, title: titleStr });
        
        if (!slLine) slLine = candleSeries.createPriceLine({ price: pos.sl, color: '#ef4444', lineWidth: 2, lineStyle: 0, title: 'SL' });
        else slLine.applyOptions({ price: pos.sl });

        if (!tpLine) tpLine = candleSeries.createPriceLine({ price: pos.tp, color: '#22c55e', lineWidth: 2, lineStyle: 0, title: 'TP' });
        else tpLine.applyOptions({ price: pos.tp });
      } else if (candleSeries) {
        if (entryLine) { candleSeries.removePriceLine(entryLine); entryLine = null; }
        if (slLine) { candleSeries.removePriceLine(slLine); slLine = null; }
        if (tpLine) { candleSeries.removePriceLine(tpLine); tpLine = null; }
      }
    } catch(err) { console.error("Error setting chart lines:", err); }

    // Trades table
    const trades = (d.trades || []).slice().reverse();
    document.getElementById('trade-count-badge').textContent = trades.length + ' trade' + (trades.length !== 1 ? 's' : '');
    const tbody = document.getElementById('trades-body');
    if (trades.length === 0) {
      tbody.innerHTML = \`<tr><td colspan="11"><div class="empty-trades"><div class="icon">💤</div><p>Waiting for first trade signal...</p><small>Bot scans every 15s — EMA 50/200 + StochRSI Pullbacks</small></div></td></tr>\`;
    } else {
      tbody.innerHTML = trades.map((t, i) => {
        const pnlColor = t.pnl >= 0 ? 'pnl-pos' : 'pnl-neg';
        const sideClass = t.side === 'LONG' ? 'side-long' : 'side-short';
        const resClass  = t.reason === 'TP' ? 'reason-tp' : 'reason-sl';
        return \`<tr>
          <td style="color:var(--muted)">\${trades.length - i}</td>
          <td><span class="\${sideClass}">\${t.side}</span></td>
          <td>\$\${fmt(t.entry)}</td>
          <td>\$\${fmt(t.closePrice)}</td>
          <td style="color:var(--red)">\$\${fmt(t.sl)}</td>
          <td style="color:var(--green)">\$\${fmt(t.tp)}</td>
          <td>\${t.qty}</td>
          <td class="\${pnlColor}">\${t.pnl >= 0 ? '+' : ''}\$\${fmt(t.pnl)}</td>
          <td class="\${resClass}">\${t.reason}</td>
          <td style="color:var(--gold)">\$\${fmt(t.equity)}</td>
          <td style="color:var(--muted);font-size:0.72rem">\${fmtTime(t.closedAt)}</td>
        </tr>\`;
      }).join('');
    }

  } catch(e) {
    document.getElementById('conn-status').textContent = 'Error — retrying...';
  }
}

// Animate refresh bar
function animateBar() {
  const bar = document.getElementById('refresh-bar');
  bar.style.transition = 'none'; bar.style.width = '0%';
  setTimeout(() => { bar.style.transition = 'width 10s linear'; bar.style.width = '100%'; }, 50);
}

refresh();
updateChart();
animateBar();
setInterval(() => { refresh(); updateChart(); animateBar(); }, 10000);
</script>
</body>
</html>`;
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end(html);
}

const server = http.createServer((req, res) => {
  if (req.url === '/api') return apiData(req, res);
  if (req.url === '/api/chart') return apiChart(req, res);
  if (req.url === '/lightweight-charts.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    try {
      res.end(readFileSync(path.join(__dirname, 'lightweight-charts.js')));
    } catch(e) {
      res.end('');
    }
    return;
  }
  return serveDashboard(req, res);
});

server.listen(PORT, () => {
  console.log(`\n🥇 Gold Scalper Dashboard running at:\n`);
  console.log(`   ➜  http://localhost:${PORT}\n`);
  console.log(`   Open this link in your browser to see your account!\n`);
});
