$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

Add-Type -Language CSharp -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class MemoDesktopInput {
  [StructLayout(LayoutKind.Sequential)] public struct Point { public int X; public int Y; }
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(Point point);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr hwnd, uint flags);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hwnd);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int maxCount);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hwnd);
  [DllImport("user32.dll")] public static extern uint SendInput(uint count, INPUT[] inputs, int size);
  [StructLayout(LayoutKind.Sequential)] public struct INPUT { public uint type; public INPUTUNION U; }
  [StructLayout(LayoutKind.Explicit)] public struct INPUTUNION { [FieldOffset(0)] public KEYBDINPUT ki; }
  [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public UIntPtr dwExtraInfo; }

  public static string WindowTitle(IntPtr hwnd) { var s = new StringBuilder(512); GetWindowText(hwnd, s, s.Capacity); return s.ToString(); }
  public static void Click(int x, int y) {
    if (!SetCursorPos(x, y)) throw new InvalidOperationException("Could not move the pointer.");
    mouse_event(0x0002, 0, 0, 0, UIntPtr.Zero); mouse_event(0x0004, 0, 0, 0, UIntPtr.Zero);
  }
  public static void TypeText(string text) {
    if (text == null || text.Length > 1000) throw new ArgumentException("Text must be at most 1000 characters.");
    foreach (char ch in text) {
      var down = new INPUT { type = 1, U = new INPUTUNION { ki = new KEYBDINPUT { wScan = ch, dwFlags = 0x0004 } } };
      var up = new INPUT { type = 1, U = new INPUTUNION { ki = new KEYBDINPUT { wScan = ch, dwFlags = 0x0004 | 0x0002 } } };
      var pair = new INPUT[] { down, up };
      if (SendInput(2, pair, Marshal.SizeOf(typeof(INPUT))) != 2) throw new InvalidOperationException("Could not type text.");
    }
  }
  public static void PressKey(ushort virtualKey) {
    var down = new INPUT { type = 1, U = new INPUTUNION { ki = new KEYBDINPUT { wVk = virtualKey } } };
    var up = new INPUT { type = 1, U = new INPUTUNION { ki = new KEYBDINPUT { wVk = virtualKey, dwFlags = 0x0002 } } };
    if (SendInput(2, new INPUT[] { down, up }, Marshal.SizeOf(typeof(INPUT))) != 2) throw new InvalidOperationException("Could not press key.");
  }
}
"@

$request = [Console]::In.ReadToEnd() | ConvertFrom-Json
$bounds = [System.Windows.Forms.SystemInformation]::VirtualScreen
$blockedTitle = '(?i)(expert\s?option|eo broker|trading account|broker platform|wallet|crypto exchange)'

if ($request.action -eq 'capture') {
  $bitmap = New-Object System.Drawing.Bitmap($bounds.Width, $bounds.Height)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  try {
    $graphics.CopyFromScreen($bounds.Left, $bounds.Top, 0, 0, $bitmap.Size)
    $stream = New-Object System.IO.MemoryStream
    try {
      $bitmap.Save($stream, [System.Drawing.Imaging.ImageFormat]::Jpeg)
      $foreground = [MemoDesktopInput]::GetAncestor([MemoDesktopInput]::GetForegroundWindow(), 2)
      $result = @{ ok = $true; image = [Convert]::ToBase64String($stream.ToArray()); width = $bounds.Width; height = $bounds.Height; left = $bounds.Left; top = $bounds.Top; activeTitle = [MemoDesktopInput]::WindowTitle($foreground) }
      [Console]::Out.Write(($result | ConvertTo-Json -Compress))
    } finally { $stream.Dispose() }
  } finally { $graphics.Dispose(); $bitmap.Dispose() }
  exit 0
}

if ($request.action -eq 'click') {
  $x = [int]$request.x; $y = [int]$request.y
  if ($x -lt 0 -or $y -lt 0 -or $x -ge $bounds.Width -or $y -ge $bounds.Height) { throw 'Click is outside the captured desktop.' }
  $point = New-Object MemoDesktopInput+Point
  $point.X = $x + $bounds.Left; $point.Y = $y + $bounds.Top
  $target = [MemoDesktopInput]::GetAncestor([MemoDesktopInput]::WindowFromPoint($point), 2)
  $title = [MemoDesktopInput]::WindowTitle($target)
  if ($title -match $blockedTitle) { throw 'Computer Use is disabled on trading, broker, and wallet windows.' }
  [MemoDesktopInput]::Click($point.X, $point.Y)
  $result = @{ ok = $true; title = $title; handle = $target.ToInt64(); x = $x; y = $y }
  [Console]::Out.Write(($result | ConvertTo-Json -Compress))
  exit 0
}

