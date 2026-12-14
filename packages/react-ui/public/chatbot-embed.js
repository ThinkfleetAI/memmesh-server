/**
 * Chatbot Embed Widget
 *
 * Drop-in script that adds a floating chat bubble to any website.
 *
 * Usage:
 *   <script src="https://app.thinkfleet.ai/chatbot-embed.js"
 *     data-chatbot-id="YOUR_CHATBOT_ID"
 *     data-position="bottom-right"
 *     data-primary-color="#6366f1"
 *     data-bubble-text=""
 *   ></script>
 */
(function () {
  'use strict';

  var script = document.currentScript;
  if (!script) return;

  var chatbotId = script.getAttribute('data-chatbot-id');
  if (!chatbotId) {
    console.error('[Chatbot Embed] Missing data-chatbot-id attribute');
    return;
  }

  var baseUrl = script.src.replace(/\/chatbot-embed\.js(\?.*)?$/, '');
  var position = script.getAttribute('data-position') || 'bottom-right';
  var primaryColor = script.getAttribute('data-primary-color') || '#6366f1';
  var bubbleText = script.getAttribute('data-bubble-text') || '';

  // Position mapping
  var isLeft = position.indexOf('left') !== -1;
  var isTop = position.indexOf('top') !== -1;

  var BUBBLE_SIZE = 60;
  var PANEL_WIDTH = 400;
  var PANEL_HEIGHT = 600;
  var EDGE_OFFSET = 20;
  var GAP = 12;

  // Prefix all IDs to avoid collisions
  var PREFIX = '__ap_chatbot_';

  // --- Inject styles ---
  var style = document.createElement('style');
  style.textContent = [
    '#' + PREFIX + 'bubble {',
    '  position: fixed;',
    '  ' + (isLeft ? 'left' : 'right') + ': ' + EDGE_OFFSET + 'px;',
    '  ' + (isTop ? 'top' : 'bottom') + ': ' + EDGE_OFFSET + 'px;',
    '  width: ' + BUBBLE_SIZE + 'px;',
    '  height: ' + BUBBLE_SIZE + 'px;',
    '  border-radius: 50%;',
    '  background: ' + primaryColor + ';',
    '  color: #fff;',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  cursor: pointer;',
    '  box-shadow: 0 4px 12px rgba(0,0,0,0.15);',
    '  z-index: 2147483646;',
    '  transition: transform 0.2s ease, box-shadow 0.2s ease;',
    '  user-select: none;',
    '  -webkit-user-select: none;',
    '}',
    '#' + PREFIX + 'bubble:hover {',
    '  transform: scale(1.08);',
    '  box-shadow: 0 6px 20px rgba(0,0,0,0.2);',
    '}',
    '#' + PREFIX + 'bubble svg {',
    '  width: 28px;',
    '  height: 28px;',
    '  fill: none;',
    '  stroke: #fff;',
    '  stroke-width: 2;',
    '  stroke-linecap: round;',
    '  stroke-linejoin: round;',
    '}',
    '#' + PREFIX + 'bubble-label {',
    '  position: fixed;',
    '  ' + (isLeft ? 'left' : 'right') + ': ' + (EDGE_OFFSET + BUBBLE_SIZE + 8) + 'px;',
    '  ' + (isTop ? 'top' : 'bottom') + ': ' + (EDGE_OFFSET + 16) + 'px;',
    '  background: #fff;',
    '  color: #333;',
    '  padding: 8px 14px;',
    '  border-radius: 8px;',
    '  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;',
    '  font-size: 14px;',
    '  box-shadow: 0 2px 8px rgba(0,0,0,0.12);',
    '  z-index: 2147483646;',
    '  white-space: nowrap;',
    '  pointer-events: none;',
    '}',
    '#' + PREFIX + 'panel {',
    '  position: fixed;',
    '  ' + (isLeft ? 'left' : 'right') + ': ' + EDGE_OFFSET + 'px;',
    '  ' + (isTop ? 'top' : (EDGE_OFFSET + BUBBLE_SIZE + GAP) + 'px; bottom') + ': ' + EDGE_OFFSET + 'px;',
    '  width: ' + PANEL_WIDTH + 'px;',
    '  ' + (isTop ? 'height: ' + PANEL_HEIGHT + 'px;' : '') + '',
    '  max-height: calc(100vh - ' + (EDGE_OFFSET * 2 + BUBBLE_SIZE + GAP) + 'px);',
    '  border-radius: 16px;',
    '  overflow: hidden;',
    '  box-shadow: 0 8px 32px rgba(0,0,0,0.18);',
    '  z-index: 2147483647;',
    '  display: none;',
    '  flex-direction: column;',
    '  background: #fff;',
    '}',
    '#' + PREFIX + 'panel.open {',
    '  display: flex;',
    '}',
    '#' + PREFIX + 'iframe {',
    '  width: 100%;',
    '  flex: 1;',
    '  border: none;',
    '  background: #fff;',
    '}',
    '@media (max-width: 480px) {',
    '  #' + PREFIX + 'panel {',
    '    width: calc(100vw - ' + (EDGE_OFFSET * 2) + 'px);',
    '    max-height: calc(100vh - ' + (EDGE_OFFSET * 2 + BUBBLE_SIZE + GAP) + 'px);',
    '  }',
    '}',
  ].join('\n');
  document.head.appendChild(style);

  // --- Chat icon SVG ---
  var chatIconSvg = '<svg viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>';
  var closeIconSvg = '<svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';

  // --- Create bubble ---
  var bubble = document.createElement('div');
  bubble.id = PREFIX + 'bubble';
  bubble.innerHTML = chatIconSvg;
  bubble.setAttribute('aria-label', 'Open chat');
  bubble.setAttribute('role', 'button');
  bubble.setAttribute('tabindex', '0');
  document.body.appendChild(bubble);

  // --- Create bubble label (if text provided) ---
  var label = null;
  if (bubbleText) {
    label = document.createElement('div');
    label.id = PREFIX + 'bubble-label';
    label.textContent = bubbleText;
    document.body.appendChild(label);
  }

  // --- Create panel ---
  var panel = document.createElement('div');
  panel.id = PREFIX + 'panel';

  var iframe = document.createElement('iframe');
  iframe.id = PREFIX + 'iframe';
  iframe.setAttribute('title', 'Chat');
  iframe.setAttribute('allow', 'microphone; camera');

  panel.appendChild(iframe);
  document.body.appendChild(panel);

  // --- State ---
  var isOpen = false;
  var iframeLoaded = false;

  function toggle() {
    isOpen = !isOpen;
    if (isOpen) {
      // Lazy-load iframe on first open
      if (!iframeLoaded) {
        iframe.src = baseUrl + '/chatbot/' + chatbotId + '?embed=true';
        iframeLoaded = true;
      }
      panel.classList.add('open');
      bubble.innerHTML = closeIconSvg;
      bubble.setAttribute('aria-label', 'Close chat');
      if (label) label.style.display = 'none';
    } else {
      panel.classList.remove('open');
      bubble.innerHTML = chatIconSvg;
      bubble.setAttribute('aria-label', 'Open chat');
      if (label) label.style.display = '';
    }
  }

  bubble.addEventListener('click', toggle);
  bubble.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggle();
    }
  });

  // Listen for close messages from the iframe
  window.addEventListener('message', function (e) {
    if (e.data && e.data.type === 'ap-chatbot-close') {
      if (isOpen) toggle();
    }
  });
})();
