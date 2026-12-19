/* Forcecode desktop shell (Electron).
 * Serves the built app from a loopback static server and opens a clean
 * window — no browser tabs, no address bar. Build: `npm run exe`. */
const { app, BrowserWindow, shell, Menu } = require('electron')
const path = require('node:path')
const { startServer } = require('./server.cjs')

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  let mainWindow = null
  let server = null

  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  const createWindow = (url) => {
    mainWindow = new BrowserWindow({
      width: 1440,
      height: 900,
      minWidth: 860,
      minHeight: 560,
      backgroundColor: '#07090f',
      title: 'Forcecode',
      autoHideMenuBar: true,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    })
    Menu.setApplicationMenu(null)
    mainWindow.loadURL(url)

    // External links (docs, github) open in the system browser.
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('https://') || url.startsWith('http://')) {
        shell.openExternal(url)
      }
      return { action: 'deny' }
    })
    mainWindow.on('closed', () => {
      mainWindow = null
    })
  }

  app.whenReady().then(async () => {
    try {
      server = await startServer()
      createWindow(server.url)
    } catch (e) {
      console.error(e)
      app.quit()
      return
    }
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0 && server) createWindow(server.url)
    })
  })

  app.on('window-all-closed', () => {
    app.quit()
  })

  app.on('before-quit', () => {
    if (server) server.close().catch(() => {})
  })
}
