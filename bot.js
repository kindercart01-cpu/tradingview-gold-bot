/**
 * bot.js — Gold Scalper Auto Paper Trader
 * Uses MCP's own data modules to read OHLCV + quote from TradingView,
 * applies EMA/RSI/MACD/Volume scalping logic, and manages a $50k paper account.
 *
 * Run: node bot.js
 */
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

import * as health from './src/core/health.js';
import * as data   from './src/core/data.js';

const __dirname  = path.dirname(fileURLToPath(import.meta.url));
const LOG_FILE   = path.join(__dirname, 'bot_trades.json');
const STATE_FILE = path.join(__dirname, 'bot_state.json');
const POLL_MS    = 15_000;   // 15 s poll
const PAPER_BAL  = 50_000;
const MAX_DAILY  = 100;
const RISK_PCT   = 0.01;     // 1%
const SL_ATR     = 1.5;
const TP_ATR     = 1.0;
const VOL_MULT   = 1.2;

// ── Colour helpers ────────────────────────────────────────────────────────
const C = { r:'\x1b[31m', g:'\x1b[32m', y:'\x1b[33m', c:'\x1b[36m', m:'\x1b[35m', w:'\x1b[97m', dim:'\x1b[90m', b:'\x1b[1m', x:'\x1b[0m' };
const ts  = () => new Date().toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'});
const log = (e,msg,col=C.w) => console.log(`${C.dim}[${ts()}]${C.x} ${e}  ${col}${msg}${C.x}`);

// ── Trade log ─────────────────────────────────────────────────────────────
let tradeLog = existsSync(LOG_FILE)
  ? JSON.parse(readFileSync(LOG_FILE,'utf8'))
  : { account:{balance:PAPER_BAL,equity:PAPER_BAL,pnl:0,currency:'USD',type:'paper'},
      trades:[], stats:{wins:0,losses:0,totalPnl:0,maxDD:0,peakEquity:PAPER_BAL}, openPosition:null };

const saveLog = () => writeFileSync(LOG_FILE, JSON.stringify(tradeLog,null,2));

// ── Maths helpers ─────────────────────────────────────────────────────────
const sleep  = ms => new Promise(r=>setTimeout(r,ms));

function ema(values, period) {
  const k = 2 / (period + 1);
  let e = values[0];
  for (let i = 1; i < values.length; i++) e = values[i] * k + e * (1 - k);
  return e;
}

function rsi(closes, period=14) {
  let gains=0, losses=0;
  for (let i=1; i<=period; i++) {
    const d = closes[closes.length-period+i-1] - closes[closes.length-period+i-2];
    if (d>0) gains+=d; else losses-=d;
  }
  const rs = gains/Math.max(losses,0.0001);
  return 100 - (100/(1+rs));
}

function atr(bars, period=14) {
  const trs=[];
  for (let i=1;i<bars.length;i++) {
    const b=bars[i], p=bars[i-1];
    trs.push(Math.max(b.h-b.l, Math.abs(b.h-p.c), Math.abs(b.l-p.c)));
  }
  const last=trs.slice(-period);
  return last.reduce((a,b)=>a+b,0)/last.length;
}

function macdHist(closes, f=12, s=26, sig=9) {
  const fast=ema(closes.slice(-f*3),f);
  const slow=ema(closes.slice(-s*3),s);
  const macdLine=fast-slow;
  // approximate signal as EMA of last sig macd values
  return macdLine; // simplified: positive = bullish, negative = bearish
}

function rsiArray(closes, period=14, count=20) {
  const rsis = [];
  for (let c = count-1; c >= 0; c--) {
     const sub = closes.slice(0, closes.length - c);
     rsis.push(rsi(sub, period));
  }
  return rsis;
}

function stochRsi(closes, period=14, smoothK=3) {
  const rsis = rsiArray(closes, period, period + smoothK);
  const stochs = [];
  for (let i = 0; i < rsis.length - period + 1; i++) {
     const slice = rsis.slice(i, i+period);
     const min = Math.min(...slice);
     const max = Math.max(...slice);
     stochs.push( max === min ? 0 : 100 * (slice[slice.length-1] - min)/(max - min) );
  }
  let k = 0;
  for (let i=stochs.length-smoothK; i<stochs.length; i++) k += stochs[i];
  return k / smoothK;
}

// ── Session check (London 08-17 UTC, NY 13-22 UTC) ───────────────────────
function inSession() {
  const h = new Date().getUTCHours() * 60 + new Date().getUTCMinutes();
  return (h >= 8*60 && h < 17*60) || (h >= 13*60 && h < 22*60);
}

// ── Daily reset ───────────────────────────────────────────────────────────
let lastDay=-1, tradesToday=0;
function checkReset() {
  const d = new Date().getUTCDate();
  if (d !== lastDay) { lastDay=d; tradesToday=0; log('📅','New trading day — counter reset',C.c); }
}

// ── Open position state ───────────────────────────────────────────────────
let position = tradeLog.openPosition || null; // {side,entry,sl,tp,qty,time}

