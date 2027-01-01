const { app, BrowserWindow, Menu, Tray, clipboard, globalShortcut, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const museTr = require('./muse-tr');
const { watchDoubleCopy } = require('./double-copy');
const { limitText } = require('./shortcut-text');

const isMac = process.platform === 'darwin';

let mainWindow;
let settingsWindow;
let tray; // keeps the menu bar icon from being garbage collected
let trayMenu;
let dockCheck;
let isQuitting = false; // true when the app really quits, not only closes to the menu bar
let mainWindowPainted = false; // true once the window can be shown without a white flash
let mainWindowReady = false; // true once the page listens for IPC messages
let pendingShortcutText = null;
let stopDoubleCopy = null;
const museRequests = new Map(); // webContents id -> AbortController of its latest request

const createMainWindow = () => {
  mainWindow = new BrowserWindow({
    width: 800,
    height: 600,
    minWidth: 600,
    minHeight: 400,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    },
    titleBarStyle: 'hiddenInset',
    show: false
  });

  mainWindowReady = false;
  mainWindow.webContents.on('did-start-loading', () => {
    mainWindowReady = false;
  });

  mainWindow.loadFile('index.html');

  mainWindowPainted = false;
  mainWindow.once('ready-to-show', () => {
    mainWindowPainted = true;
    bringToFront();
  });

  mainWindow.on('close', (event) => {
    if (!isMac || isQuitting) return;
    event.preventDefault();
    closeToMenuBar();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    if (!isQuitting) setDockIconVisible(false);
  });
};

const createSettingsWindow = () => {
  if (settingsWindow) {
    settingsWindow.focus();
    return;
  }

  settingsWindow = new BrowserWindow({
    width: 500,
    height: 400,
    parent: mainWindow,
    modal: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    },
    titleBarStyle: 'hiddenInset',
    show: false
  });

  settingsWindow.loadFile('settings.html');

  settingsWindow.once('ready-to-show', () => {
    settingsWindow.show();
  });

  settingsWindow.on('closed', () => {
    if (mainWindow) {
      mainWindow.webContents.send('settings-closed');
    }
    settingsWindow = null;
  });
};

// A packaged app gets its icon from the bundle. In development the Dock has to be told, and
// told again each time the icon comes back.
const setDevelopmentDockIcon = () => {
  if (!app.isPackaged) app.dock.setIcon(path.join(__dirname, 'assets', 'icon.png'));
};

// dock.show() and dock.hide() finish later, and Electron ignores a hide() that comes within
// a second after a show(). So check again afterwards and correct the icon if needed.
const setDockIconVisible = (visible) => {
  if (!isMac) return;
  clearTimeout(dockCheck);
  if (app.dock.isVisible() !== visible) {
    if (visible) {
      app.dock.show().then(() => {
        setDevelopmentDockIcon();
        focusMainWindow(); // showing the icon can take the focus away from the window
      });
    } else {
      app.dock.hide();
    }
  }
  dockCheck = setTimeout(() => {
    if (app.dock.isVisible() !== visible) setDockIconVisible(visible);
  }, 1100);
};

const focusMainWindow = () => {
  if (!mainWindow?.isVisible()) return;
  mainWindow.focus();
  app.focus({ steal: true });
};

const bringToFront = () => {
  if (!mainWindow || !mainWindowPainted) return; // 'ready-to-show' calls this again
  setDockIconVisible(true);
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  focusMainWindow();
};

const showMainWindow = () => {
  if (mainWindow) {
    bringToFront();
  } else {
    createMainWindow();
  }
};

// The window is hidden, not destroyed, so its text stays and it opens again instantly.
const closeToMenuBar = () => {
  // Electron has already detached this sheet, and close() does nothing in that state
  settingsWindow?.destroy();
  if (mainWindow.isFullScreen()) {
    // Hiding a full screen window leaves an empty black space behind
    mainWindow.once('leave-full-screen', closeToMenuBar);
    mainWindow.setFullScreen(false);
    return;
  }
  mainWindow.hide();
  setDockIconVisible(false);
};

