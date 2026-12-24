import { app, shell, BrowserWindow, ipcMain, session } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { initDatabase } from './db/database'
import { registerAllHandlers } from './ipc/handlers'

function configureMangaDexHeaders(): void {
  const appUserAgent = `MiloDex/${app.getVersion() || '1.0.2'} (https://github.com/MiloRuback/MiloDex)`

  session.defaultSession.webRequest.onBeforeSendHeaders(
    {
      urls: [
        'https://uploads.mangadex.org/*',
        'https://api.mangadex.org/*',
        'https://mangadex.network/*',
        'https://*.mangadex.network/*'
      ]
    },
    (details, callback) => {
      const requestHeaders = { ...details.requestHeaders }
      requestHeaders['User-Agent'] = appUserAgent
      requestHeaders['Referer'] = 'https://mangadex.org/'
      callback({ requestHeaders })
    }
  )
}

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#0a0a0f',
    autoHideMenuBar: true,
    icon: join(__dirname, '../../resources/icon.ico'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      webSecurity: false // needed for loading local images in renderer
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // Handle window control IPC
  ipcMain.on('window:minimize', () => mainWindow.minimize())
  ipcMain.on('window:maximize', () => {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize()
    } else {
      mainWindow.maximize()
    }
  })
  ipcMain.on('window:close', () => mainWindow.close())
  ipcMain.on('window:fullscreen', () => {
    mainWindow.setFullScreen(!mainWindow.isFullScreen())
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
    mainWindow.webContents.openDevTools({ mode: 'detach' })
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(async () => {
  electronApp.setAppUserModelId('com.milodev.miodex')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // Ensure renderer requests to MangaDex identify as the MiloDex desktop app
  configureMangaDexHeaders()

  // Initialize database
  await initDatabase()

  // Register all IPC handlers
  registerAllHandlers()

  createWindow()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
