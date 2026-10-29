import React, { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import * as api from "../lib/api";
import { exportElementToPdf } from "../lib/pdf";
import { formatStock, UnitType } from "../data/inventory";

const money = (n: any) => Number(n || 0).toFixed(2);

function ymd(d: Date): string {
  const p = (x: number) => x.toString().padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const card: React.CSSProperties = {
  backgroundColor: "var(--bg-secondary)",
  border: "1px solid var(--border-color)",
  borderRadius: "var(--radius-lg)",
  padding: "18px",
};
const th: React.CSSProperties = { padding: "10px", textAlign: "right", color: "var(--text-secondary)" };
const td: React.CSSProperties = { padding: "10px", textAlign: "right" };

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div style={{ ...card, marginTop: "20px" }}>
    <h4 style={{ margin: "0 0 12px", fontWeight: "bold" }}>{title}</h4>
    <div style={{ overflowX: "auto" }}>{children}</div>
  </div>
);

// ---- Lightweight, dependency-free charts (HTML/SVG, html2canvas-friendly) ----

const BarChart: React.FC<{ data: { label: string; value: number }[]; color?: string }> = ({
  data,
  color = "var(--accent-color)",
}) => {
  if (!data.length) return <p style={{ color: "var(--text-secondary)" }}>لا توجد بيانات.</p>;
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: "5px", height: "170px", direction: "ltr" }}>
      {data.map((d, i) => (
        <div key={i} style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", height: "100%" }}>
          <span style={{ fontSize: "0.6rem", color: "var(--text-secondary)" }}>{Math.round(d.value)}</span>
          <div
            title={`${d.label}: ${money(d.value)}`}
            style={{ width: "72%", background: color, height: `${(d.value / max) * 100}%`, borderRadius: "4px 4px 0 0", minHeight: d.value > 0 ? "2px" : "0" }}
          />
          <span style={{ fontSize: "0.6rem", color: "var(--text-secondary)", marginTop: "4px", whiteSpace: "nowrap" }}>{d.label}</span>
        </div>
      ))}
    </div>
  );
};

