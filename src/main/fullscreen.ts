import { spawn, ChildProcessWithoutNullStreams } from 'node:child_process';

/** Windows-only: one long-running hidden PowerShell prints "<process>|<isFullscreen>" for the foreground window every 2s. */
export const PS_SCRIPT = `
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public class FG {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
  [DllImport("user32.dll")] public static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO i);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L,T,R,B; }
  [StructLayout(LayoutKind.Sequential)] public struct MONITORINFO { public int cb; public RECT mon; public RECT work; public uint flags; }
}
"@
while ($true) {
  $h = [FG]::GetForegroundWindow(); $pid2 = 0; [void][FG]::GetWindowThreadProcessId($h, [ref]$pid2)
  $r = New-Object FG+RECT; $hasRect = [FG]::GetWindowRect($h, [ref]$r)
  $mi = New-Object FG+MONITORINFO; $mi.cb = [Runtime.InteropServices.Marshal]::SizeOf($mi); $hasMonitor = [FG]::GetMonitorInfo([FG]::MonitorFromWindow($h, 2), [ref]$mi)
  $fs = $hasRect -and $hasMonitor -and (-not [FG]::IsZoomed($h)) -and ($r.L -le $mi.mon.L) -and ($r.T -le $mi.mon.T) -and ($r.R -ge $mi.mon.R) -and ($r.B -ge $mi.mon.B)
  $name = ""; try { $name = (Get-Process -Id $pid2 -ErrorAction Stop).ProcessName } catch {}
  Write-Output ("$name|$fs"); Start-Sleep -Seconds 2
}`;

export interface Foreground { process: string; fullscreen: boolean }
export function parseForegroundLine(line: string): Foreground | null {
  const m = /^([^|\r\n]*)\|(True|False)\s*$/i.exec(line.trim()); if (!m) return null;
  return { process: m[1], fullscreen: m[2].toLowerCase() === 'true' };
}
const IGNORED = new Set(['', 'explorer', 'shellexperiencehost', 'searchhost', 'electron', 'memo ai']);
export const isRealFullscreenApp = (f: Foreground) => f.fullscreen && !IGNORED.has(f.process.toLowerCase());

export class FullscreenWatcher {
  private p: ChildProcessWithoutNullStreams | null = null; private buf = '';
  constructor(private onChange: (f: Foreground) => void) {}
  start() {
    if (process.platform !== 'win32' || this.p) return;
    this.p = spawn('powershell', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', PS_SCRIPT], { windowsHide: true });
    this.p.stdout.on('data', (d) => { this.buf += d.toString(); let i; while ((i = this.buf.indexOf('\n')) >= 0) { const f = parseForegroundLine(this.buf.slice(0, i)); this.buf = this.buf.slice(i + 1); if (f) this.onChange(f); } });
    this.p.on('exit', () => { this.p = null; });
  }
  stop() { this.p?.kill(); this.p = null; }
}
