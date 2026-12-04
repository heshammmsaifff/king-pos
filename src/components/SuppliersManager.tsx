import React, { useState, useEffect, useCallback } from "react";
import toast from "react-hot-toast";
import * as api from "../lib/api";

interface SuppliersManagerProps {
  cashierName: string;
}

export const SuppliersManager: React.FC<SuppliersManagerProps> = ({ cashierName }) => {
  const [suppliers, setSuppliers] = useState<api.Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [onlyWithBalance, setOnlyWithBalance] = useState(false);

  // Add/Edit supplier form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [openingBalance, setOpeningBalance] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // Purchase / Payment modal state
  const [txModal, setTxModal] = useState<{
    kind: "purchase" | "payment";
    supplier: api.Supplier;
  } | null>(null);
  const [txAmount, setTxAmount] = useState("");
  const [txPaid, setTxPaid] = useState("");
  const [txDesc, setTxDesc] = useState("");
  const [txSubmitting, setTxSubmitting] = useState(false);

  // Ledger modal state
  const [ledgerSupplier, setLedgerSupplier] = useState<api.Supplier | null>(null);
  const [ledgerRows, setLedgerRows] = useState<api.SupplierTransaction[]>([]);
  const [ledgerLoading, setLedgerLoading] = useState(false);

  const loadSuppliers = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.listSuppliers();
      setSuppliers(list);
    } catch (e: any) {
      toast.error("تعذر تحميل قائمة التجار: " + (e?.message || String(e)));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSuppliers();
  }, [loadSuppliers]);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setPhone("");
    setOpeningBalance("");
    setNotes("");
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("يرجى إدخال اسم التاجر / المورد");
      return;
    }
    const ob = parseFloat(openingBalance) || 0;
    if (ob < 0) {
      toast.error("الرصيد الافتتاحي لا يمكن أن يكون سالباً");
      return;
    }
    setSaving(true);
    try {
      await api.saveSupplier({
        id: editingId ?? "",
        name: name.trim(),
        phone: phone.trim(),
        notes: notes.trim(),
        openingBalance: ob,
      });
      toast.success(editingId ? "تم تحديث بيانات التاجر" : "تمت إضافة التاجر بنجاح");
      resetForm();
      await loadSuppliers();
    } catch (err: any) {
      toast.error(err?.message || String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleEditClick = (s: api.Supplier) => {
    setEditingId(s.id);
    setName(s.name);
    setPhone(s.phone || "");
    setOpeningBalance(s.opening_balance ? String(s.opening_balance) : "");
    setNotes(s.notes || "");
  };

  const handleDeleteSupplier = async (s: api.Supplier) => {
    if (!confirm(`هل أنت متأكد من حذف التاجر "${s.name}"؟ سيتم حذف سجل معاملاته أيضاً.`)) return;
    try {
      await api.deleteSupplier(s.id);
      toast.success("تم حذف التاجر");
      if (editingId === s.id) resetForm();
      await loadSuppliers();
    } catch (err: any) {
      toast.error(err?.message || String(err));
    }
  };

  const openTxModal = (kind: "purchase" | "payment", supplier: api.Supplier) => {
    setTxModal({ kind, supplier });
    setTxAmount("");
    setTxPaid("");
    setTxDesc("");
  };

  const handleSubmitTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txModal) return;
    const amount = parseFloat(txAmount) || 0;
    const paid = txModal.kind === "purchase" ? (parseFloat(txPaid) || 0) : amount;

    if (amount <= 0) {
      toast.error("يرجى إدخال مبلغ صحيح أكبر من صفر");
      return;
    }
    if (txModal.kind === "purchase" && paid < 0) {
      toast.error("المبلغ المدفوع لا يمكن أن يكون سالباً");
      return;
    }
    if (txModal.kind === "purchase" && paid > amount) {
      toast.error("المبلغ المدفوع في الفاتورة أكبر من قيمة البضاعة! لتسديد دين سابق استخدم زر «سداد دفعة».");
      return;
    }

    setTxSubmitting(true);
    try {
      await api.addSupplierTransaction({
        supplierId: txModal.supplier.id,
        kind: txModal.kind,
        amount,
        paidAmount: paid,
        description: txDesc.trim() || (txModal.kind === "purchase" ? "توريد بضاعة" : "سداد دفعة"),
        cashier: cashierName,
      });
      toast.success(txModal.kind === "purchase" ? "تم تسجيل فاتورة البضاعة" : "تم تسجيل الدفعة للتاجر");
      setTxModal(null);
      await loadSuppliers();
    } catch (err: any) {
      toast.error(err?.message || String(err));
    } finally {
      setTxSubmitting(false);
    }
  };

  const openLedger = async (s: api.Supplier) => {
    setLedgerSupplier(s);
    setLedgerLoading(true);
    try {
      const rows = await api.getSupplierTransactions(s.id);
      setLedgerRows(rows);
    } catch (err: any) {
      toast.error("تعذر تحميل كشف الحساب: " + (err?.message || String(err)));
    } finally {
      setLedgerLoading(false);
    }
  };

  const handleDeleteTx = async (txId: string) => {
    if (!ledgerSupplier) return;
    if (!confirm("هل تريد حذف هذه الحركة من حساب التاجر؟ سيتم إعادة حساب الرصيد تلقائياً.")) return;
    try {
      await api.deleteSupplierTransaction(txId);
      toast.success("تم حذف الحركة");
      await loadSuppliers();
      const rows = await api.getSupplierTransactions(ledgerSupplier.id);
      setLedgerRows(rows);
      const updated = (await api.listSuppliers()).find((x) => x.id === ledgerSupplier.id);
      if (updated) setLedgerSupplier(updated);
    } catch (err: any) {
      toast.error(err?.message || String(err));
    }
  };

  const filtered = suppliers.filter((s) => {
    if (onlyWithBalance && s.balance <= 0.005) return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return s.name.toLowerCase().includes(q) || (s.phone || "").toLowerCase().includes(q);
  });

  const totals = suppliers.reduce(
    (acc, s) => {
      acc.purchases += s.total_purchases;
      acc.paid += s.total_paid;
      acc.balance += s.balance;
      return acc;
    },
    { purchases: 0, paid: 0, balance: 0 }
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

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
      {/* Summary KPIs */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(150px, 1fr))", gap: "12px" }}>
        <div style={{ padding: "14px", borderRadius: "10px", backgroundColor: "var(--bg-tertiary)", border: "1px solid var(--border-color)" }}>
          <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>عدد التجار</div>
          <div style={{ fontSize: "1.4rem", fontWeight: 900, marginTop: "4px" }}>{suppliers.length}</div>
        </div>
        <div style={{ padding: "14px", borderRadius: "10px", backgroundColor: "var(--bg-tertiary)", border: "1px solid var(--border-color)" }}>
          <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>إجمالي البضائع الواردة</div>
          <div style={{ fontSize: "1.4rem", fontWeight: 900, marginTop: "4px", color: "var(--accent-color)" }}>
            {totals.purchases.toFixed(2)} ج.م
          </div>
        </div>
        <div style={{ padding: "14px", borderRadius: "10px", backgroundColor: "var(--bg-tertiary)", border: "1px solid var(--border-color)" }}>
          <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>إجمالي المدفوع للتجار</div>
          <div style={{ fontSize: "1.4rem", fontWeight: 900, marginTop: "4px", color: "var(--success-color)" }}>
            {totals.paid.toFixed(2)} ج.م
          </div>
        </div>
        <div style={{ padding: "14px", borderRadius: "10px", backgroundColor: totals.balance > 0 ? "rgba(239, 68, 68, 0.08)" : "var(--bg-tertiary)", border: `1px solid ${totals.balance > 0 ? "var(--danger-color)" : "var(--border-color)"}` }}>
          <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>إجمالي المتبقي علينا للتجار</div>
          <div style={{ fontSize: "1.4rem", fontWeight: 900, marginTop: "4px", color: totals.balance > 0 ? "var(--danger-color)" : "var(--success-color)" }}>
            {totals.balance.toFixed(2)} ج.م
          </div>
        </div>
      </div>

      {/* Main 2-column layout */}
      <div style={{ display: "grid", gridTemplateColumns: "330px 1fr", gap: "20px", alignItems: "start" }}>
        {/* Left: Add / Edit Supplier Form */}
        <div style={{ backgroundColor: "var(--bg-tertiary)", padding: "18px", borderRadius: "12px", border: "1px solid var(--border-color)" }}>
          <h4 style={{ fontWeight: "bold", marginBottom: "14px", fontSize: "1.05rem" }}>
            {editingId ? "✏️ تعديل بيانات تاجر" : "➕ إضافة تاجر / مورد جديد"}
          </h4>
          <form onSubmit={handleSaveSupplier} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
              <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>اسم التاجر / الشركة:</label>
              <input
                type="text"
                className="search-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثال: شركة النور للخامات..."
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
              <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>حساب سابق / رصيد افتتاحي للتاجر (ج.م):</label>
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
                placeholder="نوع الخامات أو العنوان..."
                style={{ padding: "8px 12px" }}
              />
            </div>

            <div style={{ display: "flex", gap: "8px", marginTop: "4px" }}>
              <button type="submit" className="btn-primary" disabled={saving} style={{ flex: 1 }}>
                {saving ? "جاري الحفظ..." : editingId ? "حفظ التعديلات" : "إضافة التاجر"}
              </button>
              {editingId && (
                <button type="button" className="btn-secondary" onClick={resetForm}>
                  إلغاء
                </button>
              )}
            </div>
          </form>
        </div>

        {/* Right: Suppliers List */}
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
            <input
              type="text"
              className="search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث باسم التاجر أو رقم الهاتف..."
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
              لا يوجد تجار مطابقون للبحث.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {filtered.map((s) => (
                <div
                  key={s.id}
                  style={{
                    padding: "14px 16px",
                    borderRadius: "10px",
                    backgroundColor: "var(--bg-tertiary)",
                    border: `1px solid ${s.balance > 0.005 ? "rgba(239, 68, 68, 0.35)" : "var(--border-color)"}`,
                    display: "flex",
                    flexDirection: "column",
                    gap: "10px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", flexWrap: "wrap" }}>
                    <div>
                      <div style={{ fontWeight: 900, fontSize: "1.05rem" }}>{s.name}</div>
                      <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)", display: "flex", gap: "12px", marginTop: "3px" }}>
                        {s.phone && <span>📞 {s.phone}</span>}
                        {s.notes && <span>📝 {s.notes}</span>}
                        {s.opening_balance > 0 && <span>رصيد سابق: {s.opening_balance.toFixed(2)} ج.م</span>}
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: "16px", alignItems: "center", flexWrap: "wrap" }}>
                      <div style={{ textAlign: "center" }}>
                        <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>المشتريات</div>
                        <div style={{ fontWeight: "bold", fontSize: "0.95rem" }}>{s.total_purchases.toFixed(2)}</div>
                      </div>
                      <div style={{ textAlign: "center" }}>
                        <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>المدفوع</div>
                        <div style={{ fontWeight: "bold", fontSize: "0.95rem", color: "var(--success-color)" }}>{s.total_paid.toFixed(2)}</div>
                      </div>
                      <div style={{ textAlign: "center", padding: "6px 12px", borderRadius: "8px", backgroundColor: s.balance > 0.005 ? "rgba(239, 68, 68, 0.12)" : "rgba(16, 185, 129, 0.12)" }}>
                        <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>المتبقي للتاجر</div>
                        <div style={{ fontWeight: 900, fontSize: "1.05rem", color: s.balance > 0.005 ? "var(--danger-color)" : "var(--success-color)" }}>
                          {s.balance.toFixed(2)} ج.م
                        </div>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", borderTop: "1px dashed var(--border-color)", paddingTop: "10px" }}>
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ padding: "6px 12px", fontSize: "0.85rem" }}
                      onClick={() => openTxModal("purchase", s)}
                    >
                      📦 تنزيل بضاعة
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "6px 12px", fontSize: "0.85rem", borderColor: "var(--success-color)", color: "var(--success-color)" }}
                      onClick={() => openTxModal("payment", s)}
                    >
                      💵 سداد دفعة
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "6px 12px", fontSize: "0.85rem" }}
                      onClick={() => openLedger(s)}
                    >
                      📜 كشف الحساب
                    </button>
                    <div style={{ flex: 1 }} />
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "6px 10px", fontSize: "0.82rem" }}
                      onClick={() => handleEditClick(s)}
                    >
                      ✏️ تعديل
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "6px 10px", fontSize: "0.82rem", color: "var(--danger-color)", borderColor: "var(--danger-color)" }}
                      onClick={() => handleDeleteSupplier(s)}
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

      {/* Purchase / Payment Modal */}
      {txModal && (
        <div className="modal-overlay" onClick={() => setTxModal(null)}>
          <div className="modal-content" style={{ maxWidth: "460px" }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                {txModal.kind === "purchase" ? `📦 تنزيل بضاعة من: ${txModal.supplier.name}` : `💵 سداد دفعة للتاجر: ${txModal.supplier.name}`}
              </h3>
              <button className="modal-close" onClick={() => setTxModal(null)}>×</button>
            </div>
            <form onSubmit={handleSubmitTx}>
              <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <div style={{ padding: "10px 12px", borderRadius: "8px", backgroundColor: "var(--bg-tertiary)", display: "flex", justifyContent: "space-between", fontSize: "0.9rem" }}>
                  <span>الرصيد المتبقي الحالي للتاجر:</span>
                  <strong style={{ color: txModal.supplier.balance > 0 ? "var(--danger-color)" : "var(--success-color)" }}>
                    {txModal.supplier.balance.toFixed(2)} ج.م
                  </strong>
                </div>

                {txModal.kind === "purchase" ? (
                  <>
                    <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                      <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>وصف البضاعة / الفاتورة:</label>
                      <input
                        type="text"
                        className="search-input"
                        value={txDesc}
                        onChange={(e) => setTxDesc(e.target.value)}
                        placeholder="مثال: رول بانر + فينيل..."
                        autoFocus
                        style={{ padding: "9px 12px" }}
                      />
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                      <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>إجمالي قيمة البضاعة (ج.م):</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="search-input"
                        value={txAmount}
                        onChange={(e) => setTxAmount(e.target.value)}
                        placeholder="0.00"
                        style={{ padding: "9px 12px", fontWeight: "bold" }}
                      />
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                      <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>المبلغ المدفوع للتاجر الآن (ج.م):</label>
                      <div style={{ display: "flex", gap: "8px" }}>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          className="search-input"
                          value={txPaid}
                          onChange={(e) => setTxPaid(e.target.value)}
                          placeholder="0 = آجل بالكامل"
                          style={{ flex: 1, padding: "9px 12px", fontWeight: "bold" }}
                        />
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: "6px 10px", fontSize: "0.8rem" }}
                          onClick={() => setTxPaid(txAmount || "0")}
                        >
                          دفع كامل
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: "6px 10px", fontSize: "0.8rem" }}
                          onClick={() => setTxPaid("0")}
                        >
                          آجل (0)
                        </button>
                      </div>
                    </div>
                    {(parseFloat(txAmount) || 0) > 0 && (
                      <div style={{ padding: "10px 12px", borderRadius: "8px", backgroundColor: "rgba(245, 158, 11, 0.1)", border: "1px dashed var(--warning-color)", display: "flex", justifyContent: "space-between", fontWeight: "bold" }}>
                        <span>المتبقي من هذه الفاتورة:</span>
                        <span>{Math.max(0, (parseFloat(txAmount) || 0) - (parseFloat(txPaid) || 0)).toFixed(2)} ج.م</span>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                      <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>المبلغ المدفوع للتاجر (ج.م):</label>
                      <div style={{ display: "flex", gap: "8px" }}>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          className="search-input"
                          value={txAmount}
                          onChange={(e) => setTxAmount(e.target.value)}
                          placeholder="0.00"
                          autoFocus
                          style={{ flex: 1, padding: "9px 12px", fontWeight: "bold" }}
                        />
                        {txModal.supplier.balance > 0 && (
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: "6px 10px", fontSize: "0.8rem" }}
                            onClick={() => setTxAmount(txModal.supplier.balance.toFixed(2))}
                          >
                            سداد المتبقي
                          </button>
                        )}
                      </div>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                      <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>بيان / ملاحظة (اختياري):</label>
                      <input
                        type="text"
                        className="search-input"
                        value={txDesc}
                        onChange={(e) => setTxDesc(e.target.value)}
                        placeholder="مثال: دفعة تحت الحساب..."
                        style={{ padding: "9px 12px" }}
                      />
                    </div>
                  </>
                )}
              </div>
              <div className="modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setTxModal(null)}>إلغاء</button>
                <button type="submit" className="btn-primary" disabled={txSubmitting}>
                  {txSubmitting ? "جاري الحفظ..." : "حفظ الحركة"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Supplier Ledger Modal */}
      {ledgerSupplier && (
        <div className="modal-overlay" onClick={() => setLedgerSupplier(null)}>
          <div className="modal-content" style={{ maxWidth: "680px", maxHeight: "85vh", display: "flex", flexDirection: "column" }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">📜 كشف حساب التاجر: {ledgerSupplier.name}</h3>
              <button className="modal-close" onClick={() => setLedgerSupplier(null)}>×</button>
            </div>
            <div className="modal-body" style={{ overflowY: "auto" }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "8px", marginBottom: "14px", padding: "10px", borderRadius: "8px", backgroundColor: "var(--bg-tertiary)" }}>
                <div>
                  <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>رصيد سابق</div>
                  <div style={{ fontWeight: "bold" }}>{ledgerSupplier.opening_balance.toFixed(2)}</div>
                </div>
                <div>
                  <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>إجمالي البضائع</div>
                  <div style={{ fontWeight: "bold" }}>{ledgerSupplier.total_purchases.toFixed(2)}</div>
                </div>
                <div>
                  <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>إجمالي المدفوع</div>
                  <div style={{ fontWeight: "bold", color: "var(--success-color)" }}>{ledgerSupplier.total_paid.toFixed(2)}</div>
                </div>
                <div>
                  <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>المتبقي له</div>
                  <div style={{ fontWeight: 900, color: ledgerSupplier.balance > 0 ? "var(--danger-color)" : "var(--success-color)" }}>
                    {ledgerSupplier.balance.toFixed(2)} ج.م
                  </div>
                </div>
              </div>

              {ledgerLoading ? (
                <div style={{ textAlign: "center", padding: "24px" }}>جاري تحميل كشف الحساب...</div>
              ) : ledgerRows.length === 0 ? (
                <div style={{ textAlign: "center", padding: "24px", color: "var(--text-secondary)" }}>لا توجد حركات مسجلة لهذا التاجر.</div>
              ) : (
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
                  <thead>
                    <tr style={{ borderBottom: "1px solid var(--border-color)", color: "var(--text-secondary)", textAlign: "right" }}>
                      <th style={{ padding: "8px 6px" }}>التاريخ</th>
                      <th style={{ padding: "8px 6px" }}>النوع</th>
                      <th style={{ padding: "8px 6px" }}>البيان</th>
                      <th style={{ padding: "8px 6px" }}>قيمة البضاعة</th>
                      <th style={{ padding: "8px 6px" }}>المدفوع</th>
                      <th style={{ padding: "8px 6px" }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledgerRows.map((row) => (
                      <tr key={row.id} style={{ borderBottom: "1px solid var(--border-color)" }}>
                        <td style={{ padding: "8px 6px", fontSize: "0.8rem", color: "var(--text-secondary)" }}>{fmtDate(row.created_at)}</td>
                        <td style={{ padding: "8px 6px", fontWeight: "bold", color: row.kind === "purchase" ? "var(--warning-color)" : "var(--success-color)" }}>
                          {row.kind === "purchase" ? "توريد بضاعة" : "سداد دفعة"}
                        </td>
                        <td style={{ padding: "8px 6px" }}>{row.description || "—"}</td>
                        <td style={{ padding: "8px 6px", fontWeight: "bold" }}>
                          {row.kind === "purchase" ? `${row.amount.toFixed(2)}` : "—"}
                        </td>
                        <td style={{ padding: "8px 6px", fontWeight: "bold", color: "var(--success-color)" }}>
                          {row.paid_amount > 0 ? `${row.paid_amount.toFixed(2)}` : "0.00"}
                        </td>
                        <td style={{ padding: "8px 6px", textAlign: "left" }}>
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: "3px 8px", fontSize: "0.75rem", color: "var(--danger-color)", borderColor: "var(--danger-color)" }}
                            onClick={() => handleDeleteTx(row.id)}
                          >
                            حذف
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn-primary" onClick={() => setLedgerSupplier(null)}>إغلاق</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
