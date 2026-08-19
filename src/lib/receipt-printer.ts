// All printing is unified through the Rust-side image renderer
// (`print_raw_to_printer` → `print::print_image` → src-tauri/src/raster.rs),
// which renders Arabic correctly on ANY thermal printer and ALSO works
// server-side for the captain's kitchen/bar prep tickets (where there is no
// browser). This module is kept only as a thin shim so existing call sites
// (`smartPrint` / `updatePrinterCache`) keep working without changes.
import * as api from "./api";

/** No-op kept for API compatibility (printer mode/width are no longer needed —
 *  the Rust renderer always outputs an 80mm raster image). */
export function updatePrinterCache(_mode?: string, _paperWidth?: string): void {
  /* intentionally empty */
}

/** Send a receipt/ticket (plain text with '\n' lines) to a printer. The Rust
 *  backend renders it to a bitmap and prints it as an ESC/POS raster image. */
export async function smartPrint(
  printerName: string,
  content: string,
  _overrideOptions?: unknown
): Promise<string> {
  return api.printRaw(printerName, content);
}
