// Core Electron and Node imports used throughout the main process.
const { app, BrowserWindow, ipcMain, Menu, globalShortcut, Tray, nativeImage, dialog, screen } = require('electron')
const path = require('path')
const fs = require('fs')
const { createNotesStore } = require('./notes-store')

// =====  PRIVACY TOGGLE  =====
// Privacy mode is on at every launch, even if it was off at the last quit.
let privacyOn = true

// Apply or remove the macOS window-level content protection safeguard used to hide notes from captures.
function setContentProtection(win, on) {
  if (!win) return
  win.setContentProtection(on)
  // win.webContents.send('privacy-changed', on); // tell renderer
}

// Mutable references to the single BrowserWindow and tray icon we manage.
let mainWindow
let tray = null
// Single source of truth for click-through state so the menu, tray, and shortcut stay in sync.
let clickThroughOn = false

function setClickThrough(on) {
  clickThroughOn = !!on
  if (mainWindow) {
    mainWindow.setIgnoreMouseEvents(clickThroughOn)
    mainWindow.webContents.send('toggle-click-through', clickThroughOn)
  }
  const appMenu = Menu.getApplicationMenu()
  const viewMenu = appMenu && appMenu.items.find(item => item.label === 'View')
  const item = viewMenu && viewMenu.submenu.items.find(i => i.label === 'Click-through Mode')
  if (item) item.checked = clickThroughOn
}


const userDataPath = app.getPath('userData')
const notesStore = createNotesStore(userDataPath)
notesStore.load()


// =====  WINDOW STATE  =====
// Remember window size/position between launches, like native mac apps do.
const windowStatePath = path.join(userDataPath, 'window-state.json')

function loadWindowState() {
  try {
    const state = JSON.parse(fs.readFileSync(windowStatePath, 'utf8'))
    if (state && Number.isFinite(state.width) && Number.isFinite(state.height)) {
      return state
    }
  } catch (error) {
    // Missing or corrupt state file — fall back to defaults.
  }
  return null
}

function saveWindowState() {
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isFullScreen()) return
  try {
    fs.writeFileSync(windowStatePath, JSON.stringify(mainWindow.getNormalBounds()))
  } catch (error) {
    console.error('saveWindowState error', error)
  }
}

let windowStateSaveTimeout
function scheduleWindowStateSave() {
  clearTimeout(windowStateSaveTimeout)
  windowStateSaveTimeout = setTimeout(saveWindowState, 500)
}

// Only restore a saved position if it still lands on a connected display.
function positionIsVisible(state) {
  if (!Number.isFinite(state.x) || !Number.isFinite(state.y)) return false
  return screen.getAllDisplays().some(({ workArea }) =>
    state.x >= workArea.x - state.width + 100 &&
    state.x <= workArea.x + workArea.width - 100 &&
    state.y >= workArea.y &&
    state.y <= workArea.y + workArea.height - 100
  )
}


// =====  AUTO-UPDATER  =====
// electron-updater talks to GitHub Releases (configured via the `publish` block
// in package.json) and downloads new versions in the background. Only runs in
// a packaged build — in dev there is no signed app to update.

// Tracks whether the in-flight check was started by the user clicking the tray
// item (so we surface "you're up to date" / error messages) vs. the silent
// check on launch.
let manualUpdateCheckInFlight = false
const UPDATE_CHECK_DELAY_MS = 5000
let autoUpdater = null
let updateReadyVersion = null

// Load electron-updater on first use because it adds to the launch time.
function getAutoUpdater() {
  if (!autoUpdater) {
    autoUpdater = require('electron-updater').autoUpdater
    setupAutoUpdater()
  }
  return autoUpdater
}

function setupAutoUpdater() {
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true

  autoUpdater.on('update-available', (info) => {
    if (manualUpdateCheckInFlight) sendUpdateNotice('downloading', info.version)
  })

  autoUpdater.on('update-not-available', () => {
    if (!manualUpdateCheckInFlight) return
    manualUpdateCheckInFlight = false
    sendUpdateNotice('latest', app.getVersion())
  })

  autoUpdater.on('error', (err) => {
    console.error('Auto-updater error:', err)
    if (!manualUpdateCheckInFlight) return
    manualUpdateCheckInFlight = false
    sendUpdateNotice('error')
  })

  autoUpdater.on('update-downloaded', (info) => {
    manualUpdateCheckInFlight = false
    updateReadyVersion = info.version
    sendUpdateNotice('ready', info.version)
  })
}

