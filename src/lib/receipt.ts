// Single source of truth for the customer invoice receipt. Rendered by the Rust
// image printer (raster.rs) using its line markup:
//   #!doc:ltr  → left-to-right document (this is an English-layout receipt)
//   #!h / #!b / #!c / #!s  → big header / bold / center / subtitle
//   a TAB splits a line into table columns; [hr] draws a rule.
// The layout is a modern English receipt; ITEM NAMES stay in Arabic.

export interface ReceiptLine {
  name: string;
  price: number;
  quantity: number;
}

/** Format a date as "YYYY/MM/DD hh:mm am/pm" (12-hour clock). */
export function formatDateTime12(d: Date): string {
  const p = (x: number) => x.toString().padStart(2, "0");
  let h = d.getHours();
  const ampm = h >= 12 ? "pm" : "am";
  h = h % 12 || 12;
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${h}:${p(d.getMinutes())} ${ampm}`;
}

export interface ReceiptData {
  restaurantName: string;
  orderNumber: number | string;
  dateStr: string;
  cashier?: string;
  method?: string | null;
  /** Dine-in table/room label; shown prominently. Omit for takeaway. */
  tableLabel?: string;
  items: ReceiptLine[];
  /** Items subtotal (before discount/tax). */
  subtotal: number;
  discountPercent?: number;
  discountAmount?: number;
  taxEnabled: boolean;
  taxRate: number;
  /** Tax amount (already computed on the discounted subtotal). */
  tax?: number;
  /** PlayStation-room time charge, if any. */
  roomCharge?: number;
  total: number;
  /** A note printed under the title, e.g. "COPY" or "REPRINT". */
  copyNote?: string;
  /** A general order note. */
  note?: string;
  /** Optional customer name for credit/account orders. */
  customerName?: string;
  /** Amount paid at checkout (or total if full payment). */
  paidAmount?: number;
  /** Remaining balance owed on this order. */
  remainingAmount?: number;
}

const m = (n: number) => n.toFixed(2);

/** Build the modern English receipt (Arabic item names) as marked-up text. */
export function buildReceiptText(d: ReceiptData): string {
  const L: string[] = [];
  L.push("#!doc:ltr");
  // Brand logo (king.png) with the shop name beneath it.
  L.push("[logo]");
  L.push(`#!cs ${d.restaurantName || "الملك للطباعة"}`);
  if (d.copyNote) L.push(`#!c ${d.copyNote}`);
  L.push("[hr]");

  if (d.tableLabel && d.tableLabel.trim()) {
    L.push(`#!hx ${d.tableLabel.trim()}`);
  }

  const PAY_LABELS: Record<string, string> = {
    cash: "CASH",
    visa: "VISA",
    instapay: "INSTAPAY",
    vodafone_cash: "VF CASH",
    card: "CARD",
  };
  const pay = d.method ? PAY_LABELS[d.method] || d.method.toUpperCase() : "";
  L.push(`#!b Order #${d.orderNumber}\t${pay}`);
  L.push(`Date\t${d.dateStr}`);
  if (d.cashier) L.push(`Cashier\t${d.cashier}`);
  if (d.customerName) L.push(`Customer\t${d.customerName}`);
  if (d.note && d.note.trim()) L.push(`Note\t${d.note.trim()}`);
  L.push("[hr]");

  // Item table: ITEM (Arabic name + unit price) | QTY | TOTAL
  L.push("#!b ITEM\tQTY\tTOTAL");
  L.push("[hr]");
  d.items.forEach((it) => {
    L.push(`${it.name} (${m(it.price)})\t${it.quantity}\t${m(it.price * it.quantity)}`);
  });
  L.push("[hr]");

  // Totals footer
  L.push(`Subtotal\t${m(d.subtotal)}`);
  const disc = d.discountAmount ?? 0;
  if (disc > 0) {
    const pct = d.discountPercent ? ` (${d.discountPercent}%)` : "";
    L.push(`Discount${pct}\t-${m(disc)}`);
  }
  if (d.roomCharge && d.roomCharge > 0) {
    L.push(`Play Time\t${m(d.roomCharge)}`);
  }
  if (d.taxEnabled) {
    L.push(`Tax (${d.taxRate}%)\t${m(d.tax ?? 0)}`);
  }
  L.push(`#!bs TOTAL\t${m(d.total)} EGP`);
  if (d.paidAmount !== undefined && (d.remainingAmount ?? 0) > 0.005) {
    L.push(`Paid\t${m(d.paidAmount)} EGP`);
    L.push(`#!b Remaining\t${m(d.remainingAmount ?? 0)} EGP`);
  }
  L.push("[hr]");
  L.push("#!c شكراً لتعاملكم معنا");

  // Contact footer at the very bottom: address and single mobile number.
  L.push("[hr]");
  L.push("#!c فاقوس. شارع الدروس. أمام فرع اتصالات");
  L.push("#!c بجوار مدرسة المنشأة");
  L.push("#!bc 01061514136");

  return L.join("\n");
}
