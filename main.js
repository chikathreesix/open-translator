const { app, BrowserWindow, Menu, clipboard, globalShortcut, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const museTr = require('./muse-tr');
const { watchDoubleCopy } = require('./double-copy');
const { limitText } = require('./shortcut-text');

let mainWindow;
let settingsWindow;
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

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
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

const bringToFront = () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  app.focus({ steal: true });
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
  if (mainWindow) {
    bringToFront();
    sendPendingShortcutText();
  } else {
    createMainWindow();
    mainWindow.once('ready-to-show', bringToFront);
  }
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

app.whenReady().then(() => {
  createMainWindow();
  applyDoubleCopySetting(readSettings().doubleCopyTranslate);

  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Settings',
          accelerator: 'CmdOrCtrl+,',
          click: () => createSettingsWindow()
        },
        { type: 'separator' },
        {
          label: 'Quit',
          accelerator: process.platform === 'darwin' ? 'Cmd+Q' : 'Ctrl+Q',
          click: () => app.quit()
        }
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
    if (mainWindow) {
      mainWindow.focus();
      mainWindow.webContents.send('focus-input');
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createMainWindow();
  }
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

ipcMain.handle('save-settings', (event, settings) => {
  const settingsPath = path.join(app.getPath('userData'), 'settings.json');
  try {
    fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2));
    applyDoubleCopySetting(settings.doubleCopyTranslate);
    return true;
  } catch (error) {
    console.error('Error saving settings:', error);
    return false;
  }
});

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