// The page shows update messages because native dialogs show up in screen shares.
function sendUpdateNotice(status, version = '') {
  if (!mainWindow || mainWindow.isDestroyed()) return
  mainWindow.webContents.send('update-notice', { status, version })
}

function checkForUpdates({ manual = false } = {}) {
  // Show the window for a manual check so the answer can be seen.
  if (manual && mainWindow) mainWindow.show()
  if (!app.isPackaged) {
    if (manual) sendUpdateNotice('development')
    return
  }
  manualUpdateCheckInFlight = manual
  getAutoUpdater().checkForUpdates().catch((err) => {
    console.error('checkForUpdates rejected:', err)
  })
}

ipcMain.on('install-update', () => {
  if (updateReadyVersion) getAutoUpdater().quitAndInstall()
})


// Create system tray icon and contextual menu for quick toggles outside the main window.
function createTray() {
  // Load a black-on-transparent template image so macOS inverts it
  // automatically for light/dark menu bars. File must be named with the
  // "Template" suffix and live next to the @2x retina version.
  const iconPath = path.join(__dirname, 'build', 'trayTemplate.png')
  let icon
  if (fs.existsSync(iconPath)) {
    icon = nativeImage.createFromPath(iconPath)
    icon.setTemplateImage(true)
  } else {
    // Fallback: empty image (no visual) so the app still launches if the asset is missing.
    console.warn('trayTemplate.png not found; tray icon will be blank.')
    icon = nativeImage.createEmpty()
  }

  tray = new Tray(icon)
  tray.setToolTip('Ghostwriter')

  //Show Inspect Element devtool
  //mainWindow.webContents.toggleDevTools();
  
  // Create tray menu for show/hide, opacity, and font size shortcuts.
  const trayMenu = Menu.buildFromTemplate([
    {
      label: 'Show Notes',
      accelerator: 'Cmd+Shift+N',
      click: () => {
        // Bring the main window forward if it exists and is hidden.
        if (mainWindow) {
          mainWindow.show()
          mainWindow.focus()
        }
      }
    },
    {
      label: 'Hide Notes',
      click: () => {
        // Hide the main window without quitting the application.
        if (mainWindow) {
          mainWindow.hide()
        }
      }
    },
    { type: 'separator' },
    {
      label: 'Opacity',
      submenu: [
        {
          label: '100% (Opaque)',
          click: () => {
            // Send a renderer IPC command to make the window fully opaque.
            if (mainWindow) {
              mainWindow.webContents.send('change-opacity', 1.0)
            }
          }
        },
        {
          label: '70%',
          click: () => {
            // Lower opacity to 70%.
            if (mainWindow) {
              mainWindow.webContents.send('change-opacity', 0.7)
            }
          }
        },
        {
          label: '40%',
          click: () => {
            // Lower opacity to 40%.
            if (mainWindow) {
              mainWindow.webContents.send('change-opacity', 0.4)
            }
          }
        },
        {
          label: '20% (Very Transparent)',
          click: () => {
            // Lower opacity to 20%.
            if (mainWindow) {
              mainWindow.webContents.send('change-opacity', 0.2)
            }
          }
        },
        {
          label: '10% (Nearly Invisible)',
          click: () => {
            // Lower opacity to 10% for an almost invisible window.
            if (mainWindow) {
              mainWindow.webContents.send('change-opacity', 0.1)
            }
          }
        }
      ]
    },
    { type: 'separator' },
    {
      label: 'Font Size',
      submenu: [
        {
          label: 'Increase',
          click: () => {
            // Ask renderer to bump the editor font size up one notch.
            if (mainWindow) {
              mainWindow.webContents.send('change-font-size', 'increase')
            }
          }
        },
        {
          label: 'Decrease',
          click: () => {
            // Ask renderer to shrink the editor font size.
            if (mainWindow) {
              mainWindow.webContents.send('change-font-size', 'decrease')
            }
          }
        },
        {
          label: 'Reset',
          click: () => {
            if (mainWindow) {
              mainWindow.webContents.send('change-font-size', 'reset')
            }
          }
        }
      ]
    },
    { type: 'separator' },
    {
      label: 'Check for Updates…',
      click: () => {
        checkForUpdates({ manual: true })
      }
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        app.quit()
      }
    }
  ])

  tray.setContextMenu(trayMenu)
  
  // Show window on tray icon click (left click on Mac)
  tray.on('click', () => {
    if (mainWindow) {
      if (mainWindow.isVisible()) {
        mainWindow.hide()
      } else {
        mainWindow.show()
        mainWindow.focus()
      }
    }
  })
}

