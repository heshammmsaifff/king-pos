import React, { useState, useEffect } from "react";
import toast from "react-hot-toast";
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
  /** Room billing context (only when settling a PS room with elapsed time). */
  isRoom?: boolean;
  roomName?: string;
  roomSeconds?: number;
  roomDefaultRate?: number;
  onClose: () => void;
  onPaymentComplete: (
    method: PaymentMethod,
    amountReceived: number,
    change: number,
    printReceipt: boolean,
    hourlyRateOverride: number | undefined,
    discountPercent: number,
    roomSecondsOverride: number | undefined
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
  isRoom = false,
  roomName = "",
  roomSeconds = 0,
  roomDefaultRate = 0,
  onClose,
  onPaymentComplete,
}) => {
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [printReceipt, setPrintReceipt] = useState<boolean>(true);
  const [rateInput, setRateInput] = useState<string>(String(roomDefaultRate ?? 0));
  const [discountInput, setDiscountInput] = useState<string>("");

  // Room time is fully editable by the cashier (hours + minutes), starting from
  // the actual elapsed time; the cashier may bill more or less than reality.
  const [hoursInput, setHoursInput] = useState<string>(String(Math.floor(roomSeconds / 3600)));
  const [minutesInput, setMinutesInput] = useState<string>(String(Math.floor((roomSeconds % 3600) / 60)));

  const isRoomBill = isRoom && roomSeconds > 0;
  const overrideSeconds = isRoomBill
    ? Math.max(0, (parseInt(hoursInput, 10) || 0) * 3600 + (parseInt(minutesInput, 10) || 0) * 60)
    : 0;
  const billsRoom = isRoomBill && overrideSeconds > 0;
  const parsedRate = parseFloat(rateInput);
  const effectiveRate = billsRoom && !isNaN(parsedRate) && parsedRate >= 0 ? parsedRate : roomDefaultRate;
  const roomCharge = billsRoom ? Math.ceil((overrideSeconds / 3600) * effectiveRate) : 0;

  // Discount % off the items subtotal; tax applies to the discounted amount.
  const discountPercent = Math.min(100, Math.max(0, parseFloat(discountInput) || 0));
  const discountAmount = subtotal * (discountPercent / 100);
  const taxable = Math.max(0, subtotal - discountAmount);
  const tax = taxEnabled ? taxable * (taxRate / 100) : 0;
  const effectiveTotal = taxable + tax + roomCharge;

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
    if (method !== "cash") {
      setAmountReceived(effectiveTotal);
      setChange(0);
    } else {
      const remaining = amountReceived - effectiveTotal;
      setChange(remaining > 0 ? remaining : 0);
    }
  }, [amountReceived, effectiveTotal, method]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (discountBlocked) {
      toast.error(
        `الخصم مرفوض: الحد الأقصى المسموح لهذه الفاتورة هو ${maxAllowedDiscount.toFixed(0)}%`
      );
      return;
    }
    if (method === "cash" && amountReceived < effectiveTotal) {
      toast.error("المبلغ المدفوع أقل من قيمة الفاتورة!");
      return;
    }
    onPaymentComplete(
      method,
      amountReceived,
      change,
      printReceipt,
      billsRoom ? effectiveRate : undefined,
      discountPercent,
      billsRoom ? overrideSeconds : undefined
    );
  };

  const getQuickCashSuggestions = () => {
    const suggestions = [effectiveTotal];
    [10, 20, 50, 100, 200, 500].forEach((amt) => {
      if (amt > effectiveTotal && suggestions.indexOf(amt) === -1) suggestions.push(amt);
    });
    return suggestions.sort((a, b) => a - b).slice(0, 5);
  };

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
              {billsRoom && sumRow("وقت اللعب:", `${roomCharge.toFixed(2)} ج.م`, "#a855f7")}
              {taxEnabled && sumRow(`الضريبة (${taxRate}%):`, `${tax.toFixed(2)} ج.م`)}
              <div style={{ borderTop: "1px dashed var(--border-color)", margin: "4px 0" }} />
              {sumRow("الإجمالي المطلوب:", `${effectiveTotal.toFixed(2)} ج.م`, "var(--success-color)", true)}
            </div>

            {/* PlayStation room: modern, ergonomic controls for hourly rate & session time */}
            {isRoomBill && (() => {
              const actualH = Math.floor(roomSeconds / 3600);
              const actualM = Math.floor((roomSeconds % 3600) / 60);
              const curH = parseInt(hoursInput, 10) || 0;
              const curM = parseInt(minutesInput, 10) || 0;
              const isRateModified = parsedRate !== roomDefaultRate;
              const isTimeModified = curH !== actualH || curM !== actualM;

              return (
                <div style={{
                  backgroundColor: "var(--bg-primary)",
                  border: "2px solid #a855f7",
                  borderRadius: "12px",
                  padding: "14px",
                  margin: "12px 0",
                  display: "flex",
                  flexDirection: "column",
                  gap: "12px",
                  boxShadow: "0 4px 14px rgba(168, 85, 247, 0.12)"
                }}>
                  {/* Header: Room Name & Actual Time */}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid rgba(168, 85, 247, 0.2)", paddingBottom: "8px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <span style={{ fontSize: "1.15rem" }}>🎮</span>
                      <strong style={{ fontSize: "0.95rem", color: "#c084fc" }}>حساب وقت الغرفة ({roomName})</strong>
                    </div>
                    <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)", direction: "ltr" }}>
                      الفعلي: <strong style={{ color: "var(--text-primary)" }}>{actualH}س {actualM}د</strong>
                    </div>
                  </div>

                  {/* 1. Hourly Rate Control */}
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                      <label style={{ fontSize: "0.85rem", fontWeight: "bold", color: "var(--text-primary)" }}>سعر الساعة:</label>
                      {isRateModified && (
                        <button
                          type="button"
                          onClick={() => setRateInput(String(roomDefaultRate))}
                          style={{
                            background: "none",
                            border: "none",
                            color: "#c084fc",
                            fontSize: "0.78rem",
                            textDecoration: "underline",
                            cursor: "pointer",
                            padding: 0
                          }}
                        >
                          استعادة الافتراضي ({roomDefaultRate} ج.م)
                        </button>
                      )}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                      <button
                        type="button"
                        onClick={() => setRateInput(String(Math.max(0, (parseFloat(rateInput) || 0) - 10)))}
                        className="btn-secondary"
                        style={{ padding: "6px 10px", fontSize: "0.85rem", fontWeight: "bold", minWidth: "42px" }}
                        title="إنقاص 10 ج.م"
                      >
                        -10
                      </button>
                      <button
                        type="button"
                        onClick={() => setRateInput(String(Math.max(0, (parseFloat(rateInput) || 0) - 5)))}
                        className="btn-secondary"
                        style={{ padding: "6px 10px", fontSize: "0.85rem", fontWeight: "bold", minWidth: "38px" }}
                        title="إنقاص 5 ج.م"
                      >
                        -5
                      </button>
                      <div style={{ flex: 1 }}>
                        <input
                          type="number"
                          step="1"
                          min="0"
                          value={rateInput}
                          onChange={(e) => setRateInput(e.target.value)}
                          style={{
                            width: "100%",
                            padding: "8px 10px",
                            textAlign: "center",
                            borderRadius: "8px",
                            border: "1px solid var(--border-color)",
                            backgroundColor: "var(--bg-tertiary)",
                            color: "var(--text-primary)",
                            fontSize: "1.1rem",
                            fontWeight: "bold"
                          }}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setRateInput(String((parseFloat(rateInput) || 0) + 5))}
                        className="btn-secondary"
                        style={{ padding: "6px 10px", fontSize: "0.85rem", fontWeight: "bold", minWidth: "38px" }}
                        title="زيادة 5 ج.م"
                      >
                        +5
                      </button>
                      <button
                        type="button"
                        onClick={() => setRateInput(String((parseFloat(rateInput) || 0) + 10))}
                        className="btn-secondary"
                        style={{ padding: "6px 10px", fontSize: "0.85rem", fontWeight: "bold", minWidth: "42px" }}
                        title="زيادة 10 ج.م"
                      >
                        +10
                      </button>
                      <span style={{ fontSize: "0.82rem", color: "var(--text-secondary)", fontWeight: "bold", whiteSpace: "nowrap" }}>ج.م/ساعة</span>
                    </div>
                  </div>

                  {/* 2. Calculated Time Control */}
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                      <label style={{ fontSize: "0.85rem", fontWeight: "bold", color: "var(--text-primary)" }}>الوقت المحسوب:</label>
                      {isTimeModified && (
                        <button
                          type="button"
                          onClick={() => {
                            setHoursInput(String(actualH));
                            setMinutesInput(String(actualM));
                          }}
                          style={{
                            background: "none",
                            border: "none",
                            color: "#c084fc",
                            fontSize: "0.78rem",
                            textDecoration: "underline",
                            cursor: "pointer",
                            padding: 0
                          }}
                        >
                          استعادة الفعلي ({actualH}س {actualM}د)
                        </button>
                      )}
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                      {/* Hours Stepper */}
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", backgroundColor: "var(--bg-tertiary)", padding: "5px 8px", borderRadius: "8px", border: "1px solid var(--border-color)" }}>
                        <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)", minWidth: "40px" }}>ساعات:</span>
                        <button
                          type="button"
                          onClick={() => setHoursInput(String(Math.max(0, curH - 1)))}
                          style={{ width: "28px", height: "28px", borderRadius: "6px", border: "none", backgroundColor: "var(--bg-secondary)", color: "var(--text-primary)", fontWeight: "bold", cursor: "pointer" }}
                        >-</button>
                        <input
                          type="number"
                          min="0"
                          value={hoursInput}
                          onChange={(e) => setHoursInput(e.target.value)}
                          style={{ flex: 1, textAlign: "center", border: "none", background: "transparent", color: "var(--text-primary)", fontSize: "1.05rem", fontWeight: "bold", width: "36px" }}
                        />
                        <button
                          type="button"
                          onClick={() => setHoursInput(String(curH + 1))}
                          style={{ width: "28px", height: "28px", borderRadius: "6px", border: "none", backgroundColor: "var(--bg-secondary)", color: "var(--text-primary)", fontWeight: "bold", cursor: "pointer" }}
                        >+</button>
                      </div>

                      {/* Minutes Stepper */}
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", backgroundColor: "var(--bg-tertiary)", padding: "5px 8px", borderRadius: "8px", border: "1px solid var(--border-color)" }}>
                        <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)", minWidth: "40px" }}>دقائق:</span>
                        <button
                          type="button"
                          onClick={() => {
                            if (curM >= 5) setMinutesInput(String(curM - 5));
                            else if (curH > 0) {
                              setHoursInput(String(curH - 1));
                              setMinutesInput(String(curM + 55));
                            } else {
                              setMinutesInput("0");
                            }
                          }}
                          style={{ width: "28px", height: "28px", borderRadius: "6px", border: "none", backgroundColor: "var(--bg-secondary)", color: "var(--text-primary)", fontWeight: "bold", cursor: "pointer" }}
                        >-</button>
                        <input
                          type="number"
                          min="0"
                          max="59"
                          value={minutesInput}
                          onChange={(e) => setMinutesInput(e.target.value)}
                          style={{ flex: 1, textAlign: "center", border: "none", background: "transparent", color: "var(--text-primary)", fontSize: "1.05rem", fontWeight: "bold", width: "36px" }}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (curM + 5 >= 60) {
                              setHoursInput(String(curH + 1));
                              setMinutesInput(String(curM + 5 - 60));
                            } else {
                              setMinutesInput(String(curM + 5));
                            }
                          }}
                          style={{ width: "28px", height: "28px", borderRadius: "6px", border: "none", backgroundColor: "var(--bg-secondary)", color: "var(--text-primary)", fontWeight: "bold", cursor: "pointer" }}
                        >+</button>
                      </div>
                    </div>

                    {/* Quick minute adjustment chips */}
                    <div style={{ display: "flex", gap: "6px", marginTop: "6px" }}>
                      <button
                        type="button"
                        onClick={() => {
                          const totalM = Math.max(0, curH * 60 + curM - 15);
                          setHoursInput(String(Math.floor(totalM / 60)));
                          setMinutesInput(String(totalM % 60));
                        }}
                        style={{ flex: 1, padding: "5px 6px", fontSize: "0.75rem", borderRadius: "6px", border: "1px dashed var(--border-color)", background: "transparent", color: "var(--text-secondary)", cursor: "pointer" }}
                      >
                        - 15 دقيقة
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const totalM = curH * 60 + curM + 15;
                          setHoursInput(String(Math.floor(totalM / 60)));
                          setMinutesInput(String(totalM % 60));
                        }}
                        style={{ flex: 1, padding: "5px 6px", fontSize: "0.75rem", borderRadius: "6px", border: "1px dashed var(--border-color)", background: "transparent", color: "var(--text-secondary)", cursor: "pointer" }}
                      >
                        + 15 دقيقة
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const totalM = curH * 60 + curM + 30;
                          setHoursInput(String(Math.floor(totalM / 60)));
                          setMinutesInput(String(totalM % 60));
                        }}
                        style={{ flex: 1, padding: "5px 6px", fontSize: "0.75rem", borderRadius: "6px", border: "1px dashed var(--border-color)", background: "transparent", color: "var(--text-secondary)", cursor: "pointer" }}
                      >
                        + 30 دقيقة
                      </button>
                    </div>
                  </div>

                  {/* 3. Live calculation summary badge */}
                  <div style={{
                    backgroundColor: "rgba(168, 85, 247, 0.12)",
                    border: "1px solid rgba(168, 85, 247, 0.3)",
                    borderRadius: "8px",
                    padding: "8px 12px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center"
                  }}>
                    <div style={{ fontSize: "0.82rem", color: "#e9d5ff" }}>
                      {curH}س و {curM}د × {effectiveRate} ج.م/ساعة
                    </div>
                    <strong style={{ fontSize: "1.1rem", color: "#c084fc" }}>
                      = {roomCharge.toFixed(2)} ج.م
                    </strong>
                  </div>
                </div>
              );
            })()}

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

            {method === "cash" && (
              <>
                <div className="amount-input-wrapper">
                  <label htmlFor="cash-amount">المبلغ المستلم من العميل:</label>
                  <input
                    id="cash-amount"
                    type="number"
                    step="0.01"
                    min={effectiveTotal}
                    className="amount-input"
                    value={amountReceived || ""}
                    onChange={(e) => setAmountReceived(parseFloat(e.target.value) || 0)}
                    autoFocus
                  />
                </div>
                <div className="quick-cash-amounts">
                  {getQuickCashSuggestions().map((amount) => (
                    <button key={amount} type="button" className="quick-cash-btn" onClick={() => setAmountReceived(amount)}>
                      {amount.toFixed(0)} ج.م
                    </button>
                  ))}
                </div>
                {amountReceived > effectiveTotal && (
                  <div className="change-due-box">
                    المتبقي للعميل (الفكة): {(amountReceived - effectiveTotal).toFixed(2)} ج.م
                  </div>
                )}
              </>
            )}

            {method !== "cash" && (
              <div style={{ textAlign: "center", padding: "20px", color: "var(--success-color)", backgroundColor: "rgba(16, 185, 129, 0.05)", border: "1px dashed var(--success-color)", borderRadius: "var(--radius-md)", marginBottom: "20px" }}>
                <p style={{ fontWeight: "bold" }}>
                  {method === "visa" ? "الرجاء تمرير البطاقة على جهاز الدفع..." : "الرجاء إتمام التحويل الإلكتروني..."}
                </p>
              </div>
            )}

            <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer", marginTop: "5px", padding: "10px 12px", backgroundColor: "var(--bg-primary)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-color)" }}>
              <input type="checkbox" checked={printReceipt} onChange={(e) => setPrintReceipt(e.target.checked)} style={{ width: "18px", height: "18px", cursor: "pointer" }} />
              <span style={{ fontWeight: "bold" }}>طباعة إيصال العميل</span>
            </label>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn-secondary" onClick={onClose}>إلغاء</button>
            <button type="submit" className="btn-primary" disabled={discountBlocked} style={{ backgroundColor: discountBlocked ? "var(--border-color)" : "var(--success-color)", boxShadow: discountBlocked ? "none" : "0 4px 12px rgba(16, 185, 129, 0.3)", cursor: discountBlocked ? "not-allowed" : "pointer" }}>
              {printReceipt ? "إتمام العملية وطباعة الفاتورة" : "إتمام العملية بدون طباعة"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