const openSettings = () => {
  // The settings are a sheet of the main window, so that has to be visible first. macOS
  // does not show a sheet, and can hang, while the window comes back from the Dock.
  const wasMinimized = mainWindow?.isMinimized();
  if (wasMinimized) mainWindow.once('restore', createSettingsWindow);
  showMainWindow();
  if (!wasMinimized) createSettingsWindow();
};

const createTray = () => {
  tray = new Tray(path.join(__dirname, 'assets', 'trayTemplate.png'));
  tray.setToolTip('OpenTranslator');
  trayMenu = Menu.buildFromTemplate([
    { label: 'Open OpenTranslator', click: showMainWindow },
    { type: 'separator' },
    {
      id: 'double-copy',
      label: 'Translate with Cmd+C+C',
      type: 'checkbox',
      checked: readSettings().doubleCopyTranslate,
      click: (item) => writeSettings({ ...readSavedSettings(), doubleCopyTranslate: item.checked })
    },
    { label: 'Settings...', click: openSettings },
    { type: 'separator' },
    { label: 'Quit OpenTranslator', click: () => app.quit() }
  ]);
  tray.setContextMenu(trayMenu);
};

const sendPendingShortcutText = () => {
  if (!pendingShortcutText || !mainWindow || !mainWindowReady) return;
  mainWindow.webContents.send('translate-shortcut', pendingShortcutText);
  pendingShortcutText = null;
};

// The change count goes up when an app clears the clipboard, slightly before it writes the
// new text, so an empty clipboard is read again for a short time.
const readCopiedText = async () => {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const text = clipboard.readText();
    if (text.trim()) return text;
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  return '';
};

const handleDoubleCopy = async () => {
  const text = await readCopiedText();
  if (!text) return;

  pendingShortcutText = limitText(text);
  showMainWindow();
  sendPendingShortcutText();
};

const applyDoubleCopySetting = (enabled) => {
  if (enabled && !stopDoubleCopy) {
    stopDoubleCopy = watchDoubleCopy(handleDoubleCopy);
    if (stopDoubleCopy) console.log('Watching for Cmd+C+C');
  } else if (!enabled && stopDoubleCopy) {
    stopDoubleCopy();
    stopDoubleCopy = null;
  }
};

// The settings and the shortcut belong to one running app, so a second launch only shows
// the window of the first one.
const isFirstInstance = app.requestSingleInstanceLock();
if (!isFirstInstance) app.quit();

app.whenReady().then(() => {
  if (!isFirstInstance) return;

  if (isMac) {
    setDevelopmentDockIcon();
    createTray();
  }
  createMainWindow();
  app.on('second-instance', showMainWindow);
  app.on('activate', () => {
    if (!mainWindow?.isVisible()) showMainWindow();
  });
  applyDoubleCopySetting(readSettings().doubleCopyTranslate);

  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Settings',
          accelerator: 'CmdOrCtrl+,',
          click: () => openSettings()
        },
        { type: 'separator' },
        ...(isMac ? [
          { role: 'close' },
          {
            label: 'Close to Menu Bar',
            accelerator: 'Cmd+Q',
            click: () => mainWindow?.close()
          },
          {
            label: 'Quit OpenTranslator',
            accelerator: 'Option+Cmd+Q',
            click: () => app.quit()
          }
        ] : [
          {
            label: 'Quit',
            accelerator: 'Ctrl+Q',
            click: () => app.quit()
          }
        ])
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectall' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);

  globalShortcut.register('CmdOrCtrl+Shift+T', () => {
    showMainWindow();
    mainWindow.webContents.send('focus-input');
  });
});

app.on('window-all-closed', () => {
  if (!isMac) {
    app.quit();
  }
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  applyDoubleCopySetting(false);
});

const readSavedSettings = () => {
  const settingsPath = path.join(app.getPath('userData'), 'settings.json');
  try {
    if (fs.existsSync(settingsPath)) {
      return JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    }
  } catch (error) {
    console.error('Error reading settings:', error);
  }
  return {};
};

const readSettings = () => {
  const saved = readSavedSettings();
  return {
    museUrl: museTr.DEFAULT_URL,
    museModel: museTr.DEFAULT_MODEL,
    doubleCopyTranslate: true,
    ...saved,
    apiProvider: saved.apiProvider || 'muse-tr'
  };
};

ipcMain.handle('get-settings', () => readSettings());