// Register global shortcuts
// These shortcuts let the presenter control the window without touching the UI.
function registerGlobalShortcuts() {
  // Toggle show/hide with Cmd+Shift+N
  const toggleRegistered = globalShortcut.register('Command+Shift+N', () => {
    if (mainWindow) {
      if (mainWindow.isVisible()) {
        mainWindow.hide()
      } else {
        mainWindow.show()
        mainWindow.focus()
      }
    }
  })
  
  if (!toggleRegistered) {
    console.log('Failed to register Cmd+Shift+N - might be in use by another app')
  }
  // Cycle opacity with Cmd+Shift+O by walking through this list of preset values.
  let currentOpacityIndex = 0
  const opacities = [1.0, 0.7, 0.4, 0.2, 0.1]

  const opacityRegistered = globalShortcut.register('Command+Shift+O', () => {
    if (mainWindow) {
      currentOpacityIndex = (currentOpacityIndex + 1) % opacities.length
      mainWindow.webContents.send('change-opacity', opacities[currentOpacityIndex])
    }
  })
  
  if (!opacityRegistered) {
    console.log('Failed to register Cmd+Shift+O - might be in use by another app')
  }
  
  // Quick font size shortcuts
  const fontIncreaseRegistered = globalShortcut.register('Command+Shift+Plus', () => {
    if (mainWindow) {
      mainWindow.webContents.send('change-font-size', 'increase')
    }
  })
  
  const fontDecreaseRegistered = globalShortcut.register('Command+Shift+-', () => {
    if (mainWindow) {
      mainWindow.webContents.send('change-font-size', 'decrease')
    }
  })

  // Toggle click-through mode with Cmd+Shift+T
  const clickThroughRegistered = globalShortcut.register('Command+Shift+T', () => {
    setClickThrough(!clickThroughOn)
  })
  
  if (!fontIncreaseRegistered || !fontDecreaseRegistered || !clickThroughRegistered) {
    console.log('Some font size or click-through shortcuts are in use by another app')
  }
}

