const { contextBridge, ipcRenderer } = require('electron')

// Expose a curated surface area to the renderer so it can communicate with the main process safely.
contextBridge.exposeInMainWorld('api', {
  // Persist notes array and metadata back to disk.
  saveNotes: (notes) => ipcRenderer.send('save-notes', notes),
  // Save and wait for the disk write, used only while the page unloads.
  saveNotesSync: (notes) => ipcRenderer.sendSync('save-notes-sync', notes),
  // Hydrate renderer state on boot.
  loadNotes: () => ipcRenderer.invoke('load-notes'),
  // Remember whether the sidebar is collapsed between sessions.
  saveSidebarState: (collapsed) => ipcRenderer.send('save-sidebar-state', collapsed),

  // Flip content protection on or off from the renderer.
  togglePrivacy: () => ipcRenderer.invoke('toggle-privacy'),
  // Listen for privacy toggles initiated from menus.
  onPrivacyChanged: (cb) => ipcRenderer.on('privacy-changed', cb),
  
  // Menu commands
  onFontSizeChange: (callback) => ipcRenderer.on('change-font-size', callback),
  onOpacityChange: (callback) => ipcRenderer.on('change-opacity', callback),
  // Click-through
  onToggleClickThrough: (callback) => ipcRenderer.on('toggle-click-through', callback),
  
  // Add import/export handlers
  onExportNotes: (callback) => ipcRenderer.on('export-notes', callback),
  onImportNotes: (callback) => ipcRenderer.on('import-notes', callback),
  onExportBackup: (callback) => ipcRenderer.on('export-backup', callback),
  onImportBackup: (callback) => ipcRenderer.on('import-backup', callback),

  // Native file dialogs backing the import/export flows.
  saveFile: (options) => ipcRenderer.invoke('save-file', options),
  openFile: (options) => ipcRenderer.invoke('open-file', options),

  // Right-click menu: spelling and edit state in, actions out.
  onEditorContextMenu: (callback) => ipcRenderer.on('editor-context-menu', callback),
  runEditCommand: (command) => ipcRenderer.send('edit-command', command),
  replaceMisspelling: (word) => ipcRenderer.send('replace-misspelling', word),
  addToDictionary: (word) => ipcRenderer.send('add-to-dictionary', word),

  // Update messages shown in the window, and the Restart button.
  onUpdateNotice: (callback) => ipcRenderer.on('update-notice', callback),
  installUpdate: () => ipcRenderer.send('install-update'),

  // Window state helpers
  onFullscreenChanged: (callback) => ipcRenderer.on('window-fullscreen-changed', callback),

  // Signal that the renderer has finished hydrating and is ready to be revealed.
  signalReady: () => ipcRenderer.send('renderer-ready')
})
