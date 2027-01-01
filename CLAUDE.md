# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

OpenTranslator is an Electron-based desktop translation application that provides a DeepL-like interface for translating text using various LLM providers (Muse Glimmer through a local LM Studio server, OpenAI, Anthropic, or custom APIs). The app features a clean two-pane interface with source and target text areas, language selection, and settings management.

## Development Commands

```bash
# Start the application in development mode
npm start

# Start with development tools enabled
npm run dev

# Build for distribution
npm run build

# Create distributable packages
npm run dist

# Package without publishing
npm run pack

# Clean build artifacts
npm run clean-dist

# Run unit tests (node:test)
npm test
```

## Architecture

The application follows a standard Electron architecture with three main processes:

### Main Process (`main.js`)
- Creates and manages application windows (main + settings modal)
- Handles IPC communication between processes
- Manages settings persistence in userData directory
- Implements translation logic with API calls to different providers
- Handles global shortcuts and menu creation
- Keeps the app in the macOS menu bar (see below)
- Runs the Cmd+C+C watcher and hands the copied text to the main window

### Renderer Processes
- **Main Window**: `index.html` + `renderer.js` - Translation interface
- **Settings Window**: `settings.html` + `settings.js` - Configuration interface

### Preload Script (`preload.js`)
- Exposes secure APIs to renderer processes via `electronAPI`
- Bridges IPC communication between main and renderer processes

## Key Components

### Translation System
- Supports Muse Glimmer (local, default for fresh installs), OpenAI (GPT models), Anthropic (Claude), and custom API endpoints
- Language detection and 13+ language support
- 5000 character limit per translation
- Translation logic centralized in main process for security
- Muse Glimmer output is streamed. Each request has an id, a newer request aborts the older one, and the renderer ignores chunks and results of any request that is not the active one

### Cmd+C+C (`double-copy.js`, macOS only)
- Polls the Cmd key state and `NSPasteboard.changeCount` through `koffi` every 30ms. Do not replace it with `globalShortcut` on Cmd+C, which swallows the normal copy
- `createDoubleCopyDetector()` is a pure state machine. `createNativeInput()` holds the FFI and returns null when it is not available, in which case the app runs without the shortcut
- The renderer sends `renderer-ready` once its listeners are set up. Text copied while the window is not loaded waits for that message
- `koffi` stays on 2.x because that package includes the binaries for both arm64 and x64. Version 3 installs only the one for the current machine, which breaks the other mac build

### Menu Bar App (macOS only)
- Closing the main window hides it and the Dock icon (`closeToMenuBar()`). Only `isQuitting`, set in `before-quit`, lets it really close. Cmd+Q closes to the menu bar, and Option+Cmd+Q quits
- Always show the window with `showMainWindow()`. It also brings the Dock icon back and handles minimized and missing windows
- Change the Dock icon only through `setDockIconVisible()`. Electron ignores a `dock.hide()` that comes within a second after `dock.show()`, so this function checks again later
- Open the settings with `openSettings()`. They are a sheet of the main window, which must be visible and not minimized
- Save settings with `writeSettings()`, which also updates the watcher, the tray checkbox and an open settings window
- A single instance lock is held per userData directory, so tests need their own `--user-data-dir`
- Windows and Linux have no tray, and closing the window quits

### Icons (`assets/`)
- `icon.svg` and `trayTemplate.svg` are the sources. The PNG and ICNS files are rendered from them, so update all of them together
- The letters are drawn as strokes, so no font is needed. The tray file names must keep `Template`, which makes macOS adapt the color to the menu bar

### Settings Management
- Settings stored as JSON in Electron's userData directory
- Modal settings window with real-time API testing
- Supports API provider switching with dynamic model selection
- `readSettings()` in `main.js` fills in defaults: `apiProvider` (`muse-tr` when none is saved), `museUrl`, `museModel`, `doubleCopyTranslate`
- `museUrl` and `museModel` are separate from `apiUrl` and `model`, so switching providers keeps the values of both
- `muse-tr` needs no `apiKey`: use `isConfigured()` in `renderer.js` instead of checking `apiKey`

### IPC Communication
All renderer-to-main communication happens through exposed APIs:
- `getSettings()` / `saveSettings()` - Settings persistence
- `translateText()` / `cancelTranslation()` - Main translation function
- `onTranslationChunk()` - Partial output of a streamed translation
- `onTranslateShortcut()` / `rendererReady()` - Text copied with Cmd+C+C
- `openSettings()` - Settings window management

## File Structure

- `main.js` - Main Electron process and app lifecycle
- `muse-tr.js` - Prompt, streaming and errors for Muse Glimmer on LM Studio
- `double-copy.js` - Cmd+C+C detection
- `shortcut-text.js` - Pure text helpers for Cmd+C+C, shared by the main process and the main window
- `assets/` - App icon and menu bar icon
- `test/` - Unit tests
- `renderer.js` - Main window UI logic (OpenTranslator class)
- `settings.js` - Settings window logic (SettingsManager class)  
- `preload.js` - Secure IPC bridge
- `index.html/settings.html` - UI markup
- `styles.css/settings.css` - Styling

## API Integration

The app integrates with four API types:
- **Muse Glimmer**: Uses LM Studio's `/v1/completions` with the raw chat template and a prefilled answer, because the chat endpoint cannot turn reasoning off
- **OpenAI**: Uses chat completions endpoint with various GPT models
- **Anthropic**: Uses messages endpoint with Claude models
- **Custom**: Flexible endpoint supporting OpenAI-compatible responses

All API calls include proper error handling and user feedback through the status bar.