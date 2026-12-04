import React, { useState, useEffect } from "react";
import toast from "react-hot-toast";
import * as api from "../lib/api";
import { PaymentMethod } from "../lib/api";

/** One cart line, needed to enforce per-product minimum prices on a discount. */
interface DiscountItem {
  price: number;
  minPrice: number;
  quantity: number;
}

interface PaymentModalProps {
  /** Items subtotal (before discount/tax). */
  subtotal: number;
  taxEnabled: boolean;
  taxRate: number;
  /** Cart lines with their per-product minimum price (discount floor). */
  items?: DiscountItem[];
  customers?: api.Customer[];
  onCustomerAdded?: () => void;
  onClose: () => void;
  onPrintCopyWithOverrides?: (discountPercent: number) => void;
  onPaymentComplete: (
    method: PaymentMethod,
    amountReceived: number,
    change: number,
    printReceipt: boolean,
    discountPercent: number,
    customerId?: string | null,
    paidAmount?: number
  ) => void;
}

const METHODS: { key: PaymentMethod; label: string }[] = [
  { key: "cash", label: "نقدي" },
  { key: "visa", label: "فيزا" },
  { key: "instapay", label: "انستا باي" },
  { key: "vodafone_cash", label: "فودافون كاش" },
];

export const PaymentModal: React.FC<PaymentModalProps> = ({
  subtotal,
  taxEnabled,
  taxRate,
  items = [],
  customers = [],
  onCustomerAdded,
  onClose,
  onPrintCopyWithOverrides,
  onPaymentComplete,
}) => {
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [printReceipt, setPrintReceipt] = useState<boolean>(true);
  const [discountInput, setDiscountInput] = useState<string>("");

  // Optional customer account & partial/credit payment state
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("");
  const [customerSearch, setCustomerSearch] = useState<string>("");
  const [showQuickAdd, setShowQuickAdd] = useState<boolean>(false);
  const [quickName, setQuickName] = useState<string>("");
  const [quickPhone, setQuickPhone] = useState<string>("");
  const [quickSaving, setQuickSaving] = useState<boolean>(false);
  const [paidOnOrder, setPaidOnOrder] = useState<number>(0);
  const [paidTouched, setPaidTouched] = useState<boolean>(false);

  // Discount % off the items subtotal; tax applies to the discounted amount.
  const discountPercent = Math.min(100, Math.max(0, parseFloat(discountInput) || 0));
  const discountAmount = subtotal * (discountPercent / 100);
  const taxable = Math.max(0, subtotal - discountAmount);
  const tax = taxEnabled ? taxable * (taxRate / 100) : 0;
  const effectiveTotal = taxable + tax;

  const selectedCustomer = customers.find((c) => c.id === selectedCustomerId) || null;
  const actualPaid = selectedCustomer
    ? Math.min(effectiveTotal, Math.max(0, paidOnOrder))
    : effectiveTotal;
  const remainingOnBill = Math.max(0, effectiveTotal - actualPaid);

  // Largest discount % allowed given each product's minimum price floor. A
  // product with min_price = P and price = X allows at most (1 - P/X) * 100.
  const maxAllowedDiscount = items.reduce((max, it) => {
    if (it.minPrice > 0 && it.price > 0) {
      const cap = Math.max(0, (1 - it.minPrice / it.price) * 100);
      return Math.min(max, cap);
    }
    return max;
  }, 100);
  const discountBlocked = discountPercent > maxAllowedDiscount + 0.001;

  const [amountReceived, setAmountReceived] = useState<number>(effectiveTotal);
  const [change, setChange] = useState<number>(0);

  useEffect(() => {
    if (!paidTouched) {
      setPaidOnOrder(effectiveTotal);
    }
  }, [effectiveTotal, paidTouched]);

  useEffect(() => {
    if (!selectedCustomerId) {
      setPaidOnOrder(effectiveTotal);
      setPaidTouched(false);
    }
  }, [selectedCustomerId, effectiveTotal]);

  useEffect(() => {
    if (method !== "cash") {
      setAmountReceived(actualPaid);
      setChange(0);
    } else {
      const ch = amountReceived - actualPaid;
      setChange(ch > 0 ? ch : 0);
    }
  }, [amountReceived, actualPaid, method]);

  // Keep tendered cash matched to actualPaid when actualPaid changes (e.g. toggling credit)
  useEffect(() => {
    setAmountReceived(actualPaid);
  }, [actualPaid]);

  const handleQuickAddCustomer = async () => {
    if (!quickName.trim()) {
      toast.error("يرجى إدخال اسم العميل");
      return;
    }
    setQuickSaving(true);
    try {
      const newId = await api.saveCustomer({
        name: quickName.trim(),
        phone: quickPhone.trim(),
      });
      toast.success("تمت إضافة العميل واختياره");
      setShowQuickAdd(false);
      setQuickName("");
      setQuickPhone("");
      setSelectedCustomerId(newId);
      onCustomerAdded?.();
    } catch (e: any) {
      toast.error(e?.message || String(e));
    } finally {
      setQuickSaving(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (discountBlocked) {
      toast.error(
        `الخصم مرفوض: الحد الأقصى المسموح لهذه الفاتورة هو ${maxAllowedDiscount.toFixed(0)}%`
      );
      return;
    }
    if (!selectedCustomer && method === "cash" && amountReceived < effectiveTotal) {
      toast.error("المبلغ المدفوع أقل من قيمة الفاتورة!");
      return;
    }
    if (selectedCustomer && paidOnOrder > effectiveTotal + 0.005) {
      toast.error("المبلغ المدفوع على الفاتورة لا يمكن أن يتجاوز إجمالي الفاتورة! لتسديد دين سابق استخدم شاشة العملاء.");
      return;
    }
    if (selectedCustomer && method === "cash" && actualPaid > 0 && amountReceived < actualPaid - 0.005) {
      toast.error("المبلغ المستلم من العميل أقل من المبلغ المطلوب دفعه الآن!");
      return;
    }
    onPaymentComplete(
      method,
      method === "cash" ? amountReceived : actualPaid,
      change,
      printReceipt,
      discountPercent,
      selectedCustomer ? selectedCustomer.id : null,
      actualPaid
    );
  };

  const getQuickCashSuggestions = () => {
    const suggestions = [actualPaid];
    [10, 20, 50, 100, 200, 500].forEach((amt) => {
      if (amt > actualPaid && suggestions.indexOf(amt) === -1) suggestions.push(amt);
    });
    return suggestions.sort((a, b) => a - b).slice(0, 5);
  };

  const filteredCustomers = customers.filter((c) => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return true;
    return c.name.toLowerCase().includes(q) || (c.phone || "").toLowerCase().includes(q);
  });

  const sumRow = (label: string, value: string, color?: string, bold?: boolean) => (
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: bold ? "1.05rem" : "0.9rem", fontWeight: bold ? 900 : 400, color: color || "var(--text-primary)", padding: "2px 0" }}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">شاشة الدفع</h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {/* Discount input */}
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "6px" }}>
              <label style={{ fontSize: "0.9rem", fontWeight: "bold", whiteSpace: "nowrap" }}>خصم (%):</label>
              <input
                type="number"
                step="1"
                min="0"
                max="100"
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
                placeholder="0"
                style={{ flex: 1, padding: "9px 12px", borderRadius: "8px", border: `1px solid ${discountBlocked ? "var(--danger-color)" : "var(--border-color)"}`, backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)", fontSize: "1rem", fontWeight: "bold" }}
              />
              {discountPercent > 0 && !discountBlocked && (
                <span style={{ fontSize: "0.85rem", color: "var(--danger-color)", fontWeight: "bold", whiteSpace: "nowrap" }}>
                  -{discountAmount.toFixed(2)} ج.م
                </span>
              )}
            </div>
            {discountBlocked && (
              <div style={{ fontSize: "0.8rem", color: "var(--danger-color)", fontWeight: "bold", marginBottom: "10px" }}>
                ⚠️ الحد الأقصى للخصم على هذه الفاتورة {maxAllowedDiscount.toFixed(0)}% (بسبب حد أدنى لسعر أحد المنتجات).
              </div>
            )}

            {/* Bill breakdown */}
            <div className="payment-summary" style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
              {sumRow("المجموع الفرعي:", `${subtotal.toFixed(2)} ج.م`)}
              {discountPercent > 0 && !discountBlocked && sumRow(`الخصم (${discountPercent}%):`, `-${discountAmount.toFixed(2)} ج.م`, "var(--danger-color)")}
              {taxEnabled && sumRow(`الضريبة (${taxRate}%):`, `${tax.toFixed(2)} ج.م`)}
              <div style={{ borderTop: "1px dashed var(--border-color)", margin: "4px 0" }} />
              {sumRow("الإجمالي المطلوب:", `${effectiveTotal.toFixed(2)} ج.م`, "var(--success-color)", true)}
            </div>

            {/* Optional Customer Selector */}
            <div style={{ marginTop: "12px", padding: "10px 12px", borderRadius: "10px", backgroundColor: "var(--bg-primary)", border: "1px solid var(--border-color)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                <label style={{ fontSize: "0.86rem", fontWeight: "bold" }}>العميل (اختياري — للحساب والآجل):</label>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: "3px 9px", fontSize: "0.78rem" }}
                  onClick={() => setShowQuickAdd((v) => !v)}
                >
                  {showQuickAdd ? "إلغاء" : "+ عميل جديد"}
                </button>
              </div>

              {showQuickAdd && (
                <div style={{ display: "flex", gap: "6px", marginBottom: "8px", flexWrap: "wrap" }}>
                  <input
                    type="text"
                    placeholder="اسم العميل *"
                    value={quickName}
                    onChange={(e) => setQuickName(e.target.value)}
                    style={{ flex: 2, minWidth: "120px", padding: "7px 10px", borderRadius: "6px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)", fontSize: "0.85rem" }}
                  />
                  <input
                    type="text"
                    placeholder="الهاتف (اختياري)"
                    value={quickPhone}
                    onChange={(e) => setQuickPhone(e.target.value)}
                    style={{ flex: 1, minWidth: "100px", padding: "7px 10px", borderRadius: "6px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)", fontSize: "0.85rem" }}
                  />
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={quickSaving}
                    style={{ padding: "7px 12px", fontSize: "0.82rem" }}
                    onClick={handleQuickAddCustomer}
                  >
                    {quickSaving ? "..." : "حفظ"}
                  </button>
                </div>
              )}

              {customers.length > 5 && (
                <input
                  type="text"
                  placeholder="بحث سريع عن عميل بالاسم أو الهاتف..."
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  style={{ width: "100%", padding: "6px 10px", marginBottom: "6px", borderRadius: "6px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)", fontSize: "0.82rem" }}
                />
              )}

              <select
                value={selectedCustomerId}
                onChange={(e) => {
                  setSelectedCustomerId(e.target.value);
                  setPaidTouched(false);
                }}
                style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)", fontSize: "0.9rem" }}
              >
                <option value="">بدون عميل (بيع مباشر كامل)</option>
                {filteredCustomers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}{c.phone ? ` (${c.phone})` : ""}{c.balance > 0 ? ` — متبقي عليه ${c.balance.toFixed(2)} ج.م` : ""}
                  </option>
                ))}
              </select>

              {selectedCustomer && (
                <div style={{ marginTop: "10px", display: "flex", flexDirection: "column", gap: "8px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                    <span>الرصيد السابق على العميل:</span>
                    <strong style={{ color: selectedCustomer.balance > 0 ? "var(--warning-color)" : "var(--success-color)" }}>
                      {selectedCustomer.balance.toFixed(2)} ج.م
                    </strong>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <label style={{ fontSize: "0.84rem", fontWeight: "bold", whiteSpace: "nowrap" }}>المدفوع من الفاتورة الآن:</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max={effectiveTotal}
                      value={paidOnOrder}
                      onChange={(e) => {
                        setPaidTouched(true);
                        setPaidOnOrder(Math.max(0, parseFloat(e.target.value) || 0));
                      }}
                      style={{ flex: 1, minWidth: "90px", padding: "7px 10px", borderRadius: "6px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)", fontWeight: "bold", fontSize: "0.95rem" }}
                    />
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "6px 9px", fontSize: "0.78rem" }}
                      onClick={() => { setPaidTouched(true); setPaidOnOrder(effectiveTotal); }}
                    >
                      كامل ({effectiveTotal.toFixed(0)})
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "6px 9px", fontSize: "0.78rem", borderColor: "var(--warning-color)", color: "var(--warning-color)" }}
                      onClick={() => { setPaidTouched(true); setPaidOnOrder(0); }}
                    >
                      آجل (0)
                    </button>
                  </div>

                  {remainingOnBill > 0.005 && (
                    <div style={{ padding: "8px 10px", borderRadius: "6px", backgroundColor: "rgba(245, 158, 11, 0.12)", border: "1px dashed var(--warning-color)", display: "flex", justifyContent: "space-between", fontSize: "0.85rem", fontWeight: "bold", color: "var(--warning-color)" }}>
                      <span>المتبقي من الفاتورة على الحساب:</span>
                      <span>{remainingOnBill.toFixed(2)} ج.م (الإجمالي عليه: {(selectedCustomer.balance + remainingOnBill).toFixed(2)})</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Payment Method Selector */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginTop: "12px" }}>
              {METHODS.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  className={`method-btn ${method === m.key ? "active" : ""}`}
                  onClick={() => setMethod(m.key)}
                >
                  <span>{m.label}</span>
                </button>
              ))}
            </div>

            {method === "cash" && actualPaid > 0 && (
              <>
                <div className="amount-input-wrapper">
                  <label htmlFor="cash-amount">المبلغ المستلم من العميل (للمدفوع {actualPaid.toFixed(2)} ج.م):</label>
                  <input
                    id="cash-amount"
                    type="number"
                    step="0.01"
                    min={actualPaid}
                    className="amount-input"
                    value={amountReceived || ""}
                    onChange={(e) => setAmountReceived(parseFloat(e.target.value) || 0)}
                    autoFocus={!selectedCustomer}
                  />
                </div>
                <div className="quick-cash-amounts">
                  {getQuickCashSuggestions().map((amount) => (
                    <button key={amount} type="button" className="quick-cash-btn" onClick={() => setAmountReceived(amount)}>
                      {amount.toFixed(0)} ج.م
                    </button>
                  ))}
                </div>
                {amountReceived > actualPaid && (
                  <div className="change-due-box">
                    المتبقي للعميل (الفكة): {(amountReceived - actualPaid).toFixed(2)} ج.م
                  </div>
                )}
              </>
            )}

            {method !== "cash" && actualPaid > 0 && (
              <div style={{ textAlign: "center", padding: "14px", color: "var(--success-color)", backgroundColor: "rgba(16, 185, 129, 0.05)", border: "1px dashed var(--success-color)", borderRadius: "var(--radius-md)", marginBottom: "14px" }}>
                <p style={{ fontWeight: "bold", margin: 0 }}>
                  {method === "visa" ? `الرجاء تمرير البطاقة بمبلغ ${actualPaid.toFixed(2)} ج.م...` : `الرجاء إتمام التحويل الإلكتروني بمبلغ ${actualPaid.toFixed(2)} ج.م...`}
                </p>
              </div>
            )}

            <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer", marginTop: "5px", padding: "10px 12px", backgroundColor: "var(--bg-primary)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-color)" }}>
              <input type="checkbox" checked={printReceipt} onChange={(e) => setPrintReceipt(e.target.checked)} style={{ width: "18px", height: "18px", cursor: "pointer" }} />
              <span style={{ fontWeight: "bold" }}>طباعة إيصال العميل</span>
            </label>
          </div>

          <div className="modal-footer" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
            <button type="button" className="btn-secondary" onClick={onClose}>إلغاء</button>
            <div style={{ display: "flex", gap: "8px" }}>
              {onPrintCopyWithOverrides && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => onPrintCopyWithOverrides(discountPercent)}
                  style={{
                    borderColor: "#a855f7",
                    color: "#c084fc",
                    fontWeight: "bold",
                    display: "flex",
                    alignItems: "center",
                    gap: "4px"
                  }}
                  title="طباعة نسخة من الفاتورة دون إنهاء الطلب"
                >
                  📄 طباعة نسخة
                </button>
              )}
              <button
                type="submit"
                className="btn-primary"
                disabled={discountBlocked}
                style={{
                  backgroundColor: discountBlocked ? "var(--border-color)" : "var(--success-color)",
                  boxShadow: discountBlocked ? "none" : "0 4px 12px rgba(16, 185, 129, 0.3)",
                  cursor: discountBlocked ? "not-allowed" : "pointer"
                }}
              >
                {printReceipt ? "إتمام العملية وطباعة الفاتورة" : "إتمام العملية بدون طباعة"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
