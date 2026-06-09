/* global ipcRenderer */
const { ipcRenderer } = require('electron');

// ─── Constants ───────────────────────────────────────────────────────────────
const MAG_RADIUS   = 90;   // magnifier circle radius (px)
const MAG_ZOOM     = 8;    // zoom factor inside the magnifier
const GRID_CELLS   = 11;   // number of pixel-grid cells across the magnifier (odd)

// ─── DOM ─────────────────────────────────────────────────────────────────────
const canvas  = document.getElementById('canvas');
const ctx     = canvas.getContext('2d', { willReadFrequently: true });
const loading = document.getElementById('loading');

// Match canvas to the physical window size
canvas.width  = window.screen.width;
canvas.height = window.screen.height;

// ─── State ───────────────────────────────────────────────────────────────────
let mx = Math.round(canvas.width  / 2);
let my = Math.round(canvas.height / 2);
let screenshotCanvas = null;
let screenshotCtx    = null;
let ready = false;

// ─── Helpers ─────────────────────────────────────────────────────────────────
function toHex(r, g, b) {
  return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}

function sampleColor(x, y) {
  if (!screenshotCtx) return { r: 0, g: 0, b: 0 };
  const px = screenshotCtx.getImageData(
    Math.max(0, Math.min(x, canvas.width  - 1)),
    Math.max(0, Math.min(y, canvas.height - 1)),
    1, 1
  ).data;
  return { r: px[0], g: px[1], b: px[2] };
}

// ─── Render ──────────────────────────────────────────────────────────────────
function render() {
  if (!ready) return;

  // 1. Draw screenshot
  ctx.drawImage(screenshotCanvas, 0, 0);

  // 2. Light dim overlay (helps focus)
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // 3. Magnifier + color badge
  const color = sampleColor(mx, my);
  const hex   = toHex(color.r, color.g, color.b);
  drawMagnifier(mx, my, color, hex);

  // 4. Custom cursor drawn on top
  drawCursor(mx, my);

  requestAnimationFrame(render);
}

