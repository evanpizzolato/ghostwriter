// This script runs inside the renderer (BrowserWindow) and powers the UI.
// Tunables for how the editor behaves.
const SAVE_DEBOUNCE_MS = 500          // Delay before writing to disk after typing stops.
const NOTE_TITLE_MAX_LENGTH = 60      // Number of characters we use for a sidebar title preview.
const FALLBACK_NOTE_TITLE = 'Untitled'// Placeholder title shown when a note has no content yet.
const GUIDE_NOTE_ID = 'ghostwriter-guide-note'
// Inline SVG used for the delete button beside each note in the sidebar.
const TRASH_ICON_SVG = `
  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 32 32" fill="currentColor" class="carbon carbon-trash-can">
    <path d="M12 12H14V24H12z"/>
    <path d="M18 12H20V24H18z"/>
    <path d="M4,6V8H6V28a2,2,0,0,0,2,2H24a2,2,0,0,0,2-2V8h2V6ZM8,28V8H24V28Z"/>
    <path d="M12 2H20V4H12z"/>
  </svg>
`

// Predefined text styles exposed in the toolbar dropdown.
const FONT_STYLES = [
  { key: 'body', label: 'Body', size: 15, lineHeight: 1.5, weight: 400 },
  { key: 'heading4', label: 'Heading 4', size: 17, lineHeight: 1.2, weight: 500 },
  { key: 'heading3', label: 'Heading 3', size: 18, lineHeight: 1.2, weight: 500 },
  { key: 'heading2', label: 'Heading 2', size: 20, lineHeight: 1.2, weight: 500 },
  { key: 'heading1', label: 'Heading 1', size: 24, lineHeight: 1.2, weight: 600 }
]
const FONT_STYLE_LOOKUP = FONT_STYLES.reduce((map, style) => {
  map[style.key] = style
  return map
}, {})
const BLOCK_TAGS = new Set(['DIV', 'P', 'LI'])
const LINE_BREAK_TAGS = new Set(['DIV', 'P', 'LI', 'BR'])
const UPDATE_NOTICE_MS = 8000         // Time an update message stays, except when an update is ready.
const UNDO_BAR_MS = 8000              // Time the undo bar stays after a delete.
const TOOLTIP_DELAY_MS = 600
const TITLE_SCAN_LENGTH = 4000        // Characters of HTML read first when looking for a title.
const DEFAULT_GUIDE_CONTENT = `
<div data-font-style="heading1" style="margin-bottom: 16px; font-size:24px;line-height:1.2;font-weight:600;">Ghostwriter quickstart</div>
<div data-font-style="body" style="margin-bottom: 16px; font-size:15px;line-height:1.5;font-weight:400;">Ghostwriter is a lightweight, always-on-top notes window for Mac. Notes save automatically and stay out of screenshots when Privacy is on.</div>
<div data-font-style="heading2" style="margin-bottom: 16px; font-size:20px;line-height:1.2;font-weight:500;">Basics</div>
<ul style="margin-bottom: 16px;">
  <li data-font-style="body" style="font-size:15px;line-height:1.5;font-weight:400;">Type in the editor on the right; everything auto-saves.</li>
  <li data-font-style="body" style="font-size:15px;line-height:1.5;font-weight:400;">Notes are listed on the left; click a title to switch.</li>
  <li data-font-style="body" style="font-size:15px;line-height:1.5;font-weight:400;">Use the pencil icon to create a new blank note.</li>
</ul>
<div data-font-style="heading2" style="margin-bottom: 16px; font-size:20px;line-height:1.2;font-weight:500;">Text styling</div>
<div data-font-style="body" style="margin-bottom: 16px; font-size:15px;line-height:1.5;font-weight:400;">Choose Body or Heading from the dropdown. Toolbar buttons mirror these shortcuts:</div>
<ul style="margin-bottom: 16px;">
  <li data-font-style="body" style="font-size:15px;line-height:1.5;font-weight:400;">Bold: Cmd+B</li>
  <li data-font-style="body" style="font-size:15px;line-height:1.5;font-weight:400;">Italic: Cmd+I</li>
  <li data-font-style="body" style="font-size:15px;line-height:1.5;font-weight:400;">Underline: Cmd+U</li>
  <li data-font-style="body" style="font-size:15px;line-height:1.5;font-weight:400;">Bulleted list: Shift+Cmd+7</li>
  <li data-font-style="body" style="font-size:15px;line-height:1.5;font-weight:400;">Numbered list: Shift+Cmd+9</li>
</ul>
<div data-font-style="heading2" style="margin-bottom: 16px; font-size:20px;line-height:1.2;font-weight:500;">Sidebar & notes</div>
<ul style="margin-bottom: 16px;">
  <li data-font-style="body" style="font-size:15px;line-height:1.5;font-weight:400;">Use the sidebar toggle (top left) to show or hide the list.</li>
  <li data-font-style="body" style="font-size:15px;line-height:1.5;font-weight:400;">Active note shows in blue; timestamps update when you edit.</li>
  <li data-font-style="body" style="font-size:15px;line-height:1.5;font-weight:400;">Delete a note with the trash icon beside its title.</li>
</ul>
<div data-font-style="heading2" style="margin-bottom: 16px; font-size:20px;line-height:1.2;font-weight:500;">Privacy & window</div>
<ul style="margin-bottom: 16px;">
  <li data-font-style="body" style="font-size:15px;line-height:1.5;font-weight:400;">Privacy switch hides content from screenshots.</li>
  <li data-font-style="body" style="font-size:15px;line-height:1.5;font-weight:400;">Opacity slider (bottom) adjusts transparency without hiding text.</li>
</ul>
<div data-font-style="heading2" style="margin-bottom: 16px; font-size:20px;line-height:1.2;font-weight:500;">Shortcuts</div>
<ul style="margin-bottom: 16px;">
  <li data-font-style="body" style="font-size:15px;line-height:1.5;font-weight:400;">Toggle sidebar: Option+Cmd+S</li>
  <li data-font-style="body" style="font-size:15px;line-height:1.5;font-weight:400;">Search notes: Cmd+F</li>
  <li data-font-style="body" style="font-size:15px;line-height:1.5;font-weight:400;">Undo / Redo: Cmd+Z / Shift+Cmd+Z</li>
  <li data-font-style="body" style="font-size:15px;line-height:1.5;font-weight:400;">Formatting: Cmd+B, Cmd+I, Cmd+U, Shift+Cmd+7, Shift+Cmd+9</li>
</ul>
<div data-font-style="heading3" style="margin-bottom: 16px; font-size:18px;line-height:1.2;font-weight:500;">Tips</div>
<ul style="margin-bottom: 16px;">
  <li data-font-style="body" style="font-size:15px;line-height:1.5;font-weight:400;">Switching notes is an easy way to confirm your work saved.</li>
  <li data-font-style="body" style="font-size:15px;line-height:1.5;font-weight:400;">Use headings to break sections and lists for talking points.</li>
</ul>
`