// Create the application menu (your existing createMenu function stays the same)
// The macOS menu exposes the same controls offered via the tray and shortcuts.
function createMenu() {
  // Build the macOS application menu with shortcuts that mirror the tray and renderer controls.
  const template = [
    {
      label: 'Ghostwriter',
      // App menu: handles about panel, visibility, quit, and shortcut legend.
      submenu: [
        {
          label: 'About Ghostwriter',
          role: 'about'
        },
        { type: 'separator' },
        {
          label: 'Hide Notes',
          accelerator: 'Cmd+H',
          click: () => {
            if (mainWindow) {
              mainWindow.hide()
            }
          }
        },
        {
          label: 'Show Notes',
          accelerator: 'Cmd+Shift+H',
          click: () => {
            if (mainWindow) {
              mainWindow.show()
            }
          }
        },
        { type: 'separator' },
        {
          label: 'Quit',
          accelerator: 'Cmd+Q',
          click: () => {
            app.quit()
          }
        },
        {
            label: '  Click-through: Cmd+Shift+T',
            enabled: false
          }
      ]
    },
    {
      label: 'File',
      // File menu: marshals import/export flows handled in the renderer.
      submenu: [
        {
          label: 'Export Notes...',
            accelerator: 'Shift+Cmd+E',
            click: async () => {
              if (mainWindow) {
                mainWindow.webContents.send('export-notes')
              }
            }
          },
          {
            label: 'Import Notes...',
            accelerator: 'Shift+Cmd+I',
            click: async () => {
              if (mainWindow) {
                mainWindow.webContents.send('import-notes')
              }
            }
          },
          { type: 'separator' },
          {
            label: 'Export Backup (JSON)...',
            click: async () => {
              if (mainWindow) {
                mainWindow.webContents.send('export-backup')
              }
            }
          },
          {
            label: 'Import Backup (JSON)...',
            click: async () => {
              if (mainWindow) {
                mainWindow.webContents.send('import-backup')
              }
            }
          }
        ]
      },
    {
      label: 'Edit',
      // Edit menu: standard macOS editing commands forwarded to the webview.
      submenu: [
        { label: 'Undo', accelerator: 'Cmd+Z', role: 'undo' },
        { label: 'Redo', accelerator: 'Cmd+Shift+Z', role: 'redo' },
        { type: 'separator' },
        { label: 'Cut', accelerator: 'Cmd+X', role: 'cut' },
        { label: 'Copy', accelerator: 'Cmd+C', role: 'copy' },
        { label: 'Paste', accelerator: 'Cmd+V', role: 'paste' },
        { label: 'Select All', accelerator: 'Cmd+A', role: 'selectAll' }
      ]
    },
    {
      label: 'View',
      // View menu: tuning options for font size, opacity, and click-through.
      submenu: [
        {
          label: 'Increase Font Size',
          accelerator: 'Cmd+Plus',
          click: () => {
            mainWindow.webContents.send('change-font-size', 'increase')
          }
        },
        {
          label: 'Decrease Font Size',
          accelerator: 'Cmd+-',
          click: () => {
            mainWindow.webContents.send('change-font-size', 'decrease')
          }
        },
        {
          label: 'Reset Font Size',
          accelerator: 'Cmd+0',
          click: () => {
            mainWindow.webContents.send('change-font-size', 'reset')
          }
        },
        { type: 'separator' },
        {
          label: 'Opacity',
          submenu: [
            {
              label: '100%',
              click: () => mainWindow.webContents.send('change-opacity', 1.0)
            },
            {
              label: '80%',
              click: () => mainWindow.webContents.send('change-opacity', 0.8)
            },
            {
              label: '60%',
              click: () => mainWindow.webContents.send('change-opacity', 0.6)
            },
            {
              label: '40%',
              click: () => mainWindow.webContents.send('change-opacity', 0.4)
            },
            {
              label: '20%',
              click: () => mainWindow.webContents.send('change-opacity', 0.2)
            },
            {
              label: '10%',
              click: () => mainWindow.webContents.send('change-opacity', 0.1)
            }
          ]
        },
        { type: 'separator' },
        {
          label: 'Click-through Mode',
          type: 'checkbox',
          checked: false,
          accelerator: 'Cmd+Shift+T',
          click: (menuItem) => {
            setClickThrough(menuItem.checked)
          }
        }
      ]
    },
    {
      label: 'Window',
      // Window menu: basic window management roles for macOS.
      submenu: [
        { label: 'Minimize', accelerator: 'Cmd+M', role: 'minimize' },
        { label: 'Close', accelerator: 'Cmd+W', role: 'close' }
      ]
    },
    {
      label: 'Help',
      // Help menu: static primer on privacy mode and shortcuts.
      submenu: [
        {
          label: '✓ Privacy Mode Active',
          enabled: false
        },
        { type: 'separator' },
        {
          label: 'Global Shortcuts:',
          enabled: false
        },
        {
          label: '  Toggle: Cmd+Shift+N',
          enabled: false
        },
        {
          label: '  Opacity: Cmd+Shift+O',
          enabled: false
        },
        {
          label: '  Font +: Cmd+Shift+Plus',
          enabled: false
        },
        {
          label: '  Font -: Cmd+Shift+Minus',
          enabled: false
        },
        { type: 'separator' },
        {
          label: 'Text Formatting:',
          enabled: false
        },
        {
          label: '  Bold: Cmd+B',
          enabled: false
        },
        {
          label: '  Italic: Cmd+I',
          enabled: false
        },
        {
          label: '  Underline: Cmd+U',
          enabled: false
        },
        {
          label: '  Bullet List: Shift+Cmd+7',
          enabled: false
        },
        {
          label: '  Number List: Shift+Cmd+9',
          enabled: false
        }
      ]
    }
  ]

  const menu = Menu.buildFromTemplate(template)
  Menu.setApplicationMenu(menu)
}

