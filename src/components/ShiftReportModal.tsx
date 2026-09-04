import React, { useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import * as api from "../lib/api";
import { exportElementToPdf } from "../lib/pdf";

const money = (n: any) => Number(n || 0).toFixed(2);

const th: React.CSSProperties = { padding: "8px", textAlign: "right", color: "var(--text-secondary)", fontSize: "0.8rem" };
const td: React.CSSProperties = { padding: "8px", textAlign: "right", fontSize: "0.85rem" };

interface Props {
  /** The currently open shift (default selection; source of live expenses). */
  shift: any;
  /** All shifts (current + history) as full payloads, for the shift picker. */
  shifts?: any[];
  /** Every table/room, to resolve room names in the per-room breakdown. */
  spaces?: api.TableRoom[];
  restaurantName: string;
  onClose: () => void;
}

const METHOD_FILTERS: { key: string; label: string }[] = [
  { key: "all", label: "كل الطرق" },
  { key: "cash", label: "نقدي" },
  { key: "visa", label: "فيزا" },
  { key: "instapay", label: "انستا باي" },
  { key: "vodafone_cash", label: "فودافون كاش" },
];

/** Shift report with filters by shift number and payment method. Computed from
 *  the paid-orders history (each order is tagged with its shift). PDF export. */
export const ShiftReportModal: React.FC<Props> = ({ shift, shifts = [], spaces = [], restaurantName, onClose }) => {
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [orders, setOrders] = useState<api.OrderHistory[]>([]);
  const [generatedAt] = useState<Date>(new Date());
  const [selectedShiftId, setSelectedShiftId] = useState<string>(shift.id);
  const [methodFilter, setMethodFilter] = useState<string>("all");
  const reportRef = useRef<HTMLDivElement>(null);

  // Merge the current shift with history (current first, de-duplicated).
  const allShifts = useMemo(() => {
    const map = new Map<string, any>();
    if (shift) map.set(shift.id, shift);
    shifts.forEach((s) => { if (s && s.id && !map.has(s.id)) map.set(s.id, s); });
    return Array.from(map.values());
  }, [shift, shifts]);

  const selectedShift = allShifts.find((s) => s.id === selectedShiftId) || shift;

  const roomName = (id: string | null) => spaces.find((s) => s.id === id)?.name || id || "—";
  const isRoomId = (id: string | null) => spaces.find((s) => s.id === id)?.type === "ps_room";

  useEffect(() => {
    (async () => {
      try {
        // Load a broad window that covers every known shift (from the earliest
        // shift open time), then filter client-side by shift + method.
        const openTimes = allShifts
          .map((s) => Number(String(s.id).replace("shift_", "")))
          .filter((n) => !isNaN(n) && n > 0);
        const earliest = openTimes.length ? Math.min(...openTimes) : Date.now();
        const fromIso = new Date(earliest - 1000).toISOString();
        const toIso = generatedAt.toISOString();
        setOrders(await api.listOrders(fromIso, toIso));
      } catch (e) {
        console.error("Error loading shift report:", e);
        toast.error("تعذّر إعداد التقرير.");
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Orders belonging to the selected shift and matching the payment filter.
  const filtered = useMemo(() => {
    return orders.filter((o) => {
      if (o.shift_id !== selectedShiftId) return false;
      if (methodFilter !== "all") {
        const m = o.payment_method;
        if (methodFilter === "visa") {
          if (m !== "visa" && m !== "card") return false;
        } else if (m !== methodFilter) {
          return false;
        }
      }
      return true;
    });
  }, [orders, selectedShiftId, methodFilter]);

  // Aggregates.
  const agg = useMemo(() => {
    let total = 0, tax = 0, room = 0, cash = 0, electronic = 0;
    let kitchenSales = 0, barSales = 0;
    const byMethod: Record<string, number> = {};
    const byProduct = new Map<string, { name: string; qty: number; revenue: number; destination: string }>();
    const byRoom = new Map<string, { name: string; room_revenue: number; items_revenue: number; orders: number }>();
    filtered.forEach((o) => {
      total += Number(o.total || 0);
      tax += Number(o.tax || 0);
      room += Number(o.room_charge || 0);
      const m = o.payment_method || "—";
      byMethod[m] = (byMethod[m] || 0) + Number(o.total || 0);
      if (m === "cash") cash += Number(o.total || 0); else electronic += Number(o.total || 0);
      o.items.forEach((it) => {
        const itemRevenue = it.price * it.quantity;
        const dest = (it.destination || "kitchen").toLowerCase();
        if (dest === "bar") barSales += itemRevenue;
        else kitchenSales += itemRevenue;

        const key = it.product_name;
        const cur = byProduct.get(key) || { name: it.product_name, qty: 0, revenue: 0, destination: dest };
        cur.qty += it.quantity;
        cur.revenue += itemRevenue;
        byProduct.set(key, cur);
      });
      if (isRoomId(o.table_id)) {
        const key = o.table_id as string;
        const cur = byRoom.get(key) || { name: roomName(o.table_id), room_revenue: 0, items_revenue: 0, orders: 0 };
        cur.room_revenue += Number(o.room_charge || 0);
        cur.items_revenue += Number(o.subtotal || 0) + Number(o.tax || 0);
        cur.orders += 1;
        byRoom.set(key, cur);
      }
    });
    return {
      total, tax, room, cash, electronic, kitchenSales, barSales,
      count: filtered.length,
      avg: filtered.length ? total / filtered.length : 0,
      byMethod,
      products: Array.from(byProduct.values()).sort((a, b) => b.qty - a.qty),
      rooms: Array.from(byRoom.values()).sort((a, b) => b.room_revenue - a.room_revenue),
    };
  }, [filtered]);

  const shiftExpenses = selectedShift?.expenses || [];
  const totalExpenses = shiftExpenses.reduce((s: number, x: any) => s + Number(x.amount || 0), 0);

  const doExport = async () => {
    if (!reportRef.current) return;
    setExporting(true);
    try {
      const path = await exportElementToPdf(
        reportRef.current,
        `تقرير_وردية_${selectedShift?.seq ?? ""}_${new Date().toISOString().slice(0, 10)}.pdf`
      );
      if (path) toast.success(`تم حفظ التقرير في:\n${path}`, { duration: 6000 });
    } catch (e) {
      console.error("PDF export failed:", e);
      toast.error("تعذّر حفظ ملف PDF.");
    } finally {
      setExporting(false);
    }
  };

  const statBox = (label: string, value: string, color?: string) => (
    <div style={{ backgroundColor: "var(--bg-primary)", borderRadius: "var(--radius-md)", padding: "12px", textAlign: "center" }}>
      <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>{label}</div>
      <strong style={{ fontSize: "1.15rem", color: color || "var(--text-primary)" }}>{value}</strong>
    </div>
  );

  return (
    <div className="modal-overlay" style={{ zIndex: 999 }} onClick={onClose}>
      <div className="modal-content" style={{ maxWidth: "640px", width: "94%", maxHeight: "92vh", display: "flex", flexDirection: "column" }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header" style={{ backgroundColor: "var(--bg-tertiary)" }}>
          <h3 className="modal-title">تقرير الوردية</h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>

        <div className="modal-body" style={{ overflowY: "auto" }}>
          {/* Filters */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "flex-end", marginBottom: "14px" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <label style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>الوردية:</label>
              <select value={selectedShiftId} onChange={(e) => setSelectedShiftId(e.target.value)}
                style={{ padding: "8px", borderRadius: "6px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)" }}>
                {allShifts.map((s) => (
                  <option key={s.id} value={s.id}>
                    وردية #{s.seq ?? "?"}{s.id === shift.id ? " (الحالية)" : ""}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <label style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>طريقة الدفع:</label>
              <select value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)}
                style={{ padding: "8px", borderRadius: "6px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)" }}>
                {METHOD_FILTERS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
              </select>
            </div>
          </div>

          {loading ? (
            <p style={{ textAlign: "center", color: "var(--text-secondary)" }}>...جارِ إعداد التقرير</p>
          ) : (
            <div ref={reportRef} style={{ backgroundColor: "var(--bg-secondary)", padding: "16px", borderRadius: "8px" }}>
              <div style={{ textAlign: "center", marginBottom: "14px" }}>
                <h2 style={{ margin: "0 0 4px" }}>{restaurantName}</h2>
                <div style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>
                  تقرير وردية #{selectedShift?.seq ?? ""} — الكاشير: {selectedShift?.openedByName}
                  {methodFilter !== "all" ? ` — ${METHOD_FILTERS.find((m) => m.key === methodFilter)?.label}` : ""}
                </div>
                <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)", marginTop: "2px" }}>
                  من: {selectedShift?.openedAt} — حتى: {generatedAt.toLocaleString("ar-EG")}
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "8px", marginBottom: "14px" }}>
                {statBox("مبيعات المطبخ", `${money(agg.kitchenSales)} ج.م`, "#fb923c")}
                {statBox("مبيعات البار", `${money(agg.barSales)} ج.م`, "#38bdf8")}
                {statBox("إجمالي المبيعات", `${money(agg.total)} ج.م`, "var(--success-color)")}
                {statBox("إجمالي المصروفات", `${money(totalExpenses)} ج.م`, "var(--danger-color)")}
                {statBox("نقدي", `${money(agg.cash)} ج.م`)}
                {statBox("إلكتروني", `${money(agg.electronic)} ج.م`, "#38bdf8")}
                {statBox("إيراد وقت الغرف", `${money(agg.room)} ج.م`, "#a855f7")}
                {statBox("عدد الفواتير", `${agg.count}`)}
                {statBox("متوسط الفاتورة", `${money(agg.avg)} ج.م`)}
                {statBox("الضريبة", `${money(agg.tax)} ج.م`, "#fb923c")}
              </div>

              {/* Payment method breakdown */}
              <h4 style={{ margin: "12px 0 6px" }}>حسب طريقة الدفع</h4>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr style={{ borderBottom: "2px solid var(--border-color)" }}>
                  <th style={th}>الطريقة</th><th style={th}>الإجمالي</th>
                </tr></thead>
                <tbody>
                  {Object.entries(agg.byMethod).map(([m, v]) => (
                    <tr key={m} style={{ borderBottom: "1px solid var(--border-color)" }}>
                      <td style={{ ...td, fontWeight: "bold" }}>{api.paymentMethodLabel(m)}</td>
                      <td style={td}>{money(v)}</td>
                    </tr>
                  ))}
                  {Object.keys(agg.byMethod).length === 0 && <tr><td style={td} colSpan={2}>لا توجد مبيعات.</td></tr>}
                </tbody>
              </table>

              {/* Products */}
              <h4 style={{ margin: "16px 0 6px" }}>تفصيل المنتجات المباعة</h4>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr style={{ borderBottom: "2px solid var(--border-color)" }}>
                  <th style={th}>الصنف</th><th style={th}>الجهة</th><th style={th}>الكمية</th><th style={th}>المبيعات</th>
                </tr></thead>
                <tbody>
                  {agg.products.map((p, i) => (
                    <tr key={i} style={{ borderBottom: "1px solid var(--border-color)" }}>
                      <td style={{ ...td, fontWeight: "bold" }}>{p.name}</td>
                      <td style={{ ...td, color: p.destination === "bar" ? "#38bdf8" : "#fb923c" }}>
                        {p.destination === "bar" ? "بار" : "مطبخ"}
                      </td>
                      <td style={td}>{p.qty}</td>
                      <td style={td}>{money(p.revenue)}</td>
                    </tr>
                  ))}
                  {agg.products.length === 0 && <tr><td style={td} colSpan={4}>لا توجد مبيعات.</td></tr>}
                </tbody>
              </table>

              {/* Rooms */}
              <h4 style={{ margin: "16px 0 6px" }}>تفصيل الغرف</h4>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr style={{ borderBottom: "2px solid var(--border-color)" }}>
                  <th style={th}>الغرفة</th><th style={th}>إيراد الوقت</th><th style={th}>الطلبات</th><th style={th}>الإجمالي</th>
                </tr></thead>
                <tbody>
                  {agg.rooms.map((r, i) => (
                    <tr key={i} style={{ borderBottom: "1px solid var(--border-color)" }}>
                      <td style={{ ...td, fontWeight: "bold" }}>{r.name}</td>
                      <td style={{ ...td, color: "#a855f7" }}>{money(r.room_revenue)}</td>
                      <td style={td}>{r.orders}</td>
                      <td style={{ ...td, fontWeight: "bold" }}>{money(r.room_revenue + r.items_revenue)}</td>
                    </tr>
                  ))}
                  {agg.rooms.length === 0 && <tr><td style={td} colSpan={4}>لا توجد جلسات غرف.</td></tr>}
                </tbody>
              </table>

              {/* Expenses */}
              <h4 style={{ margin: "16px 0 6px" }}>المصروفات ({money(totalExpenses)} ج.م)</h4>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr style={{ borderBottom: "2px solid var(--border-color)" }}>
                  <th style={th}>التوقيت</th><th style={th}>البيان</th><th style={th}>المبلغ</th>
                </tr></thead>
                <tbody>
                  {shiftExpenses.map((x: any, i: number) => (
                    <tr key={i} style={{ borderBottom: "1px solid var(--border-color)" }}>
                      <td style={td}>{x.timestamp}</td>
                      <td style={td}>{x.reason}</td>
                      <td style={{ ...td, color: "var(--danger-color)", fontWeight: "bold" }}>{money(x.amount)}</td>
                    </tr>
                  ))}
                  {shiftExpenses.length === 0 && <tr><td style={td} colSpan={3}>لا توجد مصروفات.</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn-secondary" onClick={onClose}>إغلاق</button>
          <button className="btn-primary" onClick={doExport} disabled={loading || exporting}>
            {exporting ? "...جارِ التحميل" : "تحميل PDF"}
          </button>
        </div>
      </div>
    </div>
  );
};
