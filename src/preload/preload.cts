import { contextBridge, ipcRenderer } from 'electron';

// Only these channels exist. Nothing else from Electron/Node is exposed to renderer pages.
const INVOKE = new Set(['overlay:set-interactive', 'overlay:poll-rate', 'overlay:open-control', 'overlay:get-layout', 'chat:send', 'memory:list', 'memory:add', 'memory:edit',
  'memory:forget', 'memory:export', 'memory:delete-all', 'perm:get', 'perm:set', 'providers:get', 'providers:save', 'providers:test', 'providers:set-key',
  'trading:fetch', 'trading:kill', 'computer:capture', 'computer:click', 'computer:type', 'computer:key', 'computer:analyze', 'computer:plan', 'computer:execute', 'computer:session:start', 'computer:session:stop', 'settings:get', 'settings:set', 'app:info', 'app:logs', 'character:activity', 'app:quit']);
const ON = new Set(['control:open-chat', 'overlay:layout', 'overlay:cursor', 'overlay:activity', 'overlay:settings', 'overlay:visibility', 'overlay:language', 'overlay:assistant-message']);

contextBridge.exposeInMainWorld('memo', {
  invoke: (ch: string, ...args: unknown[]) => { if (!INVOKE.has(ch)) throw new Error(`blocked channel ${ch}`); return ipcRenderer.invoke(ch, ...args); },
  on: (ch: string, fn: (...a: any[]) => void) => { if (!ON.has(ch)) throw new Error(`blocked channel ${ch}`); const h = (_e: unknown, ...a: any[]) => fn(...a); ipcRenderer.on(ch, h); return () => ipcRenderer.removeListener(ch, h); },
});
