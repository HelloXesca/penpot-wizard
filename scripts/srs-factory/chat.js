// Chat with the live Claude Code session, on the SRS Factory page.
// A message counts as sent only when the server says so, and nothing is sent again without
// the user asking. Text from the server or the user is only ever set with textContent.
(() => {
  'use strict'

  const MAX = 4000
  const OUTBOX = 'factory-chat-outbox' // sent by the user, not yet confirmed by the server
  const DRAFT = 'factory-chat-draft'
  const LABELS = { waiting: 'Waiting to be delivered', delivered: 'Delivered', answered: 'Answered' }
  const NOT_SENT = 'Message not sent. Use "Try again" under it.'
  const STATUS = {
    loading: 'Loading the chat',
    on: 'A session is listening.',
    off: 'No session is listening. Messages you send are kept and delivered when one connects.',
    broken: 'The server cannot read the chat file. Check chat.jsonl in the state folder. Your text is kept.',
    down: 'Cannot reach the factory server. Start it with python3 scripts/srs-factory/server.py. Your text is kept.',
  }

  let token = null
  let rev = null
  let entries = [] // messages and replies as the server has them
  let damaged = 0
  let connection = 'loading'
  let seenReplies = null // null until the first load: older replies are not new
  let unread = 0
  let justSent = false
  let queue = Promise.resolve() // messages leave in the order they were written
  let timer = null
  let loading = null
  let loadAgain = false
  let memory = null // used only when the browser refuses to store the outbox
  const sending = new Set()
  const accepted = new Map() // confirmed by the server, not yet in its list
  const nodes = new Map()

  // ---------------------------------------------------------------- page

  function el(tag, className, text) {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text != null) node.textContent = text
    return node
  }

  // Write only what changed, so a poll never disturbs focus, selection or screen readers.
  function set(node, text) {
    if (node.textContent !== text) node.textContent = text
  }

  function show(node, visible) {
    if (node.hidden === visible) node.hidden = !visible
  }

  function button(className, text, onClick) {
    const node = el('button', className, text)
    node.type = 'button'
    if (onClick) node.addEventListener('click', onClick)
    return node
  }

  const root = el('div', 'fc')

  const panel = el('section', 'fc-panel')
  panel.id = 'fc-panel'
  panel.hidden = true
  panel.setAttribute('aria-labelledby', 'fc-title')

  const head = el('div', 'fc-head')
  const title = el('h2', 'fc-title', 'Chat with the session')
  title.id = 'fc-title'
  head.append(title, button('fc-link', 'Close', () => close()))

  const status = el('p', 'fc-status', STATUS.loading)
  status.setAttribute('role', 'status')
  const warning = el('p', 'fc-warning')
  warning.hidden = true

  const empty = el('p', 'fc-empty',
    'No messages yet. Write to the Claude Code session that runs this factory. To connect one, see "Chat with the session" in scripts/srs-factory/README.md.')
  empty.hidden = true

  const log = el('div', 'fc-log')
  log.setAttribute('role', 'log')
  log.setAttribute('aria-live', 'polite')
  log.setAttribute('aria-relevant', 'additions')
  log.setAttribute('aria-label', 'Messages')
  log.tabIndex = 0

  const newReply = button('fc-new', 'New reply', () => {
    log.scrollTop = log.scrollHeight
    newReply.hidden = true
    log.focus()
  })
  newReply.hidden = true

  const form = el('form', 'fc-form')
  const label = el('label', 'fc-label', 'Message to the session')
  label.htmlFor = 'fc-input'
  const input = el('textarea', 'fc-input')
  input.id = 'fc-input'
  input.rows = 3
  input.setAttribute('aria-describedby', 'fc-hint fc-note')
  const hint = el('span', 'fc-hint', 'Enter sends. Shift+Enter starts a new line.')
  hint.id = 'fc-hint'
  const note = el('p', 'fc-note')
  note.id = 'fc-note'
  note.setAttribute('role', 'status')
  const send = el('button', 'fc-send', 'Send')
  send.type = 'submit'
  const row = el('div', 'fc-row')
  row.append(hint, send)
  form.append(label, input, note, row)

  panel.append(head, status, warning, empty, log, newReply, form)

  const toggle = button('fc-toggle', null, () => (panel.hidden ? open() : close()))
  toggle.setAttribute('aria-expanded', 'false')
  toggle.setAttribute('aria-controls', 'fc-panel')
  const dot = el('span', 'fc-dot')
  dot.setAttribute('aria-hidden', 'true')
  const badge = el('span', 'fc-badge')
  badge.hidden = true
  const dotText = el('span', 'fc-sr')
  toggle.append(dot, el('span', null, 'Chat'), badge, dotText)

  root.append(panel, toggle)

  function open() {
    panel.hidden = false
    root.classList.add('fc-open')
    toggle.setAttribute('aria-expanded', 'true')
    unread = 0
    render()
    log.scrollTop = log.scrollHeight
    input.focus()
  }

  function close() {
    panel.hidden = true
    root.classList.remove('fc-open')
    toggle.setAttribute('aria-expanded', 'false')
    toggle.focus()
  }

  // The chat is the last item of the left column when the page shows one, and the end of the page
  // on a narrow window, so that the Tab order follows what is seen.
  const narrow = window.matchMedia?.('(max-width: 1100px)')

  function place() {
    const home = (!narrow?.matches && document.querySelector('aside')) || document.body
    if (root.parentNode === home) return
    // Moving a node drops its focus and scroll position.
    const focused = root.contains(document.activeElement) ? document.activeElement : null
    const top = log.scrollTop
    home.append(root)
    log.scrollTop = top
    focused?.focus()
  }

  // ---------------------------------------------------------------- what is kept in the browser

  function readOutbox() {
    if (memory) return memory
    try {
      const list = JSON.parse(localStorage.getItem(OUTBOX) || '[]')
      return list.filter((m) => typeof m?.id === 'string' && typeof m.text === 'string')
    } catch {
      return []
    }
  }

  // Always read, change and write, so that another tab's unsent messages are not overwritten.
  function changeOutbox(change) {
    const list = change(readOutbox())
    try {
      localStorage.setItem(OUTBOX, JSON.stringify(list))
      memory = null
    } catch {
      memory = list
    }
  }

  const forget = (id) => changeOutbox((list) => list.filter((m) => m.id !== id))
  const setError = (id, error) => changeOutbox((list) => list.map((m) => (m.id === id ? { ...m, error } : m)))

  function saveDraft() {
    try {
      sessionStorage.setItem(DRAFT, input.value)
    } catch {
      // The text stays in the box; it is only lost if the page is reloaded.
    }
  }

  // ---------------------------------------------------------------- server

  async function request(url, options = {}) {
    const abort = new AbortController()
    const limit = setTimeout(() => abort.abort(), 10000)
    try {
      const response = await fetch(url, { ...options, signal: abort.signal })
      return { status: response.status, body: await response.json().catch(() => ({})) }
    } finally {
      clearTimeout(limit)
    }
  }

  async function load() {
    try {
      const { status: code, body } = await request(rev ? `/chat?rev=${encodeURIComponent(rev)}` : '/chat')
      if (code === 500) {
        connection = 'broken' // the server answers, so do not tell the user to start it
        render()
        return
      }
      if (code !== 200) throw new Error('not ok')
      token = body.token
      connection = body.connected ? 'on' : 'off'
      if (!body.same) {
        entries = body.messages
        damaged = body.damaged
        rev = body.rev
        reconcile()
      }
    } catch {
      connection = 'down'
    }
    render()
  }

  // One load at a time: an old answer must not replace a newer one.
  function refresh() {
    if (loading) {
      loadAgain = true
      return loading
    }
    loading = load().finally(() => {
      loading = null
      if (loadAgain) {
        loadAgain = false
        refresh()
      }
    })
    return loading
  }

  function reconcile() {
    const stored = new Map(entries.filter((e) => e.kind === 'msg').map((e) => [e.id, e.text]))
    // A message whose answer got lost on the way is in the list: it was sent after all.
    changeOutbox((list) => list.filter((m) => stored.get(m.id) !== m.text))
    for (const id of accepted.keys()) if (stored.has(id)) accepted.delete(id)
    if (note.textContent === NOT_SENT && !readOutbox().length) set(note, '')

    const replies = entries.filter((e) => e.kind === 'reply')
    if (!seenReplies) {
      seenReplies = new Set(replies.map((r) => r.id))
      return
    }
    for (const reply of replies) {
      if (seenReplies.has(reply.id)) continue
      seenReplies.add(reply.id)
      if (panel.hidden || document.hidden) unread += 1
      document.dispatchEvent(new CustomEvent('factory-chat:reply', { detail: { id: reply.id, text: reply.text, to: reply.to } }))
    }
  }

  async function freshToken() {
    const { status: code, body } = await request('/chat')
    if (code !== 200) throw new Error('not ok')
    token = body.token
  }

  const postOnce = (message) => request('/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Factory-Chat': token },
    body: JSON.stringify({ id: message.id, text: message.text }),
  })

  function reason(code) {
    if (code === 507) return 'The chat file is full. Check that chat.py status shows "Waiting: 0", because renaming drops waiting messages. Then stop the watcher, rename chat.jsonl in the state folder and try again.'
    if (code === 403) return 'The server refused it. Reload the page, then try again.'
    if (code === 400 || code === 409) return 'The server cannot accept it. Delete it and write it again.'
    return 'The server could not save it.'
  }

  async function post(message) {
    let error = null
    try {
      if (!token) await freshToken()
      let answer = await postOnce(message)
      // The server restarted and has a new token. The same ID makes this one retry safe.
      if (answer.status === 403 && answer.body.error === 'token') {
        await freshToken()
        answer = await postOnce(message)
      }
      if (answer.status !== 200 && answer.status !== 201) error = reason(answer.status)
    } catch {
      error = 'The server did not answer.'
    }
    // A poll may already have listed it, although the answer to the POST got lost.
    if (error && entries.some((e) => e.id === message.id && e.text === message.text)) error = null
    if (error) {
      setError(message.id, error)
      set(note, NOT_SENT)
    } else {
      accepted.set(message.id, message)
      forget(message.id)
    }
    sending.delete(message.id)
    render()
    refresh()
  }

  function deliver(message) {
    if (sending.has(message.id)) return
    sending.add(message.id)
    setError(message.id, undefined)
    set(note, '')
    queue = queue.then(() => post(message)).catch(() => {})
    render()
  }

  function submit() {
    const text = input.value
    const length = [...text].length
    input.removeAttribute('aria-invalid')
    if (!text.trim()) {
      set(note, 'Write a message first.')
      return
    }
    if (length > MAX) {
      input.setAttribute('aria-invalid', 'true')
      set(note, `The message is ${length.toLocaleString('en-US')} characters. Shorten it to 4,000 or fewer.`)
      return
    }
    const message = { id: crypto.randomUUID(), text, t: Date.now() / 1000 }
    changeOutbox((list) => [...list, message]) // kept before the box is emptied
    input.value = ''
    saveDraft()
    justSent = true
    deliver(message)
  }

  // ---------------------------------------------------------------- reply formatting

  // A small part of Markdown. Whatever it does not know stays as written, and every step is one
  // pass or has a fixed limit, so that no reply can stall the page.
  const MAX_FORMAT = 40000
  const MAX_URL = 2000

  function formatReply(text) {
    if (text.trim() && text.length <= MAX_FORMAT) {
      try {
        const box = el('div', 'fc-text fc-md')
        formatBlocks(box, text)
        return box
      } catch {
        // Shown as written below.
      }
    }
    return el('div', 'fc-text', text)
  }

  function codeBlock(className, name) {
    const pre = el('pre', className)
    pre.tabIndex = 0 // it scrolls, so the keyboard must reach it
    pre.setAttribute('role', 'group')
    pre.setAttribute('aria-label', name)
    return pre
  }

  function formatBlocks(box, text) {
    const lines = text.replace(/\r\n/g, '\n').split('\n')
    const trimmed = lines.map((line) => line.trim())
    const isRow = (i) => trimmed[i]?.length >= 2 && trimmed[i].startsWith('|') && trimmed[i].endsWith('|')
    let unclosed = Infinity // shortest fence that has no closer: none this long is searched for again
    let para = null
    let margin = 0 // indent of the paragraph's first line, taken off each of its lines
    let list = null // the open list: its element, last top item, sub-list and latest item

    const paragraph = (line) => {
      list = null
      const lead = /^[ \t]*/.exec(line)[0].length
      if (para) para.append('\n')
      else {
        box.append((para = el('p')))
        margin = lead
      }
      formatInline(para, line.slice(Math.min(margin, lead)))
    }
    const block = (node) => {
      para = null
      list = null
      box.append(node)
    }

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i]
      const t = trimmed[i]
      const lead = /^[ \t]*/.exec(line)[0]
      const indent = lead.length + lead.split('\t').length - 1 // a tab counts as two

      const ticks = /^`*/.exec(t)[0].length
      if (ticks >= 3 && ticks < unclosed && !t.includes('`', ticks)) {
        let end = i + 1
        while (end < lines.length && !(trimmed[end].length >= ticks && /^`+$/.test(trimmed[end]))) end += 1
        if (end === lines.length) {
          unclosed = ticks
        } else if (end === i + 1) {
          paragraph(line)
          paragraph(lines[end])
          i = end
          continue
        } else {
          const pre = codeBlock('fc-code', 'Code')
          const info = t.slice(ticks).trim()
          if (info) pre.setAttribute('data-lang', info)
          const code = lines.slice(i + 1, end).map((l) => l.slice(Math.min(lead.length, /^[ \t]*/.exec(l)[0].length)))
          pre.append(el('code', null, code.join('\n')))
          block(pre)
          i = end
          continue
        }
      }

      if (!t) {
        para = null
        continue
      }

      const heading = indent <= 3 && /^(#{1,6})[ \t]+/.exec(t)
      if (heading) {
        const node = el('div', heading[1].length <= 2 ? 'fc-h fc-h1' : 'fc-h')
        formatInline(node, t.slice(heading[0].length))
        block(node)
        continue
      }

      if (isRow(i) && isRow(i + 1)) {
        let end = i + 2
        while (isRow(end)) end += 1
        const pre = codeBlock('fc-code fc-table', 'Table')
        pre.textContent = lines.slice(i, end).join('\n')
        block(pre)
        i = end - 1
        continue
      }

      // Only 0 to 99: a year at the start of a line is not a number in a list, and "007" must stay.
      const item = /^(?:[-*]|(0|[1-9]\d?)\.)[ \t]+/.exec(t)
      if (item) {
        const tag = item[1] ? 'ol' : 'ul'
        const li = el('li')
        if (item[1]) li.setAttribute('value', item[1])
        formatInline(li, t.slice(item[0].length))
        para = null
        if (list && indent >= 2) {
          if (list.sub?.localName !== tag) list.top.append((list.sub = el(tag)))
          list.sub.append(li)
        } else {
          if (list?.node.localName !== tag) {
            list = { node: el(tag) }
            box.append(list.node)
          }
          list.node.append(li)
          list.top = li
          list.sub = null
        }
        list.last = li
        continue
      }

      if (list && indent >= 2) {
        list.last.append('\n')
        formatInline(list.last, t)
        continue
      }
      paragraph(line)
    }
  }

  // Where the address of "](" ends, or -1 when this is not a link.
  function linkEnd(line, from) {
    let depth = 0
    for (let i = from; i < line.length && i - from <= MAX_URL; i += 1) {
      const c = line[i]
      if (/[\s<>`]/.test(c)) return -1
      if (c === '(') depth += 1
      else if (c === ')') {
        if (!depth) return i
        depth -= 1
      }
    }
    return -1
  }

  // Where a bare address ends, without the punctuation that follows it.
  function urlEnd(line, from) {
    let depth = 0
    let end = from
    for (; end < line.length; end += 1) {
      const c = line[end]
      if (/[\s<>[\]`"']/.test(c)) break
      if (c === '(') depth += 1
      else if (c === ')') {
        if (!depth) break
        depth -= 1
      }
    }
    while (/[.,;:!?*]/.test(line[end - 1])) end -= 1
    return end
  }

  function safeUrl(raw) {
    if (!/^https?:\/\//i.test(raw)) return false
    try {
      const url = new URL(raw)
      return /^https?:$/.test(url.protocol) && !url.username && !url.password
    } catch {
      return false
    }
  }

  function anchor(url) {
    const a = el('a')
    a.setAttribute('href', url)
    a.title = url
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    return a
  }

  // Two stars that may start or end bold text: not inside a word or a number, and no space or
  // slash on the inner side, as in a file pattern. After a slash, as in "src/**", only a word may
  // follow a mark that opens; before a slash, as in "(**/", no mark closes after a bracket or quote.
  function starMark(before, after) {
    return {
      open: !/[\p{L}\p{N}]$/u.test(before) && (before.endsWith('/') ? /^[\p{L}\p{N}]/u : /^[^\s/]/).test(after),
      close: (after.startsWith('/') ? /[^\s/([{<"'“‘]$/ : /[^\s/]$/).test(before) && !/^[\p{L}\p{N}]/u.test(after),
    }
  }

  function formatInline(parent, line) {
    // For each run of backticks, the next run of the same length.
    const partner = new Map()
    const seen = new Map()
    for (const run of [...line.matchAll(/`+/g)].reverse()) {
      const { length } = run[0]
      partner.set(run.index, seen.get(length))
      seen.set(length, run.index)
    }

    const parts = [] // text, elements and star marks
    const brackets = [] // each "[" still open: its place in the line and in parts
    let plain = 0 // start of the text not yet in parts
    let i = 0
    const take = (part, end) => {
      if (i > plain) parts.push(line.slice(plain, i))
      parts.push(part)
      i = plain = end
    }

    while (i < line.length) {
      const c = line[i]
      if (c === '`' || c === '*') {
        let end = i + 1
        while (line[end] === c) end += 1
        const close = c === '`' ? partner.get(i) : undefined
        if (close !== undefined) take(el('code', 'fc-ic', line.slice(end, close)), close + end - i)
        else if (c === '*' && end - i === 2) take(starMark(line.slice(Math.max(i - 2, 0), i), line.slice(end, end + 2)), end)
        else i = end
      } else if (c === '[') {
        take('[', i + 1)
        brackets.push({ at: i - 1, part: parts.length - 1 })
      } else if (c === ']') {
        const open = brackets.pop()
        const end = open && line[i + 1] === '(' ? linkEnd(line, i + 2) : -1
        const url = end < 0 ? '' : line.slice(i + 2, end)
        if (!safeUrl(url) || !line.slice(open.at + 1, i).trim()) {
          i += 1
          continue
        }
        take('', end + 1)
        const a = anchor(url)
        // No link and no bold inside a link: only text and code.
        for (const part of parts.splice(open.part).slice(1)) {
          if (typeof part === 'string') a.append(part)
          else if (!part.localName) a.append('**')
          else a.append(part.localName === 'a' ? part.textContent : part)
        }
        parts.push(a)
        brackets.length = 0
      } else if ((c === 'h' || c === 'H') && /^https?:\/\//i.test(line.slice(i, i + 8)) && !/[A-Za-z0-9]/.test(line.slice(Math.max(i - 1, 0), i))) {
        const end = urlEnd(line, i)
        const url = line.slice(i, end)
        if (safeUrl(url)) {
          const a = anchor(url)
          a.textContent = url
          take(a, end)
        } else {
          i = end // never searched twice
        }
      } else {
        i += 1
      }
    }
    if (i > plain) parts.push(line.slice(plain))

    let opener = null
    for (const part of parts) {
      if (typeof part === 'string' || part.localName) continue
      if (opener && part.close) {
        opener.role = 'start'
        part.role = 'end'
        opener = null
      } else if (part.open) {
        opener = part
      }
    }

    let into = parent
    for (const part of parts) {
      if (typeof part === 'string' || part.localName) into.append(part)
      else if (part.role === 'start') parent.append((into = el('strong')))
      else if (part.role === 'end') into = parent
      else into.append('**')
    }
  }

  // ---------------------------------------------------------------- render

  function items() {
    const list = entries.map((e) => (e.kind === 'reply'
      ? { key: e.id, text: e.text, t: e.t, who: 'Session', label: '' }
      : { key: e.id, text: e.text, t: e.t, who: 'You', label: LABELS[e.state] + (e.repeat ? '. May be a repeat' : '') }))
    const listed = new Set(list.map((i) => i.key))
    for (const m of accepted.values()) {
      if (!listed.has(m.id)) list.push({ key: m.id, text: m.text, t: m.t, who: 'You', label: LABELS.waiting })
      listed.add(m.id)
    }
    for (const m of readOutbox()) {
      const busy = sending.has(m.id)
      list.push({
        key: listed.has(m.id) ? `unsent-${m.id}` : m.id,
        text: m.text,
        t: m.t,
        who: 'You',
        label: busy ? 'Sending' : `Not sent. ${m.error || 'The page closed before the server answered.'}`,
        unsent: busy ? null : m,
      })
    }
    return list
  }

  function createNode(item) {
    const box = el('div', `fc-msg ${item.who === 'You' ? 'fc-mine' : 'fc-theirs'}`)
    const meta = el('div', 'fc-meta')
    const time = new Date(item.t * 1000)
    const when = el('span', null, time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }))
    when.title = time.toLocaleString()
    meta.append(el('b', null, item.who), when)
    const node = { box, label: el('div', 'fc-state'), actions: el('div', 'fc-actions') }
    node.actions.append(
      button('fc-link', 'Try again', () => {
        input.focus()
        justSent = true
        deliver(node.message)
      }),
      button('fc-link', 'Delete', () => {
        // The text exists only here, so ask before it is gone.
        if (!window.confirm('Delete this message? It has not been confirmed as sent.')) return
        forget(node.message.id)
        input.focus()
        set(note, '')
        render()
      }),
    )
    // Only the session's replies are formatted: the user's own words stay as typed.
    const body = item.who === 'Session' ? formatReply(item.text) : el('div', 'fc-text', item.text)
    box.append(meta, body, node.label, node.actions)
    return node
  }

  function renderLog() {
    const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight <= 40
    const list = items()
    const keys = new Set(list.map((i) => i.key))
    let changed = false
    let replied = false

    for (const [key, node] of nodes) {
      if (keys.has(key)) continue
      if (node.box.contains(document.activeElement)) input.focus()
      node.box.remove()
      nodes.delete(key)
      changed = true
    }
    let last = null // of the nodes of the items so far, the lowest one on screen
    for (const item of list) {
      let node = nodes.get(item.key)
      if (!node) {
        node = createNode(item)
        nodes.set(item.key, node)
        // In the order of the list. Nodes already on screen never move: that would drop their focus.
        if (last) last.after(node.box)
        else log.prepend(node.box)
        changed = true
        if (item.who === 'Session') replied = true
      }
      if (!last || last.compareDocumentPosition(node.box) & Node.DOCUMENT_POSITION_FOLLOWING) last = node.box
      node.message = item.unsent
      if (node.label.textContent !== item.label) changed = true
      set(node.label, item.label)
      show(node.label, Boolean(item.label))
      const failed = Boolean(item.unsent)
      if (node.box.classList.contains('fc-failed') !== failed) node.box.classList.toggle('fc-failed', failed)
      if (!item.unsent && node.actions.contains(document.activeElement)) input.focus()
      show(node.actions, failed)
    }

    if (changed) {
      if (atBottom || justSent) {
        log.scrollTop = log.scrollHeight
        show(newReply, false)
      } else if (replied) {
        show(newReply, true)
      }
      justSent = false
    }
    show(empty, list.length === 0 && rev !== null)
    show(log, list.length > 0)
  }

  function render() {
    set(status, STATUS[connection])
    if (root.dataset.connection !== connection) root.dataset.connection = connection
    set(dotText, connection === 'on' ? ', a session is listening' : ', no session is listening')

    show(warning, damaged > 0)
    if (damaged) {
      set(warning, `${damaged === 1 ? '1 line in chat.jsonl is' : `${damaged} lines in chat.jsonl are`} damaged and not shown. Check the file if a message is missing.`)
    }
    show(badge, unread > 0)
    set(badge, unread ? `${unread} new` : '')
    renderLog()
  }

  // ---------------------------------------------------------------- start

  function schedule() {
    clearTimeout(timer)
    timer = setTimeout(poll, document.hidden ? 10000 : 2000)
  }

  function poll() {
    refresh().then(schedule)
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault()
    submit()
  })
  input.addEventListener('keydown', (event) => {
    // While an input method composes a character, Enter belongs to it.
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    submit()
  })
  input.addEventListener('input', () => {
    input.removeAttribute('aria-invalid')
    set(note, '')
    saveDraft()
  })
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.isComposing && !panel.hidden) close()
  })
  log.addEventListener('scroll', () => {
    if (log.scrollHeight - log.scrollTop - log.clientHeight <= 40) newReply.hidden = true
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return schedule()
    if (!panel.hidden) unread = 0
    poll()
  })

  // For a later part, such as dictation.
  window.FactoryChat = {
    insert(text) {
      input.setRangeText(String(text), input.selectionStart, input.selectionEnd, 'end')
      saveDraft()
    },
    format: (text) => formatReply(String(text)),
  }

  try {
    input.value = sessionStorage.getItem(DRAFT) || ''
  } catch {
    // No stored draft.
  }
  place()
  narrow?.addEventListener('change', place)
  render()
  poll()
})()
