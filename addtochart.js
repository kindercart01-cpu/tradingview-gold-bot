/**
 * addtochart.js — Clicks "Add to chart" and verifies strategy is on the chart
 */
import { evaluate } from './src/connection.js';
import * as health from './src/core/health.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));

const addRes = await evaluate(`
  (function() {
    var btns = document.querySelectorAll('button');
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      var t = b.textContent.trim();
      if (/add to chart|save and add|update on chart/i.test(t) && b.offsetParent !== null) {
        b.click(); return 'clicked: ' + t;
      }
    }
    return 'no-add-btn-found';
  })()
`);
console.log('Add to chart:', addRes);

await sleep(3000);

const state = await evaluate(`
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
console.log('Chart state:', state);

const hc = await health.healthCheck();
console.log('Health:', JSON.stringify(hc, null, 2));
