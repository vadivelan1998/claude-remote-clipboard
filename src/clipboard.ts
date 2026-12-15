import { execFile } from "node:child_process";
import { win32 } from "node:path";
import { promisify } from "node:util";

const MAX_BYTES = 16 * 1024 * 1024;
const MAX_PIXELS = 40_000_000;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const PNG_END = Buffer.from([0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]);
const run = promisify(execFile);

const macReader = `
ObjC.import('AppKit');
function run() {
  const clipboard = $.NSPasteboard.generalPasteboard;
  let png = clipboard.dataForType($.NSPasteboardTypePNG);
  if (png.isNil()) {
    const tiff = clipboard.dataForType($.NSPasteboardTypeTIFF);
    if (tiff.isNil()) return;
    const bitmap = $.NSBitmapImageRep.imageRepWithData(tiff);
    if (bitmap.isNil()) return;
    png = bitmap.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $.NSDictionary.dictionary);
  }
  if (!png.isNil()) $.NSFileHandle.fileHandleWithStandardOutput.writeData(png);
}`;

const windowsReader = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$image = [System.Windows.Forms.Clipboard]::GetImage()
if ($null -eq $image) { exit 0 }
$buffer = [System.IO.MemoryStream]::new()
try {
  $image.Save($buffer, [System.Drawing.Imaging.ImageFormat]::Png)
  $buffer.WriteTo([Console]::OpenStandardOutput())
} finally {
  $buffer.Dispose()
  $image.Dispose()
}`;

interface Reader {
  executable: string;
  args: string[];
}

function clipboardReaders(platform: NodeJS.Platform, env: NodeJS.ProcessEnv): Reader[] {
  switch (platform) {
    case "darwin":
      return [{ executable: "/usr/bin/osascript", args: ["-l", "JavaScript", "-e", macReader] }];
    case "win32":
      return [{
        executable: win32.join(env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
        args: ["-NoProfile", "-NonInteractive", "-STA", "-Command", windowsReader],
      }];
    case "linux": {
      const readers: Reader[] = [];
      if (env.WAYLAND_DISPLAY) {
        readers.push({ executable: "wl-paste", args: ["--no-newline", "--type", "image/png"] });
      }
      if (env.DISPLAY) {
        readers.push({ executable: "xclip", args: ["-selection", "clipboard", "-t", "image/png", "-o"] });
      }
      if (!readers.length) {
        throw new Error("Open desktop VS Code on the computer where you copied the screenshot.");
      }
      return readers;
    }
    default:
      throw new Error("Screenshot paste requires desktop VS Code on Linux, macOS, or Windows.");
  }
}

export function validatePng(data: Buffer): void {
  if (data.length > MAX_BYTES) throw new Error("Screenshot exceeds the 16 MiB limit.");
  if (data.length < 45 || !data.subarray(0, 8).equals(PNG_SIGNATURE) ||
      data.readUInt32BE(8) !== 13 || data.toString("ascii", 12, 16) !== "IHDR" ||
      !data.subarray(-12).equals(PNG_END)) {
    throw new Error("Clipboard does not contain a complete PNG screenshot.");
  }
  const width = data.readUInt32BE(16);
  const height = data.readUInt32BE(20);
  if (!width || !height || width * height > MAX_PIXELS) {
    throw new Error("Screenshot dimensions exceed the supported 40 megapixels.");
  }
}

export async function readClipboardPng(): Promise<Buffer> {
  const readers = clipboardReaders(process.platform, process.env);
  let missingReader = false;
  for (const { executable, args } of readers) {
    let data: Buffer;
    try {
      ({ stdout: data } = await run(executable, args, {
        encoding: "buffer",
        maxBuffer: MAX_BYTES,
        timeout: 5000,
        windowsHide: true,
      }));
    } catch (error) {
      const code = error instanceof Error && "code" in error ? error.code : undefined;
      if (code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") {
        throw new Error("Screenshot exceeds the 16 MiB limit.");
      }
      missingReader ||= code === "ENOENT";
      continue;
    }
    if (data.length) {
      validatePng(data);
      return data;
    }
  }
  if (missingReader && process.platform === "linux") {
    throw new Error("Copy a PNG screenshot and check that wl-clipboard (Wayland) or xclip (X11) is installed on your desktop.");
  }
  throw new Error("No screenshot could be read from your desktop clipboard. Copy a screenshot and try again.");
}
