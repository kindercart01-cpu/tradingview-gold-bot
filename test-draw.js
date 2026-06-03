import { evaluate } from './src/connection.js';

async function injectOverlay() {
  await evaluate(`
    (function() {
      var existing = document.getElementById('bot-overlay');
      if (existing) existing.remove();
      
      var div = document.createElement('div');
      div.id = 'bot-overlay';
      div.style.position = 'absolute';
      div.style.top = '60px';
      div.style.left = '50%';
      div.style.transform = 'translateX(-50%)';
      div.style.zIndex = '999999';
      div.style.background = 'rgba(239,68,68,0.9)';
      div.style.color = 'white';
      div.style.padding = '12px 24px';
      div.style.borderRadius = '8px';
      div.style.fontFamily = 'monospace';
      div.style.fontWeight = 'bold';
      div.style.fontSize = '18px';
      div.style.boxShadow = '0 4px 12px rgba(0,0,0,0.5)';
      div.style.pointerEvents = 'none';
      div.innerHTML = '🔴 SHORT EXECUTED @ 4456.82 | SL: 4466.24 | TP: 4437.99';
      
      document.body.appendChild(div);
    })();
  `);
  console.log("Overlay injected!");
  process.exit(0);
}

injectOverlay();