// Spawn the always-on-top presenter window with our HTML/CSS UI.
// Spin up the main BrowserWindow that hosts the entire presenter notes UI.
function createWindow() {
  const savedState = loadWindowState()

  mainWindow = new BrowserWindow({
    width: savedState?.width ?? 728,
    height: savedState?.height ?? 600,
    ...(savedState && positionIsVisible(savedState) ? { x: savedState.x, y: savedState.y } : {}),
    show: false,

    frame: false,
    transparent: true,
    alwaysOnTop: true,
    backgroundColor: '#00000000',
    visibleOnAllWorkspaces: true,
    titleBarStyle: 'hiddenInset',

    resizable: true,
    minWidth: 642,
    minHeight: 400,

    roundedCorners: true,

    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    }
  })

  mainWindow.on('resize', scheduleWindowStateSave)
  mainWindow.on('move', scheduleWindowStateSave)
  mainWindow.on('close', saveWindowState)

  // Keep the window fully invisible until the renderer signals it has
  // hydrated notes and laid out the UI. Avoids the cold-start flash where
  // the macOS traffic lights appear over an empty transparent window.
  mainWindow.setOpacity(0)

  // Failsafe: if the renderer never signals ready (crash, load failure),
  // reveal the window at full opacity after 2s so the app isn't stuck invisible.
  const readyFailsafe = setTimeout(() => {
    revealWindow()
  }, 2000)

  // Ensure the reveal logic only runs once across the failsafe + signal paths.
  let revealed = false
  function revealWindow() {
    if (revealed || !mainWindow) return
    revealed = true
    clearTimeout(readyFailsafe)
    if (!mainWindow.isVisible()) mainWindow.show()
    // Tween 0 → 1 over ~100ms in 6 steps. Electron has no built-in
    // window-opacity animation, so we step manually with setInterval.
    const steps = 6
    const duration = 100
    let step = 0
    const tick = setInterval(() => {
      step += 1
      const next = Math.min(step / steps, 1)
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setOpacity(next)
      }
      if (step >= steps) clearInterval(tick)
    }, duration / steps)
  }

  ipcMain.once('renderer-ready', () => {
    revealWindow()
  })

  // Block window captures while privacy mode is on.
  setContentProtection(mainWindow, privacyOn);
  
  // Load the HTML shell after the window exists.
  mainWindow.loadFile('index.html')

  // Block navigation so a dropped file or link cannot replace the notes page.
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault())
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  // Reload the page if its process crashes, at most once every 10 seconds.
  let lastCrashAt = 0
  mainWindow.webContents.on('render-process-gone', (event, details) => {
    console.error('render-process-gone', details.reason)
    if (details.reason === 'clean-exit' || Date.now() - lastCrashAt < 10000) return
    lastCrashAt = Date.now()
    mainWindow.webContents.reload()
  })

  // The page draws this menu because a native menu shows up in screen shares.
  mainWindow.webContents.on('context-menu', (event, params) => {
    if (!params.isEditable) return
    mainWindow.webContents.send('editor-context-menu', {
      x: params.x,
      y: params.y,
      misspelledWord: params.misspelledWord,
      suggestions: params.dictionarySuggestions.slice(0, 5),
      editFlags: params.editFlags
    })
  })

  // Watch for fullscreen entry so the renderer can adjust layout spacing on macOS.
  mainWindow.on('enter-full-screen', () => {
    if (mainWindow && mainWindow.webContents) {
      mainWindow.webContents.send('window-fullscreen-changed', true)
    }
  })

  // Likewise notify the renderer when fullscreen exits so margins can be restored.
  mainWindow.on('leave-full-screen', () => {
    if (mainWindow && mainWindow.webContents) {
      mainWindow.webContents.send('window-fullscreen-changed', false)
    }
  })
}

// The store checks each field and ignores anything it does not expect.
ipcMain.on('save-notes', (event, payload) => {
  if (payload && typeof payload === 'object') notesStore.update(payload)
})