// ─── Magnifier ───────────────────────────────────────────────────────────────
function drawMagnifier(cx, cy, color, hex) {
  const r    = MAG_RADIUS;
  const diam = r * 2;

  // Position: prefer upper-right, push inside screen edges
  let bx = cx + 30;
  let by = cy - diam - 60;
  if (bx + diam + 10 > canvas.width)  bx = cx - diam - 30;
  if (by < 10)                         by = cy + 20;
  if (by + diam + 60 > canvas.height)  by = canvas.height - diam - 65;

  const midX = bx + r;
  const midY = by + r;

  // ── Zoomed screenshot ──
  ctx.save();
  ctx.beginPath();
  ctx.arc(midX, midY, r, 0, Math.PI * 2);
  ctx.clip();

  const srcW = diam / MAG_ZOOM;
  const srcH = diam / MAG_ZOOM;
  ctx.drawImage(
    screenshotCanvas,
    cx - srcW / 2, cy - srcH / 2, srcW, srcH,  // source
    bx, by, diam, diam                           // destination
  );
  ctx.restore();

  // ── Pixel grid ──
  ctx.save();
  ctx.beginPath();
  ctx.arc(midX, midY, r, 0, Math.PI * 2);
  ctx.clip();

  const cellSize = diam / GRID_CELLS;
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth   = 0.5;

  for (let i = 0; i <= GRID_CELLS; i++) {
    const gx = bx + i * cellSize;
    ctx.beginPath(); ctx.moveTo(gx, by); ctx.lineTo(gx, by + diam); ctx.stroke();
    const gy = by + i * cellSize;
    ctx.beginPath(); ctx.moveTo(bx, gy); ctx.lineTo(bx + diam, gy); ctx.stroke();
  }
  ctx.restore();

  // ── Center pixel highlight ──
  ctx.save();
  ctx.beginPath();
  ctx.arc(midX, midY, r, 0, Math.PI * 2);
  ctx.clip();

  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(midX - cellSize / 2, midY - cellSize / 2, cellSize, cellSize);
  ctx.restore();

  // ── Crosshair ──
  ctx.save();
  ctx.beginPath();
  ctx.arc(midX, midY, r, 0, Math.PI * 2);
  ctx.clip();

  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(midX - 12, midY); ctx.lineTo(midX + 12, midY);
  ctx.moveTo(midX, midY - 12); ctx.lineTo(midX, midY + 12);
  ctx.stroke();
  ctx.restore();

  // ── Outer ring ──
  ctx.save();
  ctx.shadowColor   = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur    = 14;
  ctx.beginPath();
  ctx.arc(midX, midY, r, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth   = 3;
  ctx.stroke();
  ctx.restore();

  // ── Color badge below magnifier ──
  drawColorBadge(bx, by + diam + 8, diam, color, hex);
}

function drawColorBadge(bx, by, w, color, hex) {
  const h = 52;
  const rad = 8;

  // Background pill
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur  = 12;

  ctx.fillStyle = '#16213e';
  ctx.beginPath();
  ctx.roundRect(bx, by, w, h, rad);
  ctx.fill();

  ctx.shadowColor = 'transparent';

  // Swatch
  const sw = 32;
  ctx.fillStyle = `rgb(${color.r},${color.g},${color.b})`;
  ctx.beginPath();
  ctx.roundRect(bx + 10, by + 10, sw, sw, 4);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth   = 1;
  ctx.stroke();

  // Hex
  ctx.fillStyle   = '#ffffff';
  ctx.font        = 'bold 14px "Consolas", monospace';
  ctx.textAlign   = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(hex, bx + 50, by + 20);

  // RGB
  ctx.fillStyle   = 'rgba(255,255,255,0.55)';
  ctx.font        = '11px "Consolas", monospace';
  ctx.fillText(`${color.r}, ${color.g}, ${color.b}`, bx + 50, by + 38);

  ctx.restore();
}

// ─── Eyedropper cursor ───────────────────────────────────────────────────────
function drawCursor(x, y) {
  ctx.save();
  ctx.translate(x, y);

  // Shadow
  ctx.shadowColor  = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur   = 4;
  ctx.shadowOffsetX = 1;
  ctx.shadowOffsetY = 1;

  // Tube body (diagonal line, thick)
  ctx.lineCap     = 'round';
  ctx.lineJoin    = 'round';
  ctx.strokeStyle = '#222';
  ctx.lineWidth   = 7;
  ctx.beginPath();
  ctx.moveTo(0, -20); ctx.lineTo(12, -8);
  ctx.stroke();

  ctx.strokeStyle = '#f0f0f0';
  ctx.lineWidth   = 5;
  ctx.beginPath();
  ctx.moveTo(0, -20); ctx.lineTo(12, -8);
  ctx.stroke();

  // Bulb at top
  ctx.beginPath();
  ctx.arc(-3, -23, 5, 0, Math.PI * 2);
  ctx.fillStyle   = '#64aaff';
  ctx.shadowColor = 'transparent';
  ctx.fill();
  ctx.strokeStyle = '#222';
  ctx.lineWidth   = 1.5;
  ctx.stroke();

  // Tip nib
  ctx.strokeStyle = '#222';
  ctx.lineWidth   = 5;
  ctx.lineCap     = 'round';
  ctx.beginPath();
  ctx.moveTo(12, -8); ctx.lineTo(16, -4);
  ctx.stroke();

  ctx.strokeStyle = '#f0f0f0';
  ctx.lineWidth   = 3;
  ctx.beginPath();
  ctx.moveTo(12, -8); ctx.lineTo(16, -4);
  ctx.stroke();

  // Hotspot dot (tip of the nib = click point)
  ctx.beginPath();
  ctx.arc(17, -3, 2.5, 0, Math.PI * 2);
  ctx.fillStyle   = '#ff4a4a';
  ctx.shadowColor = 'rgba(255,74,74,0.5)';
  ctx.shadowBlur  = 6;
  ctx.fill();

  ctx.restore();
}

// ─── Events ──────────────────────────────────────────────────────────────────
window.addEventListener('mousemove', e => {
  mx = e.clientX;
  my = e.clientY;
});

window.addEventListener('click', e => {
  if (!ready) return;
  const c   = sampleColor(e.clientX, e.clientY);
  const hex = toHex(c.r, c.g, c.b);
  ipcRenderer.send('color-picked', hex);
});

window.addEventListener('contextmenu', e => {
  e.preventDefault();
  ipcRenderer.send('close-overlay');
});

window.addEventListener('keydown', e => {
  if (e.key === 'Escape') ipcRenderer.send('close-overlay');
});

// ─── Init ─────────────────────────────────────────────────────────────────────
(async () => {
  try {
    const dataURL = await ipcRenderer.invoke('get-screenshot');

    const img = new Image();
    await new Promise((res, rej) => {
      img.onload  = res;
      img.onerror = rej;
      img.src = dataURL;
    });

    // Draw screenshot into an offscreen canvas for fast pixel sampling
    screenshotCanvas = document.createElement('canvas');
    screenshotCanvas.width  = canvas.width;
    screenshotCanvas.height = canvas.height;
    screenshotCtx = screenshotCanvas.getContext('2d', { willReadFrequently: true });
    screenshotCtx.drawImage(img, 0, 0, canvas.width, canvas.height);

    // Hide loading indicator and signal main process to show the window
    loading.style.display = 'none';
    ready = true;
    ipcRenderer.send('screenshot-ready');

    render();
  } catch (err) {
    console.error('Screenshot failed:', err);
    ipcRenderer.send('close-overlay');
  }
})();
