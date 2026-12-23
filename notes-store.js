const fs = require('fs')
const path = require('path')

const defaultState = () => ({
  notes: [],
  activeNoteId: null,
  privacy: true,
  sidebarCollapsed: true,
  savedAt: new Date().toISOString()
})

function normalizeState(data) {
  const base = defaultState()
  return {
    notes: data.notes,
    activeNoteId: data.activeNoteId ?? base.activeNoteId,
    privacy: data.privacy ?? base.privacy,
    sidebarCollapsed: data.sidebarCollapsed ?? base.sidebarCollapsed,
    savedAt: data.savedAt ?? base.savedAt
  }
}

// Returns null when the file is missing and throws when it is unreadable or damaged.
function readStateFile(filePath) {
  let raw
  try {
    raw = fs.readFileSync(filePath, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
  const data = JSON.parse(raw)
  if (!data || !Array.isArray(data.notes)) throw new Error('No notes array in file')
  return normalizeState(data)
}

// Keeps notes in memory and writes them to notes.json without blocking the app.
function createNotesStore(dir) {
  const notesPath = path.join(dir, 'notes.json')
  const backupPath = path.join(dir, 'notes.backup.json')
  const tempPath = path.join(dir, 'notes.json.tmp')

  let state = defaultState()
  let firstRun = false
  let version = 0
  let savedVersion = 0
  let writing = false

  function load() {
    let loaded = null
    try {
      loaded = readStateFile(notesPath)
      firstRun = loaded === null
      if (loaded && loaded.notes.length) refreshBackup()
    } catch (error) {
      console.error('notes.json could not be read', error)
      loaded = recover()
    }
    state = loaded ?? defaultState()
    if (savedVersion < version) writeSoon()
    return state
  }

  // Keep the damaged file for manual repair and load the last good copy.
  function recover() {
    try {
      fs.renameSync(notesPath, path.join(dir, `notes.damaged-${Date.now()}.json`))
    } catch (error) {
      console.error('damaged notes file could not be moved', error)
    }
    try {
      const backup = readStateFile(backupPath)
      if (backup) version += 1
      return backup
    } catch (error) {
      console.error('notes backup could not be read', error)
      return null
    }
  }

  // The backup is the notes file as it was at the last good launch.
  function refreshBackup() {
    const backupTemp = `${backupPath}.tmp`
    fs.promises.copyFile(notesPath, backupTemp)
      .then(() => fs.promises.rename(backupTemp, backupPath))
      .catch((error) => console.error('notes backup failed', error))
  }

  function update(updates = {}) {
    const next = { ...state, savedAt: new Date().toISOString() }
    if (Array.isArray(updates.notes)) next.notes = updates.notes
    if (updates.activeNoteId === null || typeof updates.activeNoteId === 'string') next.activeNoteId = updates.activeNoteId
    if (typeof updates.privacy === 'boolean') next.privacy = updates.privacy
    if (typeof updates.sidebarCollapsed === 'boolean') next.sidebarCollapsed = updates.sidebarCollapsed
    state = next
    version += 1
    writeSoon()
  }

  // Only one write runs at a time, and changes made during it trigger one more.
  async function writeSoon() {
    if (writing) return
    writing = true
    try {
      while (savedVersion < version) {
        const target = version
        await writeAndSync(tempPath, JSON.stringify(state))
        // flushSync may have written newer data while this write was running.
        if (savedVersion < target) {
          fs.renameSync(tempPath, notesPath)
          savedVersion = target
        }
      }
    } catch (error) {
      console.error('notes could not be saved', error)
    } finally {
      writing = false
    }
  }

  async function writeAndSync(filePath, text) {
    const file = await fs.promises.open(filePath, 'w')
    try {
      await file.writeFile(text, 'utf8')
      await file.sync()
    } finally {
      await file.close()
    }
  }

  // Used at quit, when there is no time left for an async write.
  function flushSync() {
    if (savedVersion >= version) return
    const quitTemp = `${notesPath}.quit.tmp`
    try {
      fs.writeFileSync(quitTemp, JSON.stringify(state), { encoding: 'utf8', flush: true })
      fs.renameSync(quitTemp, notesPath)
      savedVersion = version
    } catch (error) {
      console.error('notes could not be saved at quit', error)
    }
  }

  return {
    load,
    update,
    flushSync,
    get state() { return state },
    get firstRun() { return firstRun }
  }
}

module.exports = { createNotesStore }
