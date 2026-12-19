# ForceCode — desktop AI workspace

ForceCode is a desktop application for Windows and Linux. It opens in its own native window — it is not a hosted web app and does not need an account or paid API key.

## Run the desktop app from source

Install Node.js 20 or newer, then:

```bash
npm install
npm run desktop:dev
```

The first launch downloads the Electron runtime. To build an installer for your current operating system:

```bash
npm run desktop:package
```

Installers are written to `release/` (Windows: NSIS installer; Linux: AppImage). Builds should be made on the target operating system for the most reliable result. `npm run build` only builds the UI and is not the desktop installer.

## AI without API keys

- **Pollinations** (default): the desktop main process connects to the public `text.pollinations.ai` endpoint. No key or sign-in is used. It is a community-run free service, so availability, model selection, and rate limits may change. Do not send confidential source code to a public model.
- **Ollama**: select it under **Настроить модели**. Install Ollama and run `ollama run qwen2.5-coder:7b` once to download the model. ForceCode calls the local Ollama endpoint directly from its desktop process; no browser CORS configuration or external key is needed. After the model is downloaded, Ollama can work offline.

If a model cannot be reached, the app explains the connection issue instead of pretending to generate an answer. Chat history and settings live in the app's local browser storage on this device. The agent does not currently read project files or execute code; attachments and project management are not implemented yet.