if ($request.action -eq 'scroll') {
  $x = [int]$request.x; $y = [int]$request.y; $delta = [int]$request.delta
  if ($x -lt 0 -or $y -lt 0 -or $x -ge $bounds.Width -or $y -ge $bounds.Height -or $delta -eq 0 -or [Math]::Abs($delta) -gt 1200) { throw 'Scroll coordinates or distance are invalid.' }
  $point = New-Object MemoDesktopInput+Point; $point.X = $x + $bounds.Left; $point.Y = $y + $bounds.Top
  $target = [MemoDesktopInput]::GetAncestor([MemoDesktopInput]::WindowFromPoint($point), 2); $title = [MemoDesktopInput]::WindowTitle($target)
  if ($title -match $blockedTitle) { throw 'Computer Use is disabled on trading, broker, and wallet windows.' }
  [MemoDesktopInput]::SetCursorPos($point.X, $point.Y) | Out-Null
  [MemoDesktopInput]::mouse_event(0x0800, 0, 0, [UInt32]([Int32]$delta), [UIntPtr]::Zero)
  [Console]::Out.Write((@{ ok = $true; title = $title; handle = $target.ToInt64(); x = $x; y = $y; delta = $delta } | ConvertTo-Json -Compress))
  exit 0
}

if ($request.action -eq 'drag') {
  $x = [int]$request.x; $y = [int]$request.y; $endX = [int]$request.endX; $endY = [int]$request.endY
  if ($x -lt 0 -or $y -lt 0 -or $endX -lt 0 -or $endY -lt 0 -or $x -ge $bounds.Width -or $endX -ge $bounds.Width -or $y -ge $bounds.Height -or $endY -ge $bounds.Height) { throw 'Drag is outside the captured desktop.' }
  $point = New-Object MemoDesktopInput+Point; $point.X = $x + $bounds.Left; $point.Y = $y + $bounds.Top
  $target = [MemoDesktopInput]::GetAncestor([MemoDesktopInput]::WindowFromPoint($point), 2); $title = [MemoDesktopInput]::WindowTitle($target)
  if ($title -match $blockedTitle) { throw 'Computer Use is disabled on trading, broker, and wallet windows.' }
  [MemoDesktopInput]::SetCursorPos($point.X, $point.Y) | Out-Null
  [MemoDesktopInput]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 100
  [MemoDesktopInput]::SetCursorPos($endX + $bounds.Left, $endY + $bounds.Top) | Out-Null
  [MemoDesktopInput]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
  [Console]::Out.Write((@{ ok = $true; title = $title; handle = $target.ToInt64(); x = $x; y = $y; endX = $endX; endY = $endY } | ConvertTo-Json -Compress))
  exit 0
}

if ($request.action -eq 'type') {
  $target = [IntPtr]([Int64]$request.handle)
  if (-not [MemoDesktopInput]::IsWindow($target)) { throw 'The previously selected window is no longer available.' }
  $title = [MemoDesktopInput]::WindowTitle($target)
  if ($title -match $blockedTitle) { throw 'Computer Use is disabled on trading, broker, and wallet windows.' }
  [MemoDesktopInput]::SetForegroundWindow($target) | Out-Null
  Start-Sleep -Milliseconds 150
  [MemoDesktopInput]::TypeText([string]$request.text)
  $result = @{ ok = $true; title = $title }
  [Console]::Out.Write(($result | ConvertTo-Json -Compress))
  exit 0
}

if ($request.action -eq 'key') {
  $target = [IntPtr]([Int64]$request.handle)
  if (-not [MemoDesktopInput]::IsWindow($target)) { throw 'The previously selected window is no longer available.' }
  $title = [MemoDesktopInput]::WindowTitle($target)
  if ($title -match $blockedTitle) { throw 'Computer Use is disabled on trading, broker, and wallet windows.' }
  $keyMap = @{ enter = 13; tab = 9; escape = 27; backspace = 8; delete = 46; up = 38; down = 40; left = 37; right = 39; home = 36; end = 35 }
  $name = ([string]$request.key).ToLowerInvariant()
  if (-not $keyMap.ContainsKey($name)) { throw 'Key is not in the allowed list.' }
  [MemoDesktopInput]::SetForegroundWindow($target) | Out-Null
  Start-Sleep -Milliseconds 100
  [MemoDesktopInput]::PressKey([UInt16]$keyMap[$name])
  $result = @{ ok = $true; title = $title; key = $name }
  [Console]::Out.Write(($result | ConvertTo-Json -Compress))
  exit 0
}

throw 'Unsupported Computer Use action.'