ipcMain.on('renderer-ready', (event) => {
  if (event.sender !== mainWindow?.webContents) return;
  mainWindowReady = true;
  sendPendingShortcutText();
});

const writeSettings = (settings) => {
  const settingsPath = path.join(app.getPath('userData'), 'settings.json');
  try {
    fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2));
    applyDoubleCopySetting(settings.doubleCopyTranslate);
    return true;
  } catch (error) {
    console.error('Error saving settings:', error);
    return false;
  } finally {
    // Keep the tray menu and an open settings window the same as what is saved
    const { doubleCopyTranslate } = readSettings();
    if (trayMenu) trayMenu.getMenuItemById('double-copy').checked = doubleCopyTranslate;
    settingsWindow?.webContents.send('double-copy-changed', doubleCopyTranslate);
  }
};

ipcMain.handle('save-settings', (event, settings) => writeSettings(settings));

ipcMain.handle('open-settings', () => {
  createSettingsWindow();
  return true;
});

const cancelMuseRequest = (webContentsId) => {
  museRequests.get(webContentsId)?.abort();
  museRequests.delete(webContentsId);
};

ipcMain.on('cancel-translation', (event) => cancelMuseRequest(event.sender.id));

const translateWithMuse = async (sender, { requestId, text, sourceLang, targetLang, settings }) => {
  const senderId = sender.id;
  const controller = new AbortController();
  const abort = () => controller.abort();
  museRequests.set(senderId, controller);
  sender.once('destroyed', abort);

  try {
    return await museTr.translate({
      text,
      sourceLang,
      targetLang,
      baseUrl: settings.museUrl,
      model: settings.museModel,
      signal: controller.signal,
      onDelta: (delta) => {
        if (requestId && !controller.signal.aborted && !sender.isDestroyed()) {
          sender.send('translation-chunk', { requestId, delta });
        }
      }
    });
  } catch (error) {
    // A newer request took over, or the window is gone: nobody is waiting for this one.
    if (controller.signal.aborted) return null;
    throw error;
  } finally {
    if (!sender.isDestroyed()) sender.removeListener('destroyed', abort);
    if (museRequests.get(senderId) === controller) museRequests.delete(senderId);
  }
};

ipcMain.handle('translate-text', async (event, { requestId, text, sourceLang, targetLang, settings }) => {
  const axios = require('axios');
  
  try {
    const { apiProvider, apiKey, apiUrl, model } = settings;
    
    cancelMuseRequest(event.sender.id);
    if (apiProvider === 'muse-tr') {
      return await translateWithMuse(event.sender, { requestId, text, sourceLang, targetLang, settings });
    }

    if (!apiKey) {
      throw new Error('API key not configured');
    }

    let response;
    
    switch (apiProvider) {
      case 'openai':
        response = await axios.post('https://api.openai.com/v1/chat/completions', {
          model: model || 'gpt-3.5-turbo',
          messages: [{
            role: 'user',
            content: `Translate the following text from ${sourceLang} to ${targetLang}. Only return the translation, no explanations:\n\n${text}`
          }],
          temperature: 0.3
        }, {
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
          }
        });
        return response.data.choices[0].message.content.trim();
        
      case 'anthropic':
        response = await axios.post('https://api.anthropic.com/v1/messages', {
          model: model || 'claude-3-sonnet-20240229',
          max_tokens: 1000,
          messages: [{
            role: 'user',
            content: `Translate the following text from ${sourceLang} to ${targetLang}. Only return the translation, no explanations:\n\n${text}`
          }]
        }, {
          headers: {
            'x-api-key': apiKey,
            'Content-Type': 'application/json',
            'anthropic-version': '2023-06-01'
          }
        });
        return response.data.content[0].text.trim();
        
      case 'custom':
        if (!apiUrl) {
          throw new Error('Custom API URL not configured');
        }
        response = await axios.post(apiUrl, {
          prompt: `Translate the following text from ${sourceLang} to ${targetLang}. Only return the translation, no explanations:\n\n${text}`,
          model: model
        }, {
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
          }
        });
        return response.data.response || response.data.choices?.[0]?.message?.content || response.data.text;
        
      default:
        throw new Error('Unsupported API provider');
    }
  } catch (error) {
    console.error('Translation error:', error);
    throw error;
  }
});