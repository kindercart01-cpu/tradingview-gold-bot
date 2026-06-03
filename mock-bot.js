import { writeFileSync, existsSync, readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STATE_FILE = path.join(__dirname, 'bot_state.json');
const LOG_FILE = path.join(__dirname, 'bot_trades.json');

let price = 4000.00;
let bars = [];
let trades = [];
let account = { balance: 50000, equity: 50000, pnl: 0 };
let stats = { wins: 0, losses: 0, maxDD: 0, peakEquity: 50000 };
let openPosition = null;

// Generate initial history
const now = Date.now();
for (let i = 250; i > 0; i--) {
  const t = now - (i * 5 * 60 * 1000); // 5 min candles
  const open = price;
  const high = price + (Math.random() * 5);
  const low = price - (Math.random() * 5);
  const close = open + (Math.random() * 6 - 3);
  price = close;
  bars.push({ time: t, open, high, low, close, volume: Math.floor(Math.random() * 1000) });
}

function saveState() {
  const lastBar = bars[bars.length - 1];
  const quote = { last: price, high: lastBar.high, low: lastBar.low, change: price - bars[0].close };
  const health = { cdp_connected: true, symbol: 'FOREXCOM:XAUUSD', resolution: '5' };
  writeFileSync(STATE_FILE, JSON.stringify({ quote, health, bars }), 'utf8');
  writeFileSync(LOG_FILE, JSON.stringify({ account, stats, trades, openPosition }), 'utf8');
}

console.log('Starting MOCK bot at $4000...');

setInterval(() => {
  // Move price
  price += (Math.random() * 2 - 1);
  const lastBar = bars[bars.length - 1];
  lastBar.close = price;
  if (price > lastBar.high) lastBar.high = price;
  if (price < lastBar.low) lastBar.low = price;

  // New candle every 15 updates
  if (Math.random() < 0.05) {
     bars.push({ time: Date.now(), open: price, high: price, low: price, close: price, volume: 100 });
     if (bars.length > 250) bars.shift();
  }

  // Manage open position
  if (openPosition) {
     const isLong = openPosition.side === 'LONG';
     const pnl = (price - openPosition.entry) * openPosition.qty * (isLong ? 1 : -1);
     account.equity = account.balance + pnl;
     
     let closedReason = null;
     if (isLong && price >= openPosition.tp) closedReason = 'TP';
     if (isLong && price <= openPosition.sl) closedReason = 'SL';
     if (!isLong && price <= openPosition.tp) closedReason = 'TP';
     if (!isLong && price >= openPosition.sl) closedReason = 'SL';
     
     if (closedReason) {
         account.balance += pnl;
         account.equity = account.balance;
         account.pnl = account.balance - 50000;
         if (pnl > 0) stats.wins++; else stats.losses++;
         if (account.equity > stats.peakEquity) stats.peakEquity = account.equity;
         const dd = stats.peakEquity - account.equity;
         if (dd > stats.maxDD) stats.maxDD = dd;
         
         trades.push({
             side: openPosition.side,
             entry: openPosition.entry,
             closePrice: price,
             sl: openPosition.sl,
             tp: openPosition.tp,
             qty: openPosition.qty,
             pnl: pnl,
             reason: closedReason,
             equity: account.equity,
             closedAt: new Date().toISOString()
         });
         openPosition = null;
     }
  } else {
     // Open new position randomly
     if (Math.random() < 0.1) {
         const side = Math.random() > 0.5 ? 'LONG' : 'SHORT';
         const slDist = 5.0;
         const tpDist = 10.0;
         openPosition = {
             side: side,
             entry: price,
             sl: side === 'LONG' ? price - slDist : price + slDist,
             tp: side === 'LONG' ? price + tpDist : price - tpDist,
             qty: 100, // $100 per point
         };
     }
  }

  saveState();
}, 2000);