function openTrade(side, price, atrVal) {
  const risk = atrVal * SL_ATR;
  const sl   = side==='LONG' ? price - risk : price + risk;
  const tp1  = side==='LONG' ? price + risk : price - risk;
  const tp   = side==='LONG' ? price + risk*2 : price - risk*2;
  const qty  = 10; // Fixed 10 Lots for true scalping
  position = { side, entry:price, sl, tp1, tp, qty, time:new Date().toISOString(), tp1Hit:false };
  tradeLog.openPosition = position;
  saveLog();
  log('💰',`OPEN ${side} | Entry $${price.toFixed(2)} | SL $${sl.toFixed(2)} | TP1 $${tp1.toFixed(2)} | TP2 $${tp.toFixed(2)} | Qty ${qty}`,C.m);
  data.updateOverlay(position);
  
  // Experimental: Native TV execution
  data.executePaperTrade(side).then(success => {
     if(success) log('✅', `Successfully clicked TV Native ${side} button!`, C.g);
     else log('⚠️', `Could not click TV Native ${side} button - Make sure Paper Trading panel is open.`, C.y);
  });
}

function checkExit(bar) {
  if (!position) return;
  
  let {side,entry,sl,tp1,tp,qty,tp1Hit} = position;
  let pnl=null, reason='', closePrice=null, isFullClose=true;

  if (side==='LONG') {
    if (bar.l <= sl) { closePrice=sl; pnl=(sl-entry)*qty; reason=tp1Hit?'SL(Breakeven)':'SL'; }
    else if (bar.h >= tp) { closePrice=tp; pnl=(tp-entry)*qty; reason='TP2'; }
    else if (!tp1Hit && bar.h >= tp1) { closePrice=tp1; pnl=(tp1-entry)*(qty/2); reason='TP1(50%)'; isFullClose=false; }
  } else {
    if (bar.h >= sl) { closePrice=sl; pnl=(entry-sl)*qty; reason=tp1Hit?'SL(Breakeven)':'SL'; }
    else if (bar.l <= tp) { closePrice=tp; pnl=(entry-tp)*qty; reason='TP2'; }
    else if (!tp1Hit && bar.l <= tp1) { closePrice=tp1; pnl=(entry-tp1)*(qty/2); reason='TP1(50%)'; isFullClose=false; }
  }

  if (pnl !== null) {
    const closedQty = isFullClose ? qty : qty/2;
    tradeLog.account.pnl   += pnl;
    tradeLog.account.equity = tradeLog.account.balance + tradeLog.account.pnl;
    
    if (pnl>0) {
      if (isFullClose) tradeLog.stats.wins++;
      log('✅',`CLOSED ${reason} | P&L +$${pnl.toFixed(2)} | Equity $${tradeLog.account.equity.toFixed(2)}`,C.g);
    } else {
      if (isFullClose) tradeLog.stats.losses++;
      log('❌',`CLOSED ${reason} | P&L $${pnl.toFixed(2)} | Equity $${tradeLog.account.equity.toFixed(2)}`,C.r);
    }
    
    tradeLog.stats.totalPnl += pnl;
    if (tradeLog.account.equity > tradeLog.stats.peakEquity) tradeLog.stats.peakEquity = tradeLog.account.equity;
    const dd = tradeLog.stats.peakEquity - tradeLog.account.equity;
    if (dd > tradeLog.stats.maxDD) tradeLog.stats.maxDD = dd;
    
    tradeLog.trades.push({ ...position, qty:closedQty, closePrice, pnl, reason, closedAt:new Date().toISOString(), equity:tradeLog.account.equity });
    
    if (isFullClose) {
      tradeLog.openPosition = null;
      position = null;
      data.updateOverlay(null, 'TRADE CLOSED: ' + reason + ' ' + (pnl>=0?'+$':'-$') + Math.abs(pnl).toFixed(2));
    } else {
      position.qty -= closedQty;
      position.sl = position.entry; // Move SL to Entry (Breakeven)
      position.tp1Hit = true;
      tradeLog.openPosition = position;
      data.updateOverlay(position);
    }
    saveLog();
  }
}

