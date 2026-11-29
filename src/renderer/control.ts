import { FRAME_H, FRAME_W, renderState, STATE_NAMES, STATES, StateName } from '../core/sprites/scene.js';
import { CLOTHING_COLORS, ClothingSelection, DEFAULT_CLOTHING } from '../core/sprites/palette.js';

const api = (window as any).memo as { invoke(ch: string, ...a: any[]): Promise<any>; on(ch: string, fn: () => void): () => void };
(window as any).__errors = []; addEventListener('error', (e) => (window as any).__errors.push(String(e.message)));
type Child = Node | string | null | undefined | false;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, any> = {}, ...kids: Child[]) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'class') el.className = v; else if (v !== undefined && v !== false) (el as any)[k] = v; }
  for (const c of kids) if (c) el.append(c as any); return el;
}   // all user/provider text goes through textContent via append(string) -> no HTML injection
const btn = (label: string, on: () => void, cls = '') => h('button', { class: 'b ' + cls, onclick: on, textContent: label });
const NA = (title: string, phase: string, what: string) => h('div', {}, h('h2', { textContent: title }), h('div', { class: 'card na' }, `Not implemented yet (${phase}). ${what}`));

const pages: Record<string, () => Promise<HTMLElement>> = {
  async Home() {
    const info = await api.invoke('app:info'); const t = await api.invoke('trading:fetch', '/health');
    return h('div', {}, h('h2', { textContent: 'Home' }), h('div', { class: 'sub', textContent: 'Personal desktop intelligence' }),
      h('div', { class: 'card' }, `MEMO AI v${info.version} · Electron ${info.electron} · ${info.platform}`),
      h('div', { class: 'card' }, 'Trading backend: ', h('span', { class: 'pill ' + (t.offline ? 'bad' : 'ok'), textContent: t.offline ? 'offline' : 'online' }), ' Live trading: ', h('span', { class: 'pill ok', textContent: 'locked (development)' })));
  },
  async Character() {
    const characterSettings = await api.invoke('settings:get');
    const clothing: ClothingSelection = { ...DEFAULT_CLOTHING, ...(characterSettings.clothing ?? {}) };
    const girlEnabled = h('input', { type: 'checkbox', checked: characterSettings.girlEnabled !== false });
    girlEnabled.addEventListener('change', async () => { await api.invoke('settings:set', { girlEnabled: girlEnabled.checked }); });
    const preview = h('canvas', { width: FRAME_W, height: FRAME_H }); preview.style.width = FRAME_W * 4 + 'px'; preview.style.height = FRAME_H * 4 + 'px';
    const previewCtx = preview.getContext('2d')!;
    const drawPreview = () => { const g = renderState('idle', 0, clothing); previewCtx.clearRect(0, 0, FRAME_W, FRAME_H); previewCtx.putImageData(new ImageData(new Uint8ClampedArray(g.data), g.w, g.h), 0, 0); };
    const selectControl = (label: string, key: keyof ClothingSelection, options: { id: string; label: string }[]) => {
      const select = h('select', { value: clothing[key], onchange: () => { (clothing as any)[key] = select.value; drawPreview(); } }, ...options.map((option) => h('option', { value: option.id, textContent: option.label })));
      return h('label', { class: 'clothing-choice' }, h('span', { textContent: label }), select);
    };
    const saved = h('span', { class: 'sub', textContent: 'Choose your look, then save it to Memo.' });
    drawPreview();
    const grid = h('div', { class: 'grid' }); const cvs: [HTMLCanvasElement, StateName][] = [];
    for (const n of STATE_NAMES) { const c = h('canvas', { width: FRAME_W, height: FRAME_H }); c.style.width = FRAME_W * 2 + 'px'; c.style.height = FRAME_H * 2 + 'px'; cvs.push([c, n]);
      grid.append(h('div', { class: 'card' }, c, h('div', { textContent: n.replace('_', ' ') }), btn('Show on desktop', () => api.invoke('character:activity', ({ studying: 'researching', talking: 'speaking', celebrating: 'celebrate', drinking_coffee: 'coffee' } as any)[n] ?? n)))); }
    let t = 0; const tick = () => { if (!grid.isConnected) return; for (const [c, n] of cvs) { const g = renderState(n, t % STATES[n].frames.length, clothing); const x = c.getContext('2d')!; x.clearRect(0, 0, FRAME_W, FRAME_H); x.putImageData(new ImageData(new Uint8ClampedArray(g.data), g.w, g.h), 0, 0); } t++; setTimeout(tick, 350); }; tick();
    const topOptions = [{ id: 'hoodie', label: 'Hoodie' }, { id: 'tshirt', label: 'T-shirt' }, { id: 'jacket', label: 'Jacket' }];
    const capOptions = [{ id: 'none', label: 'No cap' }, { id: 'baseball', label: 'Baseball cap' }, { id: 'beanie', label: 'Beanie' }];
    return h('div', {}, h('h2', { textContent: 'Character' }), h('div', { class: 'sub', textContent: 'Choose Memo’s clothes. Changes update the desktop character when saved.' }),
      h('div', { class: 'card row' }, girlEnabled, h('span', { textContent: 'Show Sherry beside Memo' })),
      h('div', { class: 'card clothing-editor' }, h('div', { class: 'clothing-preview' }, preview, h('div', {}, h('b', { textContent: 'Your outfit' }), h('div', { class: 'sub', textContent: 'Mix and match each piece.' }))),
        h('div', { class: 'clothing-fields' }, selectControl('Top', 'top', topOptions), selectControl('Top color', 'topColor', CLOTHING_COLORS), selectControl('Pants color', 'pantsColor', CLOTHING_COLORS), selectControl('Headwear', 'cap', capOptions), selectControl('Cap color', 'capColor', CLOTHING_COLORS)),
        h('div', { class: 'row' }, btn('Save outfit', async () => { await api.invoke('settings:set', { clothing }); saved.textContent = 'Saved. Memo is wearing your new outfit.'; }), saved)), grid);
  },
  async 'AI Chat'() {
    const status = 'Chat is ready. Messages use the provider configured in Settings.';
    const log = h('div'), input = h('textarea', { rows: 3, placeholder: 'Message MEMO… (English / العربية)', dir: 'auto' });
    const add = (cls: string, t: string) => { log.append(h('div', { class: 'msg ' + cls, dir: 'auto', textContent: t })); log.scrollTop = log.scrollHeight; };
    const send = async () => { const t = input.value.trim(); if (!t) return; input.value = ''; add('u', t); const r = await api.invoke('chat:send', t); add('a', r.error ? `⚠ ${r.error}` : `${r.text}\n— ${r.provider}/${r.model}${r.costUsd == null ? '' : ` · $${r.costUsd.toFixed(5)}`}`); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
    return h('div', {}, h('h2', { textContent: 'AI Chat' }), h('div', { class: 'sub', textContent: status }), log, input, h('div', { class: 'row' }, btn('Send', send)));
  },
  async Memory() {
    const box = h('div'); const render = async () => {
      const items = await api.invoke('memory:list'); box.replaceChildren(h('table', {}, ...items.map((m: any) => h('tr', {}, h('td', { textContent: m.kind }), h('td', { dir: 'auto', textContent: m.text }),
        h('td', {}, btn('Edit', async () => { const t = prompt('Edit memory', m.text); if (t) { await api.invoke('memory:edit', m.id, t); render(); } }), ' ', btn('Delete', async () => { await api.invoke('memory:forget', m.id); render(); }, 'danger'))))));
      if (!items.length) box.append(h('div', { class: 'sub', textContent: 'Nothing stored yet.' }));
    };
    const inp = h('input', { type: 'text', placeholder: 'Add something for MEMO to remember', dir: 'auto' });
    await render();
    return h('div', {}, h('h2', { textContent: 'Memory' }), h('div', { class: 'sub', textContent: 'Everything MEMO stores is here: inspect, edit, export or delete.' }),
      h('div', { class: 'row' }, inp, btn('Add', async () => { if (inp.value.trim()) { await api.invoke('memory:add', 'note', inp.value.trim()); inp.value = ''; render(); } })), box,
      h('div', { class: 'row' }, btn('Export JSON', async () => { const d = await api.invoke('memory:export'); const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' })), download: 'memo-memory.json' }); a.click(); }),
        btn('Delete ALL memory', async () => { if (confirm('Delete all conversations, memories, tasks and preferences?')) { await api.invoke('memory:delete-all'); render(); } }, 'danger')));
  },
  async 'Computer Control'() {
    const lv = await api.invoke('perm:get'); const rows = Object.keys(lv).map((c) => { const sel = h('select', {}, ...['deny', 'ask', 'allow'].map((o) => h('option', { value: o, textContent: o, selected: lv[c] === o })));
      sel.addEventListener('change', () => api.invoke('perm:set', c, sel.value)); return h('tr', {}, h('td', { textContent: c.replace('_', ' ') }), h('td', {}, sel)); });
    const status = h('div', { class: 'sub', textContent: 'Session off. Start a task to open a live desktop session.' });
    const frame = h('img', { alt: 'Live full desktop preview', title: 'Click a point to control the desktop during a session' });
    frame.style.display = 'block'; frame.style.width = '100%'; frame.style.maxHeight = '68vh'; frame.style.objectFit = 'contain'; frame.style.cursor = 'crosshair'; frame.style.border = '1px solid #2a3042'; frame.style.borderRadius = '8px'; frame.style.background = '#090b10';
    let desktopWidth = 0, desktopHeight = 0, capturedImage = '', capturedTitle = '';
    let sessionOn = false, captureBusy = false, previewTimer: ReturnType<typeof setInterval> | null = null;
    const capture = async () => {
      if (captureBusy) return capturedImage ? { dataUrl: capturedImage } : null;
      captureBusy = true;
      try {
        const r = await api.invoke('computer:capture');
        if (r.error) { status.textContent = r.error; return null; }
        desktopWidth = r.width; desktopHeight = r.height; capturedImage = r.dataUrl; capturedTitle = r.activeTitle ?? ''; frame.src = capturedImage;
        status.textContent = `${sessionOn ? 'LIVE' : 'Desktop'} · ${desktopWidth} × ${desktopHeight}${capturedTitle ? ` · ${capturedTitle}` : ''}`;
        return r;
      } finally { captureBusy = false; }
    };
    frame.addEventListener('click', async (event) => {
      if (!sessionOn || !desktopWidth || !desktopHeight) { status.textContent = 'Start a Computer Use session before clicking the desktop preview.'; return; }
      const rect = frame.getBoundingClientRect(); const scale = Math.min(rect.width / desktopWidth, rect.height / desktopHeight);
      const imageWidth = desktopWidth * scale, imageHeight = desktopHeight * scale;
      const offsetX = (rect.width - imageWidth) / 2, offsetY = (rect.height - imageHeight) / 2;
      const x = Math.max(0, Math.min(desktopWidth - 1, Math.round((event.clientX - rect.left - offsetX) / scale)));
      const y = Math.max(0, Math.min(desktopHeight - 1, Math.round((event.clientY - rect.top - offsetY) / scale)));
      const r = await api.invoke('computer:execute', 'computer_click', { x, y });
      status.textContent = r.error ?? `Clicked ${x}, ${y} · ${r.title || 'desktop'}`;
    });
    const taskInput = h('textarea', { rows: 2, placeholder: 'Tell Memo what to do on your desktop.', dir: 'auto' });
    const taskStatus = h('div', { class: 'sub', textContent: 'Memo watches the screen and carries out safe steps until the task is complete or you stop it.' });
    const proposal = h('pre', { class: 'card', textContent: 'No task running.' });
    let taskSteps = 0;
    async function stopSession(message = 'Session stopped.') {
      sessionOn = false; if (previewTimer) clearInterval(previewTimer); previewTimer = null;
      await api.invoke('computer:session:stop'); taskStatus.textContent = message; status.textContent = 'Session off.';
    }
    async function planLoop() {
      while (sessionOn) {
        const r = await capture(); if (!sessionOn) break;
        if (!r || !capturedImage) { await stopSession('Could not capture the desktop.'); break; }
        taskStatus.textContent = `Memo is looking at the full desktop · step ${taskSteps + 1}`;
        const plan = await api.invoke('computer:plan', taskInput.value, capturedImage, desktopWidth, desktopHeight, capturedTitle);
        if (!sessionOn) break;
        if (plan.error) { await stopSession(plan.error); break; }
        if (plan.done) { proposal.textContent = plan.message ?? 'Task complete.'; await stopSession('Task complete. The live session has ended.'); break; }
        const next = plan.action; proposal.textContent = `${next.name}\n${JSON.stringify(next.args, null, 2)}${plan.message ? `\n\nMemo: ${plan.message}` : ''}`;
        taskStatus.textContent = `Running ${next.name} · step ${taskSteps + 1}`;
        const result = await api.invoke('computer:execute', next.name, next.args);
        if (result.error) { await stopSession(result.error); break; }
        taskSteps++; await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
    const startTaskButton = btn('Start live Computer Use', async () => {
      if (!taskInput.value.trim()) { taskStatus.textContent = 'Describe the task first.'; return; }
      taskStatus.textContent = 'Requesting access for this live session…';
      const started = await api.invoke('computer:session:start', taskInput.value);
      if (started.error) { taskStatus.textContent = started.error; return; }
      sessionOn = true; taskSteps = 0; taskStatus.textContent = `Live session connected to ${started.model}.`;
      previewTimer = setInterval(() => { if (sessionOn) void capture(); }, 1200);
      void planLoop();
    });
    const stopTaskButton = btn('Stop session', () => { void stopSession(); });
    return h('div', {}, h('h2', { textContent: 'Computer Use' }),
      h('div', { class: 'sub', textContent: 'Live full-screen Computer Use: Memo sees refreshed desktop images, uses the mouse and keyboard, then checks the screen again.' }),
      h('div', { class: 'card' }, h('b', { textContent: 'Ask Memo to use the computer' }), taskInput,
        h('div', { class: 'sub', textContent: 'When you start, Memo asks once to capture the full screen, control mouse/keyboard, and share screen images with OmniRoute for this task. Sharing ends when you stop the session. Broker, trading, wallet, password, payment, and destructive actions are blocked.' }),
        h('div', { class: 'row' }, startTaskButton, stopTaskButton), proposal, taskStatus),
      h('div', { class: 'card' }, h('b', { textContent: 'Live desktop · full screen' }), frame, status),
      h('div', { class: 'card' }, h('b', { textContent: 'Permissions' }), h('div', { class: 'sub', textContent: 'Session access is approved when you start. Stop session to end screen sharing and computer control immediately.' }), h('table', {}, ...rows)));
  },  async 'Trading Dashboard'() {
    const d = await api.invoke('trading:fetch', '/dashboard');
    if (d.offline) return h('div', {}, h('h2', { textContent: 'Trading Dashboard' }), h('div', { class: 'card' }, 'Backend offline. ', h('code', { textContent: d.hint })));
    return h('div', {}, h('h2', { textContent: 'Trading Dashboard' }), h('div', { class: 'sub', textContent: 'Live values from the Python backend. Nothing here is simulated by the UI.' }),
      h('div', { class: 'card' }, `Mode: ${d.mode} · Broker: ${d.broker} (${d.broker_connected ? 'connected' : 'disconnected'}) · Equity: ${d.equity} · Live locked: ${d.live_locked} · Kill switch: ${d.kill_switch}`),
      h('div', { class: 'card' }, `Open positions: ${JSON.stringify(d.positions)} · Trades recorded: ${d.trades.length}`),
      btn('EMERGENCY STOP', async () => { await api.invoke('trading:kill'); location.reload(); }, 'danger'));
  },
  async Connect() {
    const [providers, permissions, dashboard] = await Promise.all([
      api.invoke('providers:get'), api.invoke('perm:get'), api.invoke('trading:fetch', '/dashboard'),
    ]);
    const omni = providers.find((p: any) => p.id === 'omniroute');
    const omniResult = h('span', { class: 'sub', textContent: '' });
    const brokerText = dashboard.offline
      ? 'Trading backend is offline.'
      : `Current connection: ${dashboard.broker} · ${dashboard.mode} · ${dashboard.broker_connected ? 'connected' : 'disconnected'}`;
    return h('div', {}, h('h2', { textContent: 'Connect' }),
      h('div', { class: 'sub', textContent: 'Choose what Memo connects to. AI, market access, and computer control are separate connections.' }),
      h('div', { class: 'card' }, h('h3', { textContent: 'OmniRoute · AI model' }),
        h('div', { class: 'sub', textContent: omni?.enabled && omni?.model ? `Configured model: ${omni.model}` : 'Not configured yet. Set the OmniRoute model in AI Settings.' }),
        h('div', { class: 'sub', textContent: 'This connects Memo to an AI model. It does not connect a broker or execute trades.' }),
        h('div', { class: 'row' }, btn('Test OmniRoute', async () => { omniResult.textContent = 'Checking…'; const r = await api.invoke('providers:test', 'omniroute'); omniResult.textContent = r.ok ? `Connected (${r.ms} ms)` : `Could not connect: ${r.error}`; }),
          btn('Open AI Settings', () => go('Settings')), omniResult)),
      h('div', { class: 'card' }, h('h3', { textContent: 'Trading account' }),
        h('div', { class: 'sub', textContent: brokerText }),
        h('div', { class: 'sub', textContent: 'Paper trading is available. No official live broker adapter is installed, so live trading remains locked.' }),
        btn('Open Trading Dashboard', () => go('Trading Dashboard'))),
      h('div', { class: 'card' }, h('h3', { textContent: 'Computer Use' }),
        h('div', { class: 'sub', textContent: `Screen capture permission: ${permissions.screen_capture ?? 'deny'} · Computer control permission: ${permissions.computer_control ?? 'deny'}` }),
        h('div', { class: 'sub', textContent: 'The local screen-and-input service is available in Computer Use settings. Each capture and input action needs separate approval.' }),
        h('div', { class: 'sub', textContent: 'Financial actions must stay user-controlled. Computer Use cannot be used to disguise automated trading on a platform that forbids bots.' }),
        btn('Open Computer Use settings', () => go('Computer Control'))));
  },
  async 'Risk Management'() {
    const d = await api.invoke('trading:fetch', '/dashboard'); if (d.offline) return h('div', {}, h('h2', { textContent: 'Risk Management' }), h('div', { class: 'card', textContent: 'Backend offline.' }));
    return h('div', {}, h('h2', { textContent: 'Risk Management' }), h('div', { class: 'sub', textContent: 'Active limits (read-only here; changes require editing configuration and are never made by the AI).' }),
      h('div', { class: 'card' }, h('table', {}, ...Object.entries(d.limits).map(([k, v]) => h('tr', {}, h('td', { textContent: k }), h('td', { textContent: String(v) }))))), h('div', { class: 'card', textContent: `Suspended: ${d.suspended ?? 'no'}` }));
  },
  async Settings() {
    const s = await api.invoke('settings:get'); const rows = s.providers.map((p: any) => {
      const en = h('input', { type: 'checkbox', checked: p.enabled }), model = h('input', { type: 'text', value: p.model, placeholder: 'model id (from provider docs)' }), url = h('input', { type: 'text', value: p.baseUrl ?? '', placeholder: 'base URL (optional)' }), key = h('input', { type: 'password', placeholder: p.hasKey ? '•••• stored encrypted' : 'API key' });
      const out = h('span', { class: 'sub' });
      return h('div', { class: 'card' }, h('b', { textContent: p.id }), h('div', { class: 'row' }, en, 'enabled', model, url), h('div', { class: 'row' }, key,
        btn('Save', async () => { const list = (await api.invoke('providers:get')).map((q: any) => q.id === p.id ? { ...q, enabled: en.checked, model: model.value, baseUrl: url.value } : q); await api.invoke('providers:save', list); if (key.value) { const r = await api.invoke('providers:set-key', p.id, key.value); key.value = ''; if (r?.error) { out.textContent = r.error; return; } } out.textContent = 'saved'; }),
        btn('Test', async () => { const r = await api.invoke('providers:test', p.id); out.textContent = r.ok ? `ok (${r.ms} ms)` : `failed: ${r.error}`; }), out));
    });
    const sc = h('select', {}, ...[1, 2, 3, 4].map((n) => h('option', { value: String(n), textContent: n + 'x', selected: s.scale === n }))); sc.addEventListener('change', () => api.invoke('settings:set', { scale: Number(sc.value) }));
    const language = h('select', {}, ...[['auto', 'Auto'], ['en', 'English'], ['ar', 'Arabic (Egyptian)']].map(([value, label]) => h('option', { value, textContent: label, selected: (s.language ?? 'auto') === value })));
    language.addEventListener('change', () => api.invoke('settings:set', { language: language.value }));
    const ch = h('select', {}, ...['quiet', 'normal', 'chatty'].map((n) => h('option', { value: n, textContent: n, selected: s.chatty === n }))); ch.addEventListener('change', () => api.invoke('settings:set', { chatty: ch.value }));
    const sw = h('input', { type: 'checkbox', checked: s.startWithWindows }); sw.addEventListener('change', () => api.invoke('settings:set', { startWithWindows: sw.checked }));
    return h('div', {}, h('h2', { textContent: 'Settings' }), h('div', { class: 'card' }, h('div', { class: 'row' }, 'Character size', sc, 'Chattiness', ch, 'Memo language', language, sw, 'Start with Windows'), btn('Quit MEMO', () => api.invoke('app:quit'), 'danger')),
      h('h3', { textContent: 'AI providers' }), ...rows);
  },
  async 'System Logs'() { const l = await api.invoke('app:logs'); return h('div', {}, h('h2', { textContent: 'System Logs' }), h('pre', { class: 'card', textContent: l.join('\n') || '(empty)' })); },
  async Voice() { return NA('Voice', 'Phase 4', 'Wake word, speech-to-text, TTS and push-to-talk are not built yet.'); },
  async 'Trading Academy'() { return NA('Trading Academy', 'Phase 6.1', 'Curriculum content and source-tracking are not built yet.'); },
  async 'Research Lab'() { return NA('Research Lab', 'Phase 6.2', 'The continuous research engine is not built yet (backtesting/validation core exists in the backend).'); },
  async 'Strategy Manager'() { return NA('Strategy Manager', 'Phase 6.4', 'Registry and promotion gates exist in the backend; the UI is not built yet.'); },
};
const order = ['Home', 'Character', 'AI Chat', 'Voice', 'Memory', 'Connect', 'Computer Control', 'Trading Academy', 'Research Lab', 'Trading Dashboard', 'Strategy Manager', 'Risk Management', 'Settings', 'System Logs'];
const nav = document.querySelector('nav')!, main = document.getElementById('page')!;
async function go(name: string) { nav.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.textContent === name)); main.replaceChildren(await pages[name]()); location.hash = encodeURIComponent(name); }
for (const n of order) nav.append(h('button', { textContent: n, onclick: () => go(n) }));
api.on('control:open-chat', () => go('AI Chat'));
go(decodeURIComponent(location.hash.slice(1)) in pages ? decodeURIComponent(location.hash.slice(1)) : 'Home');
