import React, { useState, useEffect, useCallback } from "react";
import toast from "react-hot-toast";
import * as api from "../lib/api";

interface CustomersPanelProps {
  cashierName: string;
  activeShiftId?: string | null;
  onCustomersChanged?: (updatedShift?: any) => void;
}

const PAY_METHODS: { key: api.PaymentMethod; label: string }[] = [
  { key: "cash", label: "نقدي" },
  { key: "visa", label: "فيزا" },
  { key: "instapay", label: "انستا باي" },
  { key: "vodafone_cash", label: "فودافون كاش" },
];

export const CustomersPanel: React.FC<CustomersPanelProps> = ({
  cashierName,
  activeShiftId,
  onCustomersChanged,
}) => {
  const [customers, setCustomers] = useState<api.Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [onlyWithBalance, setOnlyWithBalance] = useState(false);

  // Add/Edit form
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [openingBalance, setOpeningBalance] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // Payment modal
  const [payCustomer, setPayCustomer] = useState<api.Customer | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<api.PaymentMethod>("cash");
  const [payNote, setPayNote] = useState("");
  const [paySubmitting, setPaySubmitting] = useState(false);

  // Ledger modal
  const [ledgerData, setLedgerData] = useState<api.CustomerLedger | null>(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.listCustomers();
      setCustomers(list);
    } catch (err: any) {
      toast.error("تعذر تحميل قائمة العملاء: " + (err?.message || String(err)));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setPhone("");
    setOpeningBalance("");
    setNotes("");
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("يرجى إدخال اسم العميل");
      return;
    }
    const ob = parseFloat(openingBalance) || 0;
    if (ob < 0) {
      toast.error("الرصيد الافتتاحي لا يمكن أن يكون سالباً");
      return;
    }
    setSaving(true);
    try {
      await api.saveCustomer({
        id: editingId ?? "",
        name: name.trim(),
        phone: phone.trim(),
        notes: notes.trim(),
        openingBalance: ob,
      });
      toast.success(editingId ? "تم تحديث بيانات العميل" : "تمت إضافة العميل بنجاح");
      resetForm();
      await loadCustomers();
      onCustomersChanged?.();
    } catch (err: any) {
      toast.error(err?.message || String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (c: api.Customer) => {
    setEditingId(c.id);
    setName(c.name);
    setPhone(c.phone || "");
    setOpeningBalance(c.opening_balance ? String(c.opening_balance) : "");
    setNotes(c.notes || "");
  };

  const handleDelete = async (c: api.Customer) => {
    if (!confirm(`هل أنت متأكد من حذف العميل "${c.name}"؟`)) return;
    try {
      await api.deleteCustomer(c.id);
      toast.success("تم حذف العميل");
      if (editingId === c.id) resetForm();
      await loadCustomers();
      onCustomersChanged?.();
    } catch (err: any) {
      toast.error(err?.message || String(err));
    }
  };

  const openPayModal = (c: api.Customer) => {
    setPayCustomer(c);
    setPayAmount(c.balance > 0 ? c.balance.toFixed(2) : "");
    setPayMethod("cash");
    setPayNote("");
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payCustomer) return;
    const amt = parseFloat(payAmount) || 0;
    if (amt <= 0) {
      toast.error("يرجى إدخال مبلغ صحيح أكبر من صفر");
      return;
    }
    setPaySubmitting(true);
    try {
      const res = await api.addCustomerPayment({
        customerId: payCustomer.id,
        amount: amt,
        paymentMethod: payMethod,
        note: payNote.trim() || "سداد من الحساب",
        cashier: cashierName,
        shiftId: activeShiftId ?? null,
      });
      toast.success("تم تسجيل الدفعة للعميل بنجاح");
      setPayCustomer(null);
      await loadCustomers();
      onCustomersChanged?.(res.updated_shift);
    } catch (err: any) {
      toast.error(err?.message || String(err));
    } finally {
      setPaySubmitting(false);
    }
  };

  const openLedger = async (c: api.Customer) => {
    setLedgerLoading(true);
    try {
      const data = await api.getCustomerLedger(c.id);
      setLedgerData(data);
    } catch (err: any) {
      toast.error("تعذر تحميل كشف حساب العميل: " + (err?.message || String(err)));
    } finally {
      setLedgerLoading(false);
    }
  };

  const handleDeletePayment = async (paymentId: string) => {
    if (!ledgerData) return;
    if (!confirm("هل تريد حذف هذه الدفعة؟ سيتم إعادة حساب رصيد العميل.")) return;
    try {
      await api.deleteCustomerPayment(paymentId);
      toast.success("تم حذف الدفعة");
      await loadCustomers();
      const updated = await api.getCustomerLedger(ledgerData.customer.id);
      setLedgerData(updated);
      onCustomersChanged?.();
    } catch (err: any) {
      toast.error(err?.message || String(err));
    }
  };

  const filtered = customers.filter((c) => {
    if (onlyWithBalance && c.balance <= 0.005) return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return c.name.toLowerCase().includes(q) || (c.phone || "").toLowerCase().includes(q);
  });

  const totals = customers.reduce(
    (acc, c) => {
      acc.billed += c.total_billed;
      acc.paid += c.total_paid;
      acc.balance += c.balance;
      return acc;
    },
    { billed: 0, paid: 0, balance: 0 }
  );

  const fmtDate = (iso: string) => {
    try {
      return new Date(iso).toLocaleString("ar-EG", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return iso;
    }
  };

  const payLabel = (m?: string | null) =>
    PAY_METHODS.find((x) => x.key === m)?.label || m || "نقدي";

  // Build combined chronological rows for ledger modal
  const ledgerRows = ledgerData
    ? [
        ...ledgerData.orders.map((o) => ({ type: "order" as const, date: o.created_at, item: o })),
        ...ledgerData.payments.map((p) => ({ type: "payment" as const, date: p.created_at, item: p })),
      ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    : [];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
      {/* Summary KPIs */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(140px, 1fr))", gap: "12px" }}>
        <div style={{ padding: "14px", borderRadius: "10px", backgroundColor: "var(--bg-tertiary)", border: "1px solid var(--border-color)" }}>
          <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>عدد العملاء</div>
          <div style={{ fontSize: "1.4rem", fontWeight: 900, marginTop: "4px" }}>{customers.length}</div>
        </div>
        <div style={{ padding: "14px", borderRadius: "10px", backgroundColor: "var(--bg-tertiary)", border: "1px solid var(--border-color)" }}>
          <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>إجمالي الفواتير</div>
          <div style={{ fontSize: "1.4rem", fontWeight: 900, marginTop: "4px", color: "var(--accent-color)" }}>
            {totals.billed.toFixed(2)} ج.م
          </div>
        </div>
        <div style={{ padding: "14px", borderRadius: "10px", backgroundColor: "var(--bg-tertiary)", border: "1px solid var(--border-color)" }}>
          <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>إجمالي المدفوع</div>
          <div style={{ fontSize: "1.4rem", fontWeight: 900, marginTop: "4px", color: "var(--success-color)" }}>
            {totals.paid.toFixed(2)} ج.م
          </div>
        </div>
        <div style={{ padding: "14px", borderRadius: "10px", backgroundColor: totals.balance > 0 ? "rgba(245, 158, 11, 0.08)" : "var(--bg-tertiary)", border: `1px solid ${totals.balance > 0 ? "var(--warning-color)" : "var(--border-color)"}` }}>
          <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>إجمالي المتبقي على العملاء</div>
          <div style={{ fontSize: "1.4rem", fontWeight: 900, marginTop: "4px", color: totals.balance > 0 ? "var(--warning-color)" : "var(--success-color)" }}>
            {totals.balance.toFixed(2)} ج.م
          </div>
        </div>
      </div>

      {/* Main 2-column layout */}
      <div style={{ display: "grid", gridTemplateColumns: "320px 1fr", gap: "20px", alignItems: "start" }}>
        {/* Left: Add / Edit Customer Form */}
        <div style={{ backgroundColor: "var(--bg-tertiary)", padding: "18px", borderRadius: "12px", border: "1px solid var(--border-color)" }}>
          <h4 style={{ fontWeight: "bold", marginBottom: "14px", fontSize: "1.05rem" }}>
            {editingId ? "✏️ تعديل بيانات عميل" : "➕ إضافة عميل جديد"}
          </h4>
          <form onSubmit={handleSaveCustomer} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
              <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>اسم العميل:</label>
              <input
                type="text"
                className="search-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثال: مكتب الإبداع / أ. أحمد..."
                style={{ padding: "8px 12px" }}
              />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
              <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>رقم الهاتف (اختياري):</label>
              <input
                type="text"
                className="search-input"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="010..."
                style={{ padding: "8px 12px" }}
              />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
              <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>حساب سابق / رصيد افتتاحي على العميل (ج.م):</label>
              <input
                type="number"
                step="0.01"
                min="0"
                className="search-input"
                value={openingBalance}
                onChange={(e) => setOpeningBalance(e.target.value)}
                placeholder="0.00"
                style={{ padding: "8px 12px" }}
              />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
              <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>ملاحظات (اختياري):</label>
              <input
                type="text"
                className="search-input"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="العنوان أو طبيعة الشغل..."
                style={{ padding: "8px 12px" }}
              />
            </div>

            <div style={{ display: "flex", gap: "8px", marginTop: "4px" }}>
              <button type="submit" className="btn-primary" disabled={saving} style={{ flex: 1 }}>
                {saving ? "جاري الحفظ..." : editingId ? "حفظ التعديلات" : "إضافة العميل"}
              </button>
              {editingId && (
                <button type="button" className="btn-secondary" onClick={resetForm}>
                  إلغاء
                </button>
              )}
            </div>
          </form>
        </div>

        {/* Right: Customers List */}
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
            <input
              type="text"
              className="search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث باسم العميل أو رقم الهاتف..."
              style={{ flex: 1, minWidth: "220px", padding: "9px 12px" }}
            />
            <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", fontSize: "0.9rem", padding: "8px 12px", borderRadius: "8px", backgroundColor: "var(--bg-tertiary)", border: "1px solid var(--border-color)" }}>
              <input
                type="checkbox"
                checked={onlyWithBalance}
                onChange={(e) => setOnlyWithBalance(e.target.checked)}
              />
              <span>عليهم متبقي فقط</span>
            </label>
          </div>

          {loading ? (
            <div style={{ padding: "30px", textAlign: "center", color: "var(--text-secondary)" }}>جاري التحميل...</div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: "36px", textAlign: "center", color: "var(--text-secondary)", backgroundColor: "var(--bg-tertiary)", borderRadius: "10px", border: "1px solid var(--border-color)" }}>
              لا يوجد عملاء مطابقون للبحث.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {filtered.map((c) => (
                <div
                  key={c.id}
                  style={{
                    padding: "14px 16px",
                    borderRadius: "10px",
                    backgroundColor: "var(--bg-tertiary)",
                    border: `1px solid ${c.balance > 0.005 ? "rgba(245, 158, 11, 0.4)" : "var(--border-color)"}`,
                    display: "flex",
                    flexDirection: "column",
                    gap: "10px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", flexWrap: "wrap" }}>
                    <div>
                      <div style={{ fontWeight: 900, fontSize: "1.05rem" }}>
                        {c.name}
                        <span style={{ fontSize: "0.78rem", color: "var(--text-secondary)", fontWeight: "normal", marginRight: "8px" }}>
                          ({c.orders_count} فاتورة)
                        </span>
                      </div>
                      <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)", display: "flex", gap: "12px", marginTop: "3px" }}>
                        {c.phone && <span>📞 {c.phone}</span>}
                        {c.notes && <span>📝 {c.notes}</span>}
                        {c.opening_balance > 0 && <span>رصيد سابق: {c.opening_balance.toFixed(2)} ج.م</span>}
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: "16px", alignItems: "center", flexWrap: "wrap" }}>
                      <div style={{ textAlign: "center" }}>
                        <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>الفواتير</div>
                        <div style={{ fontWeight: "bold", fontSize: "0.95rem" }}>{c.total_billed.toFixed(2)}</div>
                      </div>
                      <div style={{ textAlign: "center" }}>
                        <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>المدفوع</div>
                        <div style={{ fontWeight: "bold", fontSize: "0.95rem", color: "var(--success-color)" }}>{c.total_paid.toFixed(2)}</div>
                      </div>
                      <div style={{ textAlign: "center", padding: "6px 12px", borderRadius: "8px", backgroundColor: c.balance > 0.005 ? "rgba(245, 158, 11, 0.12)" : c.balance < -0.005 ? "rgba(59, 130, 246, 0.12)" : "rgba(16, 185, 129, 0.12)" }}>
                        <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>
                          {c.balance < -0.005 ? "له رصيد دائن" : "المتبقي عليه"}
                        </div>
                        <div style={{ fontWeight: 900, fontSize: "1.05rem", color: c.balance > 0.005 ? "var(--warning-color)" : c.balance < -0.005 ? "var(--accent-color)" : "var(--success-color)" }}>
                          {Math.abs(c.balance).toFixed(2)} ج.م
                        </div>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", borderTop: "1px dashed var(--border-color)", paddingTop: "10px" }}>
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ padding: "6px 12px", fontSize: "0.85rem", backgroundColor: "var(--success-color)" }}
                      onClick={() => openPayModal(c)}
                    >
                      💵 تحصيل دفعة
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "6px 12px", fontSize: "0.85rem" }}
                      onClick={() => openLedger(c)}
                    >
                      📜 كشف الحساب
                    </button>
                    <div style={{ flex: 1 }} />
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "6px 10px", fontSize: "0.82rem" }}
                      onClick={() => handleEdit(c)}
                    >
                      ✏️ تعديل
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "6px 10px", fontSize: "0.82rem", color: "var(--danger-color)", borderColor: "var(--danger-color)" }}
                      onClick={() => handleDelete(c)}
                    >
                      🗑️ حذف
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Customer Payment Modal */}
      {payCustomer && (
        <div className="modal-overlay" onClick={() => setPayCustomer(null)}>
          <div className="modal-content" style={{ maxWidth: "440px" }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">💵 تحصيل دفعة من: {payCustomer.name}</h3>
              <button className="modal-close" onClick={() => setPayCustomer(null)}>×</button>
            </div>
            <form onSubmit={handleSubmitPayment}>
              <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <div style={{ padding: "10px 12px", borderRadius: "8px", backgroundColor: "var(--bg-tertiary)", display: "flex", justifyContent: "space-between", fontSize: "0.9rem" }}>
                  <span>الرصيد المتبقي على العميل:</span>
                  <strong style={{ color: payCustomer.balance > 0 ? "var(--warning-color)" : "var(--success-color)" }}>
                    {payCustomer.balance.toFixed(2)} ج.م
                  </strong>
                </div>

                {activeShiftId && (
                  <div style={{ fontSize: "0.8rem", color: "var(--success-color)", backgroundColor: "rgba(16, 185, 129, 0.08)", padding: "8px 10px", borderRadius: "6px" }}>
                    ✓ سيتم إضافة المبلغ تلقائياً إلى تحصيلات الوردية المفتوحة.
                  </div>
                )}

                <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                  <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>طريقة التحصيل:</label>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
                    {PAY_METHODS.map((m) => (
                      <button
                        key={m.key}
                        type="button"
                        className={`method-btn ${payMethod === m.key ? "active" : ""}`}
                        onClick={() => setPayMethod(m.key)}
                        style={{ padding: "8px", fontSize: "0.85rem" }}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                  <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>المبلغ المدفوع (ج.م):</label>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      className="search-input"
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      placeholder="0.00"
                      autoFocus
                      style={{ flex: 1, padding: "9px 12px", fontWeight: "bold" }}
                    />
                    {payCustomer.balance > 0 && (
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: "6px 10px", fontSize: "0.8rem" }}
                        onClick={() => setPayAmount(payCustomer.balance.toFixed(2))}
                      >
                        كامل المتبقي
                      </button>
                    )}
                  </div>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                  <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>ملاحظة / بيان (اختياري):</label>
                  <input
                    type="text"
                    className="search-input"
                    value={payNote}
                    onChange={(e) => setPayNote(e.target.value)}
                    placeholder="مثال: سداد جزء من الحساب..."
                    style={{ padding: "9px 12px" }}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setPayCustomer(null)}>إلغاء</button>
                <button type="submit" className="btn-primary" disabled={paySubmitting}>
                  {paySubmitting ? "جاري الحفظ..." : "تسجيل التحصيل"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Customer Ledger Modal */}
      {(ledgerData || ledgerLoading) && (
        <div className="modal-overlay" onClick={() => setLedgerData(null)}>
          <div className="modal-content" style={{ maxWidth: "740px", maxHeight: "85vh", display: "flex", flexDirection: "column" }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                📜 كشف حساب العميل: {ledgerData?.customer.name || "..."}
              </h3>
              <button className="modal-close" onClick={() => setLedgerData(null)}>×</button>
            </div>
            <div className="modal-body" style={{ overflowY: "auto" }}>
              {ledgerLoading || !ledgerData ? (
                <div style={{ textAlign: "center", padding: "24px" }}>جاري تحميل كشف الحساب...</div>
              ) : (
                <>
                  {ledgerData.customer.opening_balance > 0 && (
                    <div style={{ marginBottom: "12px", padding: "8px 12px", borderRadius: "8px", backgroundColor: "var(--bg-tertiary)", fontSize: "0.88rem" }}>
                      رصيد سابق (افتتاحي): <strong>{ledgerData.customer.opening_balance.toFixed(2)} ج.م</strong>
                    </div>
                  )}

                  {ledgerRows.length === 0 ? (
                    <div style={{ textAlign: "center", padding: "24px", color: "var(--text-secondary)" }}>
                      لا توجد فواتير أو دفعات مسجلة لهذا العميل.
                    </div>
                  ) : (
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.86rem" }}>
                      <thead>
                        <tr style={{ borderBottom: "1px solid var(--border-color)", color: "var(--text-secondary)", textAlign: "right" }}>
                          <th style={{ padding: "8px 6px" }}>التاريخ</th>
                          <th style={{ padding: "8px 6px" }}>البيان</th>
                          <th style={{ padding: "8px 6px" }}>الطريقة</th>
                          <th style={{ padding: "8px 6px" }}>إجمالي الفاتورة</th>
                          <th style={{ padding: "8px 6px" }}>المدفوع</th>
                          <th style={{ padding: "8px 6px" }}>المتبقي</th>
                          <th style={{ padding: "8px 6px" }}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {ledgerRows.map((row) =>
                          row.type === "order" ? (
                            <tr key={`o-${row.item.id}`} style={{ borderBottom: "1px solid var(--border-color)" }}>
                              <td style={{ padding: "8px 6px", fontSize: "0.78rem", color: "var(--text-secondary)" }}>{fmtDate(row.item.created_at)}</td>
                              <td style={{ padding: "8px 6px", fontWeight: "bold" }}>فاتورة #{row.item.order_number}</td>
                              <td style={{ padding: "8px 6px" }}>{payLabel(row.item.payment_method)}</td>
                              <td style={{ padding: "8px 6px", fontWeight: "bold" }}>{row.item.total.toFixed(2)}</td>
                              <td style={{ padding: "8px 6px", color: "var(--success-color)", fontWeight: "bold" }}>{row.item.paid_amount.toFixed(2)}</td>
                              <td style={{ padding: "8px 6px", color: row.item.remaining_amount > 0 ? "var(--warning-color)" : "var(--text-secondary)", fontWeight: "bold" }}>
                                {row.item.remaining_amount.toFixed(2)}
                              </td>
                              <td style={{ padding: "8px 6px" }}></td>
                            </tr>
                          ) : (
                            <tr key={`p-${row.item.id}`} style={{ borderBottom: "1px solid var(--border-color)", backgroundColor: "rgba(16, 185, 129, 0.04)" }}>
                              <td style={{ padding: "8px 6px", fontSize: "0.78rem", color: "var(--text-secondary)" }}>{fmtDate(row.item.created_at)}</td>
                              <td style={{ padding: "8px 6px", fontWeight: "bold", color: "var(--success-color)" }}>
                                سداد دفعة {row.item.note ? `(${row.item.note})` : ""}
                              </td>
                              <td style={{ padding: "8px 6px" }}>{payLabel(row.item.payment_method)}</td>
                              <td style={{ padding: "8px 6px" }}>—</td>
                              <td style={{ padding: "8px 6px", color: "var(--success-color)", fontWeight: 900 }}>{row.item.amount.toFixed(2)}</td>
                              <td style={{ padding: "8px 6px" }}>—</td>
                              <td style={{ padding: "8px 6px", textAlign: "left" }}>
                                <button
                                  type="button"
                                  className="btn-secondary"
                                  style={{ padding: "3px 8px", fontSize: "0.75rem", color: "var(--danger-color)", borderColor: "var(--danger-color)" }}
                                  onClick={() => handleDeletePayment(row.item.id)}
                                >
                                  حذف
                                </button>
                              </td>
                            </tr>
                          )
                        )}
                      </tbody>
                    </table>
                  )}
                </>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn-primary" onClick={() => setLedgerData(null)}>إغلاق</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
