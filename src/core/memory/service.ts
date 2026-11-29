import { DatabaseSync } from 'node:sqlite';
import { cosine, Embedder, HashedNgramEmbedder } from './embed.js';

export type MemoryKind = 'preference' | 'fact' | 'note' | 'summary';
export interface MemoryItem { id: number; kind: MemoryKind; text: string; createdAt: number; updatedAt: number }
export interface TaskItem { id: number; title: string; done: boolean; due: number | null; createdAt: number }
export interface Msg { id: number; conversationId: number; role: 'user' | 'assistant' | 'system'; content: string; at: number }

/** Persistent local memory (SQLite). The user can inspect, edit, export and delete everything stored. */
export class MemoryService {
  private db: DatabaseSync;
  constructor(path = ':memory:', private embedder: Embedder = new HashedNgramEmbedder(), private clock: () => number = Date.now) {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS conversations(id INTEGER PRIMARY KEY, title TEXT, createdAt INTEGER);
      CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, conversationId INTEGER, role TEXT, content TEXT, at INTEGER);
      CREATE TABLE IF NOT EXISTS memories(id INTEGER PRIMARY KEY, kind TEXT, text TEXT, vec BLOB, createdAt INTEGER, updatedAt INTEGER);
      CREATE TABLE IF NOT EXISTS tasks(id INTEGER PRIMARY KEY, title TEXT, done INTEGER DEFAULT 0, due INTEGER, createdAt INTEGER);
      CREATE TABLE IF NOT EXISTS prefs(key TEXT PRIMARY KEY, value TEXT);`);
  }
  close() { this.db.close(); }
  private vecBlob(t: string) { const v = this.embedder.embed(t); return new Uint8Array(v.buffer, v.byteOffset, v.byteLength); }

  // conversations (short-term context + history)
  newConversation(title = 'Chat'): number { return Number(this.db.prepare('INSERT INTO conversations(title,createdAt) VALUES(?,?)').run(title, this.clock()).lastInsertRowid); }
  addMessage(conversationId: number, role: Msg['role'], content: string): number {
    return Number(this.db.prepare('INSERT INTO messages(conversationId,role,content,at) VALUES(?,?,?,?)').run(conversationId, role, content, this.clock()).lastInsertRowid);
  }
  recent(conversationId: number, limit = 12): Msg[] {
    return (this.db.prepare('SELECT * FROM messages WHERE conversationId=? ORDER BY id DESC LIMIT ?').all(conversationId, limit) as unknown as Msg[]).reverse();
  }
  history(): { id: number; title: string; createdAt: number }[] { return this.db.prepare('SELECT * FROM conversations ORDER BY id DESC').all() as any; }

  // long-term memory
  remember(kind: MemoryKind, text: string): number {
    const t = this.clock();
    return Number(this.db.prepare('INSERT INTO memories(kind,text,vec,createdAt,updatedAt) VALUES(?,?,?,?,?)').run(kind, text, this.vecBlob(text), t, t).lastInsertRowid);
  }
  edit(id: number, text: string): boolean {
    return this.db.prepare('UPDATE memories SET text=?, vec=?, updatedAt=? WHERE id=?').run(text, this.vecBlob(text), this.clock(), id).changes > 0;
  }
  forget(id: number): boolean { return this.db.prepare('DELETE FROM memories WHERE id=?').run(id).changes > 0; }
  list(kind?: MemoryKind): MemoryItem[] {
    const q = kind ? this.db.prepare('SELECT id,kind,text,createdAt,updatedAt FROM memories WHERE kind=? ORDER BY id').all(kind) : this.db.prepare('SELECT id,kind,text,createdAt,updatedAt FROM memories ORDER BY id').all();
    return q as unknown as MemoryItem[];
  }
  search(query: string, k = 5, minScore = 0.15): (MemoryItem & { score: number })[] {
    const qv = this.embedder.embed(query);
    const rows = this.db.prepare('SELECT id,kind,text,vec,createdAt,updatedAt FROM memories').all() as any[];
    return rows.map((r) => {
      const b = r.vec as Uint8Array; const v = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
      return { id: r.id, kind: r.kind, text: r.text, createdAt: r.createdAt, updatedAt: r.updatedAt, score: cosine(qv, v) };
    }).filter((r) => r.score >= minScore).sort((a, b) => b.score - a.score).slice(0, k);
  }

  // tasks
  addTask(title: string, due: number | null = null): number { return Number(this.db.prepare('INSERT INTO tasks(title,due,createdAt) VALUES(?,?,?)').run(title, due, this.clock()).lastInsertRowid); }
  completeTask(id: number) { return this.db.prepare('UPDATE tasks SET done=1 WHERE id=?').run(id).changes > 0; }
  tasks(includeDone = false): TaskItem[] {
    return (this.db.prepare(`SELECT * FROM tasks ${includeDone ? '' : 'WHERE done=0'} ORDER BY id`).all() as any[]).map((r) => ({ ...r, done: !!r.done }));
  }

  // preferences
  setPref(key: string, value: string) { this.db.prepare('INSERT INTO prefs(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, value); }
  getPref(key: string): string | undefined { return (this.db.prepare('SELECT value FROM prefs WHERE key=?').get(key) as any)?.value; }

  // user control
  exportAll() {
    return { exportedAt: this.clock(), conversations: this.history(), messages: this.db.prepare('SELECT * FROM messages ORDER BY id').all(),
      memories: this.list(), tasks: this.tasks(true), prefs: this.db.prepare('SELECT * FROM prefs').all() };
  }
  deleteEverything() { this.db.exec('DELETE FROM messages; DELETE FROM conversations; DELETE FROM memories; DELETE FROM tasks; DELETE FROM prefs;'); }
}
