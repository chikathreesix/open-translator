# OpenTranslator

A modern, Electron-based translation application that works with any LLM model. OpenTranslator provides a DeepL-like interface for translation using Muse Glimmer on your own machine (through LM Studio), OpenAI, Anthropic Claude, or custom API endpoints.

![OpenTranslator Screenshot](screenshot.png)

## Features

- 🏠 **Local Translation**: Muse Glimmer 1.5 through LM Studio, with no API key and streamed output
- ⌘ **Cmd+C+C**: Translate the selected text from any app, like DeepL (macOS)
- 📌 **Menu Bar App**: Stays in the menu bar after you close the window, so Cmd+C+C always works (macOS)
- 🚀 **Multi-Provider Support**: Works with OpenAI GPT models, Anthropic Claude, or custom API endpoints
- 🎨 **Modern UI**: Clean, intuitive interface inspired by DeepL
- ⚡ **Fast Translation**: Real-time translation with keyboard shortcuts
- 🔧 **Customizable**: Configure your preferred API provider and model
- 📋 **Copy to Clipboard**: One-click copy of translated text
- 🌍 **Multiple Languages**: Support for 13+ languages including auto-detection
- 💾 **Settings Persistence**: Your configuration is automatically saved
- ⌨️ **Keyboard Shortcuts**: Quick access with global hotkeys

## Installation

### Prerequisites

- Node.js (v16 or higher)
- npm or yarn

### Setup

1. Clone the repository:
```bash
git clone <repository-url>
cd deepl-copy
```

2. Install dependencies:
```bash
npm install
```

3. Start the application:
```bash
npm start
```

## Configuration

### Local Setup with LM Studio (default)

A fresh install uses **Muse Glimmer (local, muse-tr)**, which needs no API key:

1. Install [LM Studio](https://lmstudio.ai/) and download `meta/muse-glimmer-1.5`
2. Load the model: `lms load meta/muse-glimmer-1.5`
3. Start the server: `lms server start`

The server URL (default `http://127.0.0.1:1234`) and the model name can be changed in the settings. Use "Test Connection" to check them.

If you used an earlier version, your saved provider stays selected. Choose Muse Glimmer in the settings to switch. Your API key, model and URL for the other providers are kept.

### API Setup

1. Open the application and click the "Settings" button (or press `Cmd/Ctrl + ,`)
2. Choose your preferred API provider:
   - **Muse Glimmer (local, muse-tr)**: see above
   - **OpenAI**: GPT-3.5 Turbo, GPT-4, GPT-4 Turbo, GPT-4o
   - **Anthropic**: Claude 3 Haiku, Claude 3 Sonnet, Claude 3 Opus
   - **Custom**: Your own API endpoint

3. Enter your API key and save the settings

### Supported Languages

- Auto-detect
- English
- Spanish
- French
- German
- Italian
- Portuguese
- Russian
- Japanese
- Korean
- Chinese
- Arabic
- Hindi

## Usage

### Basic Translation

1. Enter text in the source language field
2. Select source and target languages
3. Click "Translate" or press `Cmd/Ctrl + Enter`

### Translate from Any App (macOS)

1. Select text in any app
2. Hold `Cmd` and press `C` twice within half a second

OpenTranslator comes to the front with the text filled in and translates it immediately. The source language is detected, and Japanese and English flip automatically: Japanese text goes to English when the target is Japanese, and text in Latin letters goes to Japanese when the target is English. Any other text uses the selected target.

The app must be running, but its window can be closed (see [Menu Bar](#menu-bar-macos)). No Accessibility permission is needed, because the app only checks whether `Cmd` is down and whether the clipboard changed. For the same reason, any two clipboard changes while `Cmd` stays down count, for example `Cmd+C` followed by `Cmd+X`. Turn the shortcut off with "Translate with Cmd+C+C" in the settings or in the menu bar icon.

### Menu Bar (macOS)

Closing the window, or pressing `Cmd + Q`, does not quit the app. It disappears from the Dock and stays in the menu bar, so Cmd+C+C keeps working. Your text and languages are kept until you open the window again.

Click the menu bar icon to open the window, turn Cmd+C+C on or off, open the settings, or quit. To quit completely, use "Quit OpenTranslator" there or press `Option + Cmd + Q`.

On Windows and Linux, closing the window quits the app.

### Keyboard Shortcuts

- `Cmd + C + C` - Translate the selected text from any app (macOS)
- `Cmd/Ctrl + ,` - Open Settings
- `Cmd/Ctrl + Enter` - Translate text
- `Cmd/Ctrl + Shift + T` - Show the window and focus on the input field (global shortcut)
- `Cmd + W` or `Cmd + Q` - Close to the menu bar (macOS)
- `Option + Cmd + Q` - Quit (macOS)

### Features

- **Auto-translate**: Enable in settings to translate as you type
- **History**: Save translation history (optional)
- **Character limit**: 5000 characters per translation
- **Language swap**: Quickly swap source and target languages
- **Copy translation**: One-click copy to clipboard

## Development

### Project Structure

```
deepl-copy/
├── main.js              # Main Electron process
├── muse-tr.js           # Muse Glimmer translation through LM Studio
├── double-copy.js       # Cmd+C+C detection (macOS)
├── shortcut-text.js     # Text helpers for Cmd+C+C
├── renderer.js          # Renderer process (main UI)
├── preload.js           # Preload script for IPC
├── settings.js          # Settings window logic
├── index.html           # Main window HTML
├── settings.html        # Settings window HTML
├── styles.css           # Main window styles
├── settings.css         # Settings window styles
├── assets/              # App icon and menu bar icon
├── test/                # Unit tests
└── package.json         # Project configuration
```

### Building

To build the application for distribution:

```bash
npm run build
```

For production builds:

```bash
npm run dist
```

### Tests

```bash
npm test
```

### Development Mode

Run with development tools:

```bash
npm run dev
```

## API Providers

### Muse Glimmer (local)

- **Model**: `meta/muse-glimmer-1.5`
- **API Key**: Not needed
- **Endpoint**: `http://127.0.0.1:1234/v1/completions` (LM Studio)

### OpenAI

- **Models**: GPT-3.5 Turbo, GPT-4, GPT-4 Turbo, GPT-4o
- **API Key**: Get from [OpenAI Platform](https://platform.openai.com/)
- **Endpoint**: `https://api.openai.com/v1/chat/completions`

### Anthropic

- **Models**: Claude 3 Haiku, Claude 3 Sonnet, Claude 3 Opus
- **API Key**: Get from [Anthropic Console](https://console.anthropic.com/)
- **Endpoint**: `https://api.anthropic.com/v1/messages`

### Custom API

- **Format**: Compatible with OpenAI-style API responses
- **Response**: Should return translation in `choices[0].message.content` or `response` field
- **Headers**: Include `Authorization: Bearer <your-api-key>`

## Troubleshooting

### Common Issues

1. **"Not configured" status**
   - Make sure you've entered your API key in settings
   - Verify the API provider is selected

2. **"Connection failed" error**
   - Check your API key is correct
   - Ensure you have sufficient API credits
   - Verify internet connection

3. **"Cannot reach LM Studio" error**
   - Run `lms server start`
   - Check the server URL in settings

4. **"Model is missing or not loaded" error**
   - Run `lms load meta/muse-glimmer-1.5`
   - Check the model name in settings

5. **Translation not working**
   - Check the console for error messages
   - Verify your API provider is properly configured
   - Ensure the text is within the 5000 character limit

### Debug Mode

To enable debug mode and see detailed error messages:

1. Open Developer Tools (`Cmd/Ctrl + Shift + I`)
2. Check the Console tab for error messages
3. Verify network requests in the Network tab

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Acknowledgments

- Inspired by DeepL's clean interface
- Built with Electron for cross-platform compatibility
- Uses modern web technologies for optimal performance

---

**Note**: OpenAI, Anthropic and custom APIs require valid API keys. Make sure to keep your API keys secure and never share them publicly. 
