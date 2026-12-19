const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');

const isDev = !app.isPackaged;
let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1420,
    height: 940,
    minWidth: 760,
    minHeight: 620,
    backgroundColor: '#0c0e13',
    title: 'ForceCode',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (isDev) mainWindow.loadURL('http://127.0.0.1:5173');
  else mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

ipcMain.handle('forcecode:ask', async (_event, { provider, messages, ollamaUrl }) => {
  if (!Array.isArray(messages) || messages.length === 0) throw new Error('Нет сообщений для модели.');
  const safeMessages = messages.slice(-12).map(({ role, content }) => ({
    role: role === 'assistant' ? 'assistant' : 'user',
    content: String(content).slice(0, 12000),
  }));

  if (provider === 'ollama') {
    const base = String(ollamaUrl || 'http://localhost:11434').replace(/\/$/, '');
    let response;
    try {
      response = await fetch(`${base}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(65000),
        body: JSON.stringify({
          model: 'qwen2.5-coder:7b', stream: false,
          messages: [
            { role: 'system', content: 'Ты ForceCode, помощник-разработчик. Отвечай на языке пользователя, используй Markdown и блоки кода.' },
            ...safeMessages,
          ],
        }),
      });
    } catch (error) {
      if (error.name === 'TimeoutError') throw new Error('Ollama не ответила за 65 секунд.');
      throw new Error('Не удалось подключиться к Ollama. Запустите Ollama и установите qwen2.5-coder:7b командой ollama run qwen2.5-coder:7b.');
    }
    if (!response.ok) throw new Error(`Ollama ответила ${response.status}. Установите модель командой ollama run qwen2.5-coder:7b.`);
    const data = await response.json();
    if (!data.message?.content) throw new Error('Ollama вернула пустой ответ.');
    return data.message.content.slice(0, 18000);
  }

  const system = 'Ты ForceCode, дружелюбный и компетентный AI-агент для разработки. Отвечай на языке пользователя. Давай точные, практически применимые советы, используй Markdown и блоки кода. Если не уверен, честно скажи. Ты не имеешь доступа к файлам пользователя и не выполняешь код.';
  const conversation = safeMessages.map(m => `${m.role === 'user' ? 'Пользователь' : 'Ассистент'}: ${m.content}`).join('\n\n');
  const prompt = `${system}\n\n${conversation}\n\nАссистент:`;
  let response;
  try {
    response = await fetch(`https://text.pollinations.ai/${encodeURIComponent(prompt)}?model=openai&seed=42`, {
      headers: { Accept: 'text/plain' }, signal: AbortSignal.timeout(65000),
    });
  } catch (error) {
    if (error.name === 'TimeoutError') throw new Error('Pollinations не ответил за 65 секунд. Попробуйте снова или подключите Ollama.');
    throw new Error('Не удалось подключиться к Pollinations. Проверьте интернет или выберите локальную Ollama.');
  }
  if (!response.ok) throw new Error(`Pollinations ответил ${response.status}. Возможно, сервис перегружен — попробуйте позже.`);
  const text = (await response.text()).trim();
  if (!text) throw new Error('Модель вернула пустой ответ.');
  return text.slice(0, 18000);
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
