const {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  clipboard,
  screen,
  Tray,
  Menu,
  nativeImage,
  Notification,
  desktopCapturer,
} = require('electron');
const path = require('path');

let overlayWindow = null;
let tray = null;

// ---------------------------------------------------------------------------
// Tray icon – generated in memory (no PNG file required)
// ---------------------------------------------------------------------------
function makeTrayIcon() {
  const size = 16;
  const buf = Buffer.alloc(size * size * 4, 0);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const dx = x - 7.5;
      const dy = y - 7.5;
      const d = Math.sqrt(dx * dx + dy * dy);

      if (d <= 5.5) {
        // Filled circle – sky blue
        buf[i]     = 64;
        buf[i + 1] = 156;
        buf[i + 2] = 255;
        buf[i + 3] = 255;
      } else if (d <= 7) {
        // Ring – white border
        buf[i]     = 255;
        buf[i + 1] = 255;
        buf[i + 2] = 255;
        buf[i + 3] = 255;
      }
      // else: transparent
    }
  }

  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

// ---------------------------------------------------------------------------
// Overlay window
// ---------------------------------------------------------------------------
function createOverlay() {
  if (overlayWindow) return;

  const { x, y, width, height } = screen.getPrimaryDisplay().bounds;

  overlayWindow = new BrowserWindow({
    x,
    y,
    width,
    height,
    frame: false,
    transparent: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    show: false, // shown only after screenshot is ready
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });

  overlayWindow.loadFile(path.join(__dirname, 'overlay.html'));
  overlayWindow.setAlwaysOnTop(true, 'screen-saver');

  overlayWindow.on('closed', () => {
    overlayWindow = null;
  });
}

// ---------------------------------------------------------------------------
// IPC handlers
// ---------------------------------------------------------------------------
function registerIpc() {
  // Renderer calls this to grab the screenshot (before the overlay is visible)
  ipcMain.handle('get-screenshot', async () => {
    const { width, height } = screen.getPrimaryDisplay().bounds;
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: Math.round(width), height: Math.round(height) },
    });
    // getSources returns all screens; pick the primary one (index 0 on most setups)
    return sources[0].thumbnail.toDataURL();
  });

  // Renderer signals the screenshot is loaded – now it's safe to show
  ipcMain.on('screenshot-ready', () => {
    if (overlayWindow) {
      overlayWindow.show();
      overlayWindow.focus();
    }
  });

  // User clicked a color
  ipcMain.on('color-picked', (_event, hex) => {
    clipboard.writeText(hex);
    if (overlayWindow) overlayWindow.close();

    if (Notification.isSupported()) {
      new Notification({
        title: 'Color copied!',
        body: hex,
        silent: true,
      }).show();
    }
  });

  // Escape pressed
  ipcMain.on('close-overlay', () => {
    if (overlayWindow) overlayWindow.close();
  });
}

// ---------------------------------------------------------------------------
// App lifecycle
// ---------------------------------------------------------------------------
app.whenReady().then(() => {
  if (process.platform === 'darwin') app.dock.hide();

  registerIpc();

  // Tray
  tray = new Tray(makeTrayIcon());
  tray.setToolTip('Screen Eyedropper\nCtrl+Shift+E to pick a color');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Pick Color  (Ctrl+Shift+E)', click: createOverlay },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() },
    ])
  );
  tray.on('click', createOverlay);

  // Global shortcut
  const ok = globalShortcut.register('CommandOrControl+Shift+E', () => {
    if (overlayWindow) overlayWindow.close();
    else createOverlay();
  });

  if (!ok) {
    console.warn('Could not register Ctrl+Shift+E – another app may own it.');
  }

  // Startup hint
  if (Notification.isSupported()) {
    new Notification({
      title: 'Screen Eyedropper is running',
      body: 'Press Ctrl+Shift+E to pick a color from your screen.',
      silent: true,
    }).show();
  }
});

// Keep running in the background after overlay closes
app.on('window-all-closed', () => {
  /* intentionally empty – the tray keeps the process alive */
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});
