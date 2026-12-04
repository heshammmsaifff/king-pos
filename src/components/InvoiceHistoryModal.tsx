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
  /** Callback when a payment method update changes the active shift's financial aggregates. */
  onShiftUpdated?: (shift: any) => void;
  onClose: () => void;
}

const METHOD_FILTERS: { key: string; label: string }[] = [
  { key: "all", label: "كل الطرق" },
  { key: "cash", label: "نقدي" },
  { key: "visa", label: "فيزا" },
  { key: "instapay", label: "انستا باي" },
  { key: "vodafone_cash", label: "فودافون كاش" },
];

const AVAILABLE_PAYMENT_METHODS: { key: api.PaymentMethod; label: string; icon: string }[] = [
  { key: "cash", label: "نقدي", icon: "💵" },
  { key: "visa", label: "فيزا", icon: "💳" },
  { key: "instapay", label: "انستا باي", icon: "⚡" },
  { key: "vodafone_cash", label: "فودافون كاش", icon: "📱" },
];

function ymd(d: Date): string {
  const p = (x: number) => x.toString().padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const money = (n: any) => Number(n || 0).toFixed(2);

const th: React.CSSProperties = { padding: "9px", textAlign: "right", color: "var(--text-secondary)", fontSize: "0.8rem" };
const td: React.CSSProperties = { padding: "9px", textAlign: "right", fontSize: "0.85rem" };

/** All paid invoices in one place: filter by date, open one to see its lines,
 *  reprint it, or edit payment method for the current shift. Available to the cashier. */
export const InvoiceHistoryModal: React.FC<Props> = ({
  restaurantName,
  taxEnabled,
  taxRate,
  printerName,
  shifts = [],
  currentShiftId = null,
  onShiftUpdated,
  onClose,
}) => {
  const today = ymd(new Date());
  const [fromDate, setFromDate] = useState<string>(today);
  const [toDate, setToDate] = useState<string>(today);
  const [loading, setLoading] = useState<boolean>(false);
  const [orders, setOrders] = useState<api.OrderHistory[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [methodFilter, setMethodFilter] = useState<string>("all");
  // Default to the current shift when there is one, otherwise all shifts.
  const [shiftFilter, setShiftFilter] = useState<string>(currentShiftId || "all");

  // Payment method editing modal state
  const [editingOrder, setEditingOrder] = useState<api.OrderHistory | null>(null);
  const [selectedMethod, setSelectedMethod] = useState<string>("cash");
  const [savingMethod, setSavingMethod] = useState<boolean>(false);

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
      items: o.items.map((it) => ({ name: it.product_name, price: it.price, quantity: it.quantity })),
      subtotal: o.subtotal,
      discountAmount,
      discountPercent,
      taxEnabled,
      taxRate,
      tax: o.tax,
      total: o.total,
      customerName: o.customer_name || undefined,
      paidAmount: o.paid_amount,
      remainingAmount: o.remaining_amount,
      copyNote: "REPRINT",
    });
    smartPrint(printerName, text)
      .then(() => toast.success(`تمت إعادة طباعة الفاتورة #${o.order_number}.`))
      .catch((e: any) => {
        console.error("Reprint failed:", e);
        toast.error("تعذّرت إعادة الطباعة.");
      });
  };

  const handleOpenEditPayment = (o: api.OrderHistory) => {
    setEditingOrder(o);
    setSelectedMethod(o.payment_method || "cash");
  };

  const handleSavePaymentMethod = async () => {
    if (!editingOrder) return;
    if (editingOrder.payment_method === selectedMethod) {
      toast("لم يتم تغيير طريقة الدفع.");
      setEditingOrder(null);
      return;
    }

    setSavingMethod(true);
    try {
      const result = await api.updateOrderPaymentMethod(editingOrder.id, selectedMethod);
      // Update order in local state
      setOrders((prev) =>
        prev.map((o) =>
          o.id === editingOrder.id ? { ...o, payment_method: selectedMethod } : o
        )
      );
      // Inform parent app to update current shift financial totals
      if (result.updated_shift && onShiftUpdated) {
        onShiftUpdated(result.updated_shift);
      }
      toast.success(
        `تم تعديل طريقة الدفع للفاتورة #${editingOrder.order_number} إلى "${api.paymentMethodLabel(selectedMethod)}" بنجاح.`
      );
      setEditingOrder(null);
    } catch (e) {
      console.error("Error updating payment method:", e);
      toast.error("تعذّر تعديل طريقة الدفع.");
    } finally {
      setSavingMethod(false);
    }
  };

  const totalSum = filtered.reduce((s, o) => s + Number(o.total || 0), 0);

  return (
    <div className="modal-overlay" style={{ zIndex: 999 }} onClick={onClose}>
      <div className="modal-content" style={{ maxWidth: "820px", width: "95%", maxHeight: "92vh", display: "flex", flexDirection: "column" }} onClick={(e) => e.stopPropagation()}>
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
                      <tr
                        style={{
                          borderBottom: "1px solid var(--border-color)",
                          cursor: "pointer",
                          backgroundColor: openId === o.id ? "var(--bg-secondary)" : undefined,
                        }}
                        onClick={() => setOpenId(openId === o.id ? null : o.id)}
                      >
                        <td style={{ ...td, fontWeight: "bold" }}>
                          #{o.order_number}
                          {o.customer_name && (
                            <div style={{ fontSize: "0.72rem", fontWeight: "normal", color: "var(--text-secondary)" }}>
                              👤 {o.customer_name}
                            </div>
                          )}
                        </td>
                        <td style={{ ...td, direction: "ltr", textAlign: "right", fontSize: "0.78rem" }}>{new Date(o.created_at).toLocaleString("ar-EG")}</td>
                        <td style={td}>{o.cashier || "—"}</td>
                        <td style={td}>
                          <span style={{
                            padding: "2px 8px",
                            borderRadius: "12px",
                            fontSize: "0.78rem",
                            backgroundColor: o.payment_method === "cash" ? "rgba(34, 197, 94, 0.12)" : "rgba(56, 189, 248, 0.12)",
                            color: o.payment_method === "cash" ? "var(--success-color)" : "#0284c7",
                            fontWeight: 500,
                          }}>
                            {api.paymentMethodLabel(o.payment_method)}
                          </span>
                        </td>
                        <td style={{ ...td, fontWeight: "bold" }}>
                          {money(o.total)} ج.م
                          {o.remaining_amount > 0.005 && (
                            <div style={{ fontSize: "0.72rem", color: "var(--warning-color)", fontWeight: "bold" }}>
                              متبقي: {money(o.remaining_amount)}
                            </div>
                          )}
                        </td>
                        <td style={{ ...td, textAlign: "left" }}>
                          <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                            <button
                              className="btn-secondary"
                              style={{ padding: "5px 10px", fontSize: "0.78rem" }}
                              onClick={(e) => { e.stopPropagation(); reprint(o); }}
                              title="إعادة طباعة الفاتورة"
                            >
                              🖨️ طباعة
                            </button>
                            <span style={{ fontSize: "0.75rem", color: "var(--text-secondary)", transition: "transform 0.2s", display: "inline-block", transform: openId === o.id ? "rotate(180deg)" : "rotate(0deg)" }}>
                              ▼
                            </span>
                          </div>
                        </td>
                      </tr>
                      {openId === o.id && (
                        <tr>
                          <td colSpan={6} style={{ padding: "0 9px 12px" }}>
                            <div style={{ backgroundColor: "var(--bg-primary)", borderRadius: "var(--radius-md)", padding: "14px", border: "1px solid var(--border-color)" }}>
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", borderBottom: "1px solid var(--border-color)", paddingBottom: "6px" }}>
                                <span style={{ fontSize: "0.82rem", fontWeight: "bold", color: "var(--text-secondary)" }}>تفاصيل الفاتورة #{o.order_number}</span>
                              </div>
                              {o.items.map((it, i) => (
                                <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", padding: "3px 0" }}>
                                  <span>{it.product_name} × {it.quantity}{it.notes ? ` (${it.notes})` : ""}</span>
                                  <span>{money(it.price * it.quantity)} ج.م</span>
                                </div>
                              ))}
                              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", padding: "6px 0 0", borderTop: "1px dashed var(--border-color)", marginTop: "6px" }}>
                                <span>الضريبة</span>
                                <span>{money(o.tax)} ج.م</span>
                              </div>
                              <div style={{ display: "flex", justifyContent: "space-between", fontWeight: "bold", padding: "3px 0" }}>
                                <span>الإجمالي</span>
                                <span>{money(o.total)} ج.م</span>
                              </div>
                              {(o.customer_name || o.remaining_amount > 0.005) && (
                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem", padding: "4px 0 0", color: "var(--text-secondary)" }}>
                                  <span>{o.customer_name ? `العميل: ${o.customer_name}` : ""}</span>
                                  <span>
                                    المدفوع: <strong style={{ color: "var(--success-color)" }}>{money(o.paid_amount)}</strong>
                                    {o.remaining_amount > 0.005 && (
                                      <> • المتبقي: <strong style={{ color: "var(--warning-color)" }}>{money(o.remaining_amount)}</strong></>
                                    )}
                                  </span>
                                </div>
                              )}

                              {/* Invoice Actions bar */}
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "12px", paddingTop: "10px", borderTop: "1px solid var(--border-color)", flexWrap: "wrap", gap: "8px" }}>
                                <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                                  {/* Show edit payment method ONLY for invoices of the currently running shift */}
                                  {Boolean(currentShiftId && o.shift_id === currentShiftId) ? (
                                    <button
                                      className="btn-primary"
                                      style={{
                                        padding: "6px 14px",
                                        fontSize: "0.82rem",
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: "6px",
                                        backgroundColor: "#2563eb",
                                      }}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleOpenEditPayment(o);
                                      }}
                                    >
                                      <span>💳</span>
                                      <span>تعديل طريقة الدفع</span>
                                    </button>
                                  ) : (
                                    <span style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>
                                      🔒 فاتورة من وردية سابقة (غير قابلة لتعديل طريقة الدفع)
                                    </span>
                                  )}

                                  <button
                                    className="btn-secondary"
                                    style={{ padding: "6px 14px", fontSize: "0.82rem", display: "inline-flex", alignItems: "center", gap: "6px" }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      reprint(o);
                                    }}
                                  >
                                    <span>🖨️</span>
                                    <span>إعادة طباعة الفاتورة</span>
                                  </button>
                                </div>

                                <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                                  طريقة الدفع المسجلة: <strong style={{ color: "var(--text-primary)" }}>{api.paymentMethodLabel(o.payment_method)}</strong>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                  {filtered.length === 0 && (
                    <tr><td style={{ ...td, textAlign: "center", color: "var(--text-secondary)" }} colSpan={7}>لا توجد فواتير مطابقة.</td></tr>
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

      {/* Edit Payment Method Dialog */}
      {editingOrder && (
        <div
          className="modal-overlay"
          style={{ zIndex: 10000, backgroundColor: "rgba(0,0,0,0.65)" }}
          onClick={() => !savingMethod && setEditingOrder(null)}
        >
          <div
            className="modal-content"
            style={{ maxWidth: "440px", width: "95%", backgroundColor: "var(--bg-secondary)", borderRadius: "var(--radius-lg)", boxShadow: "0 20px 25px -5px rgba(0,0,0,0.5)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header" style={{ backgroundColor: "var(--bg-tertiary)" }}>
              <h3 className="modal-title" style={{ fontSize: "1rem" }}>
                💳 تعديل طريقة الدفع — فاتورة #{editingOrder.order_number}
              </h3>
              <button
                className="modal-close"
                disabled={savingMethod}
                onClick={() => setEditingOrder(null)}
              >
                ×
              </button>
            </div>

            <div className="modal-body" style={{ padding: "16px", display: "flex", flexDirection: "column", gap: "14px" }}>
              <div style={{ backgroundColor: "var(--bg-primary)", padding: "12px", borderRadius: "var(--radius-md)", fontSize: "0.85rem", border: "1px solid var(--border-color)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                  <span style={{ color: "var(--text-secondary)" }}>رقم الفاتورة:</span>
                  <strong>#{editingOrder.order_number}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                  <span style={{ color: "var(--text-secondary)" }}>الإجمالي:</span>
                  <strong style={{ color: "var(--success-color)", fontSize: "0.95rem" }}>{money(editingOrder.total)} ج.م</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "var(--text-secondary)" }}>طريقة الدفع الحالية:</span>
                  <strong style={{ color: "var(--accent-color)" }}>{api.paymentMethodLabel(editingOrder.payment_method)}</strong>
                </div>
              </div>

              <div>
                <label style={{ display: "block", marginBottom: "8px", fontSize: "0.85rem", fontWeight: "bold", color: "var(--text-secondary)" }}>
                  اختر طريقة الدفع الجديدة:
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                  {AVAILABLE_PAYMENT_METHODS.map((m) => {
                    const isSelected = selectedMethod === m.key;
                    return (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => setSelectedMethod(m.key)}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                          padding: "12px 14px",
                          borderRadius: "var(--radius-md)",
                          border: isSelected ? "2px solid #2563eb" : "1px solid var(--border-color)",
                          backgroundColor: isSelected ? "rgba(37, 99, 235, 0.15)" : "var(--bg-tertiary)",
                          color: "var(--text-primary)",
                          cursor: "pointer",
                          fontWeight: isSelected ? "bold" : "normal",
                          transition: "all 0.15s ease",
                        }}
                      >
                        <span style={{ fontSize: "1.2rem" }}>{m.icon}</span>
                        <span style={{ fontSize: "0.9rem" }}>{m.label}</span>
                        {isSelected && <span style={{ marginRight: "auto", color: "#2563eb", fontWeight: "bold" }}>✓</span>}
                      </button>
                    );
                  })}
                </div>
              </div>

              <p style={{ margin: 0, fontSize: "0.78rem", color: "var(--text-secondary)", lineHeight: 1.4 }}>
                💡 سيتم تحديث تقارير الوردية وإيرادات الكاش والإلكتروني تلقائياً في كافة السجلات فور الحفظ.
              </p>
            </div>

            <div className="modal-footer" style={{ display: "flex", justifyContent: "flex-end", gap: "10px", padding: "12px 16px" }}>
              <button
                className="btn-secondary"
                disabled={savingMethod}
                onClick={() => setEditingOrder(null)}
              >
                إلغاء
              </button>
              <button
                className="btn-primary"
                style={{ backgroundColor: "#2563eb" }}
                disabled={savingMethod}
                onClick={handleSavePaymentMethod}
              >
                {savingMethod ? "...جارِ الحفظ" : "حفظ التعديل"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