// Sent while the page unloads, so the reply must be synchronous.
ipcMain.on('save-notes-sync', (event, payload) => {
  if (payload && typeof payload === 'object') notesStore.update(payload)
  notesStore.flushSync()
  event.returnValue = true
})

ipcMain.on('save-sidebar-state', (event, collapsed) => {
  notesStore.update({ sidebarCollapsed: !!collapsed })
})

// Everything the page needs at launch, in one round trip.
ipcMain.handle('load-notes', () => {
  const { notes, activeNoteId, sidebarCollapsed } = notesStore.state
  return {
    notes,
    activeNoteId,
    privacy: privacyOn,
    sidebarCollapsed,
    firstRun: notesStore.firstRun,
    updateReadyVersion,
    fullscreen: mainWindow ? mainWindow.isFullScreen() : false
  }
})

// Actions from the right-click menu that the page cannot run itself.
const EDIT_COMMANDS = new Set(['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll'])

ipcMain.on('edit-command', (event, command) => {
  if (mainWindow && EDIT_COMMANDS.has(command)) mainWindow.webContents[command]()
})

ipcMain.on('replace-misspelling', (event, word) => {
  if (mainWindow && typeof word === 'string') mainWindow.webContents.replaceMisspelling(word)
})

ipcMain.on('add-to-dictionary', (event, word) => {
  if (mainWindow && typeof word === 'string' && word.trim()) {
    mainWindow.webContents.session.addWordToSpellCheckerDictionary(word)
  }
})

// Electron 43 opens every dialog in Downloads unless a folder is given.
let lastDialogDir = null

// Native save sheet for exports (replaces the old anchor-click blob download).
ipcMain.handle('save-file', async (event, { defaultPath, filters, content } = {}) => {
  try {
    const result = await dialog.showSaveDialog(mainWindow, {
      defaultPath: typeof defaultPath === 'string' ? path.join(lastDialogDir ?? app.getPath('downloads'), path.basename(defaultPath)) : undefined,
      filters: Array.isArray(filters) ? filters : undefined
    })
    if (result.canceled || !result.filePath) return false
    lastDialogDir = path.dirname(result.filePath)
    await fs.promises.writeFile(result.filePath, String(content ?? ''), 'utf8')
    return true
  } catch (error) {
    console.error('save-file error', error)
    return false
  }
})

// Native open panel for imports (replaces the hidden <input type="file">).
ipcMain.handle('open-file', async (event, { filters } = {}) => {
  try {
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      defaultPath: lastDialogDir ?? undefined,
      filters: Array.isArray(filters) ? filters : undefined
    })
    if (result.canceled || !result.filePaths.length) return null
    const filePath = result.filePaths[0]
    lastDialogDir = path.dirname(filePath)
    return { name: path.basename(filePath), content: await fs.promises.readFile(filePath, 'utf8') }
  } catch (error) {
    console.error('open-file error', error)
    return null
  }
})

// Respond to the renderer toggling privacy mode from the menu or toolbar.
ipcMain.handle('toggle-privacy', () => {
  privacyOn = !privacyOn;

    // 2.  apply to **that exact object**
    if (mainWindow) {
      mainWindow.setContentProtection(privacyOn);
    }

  // Save the state for older versions that read it at launch.
  notesStore.update({ privacy: privacyOn })

  return privacyOn;
});

// Update the app.whenReady
// Initialize menus, window, tray, and shortcuts once Electron is ready.
app.whenReady().then(() => {
  // Build all chrome before showing UI.
  createMenu()
  createWindow()
  createTray()  // Add tray icon
  registerGlobalShortcuts()  // Register global hotkeys
  setTimeout(checkForUpdates, UPDATE_CHECK_DELAY_MS)  // Silent check after launch work is done.
})

// Clean up global shortcuts when app quits
// Prevent orphaned system shortcuts if the app shuts down unexpectedly.
app.on('will-quit', () => {
  // Release any system-wide accelerators we claimed.
  globalShortcut.unregisterAll()
  notesStore.flushSync()
})

app.on('window-all-closed', () => {
  // This app does not keep a menu-bar-only presence—quit when the last window closes.
  app.quit()
})