// Generate a unique identifier for new notes, using crypto if available.
const generateNoteId = () => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }

  return `note-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

// Mutable state that mirrors the UI.
let saveTimeout = null
let saveStatusTimeout = null
let editorDirty = false    // True when the editor has text that is not in the note object yet.
let savePending = false    // True when a change has not been sent to the main process yet.
let toolbarUpdateFrame = null
let searchInput = null
let stylePicker = null
let menuReturnFocus = null
let searchTerms = []       // Lowercase words typed in the sidebar search field.
let deletedNotes = []      // Notes the undo bar can bring back.
let undoTimeout = null
let updateNoticeTimeout = null
let currentFontStyle = 'heading1'  // Default text style for the editor content area.
let currentOpacity = 1.0  // Opacity value passed down from menu/tray.
let sidebarCollapsed = true
let sidebarToggleShortcutHint = '⌥⌘S'

let notes = []             // Array of note objects currently loaded.
let activeNoteId = null    // Identifier for the note shown in the editor.

// Cached DOM references filled inside DOMContentLoaded.
let editor
let titleDisplay
let noteList
let newNoteButton
let toolbarWrapper
let privacyCheckbox
let saveStatus
let toolbarPinned = false
let toolbarForceShow = false
let toolbarShowTimeout = null



// Replace the in-memory notes with an imported JSON backup payload.
function applyImportedBackup(data) {
  if (Array.isArray(data.notes)) {
    clearSearch()
    hideUndoBar()
    editorDirty = false
    const imported = prepareNotes(data.notes)
    notes = imported.notes
    sortNotesByUpdated()

    if (data.activeNoteId && notes.some(note => note.id === data.activeNoteId)) {
      activeNoteId = data.activeNoteId
    } else {
      activeNoteId = notes[0]?.id ?? null
    }

    if (!notes.length) {
      const now = new Date().toISOString()
      notes.push(buildBlankNote(now))
      activeNoteId = notes[0].id
    }

    showActiveNote()
    renderNotesList()
    updateToolbarStates()
    persistStateImmediate()
  } else if (typeof data.notes === 'string') {
    applyImportedText(data.notes)
  }
}

// Add imported text or HTML as a new note so the open note is never replaced.
function applyImportedText(content) {
  if (!editor) return
  createNote({ focus: false, persist: false })

  if (/<(div|p|ul|ol|h[1-6]|br)[\s>/]/i.test(content)) {
    showContent(content)
  } else {
    editor.replaceChildren(sanitizePastedPlainText(content))
  }

  handleEditorInput()
  focusEditorAtEnd()
}

function buildBlankNote(timestamp = new Date().toISOString()) {
  return {
    id: generateNoteId(),
    content: '',
    createdAt: timestamp,
    updatedAt: timestamp,
    title: FALLBACK_NOTE_TITLE,
    hasText: false
  }
}

// Read the first non-empty line and stop there, so long notes cost no more than short ones.
function findFirstLine(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
  let line = ''

  while (walker.nextNode()) {
    const node = walker.currentNode
    if (node.nodeType === Node.ELEMENT_NODE) {
      if (LINE_BREAK_TAGS.has(node.tagName)) {
        if (line.trim()) return { line: line.trim(), complete: true }
        line = ''
      }
      continue
    }

    const parts = node.data.replace(/\r/g, '').split('\n')
    for (let i = 0; i < parts.length; i += 1) {
      if (i > 0) {
        if (line.trim()) return { line: line.trim(), complete: true }
        line = ''
      }
      line += parts[i]
    }
  }

  return { line: line.trim(), complete: false }
}

// Parse stored HTML in a template so nothing in it loads or runs.
function parseContent(html) {
  const template = document.createElement('template')
  template.innerHTML = html
  return template.content
}

function firstLineOfContent(content = '') {
  if (!content) return ''
  if (content.length > TITLE_SCAN_LENGTH) {
    const start = findFirstLine(parseContent(content.slice(0, TITLE_SCAN_LENGTH)))
    if (start.complete) return start.line
  }
  return findFirstLine(parseContent(content)).line
}

function formatTitle(firstLine) {
  if (!firstLine) return FALLBACK_NOTE_TITLE
  return firstLine.length > NOTE_TITLE_MAX_LENGTH
    ? `${firstLine.slice(0, NOTE_TITLE_MAX_LENGTH).trimEnd()}…`
    : firstLine
}

function updateNewNoteButtonState() {
  if (!newNoteButton) return
  newNoteButton.disabled = !getActiveNote()?.hasText
}

// Reflect the active note's title in the header.
function updateHeaderTitle(note = getActiveNote()) {
  const title = note?.title || FALLBACK_NOTE_TITLE
  if (titleDisplay && titleDisplay.textContent !== title) titleDisplay.textContent = title
}

// Put HTML in the editor after cleaning it off-screen, which avoids extra style work.
function showContent(content) {
  const fragment = parseContent(content || '')
  normalizeEditorStructure(fragment)
  editor.replaceChildren(fragment)
}

function showActiveNote() {
  if (!editor) return
  const note = getActiveNote()
  showContent(note?.content)
  editorDirty = false
  updateHeaderTitle(note)
  updateNewNoteButtonState()
  showEditedTime()
}

// Copy the editor text into the active note, which is only needed before a save or a switch.
function commitEditor() {
  if (!editorDirty) return
  editorDirty = false
  const note = getActiveNote()
  if (!note || !editor) return
  note.content = editor.innerHTML
  note.searchText = null
}

// Ensure every note object has the fields our UI expects.
function normalizeNote(rawNote = {}) {
  const now = new Date().toISOString()
  const content = typeof rawNote.content === 'string' ? rawNote.content : ''
  const createdAt = rawNote.createdAt ?? now
  const updatedAt = rawNote.updatedAt ?? createdAt
  const id = typeof rawNote.id === 'string' ? rawNote.id : generateNoteId()
  const firstLine = firstLineOfContent(content)

  return {
    id,
    content,
    createdAt,
    updatedAt,
    title: formatTitle(firstLine),
    hasText: firstLine.length > 0
  }
}

// Sanitize a raw notes array that came from disk or an import.
function prepareNotes(rawNotes) {
  if (!Array.isArray(rawNotes)) {
    return { notes: [], mutated: true }
  }

  let mutated = false

  const sanitized = rawNotes.map((rawNote) => {
    const normalized = normalizeNote(rawNote)
    if (!rawNote || rawNote.id !== normalized.id || rawNote.content !== normalized.content || rawNote.createdAt !== normalized.createdAt || rawNote.updatedAt !== normalized.updatedAt) {
      mutated = true
    }
    return normalized
  })

  return { notes: sanitized, mutated }
}

// Convert stored timestamps into sortable numbers, defaulting to zero on failure.
function parseTimestamp(value) {
  if (!value) return 0
  const time = Date.parse(value)
  return Number.isNaN(time) ? 0 : time
}

// Keep the in-memory notes sorted by most recently updated first.
function sortNotesByUpdated() {
  notes.sort((a, b) => parseTimestamp(b.updatedAt) - parseTimestamp(a.updatedAt))
}

function buildGuideNote(timestamp) {
  return normalizeNote({
    id: GUIDE_NOTE_ID,
    content: DEFAULT_GUIDE_CONTENT,
    createdAt: timestamp,
    updatedAt: timestamp
  })
}

// Return the note currently shown in the editor, or null if nothing is available.
function getActiveNote() {
  if (!activeNoteId) return null
  return notes.find(note => note.id === activeNoteId) || null
}

// Place the caret at the end of the editor so typing continues naturally.
function focusEditorAtEnd() {
  if (!editor) return

  editor.focus()

  const range = document.createRange()
  range.selectNodeContents(editor)
  range.collapse(false)

  const selection = window.getSelection()
  if (!selection) return

  selection.removeAllRanges()
  selection.addRange(range)
}

// Gather the minimal state the main process needs to persist.
function buildStatePayload() {
  commitEditor()
  const persistedNotes = notes.filter(note => note.hasText)
  const activeId = persistedNotes.some(note => note.id === activeNoteId) ? activeNoteId : null

  return {
    notes: persistedNotes.map(({ id, content, createdAt, updatedAt }) => ({ id, content, createdAt, updatedAt })),
    activeNoteId: activeId,
    privacy: privacyCheckbox ? !!privacyCheckbox.checked : true,
    sidebarCollapsed
  }
}

// Push the latest notes and settings to the main process without delay.
function persistStateImmediate() {
  clearTimeout(saveTimeout)
  saveTimeout = null
  if (!window.api || !window.api.saveNotes) return

  try {
    window.api.saveNotes(buildStatePayload())
    if (savePending) showSaveStatus('Saved')
    savePending = false
  } catch (error) {
    console.error('Failed to persist notes state', error)
  }
}

function showSaveStatus(text) {
  if (!saveStatus) return
  clearTimeout(saveStatusTimeout)
  saveStatus.classList.remove('save-status--edited')
  if (saveStatus.textContent !== text) saveStatus.textContent = text
  if (text === 'Saved') {
    saveStatusTimeout = setTimeout(showEditedTime, 2000)
  }
}

// Show when the open note was last edited, in the same place as the save status.
function showEditedTime() {
  if (!saveStatus) return
  clearTimeout(saveStatusTimeout)
  const note = getActiveNote()
  saveStatus.textContent = note?.hasText ? formatEditedTime(note.updatedAt) : ''
  saveStatus.classList.add('save-status--edited')
}

// Count calendar days, so 11 PM last night is yesterday and clock changes do not matter.
function daysAgo(timestamp, now = new Date()) {
  const date = new Date(timestamp)
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  return Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - day) / 86400000)
}

function getDayGroup(timestamp, now) {
  const days = daysAgo(timestamp, now)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days <= 7) return 'Previous 7 days'
  if (days <= 30) return 'Previous 30 days'
  return 'Older'
}

function formatEditedTime(timestamp, now = new Date()) {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ''
  const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  const days = daysAgo(timestamp, now)
  if (days <= 0) return `Edited today, ${time}`
  if (days === 1) return `Edited yesterday, ${time}`
  if (days < 7) return `Edited ${date.toLocaleDateString([], { weekday: 'long' })}, ${time}`
  const sameYear = date.getFullYear() === now.getFullYear()
  const day = date.toLocaleDateString([], { month: 'short', day: 'numeric', year: sameYear ? undefined : 'numeric' })
  return `Edited ${day}${sameYear ? `, ${time}` : ''}`
}

// Refresh the day names at midnight and when the window gets focus after sleep.
function attachDayChangeEvents() {
  const refresh = () => {
    renderNotesList()
    if (saveStatus?.classList.contains('save-status--edited')) showEditedTime()
  }
  const waitForMidnight = () => {
    const now = new Date()
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1)
    setTimeout(() => {
      refresh()
      waitForMidnight()
    }, midnight - now)
  }
  waitForMidnight()
  window.addEventListener('focus', refresh)
}

// Debounced save helper used while the user is typing.
function scheduleStateSave() {
  savePending = true
  showSaveStatus('Saving...')
  clearTimeout(saveTimeout)
  saveTimeout = setTimeout(persistStateImmediate, SAVE_DEBOUNCE_MS)
}

// Sidebar rows by note id, reused between renders.
const noteRows = new Map()

// Day headings by name, reused between renders.
const dayHeadings = new Map()

function getDayHeading(name) {
  if (!dayHeadings.has(name)) {
    const heading = document.createElement('div')
    heading.className = 'note-day'
    heading.textContent = name
    dayHeadings.set(name, heading)
  }
  return dayHeadings.get(name)
}

function buildNoteRow(noteId) {
  const item = document.createElement('div')
  item.className = 'note-item'
  item.setAttribute('role', 'listitem')
  item.dataset.noteId = noteId

  const selectButton = document.createElement('button')
  selectButton.type = 'button'
  selectButton.className = 'note-item__select'
  selectButton.dataset.noteId = noteId

  const deleteButton = document.createElement('button')
  deleteButton.type = 'button'
  deleteButton.className = 'note-item__delete'
  deleteButton.innerHTML = TRASH_ICON_SVG

  item.append(selectButton, deleteButton)
  return { item, selectButton, deleteButton, title: null, active: null }
}

function updateNoteRow(row, note) {
  const title = note.title || FALLBACK_NOTE_TITLE
  if (row.title !== title) {
    row.title = title
    row.selectButton.textContent = title
    row.selectButton.dataset.tooltip = title
    row.selectButton.setAttribute('aria-label', title)
    row.deleteButton.setAttribute('aria-label', `Delete note "${title}"`)
  }

  const active = note.id === activeNoteId
  if (row.active !== active) {
    row.active = active
    row.item.classList.toggle('note-item--active', active)
    if (active) {
      row.selectButton.setAttribute('aria-current', 'true')
    } else {
      row.selectButton.removeAttribute('aria-current')
    }
  }
}

// Update the sidebar to match the notes array, changing only the rows that differ.
function renderNotesList() {
  if (!noteList) return

  if (!notes.length) {
    noteRows.clear()
    const emptyState = document.createElement('div')
    emptyState.className = 'note-list-empty'
    emptyState.textContent = 'No notes yet'
    noteList.replaceChildren(emptyState)
    return
  }

  const visibleNotes = searchTerms.length ? notes.filter(noteMatchesSearch) : notes
  const currentIds = new Set(visibleNotes.map(note => note.id))
  noteRows.forEach((row, id) => {
    if (currentIds.has(id)) return
    row.item.remove()
    noteRows.delete(id)
  })
  noteList.querySelector('.note-list-empty')?.remove()

  const now = new Date()
  const groups = new Set(visibleNotes.map(note => getDayGroup(note.updatedAt, now)))
  dayHeadings.forEach((heading, name) => {
    if (!groups.has(name)) heading.remove()
  })

  if (!visibleNotes.length) {
    const noResults = document.createElement('div')
    noResults.className = 'note-list-empty'
    noResults.textContent = 'No results'
    noteList.appendChild(noResults)
    return
  }

  let position = noteList.firstChild
  let lastGroup = null
  const place = (element) => {
    if (element === position) {
      position = position.nextSibling
    } else {
      noteList.insertBefore(element, position)
    }
  }

  visibleNotes.forEach((note) => {
    const group = getDayGroup(note.updatedAt, now)
    if (group !== lastGroup) {
      lastGroup = group
      place(getDayHeading(group))
    }

    let row = noteRows.get(note.id)
    if (!row) {
      row = buildNoteRow(note.id)
      noteRows.set(note.id, row)
    }
    updateNoteRow(row, note)
    place(row.item)
  })
}

// Open a menu inside the window, with items as { label, onClick, disabled, checked } or { separator }.
function openMenu(items, x, y) {
  const menu = document.getElementById('context-menu')
  closeMenu({ restoreFocus: false })
  hideTooltip()

  const hasChecks = items.some(item => item.checked !== undefined)
  menu.classList.toggle('context-menu--checks', hasChecks)
  menu.replaceChildren(...items.map((item) => {
    if (item.separator) {
      const separator = document.createElement('div')
      separator.className = 'context-menu__separator'
      separator.setAttribute('role', 'separator')
      return separator
    }
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'context-menu__item'
    button.setAttribute('role', hasChecks ? 'menuitemradio' : 'menuitem')
    if (hasChecks) button.setAttribute('aria-checked', String(!!item.checked))
    button.tabIndex = -1
    button.textContent = item.label
    button.disabled = !!item.disabled
    button.addEventListener('mousemove', () => button.focus())
    button.addEventListener('click', () => {
      closeMenu()
      item.onClick()
    })
    return button
  }))

  menuReturnFocus = document.activeElement
  menu.hidden = false

  // Open up or left when there is no room below or to the right.
  const width = menu.offsetWidth
  const height = menu.offsetHeight
  const left = x + width + 4 > window.innerWidth ? x - width : x
  const top = y + height + 4 > window.innerHeight ? y - height : y
  menu.style.left = `${Math.round(Math.max(4, left))}px`
  menu.style.top = `${Math.round(Math.max(4, top))}px`
  const checked = menu.querySelector('[aria-checked="true"]')
  ;(checked || menu).focus()
}

function closeMenu({ restoreFocus = true } = {}) {
  const menu = document.getElementById('context-menu')
  if (menu.hidden) return
  const target = menuReturnFocus
  menuReturnFocus = null
  if (restoreFocus && target?.isConnected) target.focus()
  menu.hidden = true
  menu.replaceChildren()
}

function attachMenuEvents() {
  const menu = document.getElementById('context-menu')
  const closeWithoutFocus = () => closeMenu({ restoreFocus: false })

  // A click in the menu must not clear the text selection.
  menu.addEventListener('mousedown', (event) => event.preventDefault())
  menu.addEventListener('contextmenu', (event) => event.preventDefault())
  menu.addEventListener('mouseleave', () => {
    if (!menu.hidden) menu.focus()
  })

  menu.addEventListener('keydown', (event) => {
    const items = [...menu.querySelectorAll('.context-menu__item:not(:disabled)')]
    const index = items.indexOf(document.activeElement)
    if (event.key === 'ArrowDown') {
      items[(index + 1) % items.length]?.focus()
    } else if (event.key === 'ArrowUp') {
      items[index <= 0 ? items.length - 1 : index - 1]?.focus()
    } else if (event.key === 'Escape') {
      closeMenu()
    } else if (event.key !== 'Tab') {
      return
    }
    event.preventDefault()
  })

  document.addEventListener('mousedown', (event) => {
    if (!menu.contains(event.target)) closeWithoutFocus()
  }, true)
  document.addEventListener('scroll', closeWithoutFocus, true)
  window.addEventListener('blur', closeWithoutFocus)
  window.addEventListener('resize', closeWithoutFocus)

  stylePicker.addEventListener('mousedown', (event) => event.preventDefault())
  stylePicker.addEventListener('click', openStyleMenu)
  window.api.onEditorContextMenu((event, params) => showEditMenu(params))
}

// The right-click menu for the note and the search field.
function showEditMenu({ x, y, misspelledWord, suggestions, editFlags }) {
  const command = (label, name, allowed) => ({
    label,
    disabled: !allowed,
    onClick: () => window.api.runEditCommand(name)
  })
  const spelling = misspelledWord
    ? [
        ...suggestions.map(word => ({ label: word, onClick: () => window.api.replaceMisspelling(word) })),
        ...(suggestions.length ? [] : [{ label: 'No Guesses Found', disabled: true }]),
        { label: 'Add to Dictionary', onClick: () => window.api.addToDictionary(misspelledWord) },
        { separator: true }
      ]
    : []

  openMenu([
    ...spelling,
    command('Undo', 'undo', editFlags.canUndo),
    command('Redo', 'redo', editFlags.canRedo),
    { separator: true },
    command('Cut', 'cut', editFlags.canCut),
    command('Copy', 'copy', editFlags.canCopy),
    command('Paste', 'paste', editFlags.canPaste),
    { separator: true },
    command('Select All', 'selectAll', editFlags.canSelectAll)
  ], x, y)
}

let tooltipTimer = null
let tooltipTarget = null
let tooltipWarmUntil = 0

function showTooltip(target) {
  // A note title needs a tooltip only when the row cuts it off.
  if (target.matches('.note-item__select') && target.scrollWidth <= target.clientWidth) return
  const tooltip = document.getElementById('tooltip')
  tooltip.textContent = target.dataset.tooltip

  const rect = target.getBoundingClientRect()
  const margin = 6
  const below = rect.bottom + margin
  const top = below + tooltip.offsetHeight > window.innerHeight - margin ? rect.top - tooltip.offsetHeight - margin : below
  const left = rect.left + rect.width / 2 - tooltip.offsetWidth / 2
  tooltip.style.top = `${Math.round(top)}px`
  tooltip.style.left = `${Math.round(Math.max(margin, Math.min(left, window.innerWidth - tooltip.offsetWidth - margin)))}px`
  tooltip.classList.add('tooltip--visible')
}

function hideTooltip() {
  clearTimeout(tooltipTimer)
  tooltipTarget = null
  const tooltip = document.getElementById('tooltip')
  if (!tooltip.classList.contains('tooltip--visible')) return
  tooltip.classList.remove('tooltip--visible')
  // The next button shows its tooltip at once if the pointer moves straight to it.
  tooltipWarmUntil = Date.now() + 400
}

function attachTooltipEvents() {
  document.addEventListener('mouseover', (event) => {
    const target = event.target.closest('[data-tooltip]')
    if (target === tooltipTarget) return
    hideTooltip()
    if (!target) return
    tooltipTarget = target
    tooltipTimer = setTimeout(() => showTooltip(target), Date.now() < tooltipWarmUntil ? 0 : TOOLTIP_DELAY_MS)
  })
  document.documentElement.addEventListener('mouseleave', hideTooltip)
  for (const type of ['mousedown', 'keydown', 'scroll']) document.addEventListener(type, hideTooltip, true)
  window.addEventListener('blur', hideTooltip)
}

// Build the searchable text once per note and keep it until the note changes.
function getSearchText(note) {
  if (note.searchText == null) {
    const spaced = note.content.replace(/<(?:br|div|p|li|\/div|\/p|\/li)\b/gi, ' $&')
    note.searchText = parseContent(spaced).textContent.replace(/\s+/g, ' ').toLowerCase()
  }
  return note.searchText
}

function noteMatchesSearch(note) {
  const text = getSearchText(note)
  return searchTerms.every(term => text.includes(term))
}

function applySearch() {
  commitEditor()
  searchTerms = searchInput.value.toLowerCase().split(/\s+/).filter(Boolean)
  renderNotesList()
  noteList.scrollTop = 0
}

function clearSearch() {
  if (searchInput) searchInput.value = ''
  searchTerms = []
}

function openSearch() {
  if (sidebarCollapsed) applySidebarState(false, { persist: true })
  searchInput?.focus()
  searchInput?.select()
}

function attachSearchEvents() {
  if (!searchInput) return
  searchInput.addEventListener('input', applySearch)
  searchInput.addEventListener('keydown', (event) => {
    if (event.isComposing) return
    if (event.key === 'Enter') {
      const firstResult = noteList.querySelector('.note-item')
      if (firstResult) selectNote(firstResult.dataset.noteId)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      clearSearch()
      renderNotesList()
      focusEditorAtEnd()
    }
  })
}

function showUndoBar() {
  const bar = document.getElementById('undo-bar')
  const count = deletedNotes.length
  document.getElementById('undo-message').textContent = count === 1 ? 'Note deleted' : `${count} notes deleted`
  bar.classList.add('notice-bar--active')
  startUndoTimer()
}

function startUndoTimer() {
  clearTimeout(undoTimeout)
  undoTimeout = setTimeout(hideUndoBar, UNDO_BAR_MS)
}

function hideUndoBar() {
  clearTimeout(undoTimeout)
  deletedNotes = []
  document.getElementById('undo-bar').classList.remove('notice-bar--active')
}

// Bring back every note named in the undo bar and open the last one deleted.
function undoDelete() {
  if (!deletedNotes.length) return
  const restored = deletedNotes
  hideUndoBar()
  commitEditor()
  clearSearch()

  // Drop the blank note that was made when the last note was deleted.
  notes = notes.filter(note => note.hasText || !note.madeByDelete)
  notes.push(...restored)
  sortNotesByUpdated()

  activeNoteId = restored[restored.length - 1].id
  showActiveNote()
  renderNotesList()
  updateToolbarStates()
  focusEditorAtEnd()
  persistStateImmediate()
}

const UPDATE_MESSAGES = {
  ready: version => `Ghostwriter ${version} is ready to install`,
  downloading: version => `Downloading Ghostwriter ${version}`,
  latest: version => `Ghostwriter ${version} is the latest version`,
  error: () => 'Update check failed. Check your connection and try again.',
  development: () => 'Updates are off in development'
}

function showUpdateNotice({ status, version }) {
  const message = UPDATE_MESSAGES[status]
  if (!message) return
  document.getElementById('update-message').textContent = message(version)
  document.getElementById('update-restart').hidden = status !== 'ready'
  document.getElementById('update-bar').classList.add('notice-bar--active')

  clearTimeout(updateNoticeTimeout)
  if (status !== 'ready') updateNoticeTimeout = setTimeout(hideUpdateNotice, UPDATE_NOTICE_MS)
}

function hideUpdateNotice() {
  clearTimeout(updateNoticeTimeout)
  document.getElementById('update-bar').classList.remove('notice-bar--active')
}

function attachUpdateEvents() {
  document.getElementById('update-restart').addEventListener('click', () => window.api.installUpdate())
  document.getElementById('update-dismiss').addEventListener('click', hideUpdateNotice)
  window.api.onUpdateNotice((event, notice) => showUpdateNotice(notice))
}

function attachUndoEvents() {
  const bar = document.getElementById('undo-bar')
  document.getElementById('undo-button').addEventListener('click', undoDelete)
  bar.addEventListener('mouseenter', () => clearTimeout(undoTimeout))
  bar.addEventListener('mouseleave', () => {
    if (deletedNotes.length) startUndoTimer()
  })
}

// One set of listeners on the list handles every row.
function attachNoteListEvents() {
  if (!noteList) return
  const rowId = (event) => event.target.closest('.note-item')?.dataset.noteId

  noteList.addEventListener('click', (event) => {
    const noteId = rowId(event)
    if (!noteId) return
    if (event.target.closest('.note-item__delete')) {
      deleteNote(noteId)
    } else {
      selectNote(noteId)
    }
  })

  noteList.addEventListener('contextmenu', (event) => {
    const noteId = rowId(event)
    if (!noteId) return
    event.preventDefault()
    openMenu([{ label: 'Delete Note', onClick: () => deleteNote(noteId) }], event.clientX, event.clientY)
  })
}

// Load the requested note into the editor and mark it active in the sidebar.
function selectNote(noteId, { focus = true } = {}) {
  if (!editor) return

  if (noteId === activeNoteId) {
    if (focus) {
      focusEditorAtEnd()
    }
    return
  }

  const targetNote = notes.find(note => note.id === noteId)
  if (!targetNote) return

  commitEditor()
  activeNoteId = noteId
  showActiveNote()

  renderNotesList()
  updateToolbarStates()

  if (focus) {
    focusEditorAtEnd()
  }

  persistStateImmediate()
}

// Insert a fresh note at the top of the list and switch the editor to it.
function createNote({ focus = true, persist = true } = {}) {
  commitEditor()
  clearSearch()
  const note = buildBlankNote()

  notes.unshift(note)
  sortNotesByUpdated()

  activeNoteId = note.id

  if (editor) {
    showActiveNote()
    updateToolbarStates()

    if (focus) {
      focusEditorAtEnd()
    }
  }

  renderNotesList()

  if (persist) {
    persistStateImmediate()
  }

  return note
}

// Remove a note, then keep the editor pointed at the next available entry.
function deleteNote(noteId) {
  const index = notes.findIndex(note => note.id === noteId)
  if (index === -1) return

  commitEditor()
  const [removed] = notes.splice(index, 1)
  if (removed.hasText) {
    deletedNotes.push(removed)
    showUndoBar()
  }

  if (!notes.length) {
    createNote({ focus: true, persist: true }).madeByDelete = true
    return
  }

  sortNotesByUpdated()

  if (noteId === activeNoteId) {
    activeNoteId = notes[0].id
    if (editor) {
      showActiveNote()
      updateToolbarStates()
      focusEditorAtEnd()
    }
  }

  renderNotesList()
  persistStateImmediate()
}

// Enter after a Heading 1 starts a body line, unless Chrome only added a break to the heading.
function startBodyAfterHeading(heading) {
  const newBlock = findNearestBlock(window.getSelection()?.anchorNode, editor)
  if (!newBlock || newBlock === heading) return
  applyStyleToBlock(newBlock, FONT_STYLE_LOOKUP.body)
  updateCurrentStyle()
}

// Runs on every edit, so it only does work the user can see right away.
function handleEditorInput() {
  const note = getActiveNote()
  if (!note || !editor) return

  editorDirty = true
  const firstLine = findFirstLine(editor).line
  const title = formatTitle(firstLine)
  const titleChanged = title !== note.title
  note.title = title
  note.hasText = firstLine.length > 0
  const dayChanged = daysAgo(note.updatedAt) !== 0
  note.updatedAt = new Date().toISOString()

  updateHeaderTitle(note)
  updateNewNoteButtonState()

  if (notes[0] !== note) {
    notes.splice(notes.indexOf(note), 1)
    notes.unshift(note)
    renderNotesList()
  } else if (titleChanged || dayChanged) {
    renderNotesList()
  }
  scheduleStateSave()
}

// Adjust the current text style using menu shortcuts (increase/decrease/reset).
function updateFontSize(direction) {
  const fallbackIndex = FONT_STYLES.findIndex(style => style.key === 'body')
  const currentIndex = FONT_STYLES.findIndex(style => style.key === currentFontStyle)
  let nextIndex = currentIndex >= 0 ? currentIndex : fallbackIndex

  if (direction === 'increase') {
    nextIndex = Math.min(FONT_STYLES.length - 1, nextIndex + 1)
  } else if (direction === 'decrease') {
    nextIndex = Math.max(0, nextIndex - 1)
  } else if (direction === 'reset') {
    nextIndex = fallbackIndex
  }

  const targetStyle = FONT_STYLES[nextIndex] || FONT_STYLES[fallbackIndex]
  currentFontStyle = targetStyle.key

  showPickedStyle(targetStyle.key)

  applyFontStyle(targetStyle)
}

// NEW: Text formatting helper functions
function insertTextFormat(command, value = null) {
  const editor = document.getElementById('notes')
  editor.focus()

  if (command === 'bold' && selectionContainsHeading()) {
    return
  }
  
  // Use browser's built-in rich text commands
  document.execCommand(command, false, value)
  
  // Trigger save
  editor.dispatchEvent(new Event('input'))
  
  // Update button states after formatting
  updateToolbarStates()
}

// Toggle bullet or numbered list formatting for the current selection.
function insertListItem(listType) {
  const editor = document.getElementById('notes')
  editor.focus()
  
  if (listType === 'bullet') {
    document.execCommand('insertUnorderedList', false, null)
  } else if (listType === 'number') {
    document.execCommand('insertOrderedList', false, null)
  }
  
  // Trigger save
  editor.dispatchEvent(new Event('input'))
  
  // Update button states
  updateToolbarStates()
}

function isBlockElement(node) {
  return !!node && node.nodeType === Node.ELEMENT_NODE && BLOCK_TAGS.has(node.tagName)
}

function findNearestBlock(node, root) {
  let current = node
  while (current && current !== root) {
    if (isBlockElement(current)) return current
    current = current.parentNode
  }
  return null
}

function collectBlocksFromRange(range, editorRoot) {
  // Start at the closest block around the range instead of the whole note.
  const ancestor = range.commonAncestorContainer
  const root = (editorRoot.contains(ancestor) && findNearestBlock(ancestor, editorRoot)) || editorRoot
  const blocks = root === editorRoot ? [] : [root]
  const hasIntersects = typeof range.intersectsNode === 'function'
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
    acceptNode(node) {
      if (!isBlockElement(node)) return NodeFilter.FILTER_SKIP
      if (hasIntersects) {
        return range.intersectsNode(node) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP
      }

      const nodeRange = document.createRange()
      nodeRange.selectNodeContents(node)
      const startsBeforeEnd = range.compareBoundaryPoints(Range.END_TO_START, nodeRange) > 0
      const endsAfterStart = range.compareBoundaryPoints(Range.START_TO_END, nodeRange) < 0
      return startsBeforeEnd && endsAfterStart ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP
    }
  })

  while (walker.nextNode()) {
    blocks.push(walker.currentNode)
  }

  // Keep only innermost blocks: if an outer block also contains another
  // collected block, restyling the outer would clobber the inner.
  // Blocks are in document order, so a block that contains another contains the next one.
  return blocks.filter((block, index) => !blocks[index + 1] || !block.contains(blocks[index + 1]))
}

function applyStyleToBlock(block, style) {
  if (!block || !style) return

  block.dataset.fontStyle = style.key
  block.style.fontSize = `${style.size}px`
  block.style.lineHeight = style.lineHeight
  block.style.fontWeight = style.weight

  // Strip inline font sizing/weight from descendants (e.g. from pasted content)
  // so the block's style isn't overridden by leftover spans. Skip elements
  // that carry their own data-font-style — those are independently styled
  // blocks and shouldn't be flattened by their container.
  block.querySelectorAll('[style]').forEach((el) => {
    if (el.dataset && el.dataset.fontStyle) return
    el.style.removeProperty('font-size')
    el.style.removeProperty('line-height')
    el.style.removeProperty('font-weight')
    el.style.removeProperty('font-family')
    if (!el.getAttribute('style')) el.removeAttribute('style')
  })
}

function setStyleIfChanged(element, property, value) {
  if (element.style[property] !== value) element.style[property] = value
}

// Clean up old inline spans so they don't stretch line height when switching styles.
function normalizeEditorStructure(root = document.getElementById('notes')) {
  if (!root) return

  // Re-apply the current style definitions to every styled block so content
  // saved under older size values (e.g. 13px body text) migrates on load.
  root.querySelectorAll('div[data-font-style], p[data-font-style], li[data-font-style]').forEach((block) => {
    const style = FONT_STYLE_LOOKUP[block.dataset.fontStyle]
    if (!style) return
    setStyleIfChanged(block, 'fontSize', `${style.size}px`)
    setStyleIfChanged(block, 'lineHeight', String(style.lineHeight))
    setStyleIfChanged(block, 'fontWeight', String(style.weight))
  })

  // Imported HTML can carry title attributes, which open native tooltips.
  root.querySelectorAll('[title]').forEach((element) => element.removeAttribute('title'))

  root.querySelectorAll('span[data-font-style]').forEach((span) => {
    const styleKey = span.dataset.fontStyle
    const style = FONT_STYLE_LOOKUP[styleKey]
    const targetBlock = findNearestBlock(span, root)

    if (style && targetBlock) {
      applyStyleToBlock(targetBlock, style)
    }

    while (span.firstChild) {
      span.parentNode.insertBefore(span.firstChild, span)
    }
    span.remove()
  })

  root.querySelectorAll('div, p, li').forEach((block) => {
    block.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE && child.data.includes('\u200b')) {
        child.data = child.data.replace(/\u200b+/g, '')
      }
    })
  })
}

// Infer which predefined font style matches the current selection.
function detectSelectionStyle() {
  const editor = document.getElementById('notes')
  const selection = window.getSelection()
  if (!editor || !selection || selection.rangeCount === 0) return null

  const anchorBlock = findNearestBlock(selection.anchorNode, editor)
  if (anchorBlock && anchorBlock.dataset.fontStyle) {
    return anchorBlock.dataset.fontStyle
  }

  if (!anchorBlock || anchorBlock === editor) return currentFontStyle

  // Fallback: map computed font size to the nearest predefined style.
  const computedSize = parseFloat(window.getComputedStyle(anchorBlock).fontSize)
  if (Number.isNaN(computedSize)) return null

  let closest = FONT_STYLES[0]
  let smallestDiff = Math.abs(computedSize - closest.size)
  FONT_STYLES.forEach(style => {
    const diff = Math.abs(computedSize - style.size)
    if (diff < smallestDiff) {
      closest = style
      smallestDiff = diff
    }
  })

  return closest?.key || null
}

// Apply an explicit font style span when users pick a style from the dropdown.
function applyFontStyle(style) {
  const editor = document.getElementById('notes')
  if (!editor) return
  editor.focus()

  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return

  const range = selection.getRangeAt(0)
  const blocks = collectBlocksFromRange(range, editor)
  let targetBlocks = blocks

  if (!targetBlocks.length) {
    const closest = findNearestBlock(range.startContainer, editor)
    if (closest) {
      targetBlocks = [closest]
    } else {
      const fallback = document.createElement('div')
      fallback.innerHTML = '<br>'
      editor.appendChild(fallback)
      targetBlocks = [fallback]

      const newRange = document.createRange()
      newRange.setStart(fallback, 0)
      newRange.collapse(true)
      selection.removeAllRanges()
      selection.addRange(newRange)
    }
  }

  targetBlocks.forEach((block) => applyStyleToBlock(block, style))

  // Trigger save
  normalizeEditorStructure(editor)
  editor.dispatchEvent(new Event('input'))

  // Refresh toolbar selection immediately after applying the style.
  updateToolbarStates()
}

// Map external/legacy heading tags to the app's predefined styles.
const PASTE_HEADING_MAP = {
  H1: 'heading1',
  H2: 'heading2',
  H3: 'heading3',
  H4: 'heading4',
  H5: 'heading4',
  H6: 'heading4'
}
const PASTE_ALLOWED_INLINE = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'BR', 'SPAN', 'A'])
const PASTE_ALLOWED_BLOCK = new Set(['DIV', 'P', 'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'])

function buildStyledBlock(styleKey, innerHTML) {
  const style = FONT_STYLE_LOOKUP[styleKey] || FONT_STYLE_LOOKUP.body
  const block = document.createElement('div')
  block.dataset.fontStyle = style.key
  block.style.fontSize = `${style.size}px`
  block.style.lineHeight = style.lineHeight
  block.style.fontWeight = style.weight
  block.innerHTML = innerHTML || '<br>'
  return block
}

// Recursively sanitize a pasted node, returning a DocumentFragment of clean nodes.
function sanitizePastedNode(node, doc) {
  const frag = doc.createDocumentFragment()

  node.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      frag.appendChild(doc.createTextNode(child.textContent.replace(/\u200b+/g, '')))
      return
    }
    if (child.nodeType !== Node.ELEMENT_NODE) return

    const tag = child.tagName

    if (PASTE_HEADING_MAP[tag]) {
      const inner = sanitizePastedNode(child, doc)
      const tempHost = doc.createElement('div')
      tempHost.appendChild(inner)
      frag.appendChild(buildStyledBlock(PASTE_HEADING_MAP[tag], tempHost.innerHTML))
      return
    }

    if (tag === 'P' || tag === 'DIV') {
      const inner = sanitizePastedNode(child, doc)
      const tempHost = doc.createElement('div')
      tempHost.appendChild(inner)
      const html = tempHost.innerHTML.trim()
      frag.appendChild(buildStyledBlock('body', html.length ? html : '<br>'))
      return
    }

    if (tag === 'UL' || tag === 'OL') {
      const list = doc.createElement(tag === 'UL' ? 'ul' : 'ol')
      child.childNodes.forEach((li) => {
        if (li.nodeType === Node.ELEMENT_NODE && li.tagName === 'LI') {
          const liEl = doc.createElement('li')
          const bodyStyle = FONT_STYLE_LOOKUP.body
          liEl.dataset.fontStyle = 'body'
          liEl.style.fontSize = `${bodyStyle.size}px`
          liEl.style.lineHeight = bodyStyle.lineHeight
          liEl.style.fontWeight = bodyStyle.weight
          liEl.appendChild(sanitizePastedNode(li, doc))
          list.appendChild(liEl)
        }
      })
      if (list.childNodes.length) frag.appendChild(list)
      return
    }

    if (tag === 'BR') {
      frag.appendChild(doc.createElement('br'))
      return
    }

    if (PASTE_ALLOWED_INLINE.has(tag)) {
      // Normalize to canonical inline tags; drop attributes (including style).
      const mapped = tag === 'STRONG' ? 'B' : tag === 'EM' ? 'I' : tag
      const el = doc.createElement(mapped.toLowerCase())
      el.appendChild(sanitizePastedNode(child, doc))
      frag.appendChild(el)
      return
    }

    // Unknown/unsupported element: keep its text content, drop the wrapper.
    frag.appendChild(sanitizePastedNode(child, doc))
  })

  return frag
}

function sanitizePastedHtml(html) {
  const parser = new DOMParser()
  const doc = parser.parseFromString(`<div id="__paste_root">${html}</div>`, 'text/html')
  const root = doc.getElementById('__paste_root')
  if (!root) return doc.createDocumentFragment()

  // Strip script/style nodes outright.
  root.querySelectorAll('script, style, meta, link').forEach((n) => n.remove())

  const fragment = sanitizePastedNode(root, document)

  // If nothing top-level is a block, wrap loose inline content in a body block.
  const wrapped = document.createDocumentFragment()
  let inlineBuffer = null
  const flushInline = () => {
    if (!inlineBuffer) return
    const tempHost = document.createElement('div')
    tempHost.appendChild(inlineBuffer)
    const html = tempHost.innerHTML.trim()
    if (html.length) wrapped.appendChild(buildStyledBlock('body', html))
    inlineBuffer = null
  }

  Array.from(fragment.childNodes).forEach((node) => {
    const isBlock = node.nodeType === Node.ELEMENT_NODE
      && PASTE_ALLOWED_BLOCK.has(node.tagName)
    if (isBlock) {
      flushInline()
      wrapped.appendChild(node)
    } else {
      if (!inlineBuffer) inlineBuffer = document.createDocumentFragment()
      inlineBuffer.appendChild(node)
    }
  })
  flushInline()

  return wrapped
}

function sanitizePastedPlainText(text) {
  const fragment = document.createDocumentFragment()
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  lines.forEach((line) => {
    const html = line.length ? escapeHtml(line) : '<br>'
    fragment.appendChild(buildStyledBlock('body', html))
  })
  return fragment
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function handleEditorPaste(event) {
  if (!editor) return
  const clipboard = event.clipboardData
  if (!clipboard) return

  event.preventDefault()

  const html = clipboard.getData('text/html')
  const text = clipboard.getData('text/plain')
  const fragment = html ? sanitizePastedHtml(html) : sanitizePastedPlainText(text || '')
  if (!fragment.childNodes.length) return

  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) {
    editor.appendChild(fragment)
  } else {
    const range = selection.getRangeAt(0)
    range.deleteContents()

    const nodes = Array.from(fragment.childNodes)
    range.insertNode(fragment)

    // Place caret after the last inserted node.
    const last = nodes[nodes.length - 1]
    if (last) {
      const newRange = document.createRange()
      newRange.setStartAfter(last)
      newRange.collapse(true)
      selection.removeAllRanges()
      selection.addRange(newRange)
    }
  }

  normalizeEditorStructure(editor)
  editor.dispatchEvent(new Event('input'))
  updateToolbarStates()
}

function isToolbarShown() {
  return !!toolbarWrapper && toolbarWrapper.classList.contains('toolbar-active')
}

// Merge the several selection events of one keystroke into one update per frame.
function scheduleToolbarUpdate() {
  if (toolbarUpdateFrame) return
  toolbarUpdateFrame = requestAnimationFrame(() => {
    toolbarUpdateFrame = null
    if (!isSelectionInsideEditor()) return
    if (isToolbarShown() || toolbarPinned) {
      updateToolbarStates()
    } else {
      updateCurrentStyle()
    }
    updateToolbarVisibility()
  })
}

// Track the text style at the caret, which the font size shortcuts need even with no toolbar.
function updateCurrentStyle() {
  const activeStyleKey = detectSelectionStyle()
  if (!activeStyleKey) return
  currentFontStyle = activeStyleKey
  showPickedStyle(activeStyleKey)
}

// Show a text style name on the toolbar's style button.
function showPickedStyle(styleKey) {
  const label = FONT_STYLE_LOOKUP[styleKey]?.label
  if (!stylePicker || !label || stylePicker.dataset.value === styleKey) return
  stylePicker.dataset.value = styleKey
  stylePicker.textContent = label
  stylePicker.setAttribute('aria-label', `Font Size: ${label}`)
}

function openStyleMenu() {
  const rect = stylePicker.getBoundingClientRect()
  const items = FONT_STYLES.toReversed().map(({ key, label }) => ({
    label,
    checked: key === stylePicker.dataset.value,
    onClick: () => {
      setFontSize(key)
      toolbarPinned = false
      updateToolbarVisibility()
    }
  }))
  openMenu(items, rect.left - 6, rect.bottom + 4)
}

// Reflect the current selection's formatting by toggling toolbar button active states.
function updateToolbarStates() {
  // Check current formatting at cursor position
  const boldBtn = document.getElementById('bold-btn')
  const italicBtn = document.getElementById('italic-btn')
  const underlineBtn = document.getElementById('underline-btn')
  const bulletBtn = document.getElementById('bullet-btn')
  const numberBtn = document.getElementById('number-btn')

  updateCurrentStyle()
  const hasHeadingSelection = selectionContainsHeading()

  // Use browser's queryCommandState to check formatting.
  const boldState = document.queryCommandState('bold')
  const boldActive = !hasHeadingSelection && boldState

  boldBtn.classList.toggle('active', boldActive)
  boldBtn.disabled = hasHeadingSelection
  boldBtn.setAttribute('aria-disabled', hasHeadingSelection ? 'true' : 'false')
  italicBtn.classList.toggle('active', document.queryCommandState('italic'))
  underlineBtn.classList.toggle('active', document.queryCommandState('underline'))
  bulletBtn.classList.toggle('active', document.queryCommandState('insertUnorderedList'))
  numberBtn.classList.toggle('active', document.queryCommandState('insertOrderedList'))
}

function selectionContainsHeading() {
  if (!editor) return false
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return false
  const range = selection.getRangeAt(0)

  const blocks = collectBlocksFromRange(range, editor)
  if (blocks.length) {
    return blocks.some(block => {
      const styleKey = block.dataset?.fontStyle || ''
      return typeof styleKey === 'string' && styleKey.startsWith('heading')
    })
  }

  const nearestBlock = findNearestBlock(range.startContainer, editor)
  const styleKey = nearestBlock?.dataset?.fontStyle || ''
  return typeof styleKey === 'string' && styleKey.startsWith('heading')
}

function isSelectionInsideEditor() {
  if (!editor) return false
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return false
  const range = selection.getRangeAt(0)
  return editor.contains(range.startContainer) || editor.contains(range.endContainer)
}

function isSelectionRange() {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return false
  return !selection.isCollapsed
}

function getSelectionRect() {
  if (!editor) return null
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return null

  const range = selection.getRangeAt(0)
  let rect = range.getBoundingClientRect()

  if ((!rect || (rect.width === 0 && rect.height === 0)) && range.startContainer) {
    if (range.startContainer.nodeType === Node.TEXT_NODE) {
      const textNode = range.startContainer
      const length = textNode.textContent?.length ?? 0
      if (length > 0) {
        const probeRange = document.createRange()
        const start = Math.max(0, Math.min(range.startOffset - 1, length - 1))
        const end = Math.min(length, start + 1)
        probeRange.setStart(textNode, start)
        probeRange.setEnd(textNode, end)
        rect = probeRange.getBoundingClientRect()
      }
    }
  }

  if (!rect || (rect.width === 0 && rect.height === 0)) {
    const fallbackBlock = findNearestBlock(range.startContainer, editor)
    rect = fallbackBlock ? fallbackBlock.getBoundingClientRect() : null
  }

  return rect
}

function positionToolbar() {
  if (!toolbarWrapper) return
  const rect = getSelectionRect()
  if (!rect) return

  const toolbarWidth = toolbarWrapper.offsetWidth
  const toolbarHeight = toolbarWrapper.offsetHeight
  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight
  const margin = 12

  let top = rect.top - toolbarHeight - 12
  if (top < margin) {
    top = rect.bottom + 12
  }

  let left = rect.left + rect.width / 2 - toolbarWidth / 2
  left = Math.max(margin, Math.min(left, viewportWidth - toolbarWidth - margin))

  const maxTop = viewportHeight - toolbarHeight - margin
  top = Math.max(margin, Math.min(top, maxTop))

  toolbarWrapper.style.top = `${Math.round(top)}px`
  toolbarWrapper.style.left = `${Math.round(left)}px`
}

function updateToolbarVisibility() {
  if (!toolbarWrapper) return
  const hasSelection = isSelectionInsideEditor()
  const shouldShow = toolbarPinned && hasSelection && (isSelectionRange() || toolbarForceShow)

  if (!shouldShow) {
    if (toolbarShowTimeout) {
      clearTimeout(toolbarShowTimeout)
      toolbarShowTimeout = null
    }
    toolbarWrapper.classList.remove('toolbar-active')
    return
  }

  if (toolbarWrapper.classList.contains('toolbar-active')) {
    requestAnimationFrame(positionToolbar)
    return
  }

  if (toolbarShowTimeout) return

  toolbarShowTimeout = setTimeout(() => {
    toolbarShowTimeout = null
    const stillShouldShow = toolbarPinned && isSelectionInsideEditor() && (isSelectionRange() || toolbarForceShow)
    if (!stillShouldShow) return
    updateToolbarStates()
    toolbarWrapper.classList.add('toolbar-active')
    requestAnimationFrame(positionToolbar)
  }, 150)
}

function ensureDefaultHeadingStyle() {
  if (!editor) return
  const text = (editor.textContent || '').replace(/\u00A0/g, ' ').trim()
  if (text.length > 0) return
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return

  const headingStyle = FONT_STYLE_LOOKUP.heading1
  if (!headingStyle) return
  currentFontStyle = headingStyle.key
  showPickedStyle(headingStyle.key)

  applyFontStyle(headingStyle)
}
// Map dropdown selections to predefined font sizes.
function setFontSize(styleKey) {
  const style = FONT_STYLES.find(entry => entry.key === styleKey) || FONT_STYLES[0]

  currentFontStyle = style.key
  showPickedStyle(style.key)

  applyFontStyle(style)
  updateToolbarStates()
}

// Adjust UI transparency as opacity changes from the slider, menu, or tray.
function updateOpacity(value) {
  currentOpacity = value

  // For transparent window effect, we need to change the background alpha values
  const header = document.querySelector('.header')
  const controls = document.querySelector('.controls')
  const appLayout = document.querySelector('.app-layout')
  const content = document.querySelector('.content')
  const notesWrapper = document.getElementById('notes-wrapper')
  const editor = document.getElementById('notes')
  const mainColumn = document.querySelector('.main-column')
  const sidebar = document.querySelector('.sidebar')

  // Row highlights and the decorative gradient swap to translucent
  // styles whenever the window is see-through.
  document.body.classList.toggle('translucent', value < 1)

  // Calculate the actual opacity for the notes area (minimum 40%)
  const notesOpacity = Math.max(value, 0.4)

  // Apply rgba backgrounds with the opacity value for window transparency
  document.body.style.backgroundColor = `rgba(255, 255, 255, ${value * 0.95})`

  // Header and controls always fully opaque backgrounds
  header.style.backgroundColor = '#ffffff'
  controls.style.backgroundColor = '#ffffff'

  if (appLayout) {
    appLayout.style.backgroundColor = `rgba(255, 255, 255, ${value})`
  }

  // Content area with variable transparency
  content.style.backgroundColor = `rgba(255, 255, 255, ${value})`

  if (mainColumn) {
    mainColumn.style.backgroundColor = `rgba(255, 255, 255, ${value})`
  }

  // The sidebar has fewer layers than the note, so one fill makes up the difference.
  if (sidebar) {
    const sidebarOpacity = 1 - (1 - value) ** 2 * (1 - notesOpacity * 0.95)
    sidebar.style.backgroundColor = `rgba(255, 255, 255, ${sidebarOpacity})`
  }

  // Notes wrapper with minimum 40% opacity
  notesWrapper.style.backgroundColor = `rgba(255, 255, 255, ${notesOpacity * 0.95})`

  // If opacity is very low, enhance text readability
  if (value < 0.4) {
    editor.style.fontWeight = '400'
    editor.style.textShadow = 'none'
    editor.style.color = 'rgba(0, 0, 0, 0.92)'
  } else {
    editor.style.fontWeight = 'normal'
    editor.style.textShadow = 'none'
    editor.style.color = 'var(--text-primary)'
  }

  // Update the display
  const percentage = Math.round(value * 100)
  document.getElementById('opacity-value').textContent = percentage + '%'
  const slider = document.getElementById('opacity-slider')
  slider.value = percentage
  slider.style.setProperty('--slider-value', `${percentage}%`)
}

// Expand or collapse the sidebar while optionally persisting the preference.
function applySidebarState(collapsed, { persist = false, suppressAnimation = false } = {}) {
  const body = document.body
  const toggle = document.getElementById('toolbar-sidebar-toggle')

  if (!body) return

  const isCollapsed = !!collapsed

  if (suppressAnimation) {
    body.classList.add('sidebar-initializing')
  }

  sidebarCollapsed = isCollapsed
  body.classList.toggle('sidebar-collapsed', isCollapsed)

  if (toggle) {
    toggle.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true')
    toggle.setAttribute('aria-label', isCollapsed ? 'Show sidebar' : 'Hide sidebar')
    toggle.dataset.tooltip = isCollapsed ? 'Show sidebar' : 'Hide sidebar'
    toggle.classList.toggle('active', !isCollapsed)
  }

  if (persist && window.api.saveSidebarState) {
    window.api.saveSidebarState(isCollapsed)
  }

  if (suppressAnimation) {
    requestAnimationFrame(() => {
      body.classList.remove('sidebar-initializing')
    })
  }
}

// Toggle a body class so CSS can adapt spacing while fullscreen is active.
function updateFullscreenClass(isFullscreen) {
  const body = document.body
  if (!body) return
  body.classList.toggle('window-fullscreen', !!isFullscreen)
}

// Kick off app wiring after the HTML document is fully parsed.
window.addEventListener('DOMContentLoaded', async () => {
  editor = document.getElementById('notes')
  titleDisplay = document.getElementById('note-title-display')
  noteList = document.getElementById('note-list')
  searchInput = document.getElementById('note-search')
  newNoteButton = document.getElementById('toolbar-new-note-button')
  saveStatus = document.getElementById('save-status')
  privacyCheckbox = document.getElementById('privacy-checkbox')

  const opacitySlider = document.getElementById('opacity-slider')
  toolbarWrapper = document.getElementById('toolbar-wrapper')
  const sidebarToggle = document.getElementById('toolbar-sidebar-toggle')
  stylePicker = document.getElementById('font-size-select')
  const isMac = navigator.platform.toUpperCase().includes('MAC')

  sidebarToggleShortcutHint = isMac ? '⌥⌘S' : 'Ctrl+Alt+S'

  // Default to full opacity on load so UI elements look crisp.
  updateOpacity(1.0)

  if (window.api?.onFullscreenChanged) {
    window.api.onFullscreenChanged((_, isFullscreen) => {
      updateFullscreenClass(isFullscreen)
    })
  }

  // Restore persisted state (notes array, active note, sidebar, etc.).
  const loadedState = await window.api.loadNotes()
  updateFullscreenClass(loadedState?.fullscreen)
  const preparedState = prepareNotes(loadedState?.notes)
  notes = preparedState.notes
  let stateChanged = preparedState.mutated
  const now = new Date().toISOString()
  const hasExistingContent = notes.some(note => note.hasText)

  // The guide is added on first launch only, so a deleted or edited guide stays that way.
  if (loadedState?.firstRun) {
    notes.push(buildGuideNote(now), buildBlankNote(now))
    activeNoteId = GUIDE_NOTE_ID
    stateChanged = true
  }

  const privacyValue = typeof loadedState?.privacy === 'boolean' ? loadedState.privacy : true
  if (privacyCheckbox) {
    privacyCheckbox.checked = privacyValue
  }
  updatePrivacyBadge(privacyValue)

  const initialSidebarCollapsed = typeof loadedState?.sidebarCollapsed === 'boolean' ? loadedState.sidebarCollapsed : true
  applySidebarState(initialSidebarCollapsed, { suppressAnimation: true })

  // Every later launch starts on a blank note, with the saved notes in the sidebar.
  if (hasExistingContent || !notes.length) {
    const blankNote = buildBlankNote(now)
    notes.unshift(blankNote)
    activeNoteId = blankNote.id
  }

  sortNotesByUpdated()
  showActiveNote()
  attachNoteListEvents()
  attachSearchEvents()
  attachUndoEvents()
  attachUpdateEvents()
  if (loadedState?.updateReadyVersion) {
    showUpdateNotice({ status: 'ready', version: loadedState.updateReadyVersion })
  }
  attachMenuEvents()
  attachTooltipEvents()
  attachDayChangeEvents()
  renderNotesList()
  updateToolbarStates()

  if (newNoteButton) {
    // Clicking the button inserts a new blank note at the top of the list.
    newNoteButton.addEventListener('click', () => {
      createNote({ focus: true, persist: true })
    })
  }

  if (sidebarToggle) {
    // Toggle the sidebar visibility without losing the user's preference.
    sidebarToggle.addEventListener('click', () => {
      applySidebarState(!sidebarCollapsed, { persist: true })
    })
  }

  window.addEventListener('keydown', (event) => {
    const primaryModifier = isMac ? event.metaKey : event.ctrlKey

    if (primaryModifier && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'f') {
      event.preventDefault()
      openSearch()
      return
    }

    if (!primaryModifier || !event.altKey) return
    if (event.key.toLowerCase() !== 's') return

    event.preventDefault()
    // Mirror the menu shortcut for toggling the sidebar.
    applySidebarState(!sidebarCollapsed, { persist: true })
  })

  if (editor) {
    let headingBeforeEnter = null
    editor.addEventListener('input', (event) => {
      if (event.inputType === 'insertParagraph' && headingBeforeEnter) {
        startBodyAfterHeading(headingBeforeEnter)
      }
      headingBeforeEnter = null
      handleEditorInput()
    })

    editor.addEventListener('paste', handleEditorPaste)

    // Refresh toolbar state whenever the selection changes via typing or clicking.
    editor.addEventListener('keyup', scheduleToolbarUpdate)
    editor.addEventListener('mouseup', () => {
      toolbarPinned = isSelectionRange()
      toolbarForceShow = false
      updateToolbarStates()
      updateToolbarVisibility()
    })
    editor.addEventListener('dblclick', () => {
      if (!isSelectionInsideEditor()) return
      toolbarPinned = true
      toolbarForceShow = !isSelectionRange()
      updateToolbarStates()
      updateToolbarVisibility()
    })
    editor.addEventListener('focus', () => {
      updateToolbarStates()
      ensureDefaultHeadingStyle()
      updateToolbarVisibility()
    })
    editor.addEventListener('blur', () => {
      requestAnimationFrame(updateToolbarVisibility)
    })
    editor.addEventListener('scroll', updateToolbarVisibility, { passive: true })

    editor.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        const block = findNearestBlock(window.getSelection()?.anchorNode, editor)
        headingBeforeEnter = block?.dataset.fontStyle === 'heading1' ? block : null
      }

      const cmdKey = isMac ? e.metaKey : e.ctrlKey
      if (!cmdKey) return

      // List shortcuts follow Notes.app: ⇧⌘7 bulleted, ⇧⌘9 numbered.
      // Checked via e.code because Shift changes e.key on digit rows.
      if (e.shiftKey && (e.code === 'Digit7' || e.code === 'Digit9')) {
        e.preventDefault()
        insertListItem(e.code === 'Digit7' ? 'bullet' : 'number')
        return
      }

      switch (e.key.toLowerCase()) {
        case 'z': {
          // Support undo/redo shortcuts in the editor.
          e.preventDefault()
          if (e.shiftKey) {
            // Cmd+Shift+Z on macOS, Ctrl+Shift+Z on Windows.
            document.execCommand('redo')
          } else {
            document.execCommand('undo')
          }
          break
        }
        case 'y': {
          if (isMac) break // mac uses Shift+Z for redo; let default behavior.
          // Ctrl+Y redo on Windows.
          e.preventDefault()
          document.execCommand('redo')
          break
        }
        case 'b':
          if (e.shiftKey) break
          if (selectionContainsHeading()) {
            e.preventDefault()
            break
          }
          e.preventDefault()
          insertTextFormat('bold')
          break
        case 'i':
          // Shift+Cmd+I belongs to File > Import Notes.
          if (e.shiftKey) break
          e.preventDefault()
          insertTextFormat('italic')
          break
        case 'u':
          if (e.shiftKey) break
          e.preventDefault()
          insertTextFormat('underline')
          break
      }
    })
  }

  document.addEventListener('selectionchange', scheduleToolbarUpdate)

  document.addEventListener('mousedown', (event) => {
    if (!toolbarWrapper || !editor) return
    const target = event.target
    if (target.closest('#context-menu')) return
    const toolbarActive = toolbarWrapper.classList.contains('toolbar-active')
    if (toolbarActive && !toolbarWrapper.contains(target)) {
      toolbarPinned = false
      toolbarForceShow = false
    } else if (!toolbarWrapper.contains(target)) {
      toolbarPinned = false
      toolbarForceShow = false
    }
    updateToolbarVisibility()
  })

  window.addEventListener('resize', () => {
    updateToolbarVisibility()
  })

  if (opacitySlider) {
    opacitySlider.addEventListener('input', (e) => {
      updateOpacity(e.target.value / 100)
    })
  }

  updateToolbarVisibility()

  if (privacyCheckbox) {
    // Keep the badge and persisted state in sync when privacy toggle flips.
    privacyCheckbox.addEventListener('change', async (e) => {
      const on = e.target.checked
      await window.api.togglePrivacy()
      updatePrivacyBadge(on)
      persistStateImmediate()
    })
  }

  // Export/import flows go through native save/open dialogs in the main process.
  window.api.onExportNotes(async () => {
    const activeNote = getActiveNote()
    if (!activeNote) return
    commitEditor()

    const timestamp = new Date().toISOString().split('T')[0]
    await window.api.saveFile({
      defaultPath: `presenter-notes-${timestamp}.md`,
      filters: [{ name: 'Markdown', extensions: ['md'] }],
      content: activeNote.content
    })
  })

  window.api.onImportNotes(async () => {
    const file = await window.api.openFile({
      filters: [{ name: 'Text & Markdown', extensions: ['txt', 'md', 'markdown'] }]
    })
    if (!file) return
    applyImportedText(file.content)
  })

  window.api.onExportBackup(async () => {
    const timestamp = new Date().toISOString()
    const payload = {
      ...buildStatePayload(),
      exportedAt: timestamp
    }

    await window.api.saveFile({
      defaultPath: `notes-backup-${timestamp.split('T')[0]}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }],
      content: JSON.stringify(payload, null, 2)
    })
  })

  window.api.onImportBackup(async () => {
    const file = await window.api.openFile({
      filters: [{ name: 'JSON', extensions: ['json'] }]
    })
    if (!file) return
    try {
      applyImportedBackup(JSON.parse(file.content))
    } catch (error) {
      console.error('Import failed:', error)
    }
  })

  if (stateChanged) {
    persistStateImmediate()
  }

  // Save text typed in the last half second before a close or quit.
  window.addEventListener('beforeunload', () => {
    if (savePending) window.api.saveNotesSync(buildStatePayload())
  })

  if (editor) {
    focusEditorAtEnd()
  }

  // Wait one rAF after hydration so layout/paint has settled, then tell
  // the main process it can reveal the window with the fade-in.
  if (window.api?.signalReady) {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => window.api.signalReady())
    })
  }
})