// ── Status banner ─────────────────────────────────────────────────────────
function printStatus() {
  const {equity,pnl} = tradeLog.account;
  const {wins,losses,maxDD} = tradeLog.stats;
  const wr = wins+losses>0 ? ((wins/(wins+losses))*100).toFixed(1) : '0.0';
  const pnlCol = pnl>=0 ? C.g : C.r;
  console.log(`\n${C.b}${C.y}══════════════════════════════════════════${C.x}`);
  console.log(`${C.b}  🥇 GOLD SCALPER — $50K PAPER ACCOUNT${C.x}`);
  console.log(`${C.y}══════════════════════════════════════════${C.x}`);
  console.log(`  💵 Balance   : $${PAPER_BAL.toLocaleString()}`);
  console.log(`  📈 Equity    : ${C.b}$${equity.toFixed(2)}${C.x}`);
  console.log(`  ${pnlCol}📊 Net P&L   : ${pnl>=0?'+':''}$${pnl.toFixed(2)}${C.x}`);
  console.log(`  🏆 Win Rate  : ${wr}% (${wins}W / ${losses}L)`);
  console.log(`  📉 Max DD    : -$${maxDD.toFixed(2)}`);
  console.log(`  📅 Today     : ${tradesToday}/${MAX_DAILY} trades`);
  console.log(`  🕐 Session   : ${inSession() ? `${C.g}ACTIVE (London/NY)${C.x}` : `${C.r}CLOSED${C.x}`}`);
  console.log(`  📍 Position  : ${position ? `${C.m}${position.side} @ $${position.entry.toFixed(2)}${C.x}` : 'None'}`);
  console.log(`${C.y}══════════════════════════════════════════${C.x}\n`);
}

// ── Signal logic ──────────────────────────────────────────────────────────
function getSignal(bars) {
  if (!bars || bars.length < 2) return null;
  
  // The user requested a hyper-active strategy to hit 100 trades a day 
  // based precisely on the "previous 5 minute" candle.
  const prev = bars[bars.length-2]; // The most recently closed 5m candle
  const price = bars[bars.length-1].c;
  const atrVal = atr(bars.slice(-20).map(b=>({h:b.h,l:b.l,c:b.c})));

  if (prev.c > prev.o) return { side:'LONG', price, atr:atrVal };
  if (prev.c < prev.o) return { side:'SHORT', price, atr:atrVal };
  
  return null;
}

// ── Main loop ─────────────────────────────────────────────────────────────
async function main() {
  console.clear();
  console.log(`${C.b}${C.y}
  ╔══════════════════════════════════════════╗
  ║  🥇 GOLD SCALPER — AUTO PAPER TRADER    ║
  ║  XAUUSD 5M | $50,000 Paper Account      ║
  ║  EMA8/21/50 + RSI14 + MACD + Volume     ║
  ╚══════════════════════════════════════════╝${C.x}`);

  // Verify connection
  log('🔌','Connecting to TradingView CDP...',C.c);
  let hc;
  for (let i=0;i<999999;i++) {
    try { hc = await health.healthCheck(); if (hc.cdp_connected) break; } catch {}
    await sleep(2000);
  }
  if (!hc?.cdp_connected) { log('❌','CDP not connected. Start TradingView with --remote-debugging-port=9222',C.r); process.exit(1); }
  log('✅',`Connected | ${hc.chart_symbol} @ ${hc.chart_resolution}m | API: ${hc.api_available}`,C.g);

  log('🤖','Bot is LIVE — monitoring XAUUSD 5M...\n',C.g);
  printStatus();
  if (position) data.updateOverlay(position);

  while (true) {
    try {
      checkReset();

      // ── Get OHLCV bars & State ──────────────────────────────────────
      let bars, rawOhlcv, currentQuote, currentHealth;
      try {
        currentHealth = await health.healthCheck();
        currentQuote = await data.getQuote();
        rawOhlcv = await data.getOhlcv({ count: 250 });
        bars = rawOhlcv.bars.map(b=>({ o:b.open, h:b.high, l:b.low, c:b.close, v:b.volume }));
        
        // Export state for dashboard-server.js
        writeFileSync(STATE_FILE, JSON.stringify({
          quote: currentQuote,
          health: currentHealth,
          bars: rawOhlcv.bars
        }), 'utf8');
      } catch(e) {
        log('⚠️',`OHLCV/State error: ${e.message}`,C.y);
        await sleep(POLL_MS);
        continue;
      }

      if (!bars || bars.length < 30) {
        log('⚠️','Insufficient bars',C.y);
        await sleep(POLL_MS);
        continue;
      }

      const latest = bars[bars.length-1];

      // ── Check exits ─────────────────────────────────────────────────
      if (position) checkExit(latest);

      // ── Check entries ───────────────────────────────────────────────
      if (!position && inSession() && tradesToday < MAX_DAILY) {
        const sig = getSignal(bars);
        if (sig) {
          log('📡',`Signal: ${sig.side} @ $${sig.price.toFixed(2)} | ATR $${sig.atr.toFixed(2)}`,C.c);
          openTrade(sig.side, sig.price, sig.atr);
          tradesToday++;
          saveLog();
        }
      }

      // ── Get live quote for display ──────────────────────────────────
      try {
        const q = await data.getQuote();
        log('💹',`XAUUSD: $${(q.last||q.close).toFixed(2)} | H:$${q.high?.toFixed(2)} L:$${q.low?.toFixed(2)}`,C.dim);
      } catch {}

      printStatus();

    } catch(err) {
      log('⚠️',`Loop error: ${err.message}`,C.y);
    }

    await sleep(POLL_MS);
  }
}

main().catch(e=>{ log('❌',`Fatal: ${e.message}`,C.r); process.exit(1); });