const HBars: React.FC<{ data: { label: string; value: number }[]; color?: string; suffix?: string }> = ({
  data,
  color = "var(--success-color)",
  suffix = " ج.م",
}) => {
  if (!data.length) return <p style={{ color: "var(--text-secondary)" }}>لا توجد بيانات.</p>;
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
      {data.map((d, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <span style={{ width: "34%", fontSize: "0.82rem", textAlign: "right", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{d.label}</span>
          <div style={{ flex: 1, background: "var(--bg-tertiary)", borderRadius: "4px", height: "18px", direction: "ltr" }}>
            <div style={{ width: `${(d.value / max) * 100}%`, background: color, height: "100%", borderRadius: "4px" }} />
          </div>
          <span style={{ width: "80px", fontSize: "0.8rem", textAlign: "left" }}>{money(d.value)}{suffix}</span>
        </div>
      ))}
    </div>
  );
};

const Donut: React.FC<{ segments: { label: string; value: number; color: string }[] }> = ({ segments }) => {
  const total = segments.reduce((s, x) => s + x.value, 0) || 1;
  const r = 42;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "18px", flexWrap: "wrap" }}>
      <svg width="120" height="120" viewBox="0 0 120 120">
        <g transform="rotate(-90 60 60)">
          <circle cx="60" cy="60" r={r} fill="none" stroke="var(--bg-tertiary)" strokeWidth="16" />
          {segments.map((s, i) => {
            const dash = (s.value / total) * c;
            const el = (
              <circle key={i} cx="60" cy="60" r={r} fill="none" stroke={s.color} strokeWidth="16" strokeDasharray={`${dash} ${c - dash}`} strokeDashoffset={-offset} />
            );
            offset += dash;
            return el;
          })}
        </g>
      </svg>
      <div>
        {segments.map((s, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "6px" }}>
            <span style={{ width: 12, height: 12, background: s.color, borderRadius: 3, display: "inline-block" }} />
            <span style={{ fontSize: "0.85rem" }}>{s.label}: {money(s.value)} ج.م ({Math.round((s.value / total) * 100)}%)</span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const ReportsPanel: React.FC = () => {
  const today = ymd(new Date());
  const [fromDate, setFromDate] = useState<string>(today);
  const [toDate, setToDate] = useState<string>(today);
  const [loading, setLoading] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);
  const [sales, setSales] = useState<any>(null);
  const [inventory, setInventory] = useState<any>(null);
  const [usage, setUsage] = useState<any[]>([]);
  const [expenses, setExpenses] = useState<any>(null);
  const [waste, setWaste] = useState<api.WasteReport | null>(null);
  // Product table controls: bar/kitchen filter + free-text search.
  const [destFilter, setDestFilter] = useState<"all" | "bar" | "kitchen">("all");
  const [productSearch, setProductSearch] = useState<string>("");
  const reportRef = useRef<HTMLDivElement>(null);

  const load = async (from: string, to: string) => {
    setLoading(true);
    try {
      const fromIso = new Date(`${from}T00:00:00`).toISOString();
      const toIso = new Date(`${to}T23:59:59.999`).toISOString();
      const tz = -new Date().getTimezoneOffset();
      const [s, inv, use, exp, wst] = await Promise.all([
        api.reportSales(fromIso, toIso, tz),
        api.reportInventory(),
        api.reportMaterialUsage(fromIso, toIso),
        api.reportExpenses(fromIso, toIso),
        api.reportWaste(fromIso, toIso),
      ]);
      setSales(s);
      setInventory(inv);
      setUsage(use);
      setExpenses(exp);
      setWaste(wst);
    } catch (e) {
      console.error("Error loading reports:", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(fromDate, toDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyPreset = (preset: "today" | "week" | "month") => {
    const now = new Date();
    let from = new Date();
    if (preset === "week") from.setDate(now.getDate() - 6);
    if (preset === "month") from = new Date(now.getFullYear(), now.getMonth(), 1);
    const f = ymd(from);
    const t = ymd(now);
    setFromDate(f);
    setToDate(t);
    load(f, t);
  };

  const exportPdf = async () => {
    if (!reportRef.current) return;
    setExporting(true);
    try {
      const path = await exportElementToPdf(reportRef.current, `تقرير_${fromDate}_${toDate}.pdf`);
      if (path) toast.success(`تم حفظ التقرير في:\n${path}`, { duration: 6000 });
    } catch (e) {
      console.error("PDF export failed:", e);
      toast.error("تعذّر حفظ ملف PDF.");
    } finally {
      setExporting(false);
    }
  };

  const summary = sales?.summary;
  const totalExpenses = Number(expenses?.total || 0);

  // Bar vs kitchen split, plus the filtered/searched product list.
  const destRows: any[] = sales?.by_destination || [];
  const destTotal = (d: string) =>
    Number(destRows.find((x: any) => x.destination === d)?.revenue || 0);
  const destQty = (d: string) =>
    Number(destRows.find((x: any) => x.destination === d)?.qty || 0);

  const allProducts: any[] = sales?.by_product || [];
  const visibleProducts = allProducts.filter((p) => {
    const matchesDest = destFilter === "all" || (p.destination || "kitchen") === destFilter;
    const q = productSearch.trim().toLowerCase();
    const matchesSearch = !q || String(p.name || "").toLowerCase().includes(q);
    return matchesDest && matchesSearch;
  });
  const visibleQty = visibleProducts.reduce((s, p) => s + Number(p.qty || 0), 0);
  const visibleRevenue = visibleProducts.reduce((s, p) => s + Number(p.revenue || 0), 0);

  const stat = (label: string, value: string, color?: string) => (
    <div style={{ ...card, textAlign: "center" }}>
      <span style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>{label}</span>
      <strong style={{ display: "block", fontSize: "1.5rem", marginTop: "8px", color: color || "var(--text-primary)" }}>{value}</strong>
    </div>
  );

  const dayLabel = (s: string) => (s.length >= 10 ? s.slice(5) : s); // MM-DD

  return (
    <div style={{ width: "100%" }}>
      {/* Controls */}
      <div style={{ ...card, display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "flex-end" }}>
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
        <button className="btn-secondary" style={{ padding: "9px 16px" }} onClick={exportPdf} disabled={exporting || loading}>
          {exporting ? "...جارِ التصدير" : "تصدير PDF"}
        </button>
        <div style={{ display: "flex", gap: "8px", marginRight: "auto" }}>
          <button className="btn-secondary" style={{ padding: "9px 14px" }} onClick={() => applyPreset("today")}>اليوم</button>
          <button className="btn-secondary" style={{ padding: "9px 14px" }} onClick={() => applyPreset("week")}>آخر 7 أيام</button>
          <button className="btn-secondary" style={{ padding: "9px 14px" }} onClick={() => applyPreset("month")}>هذا الشهر</button>
        </div>
      </div>

      {loading && <p style={{ textAlign: "center", color: "var(--text-secondary)", marginTop: "20px" }}>...جارِ التحميل</p>}

      {/* Everything below is captured for the PDF */}
      <div ref={reportRef} style={{ backgroundColor: "var(--bg-primary)", padding: "6px" }}>
        <h3 style={{ textAlign: "center", margin: "12px 0" }}>تقرير الفترة: {fromDate} — {toDate}</h3>

        {summary && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "12px" }}>
              {stat(`مبيعات المطبخ (${destQty("kitchen")} صنف)`, `${money(destTotal("kitchen"))} ج.م`, "#fb923c")}
              {stat(`مبيعات البار (${destQty("bar")} صنف)`, `${money(destTotal("bar"))} ج.م`, "#38bdf8")}
              {stat("إجمالي المبيعات", `${money(summary.total)} ج.م`, "var(--success-color)")}
              {stat("عدد الفواتير", `${summary.order_count}`)}
              {stat("متوسط الفاتورة", `${money(summary.avg)} ج.م`)}
              {stat("نقدي (كاش)", `${money(summary.cash)} ج.م`)}
              {stat("إلكتروني (فيزا/محافظ)", `${money(summary.card)} ج.م`, "#38bdf8")}
              {stat("إيراد وقت الغرف", `${money(summary.room)} ج.م`, "#a855f7")}
              {stat("إجمالي المصروفات", `${money(totalExpenses)} ج.م`, "var(--danger-color)")}
              {stat("الضريبة المحصّلة", `${money(summary.tax)} ج.م`, "#fb923c")}
            </div>

            {/* Charts */}
            <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: "20px", marginTop: "20px" }}>
              <div style={card}>
                <h4 style={{ margin: "0 0 12px", fontWeight: "bold" }}>المبيعات اليومية</h4>
                <BarChart data={sales.by_day.map((d: any) => ({ label: dayLabel(d.day), value: d.total }))} />
              </div>
              <div style={card}>
                <h4 style={{ margin: "0 0 12px", fontWeight: "bold" }}>طرق الدفع</h4>
                <Donut segments={(() => {
                  const palette: Record<string, string> = { cash: "var(--success-color)", visa: "#38bdf8", instapay: "#a855f7", vodafone_cash: "#ef4444", card: "#38bdf8" };
                  const rows: any[] = sales.by_payment || [];
                  if (rows.length === 0) {
                    return [
                      { label: "كاش", value: summary.cash, color: "var(--success-color)" },
                      { label: "إلكتروني", value: summary.card, color: "#38bdf8" },
                    ];
                  }
                  return rows.map((p: any) => ({ label: api.paymentMethodLabel(p.method), value: p.total, color: palette[p.method] || "#94a3b8" }));
                })()} />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px", marginTop: "20px" }}>
              <div style={card}>
                <h4 style={{ margin: "0 0 12px", fontWeight: "bold" }}>ساعات الذروة</h4>
                <BarChart data={sales.by_hour.map((h: any) => ({ label: `${h.hour}`, value: h.total }))} color="#38bdf8" />
              </div>
              <div style={card}>
                <h4 style={{ margin: "0 0 12px", fontWeight: "bold" }}>المبيعات حسب القسم</h4>
                <HBars data={sales.by_category.slice(0, 8).map((c: any) => ({ label: c.category, value: c.revenue }))} />
              </div>
            </div>

            {/* Top products */}
            {/* Bar vs kitchen split */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginTop: "20px" }}>
              {stat(`مبيعات البار (${destQty("bar")} صنف)`, `${money(destTotal("bar"))} ج.م`, "#38bdf8")}
              {stat(`مبيعات المطبخ (${destQty("kitchen")} صنف)`, `${money(destTotal("kitchen"))} ج.م`, "#fb923c")}
            </div>

            {/* All sold products, filterable by destination and searchable */}
            <Section title="كل الأصناف المباعة">
              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center", marginBottom: "12px" }}>
                <div style={{ display: "flex", gap: "6px" }}>
                  {([
                    { id: "all", label: "الكل" },
                    { id: "bar", label: "البار" },
                    { id: "kitchen", label: "المطبخ" },
                  ] as const).map((f) => (
                    <button
                      key={f.id}
                      className={destFilter === f.id ? "btn-primary" : "btn-secondary"}
                      style={{ padding: "7px 16px", fontSize: "0.85rem" }}
                      onClick={() => setDestFilter(f.id)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="ابحث عن صنف..."
                  style={{ flex: 1, minWidth: "160px", padding: "8px 12px", borderRadius: "6px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)" }}
                />
                <span style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                  {visibleProducts.length} صنف • {visibleQty} قطعة •{" "}
                  <strong style={{ color: "var(--success-color)" }}>{money(visibleRevenue)} ج.م</strong>
                </span>
              </div>

              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}>
                <thead><tr style={{ borderBottom: "2px solid var(--border-color)" }}>
                  <th style={th}>الصنف</th><th style={th}>القسم</th><th style={th}>الوجهة</th><th style={th}>الكمية</th><th style={th}>المبيعات</th>
                </tr></thead>
                <tbody>
                  {visibleProducts.map((p: any, i: number) => (
                    <tr key={i} style={{ borderBottom: "1px solid var(--border-color)" }}>
                      <td style={{ ...td, fontWeight: "bold" }}>{p.name}</td>
                      <td style={{ ...td, color: "var(--text-secondary)" }}>{p.category || "—"}</td>
                      <td style={{ ...td, color: (p.destination || "kitchen") === "bar" ? "#38bdf8" : "#fb923c" }}>
                        {(p.destination || "kitchen") === "bar" ? "بار" : "مطبخ"}
                      </td>
                      <td style={td}>{p.qty}</td>
                      <td style={td}>{money(p.revenue)}</td>
                    </tr>
                  ))}
                  {visibleProducts.length === 0 && <tr><td style={td} colSpan={5}>لا توجد أصناف مطابقة.</td></tr>}
                </tbody>
              </table>
            </Section>

            {/* Per room */}
            <Section title="تفصيل الغرف (وقت اللعب + الطلبات)">
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}>
                <thead><tr style={{ borderBottom: "2px solid var(--border-color)" }}>
                  <th style={th}>الغرفة</th><th style={th}>عدد الفواتير</th><th style={th}>إيراد الوقت</th><th style={th}>الطلبات</th><th style={th}>الإجمالي</th>
                </tr></thead>
                <tbody>
                  {(sales.by_room || []).map((r: any, i: number) => (
                    <tr key={i} style={{ borderBottom: "1px solid var(--border-color)" }}>
                      <td style={{ ...td, fontWeight: "bold" }}>{r.name}</td>
                      <td style={td}>{r.orders}</td>
                      <td style={{ ...td, color: "#a855f7" }}>{money(r.room_revenue)}</td>
                      <td style={td}>{money(r.items_revenue)}</td>
                      <td style={{ ...td, fontWeight: "bold" }}>{money(r.total)}</td>
                    </tr>
                  ))}
                  {(!sales.by_room || sales.by_room.length === 0) && <tr><td style={td} colSpan={5}>لا توجد جلسات غرف في هذه الفترة.</td></tr>}
                </tbody>
              </table>
            </Section>

            {/* Payment methods */}
            <Section title="المبيعات حسب طريقة الدفع">
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}>
                <thead><tr style={{ borderBottom: "2px solid var(--border-color)" }}>
                  <th style={th}>الطريقة</th><th style={th}>عدد الفواتير</th><th style={th}>الإجمالي</th>
                </tr></thead>
                <tbody>
                  {(sales.by_payment || []).map((p: any, i: number) => (
                    <tr key={i} style={{ borderBottom: "1px solid var(--border-color)" }}>
                      <td style={{ ...td, fontWeight: "bold" }}>{api.paymentMethodLabel(p.method)}</td>
                      <td style={td}>{p.count}</td>
                      <td style={td}>{money(p.total)}</td>
                    </tr>
                  ))}
                  {(!sales.by_payment || sales.by_payment.length === 0) && <tr><td style={td} colSpan={3}>لا توجد مبيعات في هذه الفترة.</td></tr>}
                </tbody>
              </table>
            </Section>

            {/* Cashiers */}
            <Section title="المبيعات حسب الكاشير">
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}>
                <thead><tr style={{ borderBottom: "2px solid var(--border-color)" }}>
                  <th style={th}>الكاشير</th><th style={th}>الفواتير</th><th style={th}>المبيعات</th>
                </tr></thead>
                <tbody>
                  {sales.by_cashier.map((c: any, i: number) => (
                    <tr key={i} style={{ borderBottom: "1px solid var(--border-color)" }}>
                      <td style={{ ...td, fontWeight: "bold" }}>{c.cashier}</td>
                      <td style={td}>{c.count}</td>
                      <td style={td}>{money(c.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>
          </>
        )}

        {/* Expenses */}
        {expenses && (
          <Section title={`المصروفات خلال الفترة — الإجمالي: ${money(expenses.total)} ج.م`}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}>
              <thead><tr style={{ borderBottom: "2px solid var(--border-color)" }}>
                <th style={th}>التوقيت</th><th style={th}>البيان</th><th style={th}>الكاشير</th><th style={th}>المبلغ</th>
              </tr></thead>
              <tbody>
                {expenses.items.map((x: any, i: number) => (
                  <tr key={i} style={{ borderBottom: "1px solid var(--border-color)" }}>
                    <td style={{ ...td, direction: "ltr", textAlign: "right", fontSize: "0.8rem" }}>{new Date(x.created_at).toLocaleString("ar-EG")}</td>
                    <td style={td}>{x.reason}</td>
                    <td style={td}>{x.cashier || "—"}</td>
                    <td style={{ ...td, color: "var(--danger-color)", fontWeight: "bold" }}>{money(x.amount)}</td>
                  </tr>
                ))}
                {expenses.items.length === 0 && <tr><td style={td} colSpan={4}>لا توجد مصروفات في هذه الفترة.</td></tr>}
              </tbody>
            </table>
          </Section>
        )}

        {/* Waste ("الهدر") */}
        {waste && (
          <Section title={`الهوادر خلال الفترة — ${waste.total_qty} قطعة • القيمة: ${money(waste.total_value)} ج.م`}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}>
              <thead><tr style={{ borderBottom: "2px solid var(--border-color)" }}>
                <th style={th}>التوقيت</th><th style={th}>المنتج</th><th style={th}>الكمية</th><th style={th}>السبب</th><th style={th}>الكاشير</th><th style={th}>القيمة</th>
              </tr></thead>
              <tbody>
                {waste.items.map((w, i) => (
                  <tr key={i} style={{ borderBottom: "1px solid var(--border-color)" }}>
                    <td style={{ ...td, direction: "ltr", textAlign: "right", fontSize: "0.8rem" }}>{new Date(w.created_at).toLocaleString("ar-EG")}</td>
                    <td style={{ ...td, fontWeight: "bold" }}>{w.product_name}</td>
                    <td style={td}>{w.quantity}</td>
                    <td style={td}>{w.reason}</td>
                    <td style={td}>{w.cashier || "—"}</td>
                    <td style={{ ...td, color: "var(--danger-color)", fontWeight: "bold" }}>{money(w.value)} ج.م</td>
                  </tr>
                ))}
                {waste.items.length === 0 && <tr><td style={td} colSpan={6}>لا توجد هوادر في هذه الفترة.</td></tr>}
              </tbody>
            </table>
          </Section>
        )}

        {/* Inventory */}
        {inventory && (
          <Section title={`المخزون الحالي — القيمة: ${money(inventory.total_value)} ج.م • منخفض: ${inventory.low_count}`}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}>
              <thead><tr style={{ borderBottom: "2px solid var(--border-color)" }}>
                <th style={th}>الخامة</th><th style={th}>الرصيد</th><th style={th}>سعر الوحدة</th><th style={th}>قيمة المخزون</th><th style={th}>الحالة</th>
              </tr></thead>
              <tbody>
                {inventory.items.map((m: any, i: number) => (
                  <tr key={i} style={{ borderBottom: "1px solid var(--border-color)" }}>
                    <td style={{ ...td, fontWeight: "bold" }}>{m.name}</td>
                    <td style={td}>{formatStock(m.current_stock, m.unit_type as UnitType, m.unit_label)}</td>
                    <td style={td}>{money(m.cost_per_unit)}</td>
                    <td style={td}>{money(m.value)}</td>
                    <td style={td}>{m.low ? <span style={{ color: "var(--danger-color)", fontWeight: "bold" }}>⚠ منخفض</span> : <span style={{ color: "var(--success-color)" }}>جيد</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        )}

        {/* Material usage */}
        <Section title="استهلاك الخامات خلال الفترة (مبيعات + هدر)">
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}>
            <thead><tr style={{ borderBottom: "2px solid var(--border-color)" }}>
              <th style={th}>الخامة</th><th style={th}>مبيعات</th><th style={th}>هدر</th><th style={th}>الإجمالي</th><th style={th}>تكلفتها</th>
            </tr></thead>
            <tbody>
              {usage.map((u: any, i: number) => (
                <tr key={i} style={{ borderBottom: "1px solid var(--border-color)" }}>
                  <td style={{ ...td, fontWeight: "bold" }}>{u.name}</td>
                  <td style={td}>{Number(u.sold).toLocaleString()} {u.unit_label}</td>
                  <td style={{ ...td, color: Number(u.wasted) > 0 ? "var(--danger-color)" : undefined }}>{Number(u.wasted).toLocaleString()} {u.unit_label}</td>
                  <td style={{ ...td, fontWeight: "bold" }}>{Number(u.used).toLocaleString()} {u.unit_label}</td>
                  <td style={{ ...td, color: "#fb923c" }}>{money(u.cost)} ج.م</td>
                </tr>
              ))}
              {usage.length === 0 && <tr><td style={td} colSpan={5}>لا يوجد استهلاك في هذه الفترة.</td></tr>}
            </tbody>
          </table>
        </Section>
      </div>
    </div>
  );
};
