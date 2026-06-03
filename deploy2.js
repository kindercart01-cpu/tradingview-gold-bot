/**
 * deploy2.js — Discovers the Pine Editor button in the actual live DOM,
 *              opens it, injects the strategy, and adds it to the chart.
 */
import { evaluate, getClient } from './src/connection.js';
import * as pine from './src/core/pine.js';
import * as health from './src/core/health.js';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  console.log('\n🥇 GOLD SCALPER DEPLOY — Step 2\n');

  // Health check
  const hc = await health.healthCheck();
  console.log(`✅ CDP connected | ${hc.chart_symbol} @ ${hc.chart_resolution}`);

  // Dump all bottom-bar / toolbar buttons to find the Pine Editor button
  console.log('\n🔍 Scanning UI for Pine Editor button...');
  const uiDump = await evaluate(`
    (function() {
      var results = [];
      var allBtns = document.querySelectorAll('button, [role="button"], [class*="button"]');
      for (var i = 0; i < allBtns.length; i++) {
        var el = allBtns[i];
        if (el.offsetParent === null) continue; // hidden
        var txt  = (el.textContent || '').trim().substring(0, 60);
        var aria = el.getAttribute('aria-label') || '';
        var dn   = el.getAttribute('data-name')   || '';
        var cls  = el.className.substring(0, 80)  || '';
        var id   = el.id || '';
        if (txt || aria || dn) {
          results.push({ txt, aria, dn, id, cls: cls.substring(0,60) });
        }
      }
      return JSON.stringify(results.slice(0, 80));
    })()
  `);

  const btns = JSON.parse(uiDump || '[]');
  // Find anything that looks like Pine Editor
  const pineRelated = btns.filter(b =>
    /pine|script|editor/i.test(b.txt + b.aria + b.dn + b.id)
  );
  console.log('Pine-related buttons:', JSON.stringify(pineRelated, null, 2));

  // Also check for bottomWidgetBar API
  const bwbCheck = await evaluate(`
    (function() {
      try {
        var bwb = window.TradingView && window.TradingView.bottomWidgetBar;
        if (!bwb) return 'no-bwb';
        return 'bwb methods: ' + Object.keys(bwb).filter(k => typeof bwb[k] === 'function').join(', ');
      } catch(e) { return 'err: ' + e.message; }
    })()
  `);
  console.log('\nbottomWidgetBar:', bwbCheck);

  // Check if Monaco is already open
  const monacoOpen = await evaluate(`
    (function() {
      var el = document.querySelector('.monaco-editor.pine-editor-monaco');
      return el ? 'YES - monaco open' : 'NO - monaco not visible';
    })()
  `);
  console.log('Monaco editor:', monacoOpen);

  // Try every possible way to open the Pine editor
  console.log('\n🖊️  Attempting to open Pine Editor...');

  // Method 1: bottomWidgetBar API
  await evaluate(`
    (function() {
      try {
        var bwb = window.TradingView && window.TradingView.bottomWidgetBar;
        if (!bwb) return;
        if (typeof bwb.activateScriptEditorTab === 'function') { bwb.activateScriptEditorTab(); return; }
        if (typeof bwb.showWidget === 'function') { bwb.showWidget('pine-editor'); return; }
        if (typeof bwb.open === 'function') { bwb.open('pine-editor'); return; }
      } catch(e) {}
    })()
  `);
  await sleep(1000);

  // Method 2: Click Pine-related buttons found by scan
  const clickResult = await evaluate(`
    (function() {
      var selectors = [
        '[aria-label="Pine Editor"]',
        '[aria-label="Pine"]',
        '[data-name="pine-dialog-button"]',
        '[data-name="open-script-editor"]',
        '[data-name="pine-editor"]',
        '[id*="pine"]',
        '[class*="pineEditor"]',
        '[class*="pine-editor"]',
        '[title*="Pine"]',
        '[title*="Script Editor"]',
      ];
      for (var sel of selectors) {
        var el = document.querySelector(sel);
        if (el) { el.click(); return 'clicked: ' + sel; }
      }
      // Text-based search
      var allEls = document.querySelectorAll('button, [role="button"]');
      for (var el of allEls) {
        var t = (el.textContent || el.getAttribute('aria-label') || '').trim();
        if (/pine editor|pine script|script editor/i.test(t)) {
          el.click(); return 'text-clicked: ' + t.substring(0,40);
        }
      }
      return 'not-found';
    })()
  `);
  console.log('Click result:', clickResult);
  await sleep(2000);

  // Method 3: keyboard shortcut Alt+E (TradingView Pine Editor shortcut)
  const client = await getClient();
  await client.Input.dispatchKeyEvent({ type: 'keyDown', modifiers: 1, key: 'e', code: 'KeyE', windowsVirtualKeyCode: 69 });
  await client.Input.dispatchKeyEvent({ type: 'keyUp', key: 'e', code: 'KeyE' });
  await sleep(1500);

  // Check if Monaco is now open
  for (let i = 0; i < 10; i++) {
    const ready = await evaluate(`(function(){ return !!document.querySelector('.monaco-editor.pine-editor-monaco'); })()`);
    if (ready) { console.log('✅ Monaco editor is open!'); break; }
    await sleep(500);
  }

  // Now try injecting via pine module
  console.log('\n📝 Injecting Pine Strategy...');
  const source = readFileSync(path.join(__dirname, 'gold_scalp_strategy.pine'), 'utf8');

  try {
    const setRes = await pine.setSource({ source });
    console.log('✅ setSource:', JSON.stringify(setRes));
    await sleep(1000);

    const compRes = await pine.smartCompile();
    console.log('✅ smartCompile:', JSON.stringify(compRes));
  } catch(e) {
    console.log('❌ pine inject failed:', e.message);

    // Final fallback: inject directly into Monaco if it's visible
    const directInject = await evaluate(`
      (function() {
        try {
          // Try all Monaco instances
          if (window.monaco) {
            var editors = window.monaco.editor.getEditors();
            if (editors.length > 0) {
              editors[0].setValue(${JSON.stringify(source)});
              return 'direct monaco: set ' + editors.length + ' editors';
            }
          }
          // React fiber approach
          var container = document.querySelector('.monaco-editor');
          if (!container) return 'no monaco container';
          var el = container;
          for (var i = 0; i < 30; i++) {
            if (!el) break;
            var k = Object.keys(el).find(function(k){ return k.startsWith('__reactFiber$'); });
            if (k) {
              var cur = el[k];
              for (var d = 0; d < 20; d++) {
                if (!cur) break;
                if (cur.memoizedProps && cur.memoizedProps.value && cur.memoizedProps.value.monacoEnv) {
                  var env = cur.memoizedProps.value.monacoEnv;
                  var eds = env.editor.getEditors();
                  if (eds.length > 0) { eds[0].setValue(${JSON.stringify(source)}); return 'fiber editor set'; }
                }
                cur = cur.return;
              }
            }
            el = el.parentElement;
          }
          return 'could not find editor';
        } catch(ex) { return 'error: ' + ex.message; }
      })()
    `);
    console.log('Direct inject:', directInject);

    // Click "Add to chart" button
    await sleep(1000);
    const addBtn = await evaluate(`
      (function() {
        var btns = document.querySelectorAll('button');
        for (var b of btns) {
          var t = b.textContent.trim();
          if (/add to chart|save and add|update on chart/i.test(t)) {
            b.click(); return 'clicked: ' + t;
          }
        }
        return 'no-add-btn';
      })()
    `);
    console.log('Add to chart:', addBtn);
  }

  // Final state
  const finalState = await evaluate(`
    (function() {
      try {
        var chart = window.TradingViewApi._activeChartWidgetWV.value();
        return JSON.stringify({
          symbol: chart.symbol(),
          resolution: chart.resolution(),
          studies: chart.getAllStudies().map(function(s){ return s.name; })
        });
      } catch(e) { return '{"error":"'+e.message+'"}'; }
    })()
  `);
  console.log('\n📊 Final chart state:', finalState);
  console.log('\n✅ Done! Now run: node bot.js');
}

main().catch(e => { console.error('❌ Fatal:', e.message, e.stack); process.exit(1); });
