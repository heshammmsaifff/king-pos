import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";
import * as api from "../lib/api";
import { buildReceiptText, formatDateTime12 } from "../lib/receipt";
import { smartPrint } from "../lib/receipt-printer";

interface Props {
  restaurantName: string;
  taxEnabled: boolean;
  taxRate: number;
  printerName: string;
  /** Known shifts (id → sequential number) for the shift filter. */
  shifts?: { id: string; seq: number }[];
  /** The currently open shift id (default filter is this shift). */
  currentShiftId?: string | null;
  /** Tables/rooms, to show a friendly name (instead of the raw id) on reprint. */
  spaces?: api.TableRoom[];
  onClose: () => void;
}

const METHOD_FILTERS: { key: string; label: string }[] = [
  { key: "all", label: "كل الطرق" },
  { key: "cash", label: "نقدي" },
  { key: "visa", label: "فيزا" },
  { key: "instapay", label: "انستا باي" },
  { key: "vodafone_cash", label: "فودافون كاش" },
];

function ymd(d: Date): string {
  const p = (x: number) => x.toString().padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const money = (n: any) => Number(n || 0).toFixed(2);

const th: React.CSSProperties = { padding: "9px", textAlign: "right", color: "var(--text-secondary)", fontSize: "0.8rem" };
const td: React.CSSProperties = { padding: "9px", textAlign: "right", fontSize: "0.85rem" };

/** All paid invoices in one place: filter by date, open one to see its lines,
 *  and reprint it. Available to the cashier (not only Admin). */
export const InvoiceHistoryModal: React.FC<Props> = ({ restaurantName, taxEnabled, taxRate, printerName, shifts = [], currentShiftId = null, spaces = [], onClose }) => {
  const spaceName = (id: string | null) => (id ? spaces.find((s) => s.id === id)?.name || id : undefined);
  const today = ymd(new Date());
  const [fromDate, setFromDate] = useState<string>(today);
  const [toDate, setToDate] = useState<string>(today);
  const [loading, setLoading] = useState<boolean>(false);
  const [orders, setOrders] = useState<api.OrderHistory[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [methodFilter, setMethodFilter] = useState<string>("all");
  // Default to the current shift when there is one, otherwise all shifts.
  const [shiftFilter, setShiftFilter] = useState<string>(currentShiftId || "all");

  const seqOf = (id: string | null) => shifts.find((s) => s.id === id)?.seq;

  const filtered = orders.filter((o) => {
    if (shiftFilter !== "all" && o.shift_id !== shiftFilter) return false;
    if (methodFilter !== "all") {
      const m = o.payment_method;
      // Legacy "card" orders count as فيزا.
      if (methodFilter === "visa") {
        if (m !== "visa" && m !== "card") return false;
      } else if (m !== methodFilter) {
        return false;
      }
    }
    return true;
  });

  const load = async (from: string, to: string) => {
    setLoading(true);
    try {
      const fromIso = new Date(`${from}T00:00:00`).toISOString();
      const toIso = new Date(`${to}T23:59:59.999`).toISOString();
      setOrders(await api.listOrders(fromIso, toIso));
    } catch (e) {
      console.error("Error loading invoices:", e);
      toast.error("تعذّر تحميل سجل الفواتير.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(fromDate, toDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reprint = (o: api.OrderHistory) => {
    if (!printerName.trim()) {
      toast.error("لم يتم تحديد طابعة الفواتير في الإعدادات.");
      return;
    }
    const discountAmount = o.discount || 0;
    const discountPercent = o.subtotal > 0 ? Math.round((discountAmount / o.subtotal) * 100) : 0;
    const text = buildReceiptText({
      restaurantName,
      orderNumber: o.order_number,
      dateStr: formatDateTime12(new Date(o.created_at)),
      cashier: o.cashier || undefined,
      method: o.payment_method,
      tableLabel: o.order_type === "dine_in" ? spaceName(o.table_id) : undefined,
      items: o.items.map((it) => ({ name: it.product_name, price: it.price, quantity: it.quantity })),
      subtotal: o.subtotal,
      discountAmount,
      discountPercent,
      roomCharge: o.room_charge,
      taxEnabled,
      taxRate,
      tax: o.tax,
      total: o.total,
      copyNote: "REPRINT",
    });
    smartPrint(printerName, text)
      .then(() => toast.success(`تمت إعادة طباعة الفاتورة #${o.order_number}.`))
      .catch((e: any) => {
        console.error("Reprint failed:", e);
        toast.error("تعذّرت إعادة الطباعة.");
      });
  };

  const totalSum = filtered.reduce((s, o) => s + Number(o.total || 0), 0);

  return (
    <div className="modal-overlay" style={{ zIndex: 999 }} onClick={onClose}>
      <div className="modal-content" style={{ maxWidth: "760px", width: "95%", maxHeight: "92vh", display: "flex", flexDirection: "column" }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header" style={{ backgroundColor: "var(--bg-tertiary)" }}>
          <h3 className="modal-title">سجل الفواتير</h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>

        <div className="modal-body" style={{ overflowY: "auto" }}>
          {/* Date filter */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "flex-end", marginBottom: "14px" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <label style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>من:</label>
              <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)}
                style={{ padding: "8px", borderRadius: "6px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)" }} />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <label style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>إلى:</label>
              <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)}
                style={{ padding: "8px", borderRadius: "6px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)" }} />
            </div>
            <button className="btn-primary" style={{ padding: "9px 18px" }} onClick={() => load(fromDate, toDate)}>عرض</button>

            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <label style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>طريقة الدفع:</label>
              <select value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)}
                style={{ padding: "8px", borderRadius: "6px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)" }}>
                {METHOD_FILTERS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
              </select>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <label style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>الوردية:</label>
              <select value={shiftFilter} onChange={(e) => setShiftFilter(e.target.value)}
                style={{ padding: "8px", borderRadius: "6px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)" }}>
                <option value="all">كل الورديات</option>
                {currentShiftId && <option value={currentShiftId}>الوردية الحالية{seqOf(currentShiftId) ? ` (#${seqOf(currentShiftId)})` : ""}</option>}
                {shifts.filter((s) => s.id !== currentShiftId).map((s) => (
                  <option key={s.id} value={s.id}>وردية #{s.seq}</option>
                ))}
              </select>
            </div>

            <div style={{ marginRight: "auto", fontSize: "0.85rem", color: "var(--text-secondary)" }}>
              {filtered.length} فاتورة — الإجمالي: <strong style={{ color: "var(--success-color)" }}>{money(totalSum)} ج.م</strong>
            </div>
          </div>

          {loading ? (
            <p style={{ textAlign: "center", color: "var(--text-secondary)" }}>...جارِ التحميل</p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ borderBottom: "2px solid var(--border-color)" }}>
                    <th style={th}>رقم</th>
                    <th style={th}>التوقيت</th>
                    <th style={th}>الكاشير</th>
                    <th style={th}>الدفع</th>
                    <th style={th}>الإجمالي</th>
                    <th style={th}></th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((o) => (
                    <React.Fragment key={o.id}>
                      <tr style={{ borderBottom: "1px solid var(--border-color)", cursor: "pointer" }} onClick={() => setOpenId(openId === o.id ? null : o.id)}>
                        <td style={{ ...td, fontWeight: "bold" }}>#{o.order_number}</td>
                        <td style={{ ...td, direction: "ltr", textAlign: "right", fontSize: "0.78rem" }}>{new Date(o.created_at).toLocaleString("ar-EG")}</td>
                        <td style={td}>{o.cashier || "—"}</td>
                        <td style={td}>{api.paymentMethodLabel(o.payment_method)}</td>
                        <td style={{ ...td, fontWeight: "bold" }}>{money(o.total)} ج.م</td>
                        <td style={{ ...td, textAlign: "left" }}>
                          <button
                            className="btn-secondary"
                            style={{ padding: "5px 12px", fontSize: "0.8rem" }}
                            onClick={(e) => { e.stopPropagation(); reprint(o); }}
                          >
                            إعادة طباعة
                          </button>
                        </td>
                      </tr>
                      {openId === o.id && (
                        <tr>
                          <td colSpan={6} style={{ padding: "0 9px 12px" }}>
                            <div style={{ backgroundColor: "var(--bg-primary)", borderRadius: "var(--radius-md)", padding: "12px" }}>
                              {o.items.map((it, i) => (
                                <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", padding: "3px 0" }}>
                                  <span>{it.product_name} × {it.quantity}{it.notes ? ` (${it.notes})` : ""}</span>
                                  <span>{money(it.price * it.quantity)} ج.م</span>
                                </div>
                              ))}
                              {o.room_charge > 0 && (
                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", padding: "3px 0", color: "#a855f7" }}>
                                  <span>وقت اللعب</span>
                                  <span>{money(o.room_charge)} ج.م</span>
                                </div>
                              )}
                              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", padding: "6px 0 0", borderTop: "1px dashed var(--border-color)", marginTop: "6px" }}>
                                <span>الضريبة</span>
                                <span>{money(o.tax)} ج.م</span>
                              </div>
                              <div style={{ display: "flex", justifyContent: "space-between", fontWeight: "bold", padding: "3px 0" }}>
                                <span>الإجمالي</span>
                                <span>{money(o.total)} ج.م</span>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                  {filtered.length === 0 && (
                    <tr><td style={{ ...td, textAlign: "center", color: "var(--text-secondary)" }} colSpan={6}>لا توجد فواتير مطابقة.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn-secondary" onClick={onClose}>إغلاق</button>
        </div>
      </div>
    </div>
  );
};
