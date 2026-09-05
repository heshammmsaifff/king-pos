import React, { useState } from "react";

interface RoomCopyModalProps {
  roomName: string;
  actualSeconds: number;
  defaultRate: number;
  itemsSubtotal: number;
  taxEnabled: boolean;
  taxRate: number;
  onClose: () => void;
  onConfirmPrint: (rateOverride: number, secondsOverride: number) => void;
}

export const RoomCopyModal: React.FC<RoomCopyModalProps> = ({
  roomName,
  actualSeconds,
  defaultRate,
  itemsSubtotal,
  taxEnabled,
  taxRate,
  onClose,
  onConfirmPrint,
}) => {
  const actualH = Math.floor(actualSeconds / 3600);
  const actualM = Math.floor((actualSeconds % 3600) / 60);

  const [hoursInput, setHoursInput] = useState<string>(String(actualH));
  const [minutesInput, setMinutesInput] = useState<string>(String(actualM));
  const [rateInput, setRateInput] = useState<string>(String(defaultRate));

  const curH = parseInt(hoursInput, 10) || 0;
  const curM = parseInt(minutesInput, 10) || 0;
  const overrideSeconds = Math.max(0, curH * 3600 + curM * 60);
  const parsedRate = parseFloat(rateInput);
  const effectiveRate = !isNaN(parsedRate) && parsedRate >= 0 ? parsedRate : defaultRate;
  const roomCharge = Math.ceil((overrideSeconds / 3600) * effectiveRate);

  const tax = taxEnabled ? itemsSubtotal * (taxRate / 100) : 0;
  const total = itemsSubtotal + tax + roomCharge;

  const handlePrint = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirmPrint(effectiveRate, overrideSeconds);
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 1050 }} onClick={onClose}>
      <div className="modal-content" style={{ maxWidth: "460px" }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header" style={{ backgroundColor: "var(--bg-tertiary)" }}>
          <h3 className="modal-title" style={{ color: "#c084fc", display: "flex", alignItems: "center", gap: "8px" }}>
            <span>📄</span>
            <span>طباعة نسخة — {roomName}</span>
          </h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>

        <form onSubmit={handlePrint}>
          <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", margin: 0 }}>
              يمكنك تعديل وقت وسعر الغرفة لطباعة هذه النسخة فقط، دون تغيير العداد الأصلي أو تقفيل الشيك.
            </p>

            {/* Room time & rate box (matches PaymentModal styling) */}
            <div style={{ backgroundColor: "var(--bg-primary)", border: "1px solid #a855f7", borderRadius: "var(--radius-md)", padding: "12px", display: "flex", flexDirection: "column", gap: "10px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                <span>وقت الغرفة ({roomName}) — قابل للتعديل:</span>
                <span style={{ direction: "ltr" }}>
                  الفعلي: {actualH}س {actualM}د
                </span>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <label style={{ fontSize: "0.82rem", whiteSpace: "nowrap" }}>ساعات:</label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={hoursInput}
                  onChange={(e) => setHoursInput(e.target.value)}
                  style={{ width: "70px", padding: "7px 10px", borderRadius: "6px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)" }}
                />
                <label style={{ fontSize: "0.82rem", whiteSpace: "nowrap" }}>دقائق:</label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  max="59"
                  value={minutesInput}
                  onChange={(e) => setMinutesInput(e.target.value)}
                  style={{ width: "70px", padding: "7px 10px", borderRadius: "6px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)" }}
                />
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <label style={{ fontSize: "0.82rem", whiteSpace: "nowrap" }}>سعر الساعة:</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={rateInput}
                  onChange={(e) => setRateInput(e.target.value)}
                  style={{ flex: 1, padding: "7px 10px", borderRadius: "6px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)" }}
                />
                <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>ج.م</span>
              </div>
            </div>

            {/* Calculations preview */}
            <div style={{ backgroundColor: "var(--bg-primary)", padding: "10px", borderRadius: "8px", display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.85rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span>مجموع الطلبات:</span>
                <span>{itemsSubtotal.toFixed(2)} ج.م</span>
              </div>
              {taxEnabled && (
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>ضريبة ({taxRate}%):</span>
                  <span>{tax.toFixed(2)} ج.م</span>
                </div>
              )}
              <div style={{ display: "flex", justifyContent: "space-between", color: "#c084fc", fontWeight: "bold" }}>
                <span>حساب الوقت ({curH}س {curM}د):</span>
                <span>{roomCharge.toFixed(2)} ج.م</span>
              </div>
              <div style={{ borderTop: "1px dashed var(--border-color)", margin: "4px 0" }} />
              <div style={{ display: "flex", justifyContent: "space-between", fontWeight: "bold", fontSize: "0.95rem", color: "var(--success-color)" }}>
                <span>الإجمالي في النسخة:</span>
                <span>{total.toFixed(2)} ج.م</span>
              </div>
            </div>
          </div>

          <div className="modal-footer" style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
            <button type="button" className="btn-secondary" onClick={onClose}>إلغاء</button>
            <button
              type="submit"
              className="btn-primary"
              style={{ backgroundColor: "#7e22ce", borderColor: "#7e22ce" }}
            >
              📄 طباعة النسخة
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