// Toolbar button shortcuts mimic the keyboard formatting accelerators.
document.getElementById('bold-btn').addEventListener('click', () => {
  insertTextFormat('bold')
  toolbarPinned = false
  updateToolbarVisibility()
})

document.getElementById('italic-btn').addEventListener('click', () => {
  insertTextFormat('italic')
  toolbarPinned = false
  updateToolbarVisibility()
})

document.getElementById('underline-btn').addEventListener('click', () => {
  insertTextFormat('underline')
  toolbarPinned = false
  updateToolbarVisibility()
})

document.getElementById('bullet-btn').addEventListener('click', () => {
  insertListItem('bullet')
  toolbarPinned = false
  updateToolbarVisibility()
})

document.getElementById('number-btn').addEventListener('click', () => {
  insertListItem('number')
  toolbarPinned = false
  updateToolbarVisibility()
})





// Subscribe to IPC-driven tweaks from menus, tray, and shortcuts.
// Handle font size changes from menu
window.api.onFontSizeChange((event, direction) => {
  updateFontSize(direction)
})

// Handle opacity changes from menu
window.api.onOpacityChange((event, opacity) => {
  updateOpacity(opacity)
})

// Handle click-through mode toggle
window.api.onToggleClickThrough((event, isClickThrough) => {
  const body = document.body
  const editor = document.getElementById('notes')
  const controls = document.querySelector('.controls')

  if (isClickThrough) {
    body.classList.add('click-through')
    editor.contentEditable = 'false'
    editor.style.cursor = 'default'
    controls.style.pointerEvents = 'none'
    controls.style.opacity = '0.5'

    editor.dataset.placeholder = 'CLICK-THROUGH MODE ACTIVE\n\nWindow won\'t intercept clicks.\nPress Cmd+Shift+T to edit notes again.'
  } else {
    body.classList.remove('click-through')
    editor.contentEditable = 'true'
    editor.style.cursor = 'text'
    controls.style.pointerEvents = 'auto'
    controls.style.opacity = '1'

    editor.dataset.placeholder = ''
  }

})

// 4-D  listen if menu (or main) toggled privacy
window.api.onPrivacyChanged((e, on) => {
  document.getElementById('privacy-checkbox').checked = on;
  updatePrivacyBadge(on);
});

// Show or hide the privacy badge text based on the active state.
function updatePrivacyBadge(on) {
  const badge = document.querySelector('.privacy-badge')
  const label = document.querySelector('.privacy-label')

  if (badge) {
    badge.style.display = on ? 'inline-block' : 'none'
  }

  if (label) {
    label.style.display = on ? 'none' : 'inline-block'
  }
}
