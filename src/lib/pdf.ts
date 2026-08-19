import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";
import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";

/**
 * Rasterise a DOM element into a multi-page A4 PDF and save it wherever the
 * user chooses via a native "Save as" dialog. We do NOT use `jsPDF.save()`
 * because the Tauri WebView doesn't handle the browser blob-download flow.
 * Arabic renders correctly because the DOM is drawn to a canvas.
 * Resolves to the saved file path, or `null` if the user cancels the dialog.
 */
export async function exportElementToPdf(el: HTMLElement, filename: string): Promise<string | null> {
  const bg = getComputedStyle(document.body).backgroundColor || "#0f0f11";
  const canvas = await html2canvas(el, { scale: 2, backgroundColor: bg, useCORS: true });
  const pdf = new jsPDF("p", "mm", "a4");
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const imgW = pageW;
  const imgH = (canvas.height * imgW) / canvas.width;
  const img = canvas.toDataURL("image/png");

  let heightLeft = imgH;
  let position = 0;
  pdf.addImage(img, "PNG", 0, position, imgW, imgH);
  heightLeft -= pageH;
  while (heightLeft > 0) {
    position -= pageH;
    pdf.addPage();
    pdf.addImage(img, "PNG", 0, position, imgW, imgH);
    heightLeft -= pageH;
  }

  // "data:application/pdf;base64,XXXX" → keep just the base64 payload.
  const dataUri = pdf.output("datauristring");
  const base64 = dataUri.substring(dataUri.indexOf(",") + 1);

  // Let the user choose the destination (defaulting the file name). Returns
  // null if they cancel.
  const path = await save({
    defaultPath: filename,
    filters: [{ name: "PDF", extensions: ["pdf"] }],
  });
  if (!path) return null;

  return await invoke<string>("save_pdf_to", { path, base64Data: base64 });
}
