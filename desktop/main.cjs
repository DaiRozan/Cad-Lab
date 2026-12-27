const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { checkForUpdate, downloadAndLaunchInstaller, isAllowedUrl } = require('./updater.cjs')

let mainWin = null
let cachedUpdate = null

function findNativeBinary(relPath) {
  const candidates = [
    path.join(process.resourcesPath || '', 'native', path.basename(relPath)),
    path.join(__dirname, 'native', path.basename(relPath)),
    path.join(__dirname, '..', relPath),
  ]
  return candidates.find((p) => p && fs.existsSync(p)) || null
}

function createWindow() {
  mainWin = new BrowserWindow({
    width: 1480,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#0e1117',
    title: 'Cad-Lab 2026',
    frame: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  const bundledHtml = path.join(__dirname, 'app', 'index.html')
  if (fs.existsSync(bundledHtml)) {
    mainWin.loadFile(bundledHtml)
  } else {
    mainWin.loadFile(path.join(__dirname, '..', 'ui', 'dist', 'index.html'))
  }

  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'File',
        submenu: [
          { role: 'reload' },
          { role: 'toggleDevTools' },
          { type: 'separator' },
          { role: 'quit' },
        ],
      },
      { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' }] },
    ]),
  )

  mainWin.on('closed', () => {
    mainWin = null
  })
}

ipcMain.handle('cad:open-file', async () => {
  if (!mainWin) return null
  const result = await dialog.showOpenDialog(mainWin, {
    title: 'Open CAD Drawing',
    properties: ['openFile'],
    filters: [
      { name: 'CAD Drawings (*.dxf, *.cadlab.json, *.json)', extensions: ['dxf', 'json'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  })
  if (result.canceled || !result.filePaths[0]) return null
  const fp = result.filePaths[0]
  const content = await fs.promises.readFile(fp, 'utf8')
  return { path: fp, name: path.basename(fp), content }
})

ipcMain.handle('cad:save-file', async (_ev, opts = {}) => {
  if (!mainWin) return null
  let targetPath = opts.path || null
  if (!targetPath) {
    const result = await dialog.showSaveDialog(mainWin, {
      title: 'Save CAD Drawing',
      defaultPath: opts.defaultName || 'Drawing1.cadlab.json',
      filters: opts.filters || [
        { name: 'Cad-Lab Drawing (*.cadlab.json)', extensions: ['json'] },
        { name: 'AutoCAD DXF R2000 (*.dxf)', extensions: ['dxf'] },
      ],
    })
    if (result.canceled || !result.filePath) return null
    targetPath = result.filePath
  }
  await fs.promises.writeFile(targetPath, String(opts.content || ''), 'utf8')
  return { path: targetPath, name: path.basename(targetPath) }
})

ipcMain.handle('cad:print-pdf', async (_ev, opts = {}) => {
  if (!mainWin) return null
  const result = await dialog.showSaveDialog(mainWin, {
    title: 'Plot Drawing to PDF',
    defaultPath: opts.defaultName || 'Drawing1.pdf',
    filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
  })
  if (result.canceled || !result.filePath) return null
  const pdf = await mainWin.webContents.printToPDF({
    pageSize: opts.paperSize || 'A3',
    landscape: opts.landscape !== false,
    printBackground: true,
  })
  await fs.promises.writeFile(result.filePath, pdf)
  return { path: result.filePath }
})

ipcMain.handle('cad:native-info', async () => {
  return {
    platform: process.platform,
    version: app.getVersion(),
    rustParser: Boolean(findNativeBinary('native/cad_fast_rs/target/release/cad_fast_rs.exe')),
    cppSidecar: Boolean(findNativeBinary('native/cad_sidecar_cpp/cad_sidecar.exe')),
  }
})

ipcMain.handle('update:get-version', () => app.getVersion())

ipcMain.handle('update:check', async () => {
  try {
    const info = await checkForUpdate(app.getVersion())
    cachedUpdate = info
    return { ok: true, ...info }
  } catch (err) {
    return { ok: false, currentVersion: app.getVersion(), error: err instanceof Error ? err.message : 'Update check failed' }
  }
})

ipcMain.handle('update:download-install', async () => {
  try {
    const info = cachedUpdate || (await checkForUpdate(app.getVersion()))
    if (!info.hasUpdate) return { ok: false, error: 'Already on the latest version.' }
    return await downloadAndLaunchInstaller({
      info,
      tempDir: app.getPath('temp'),
      onProgress: (p) => mainWin?.webContents.send('update:progress', p),
      onQuit: () => app.quit(),
    })
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Update install failed' }
  }
})

ipcMain.handle('update:open-release', async (_ev, rawUrl) => {
  const target = typeof rawUrl === 'string' && isAllowedUrl(rawUrl) ? rawUrl : 'https://github.com/Niss54/Cad-Lab/releases'
  await shell.openExternal(target)
  return { ok: true }
})

ipcMain.handle('win:minimize', () => {
  mainWin?.minimize()
})
ipcMain.handle('win:maximize', () => {
  if (!mainWin) return false
  if (mainWin.isMaximized()) mainWin.unmaximize()
  else mainWin.maximize()
  return mainWin.isMaximized()
})
ipcMain.handle('win:close', () => {
  mainWin?.close()
})

app.whenReady().then(createWindow)

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})
