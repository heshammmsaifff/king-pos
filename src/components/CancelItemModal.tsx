import React, { useState } from "react";

interface CancelItemModalProps {
  productName: string;
  cancelQuantity: number;
  tableName?: string;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}

export const CancelItemModal: React.FC<CancelItemModalProps> = ({
  productName,
  cancelQuantity,
  tableName,
  onClose,
  onConfirm,
}) => {
  const [reason, setReason] = useState("");
  const presets = [
    "طلب العميل إلغاء الصنف",
    "تسجيل الصنف بالخطأ",
    "تأخر تحضير الصنف في المطبخ",
    "المنتج غير متوفر حالياً",
    "تغيير رغبة العميل",
  ];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (!trimmed) {
      return;
    }
    onConfirm(trimmed);
  };

  const isFormValid = reason.trim().length > 0;

  return (
    <div className="modal-overlay" style={{ zIndex: 1100 }} onClick={onClose}>
      <div className="modal-content" style={{ maxWidth: "440px" }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header" style={{ backgroundColor: "var(--bg-tertiary)" }}>
          <h3 className="modal-title" style={{ color: "var(--danger-color)", display: "flex", alignItems: "center", gap: "8px" }}>
            <span>⚠️</span>
            <span>سبب حذف صنف مؤكد</span>
          </h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <div style={{ backgroundColor: "rgba(239, 68, 68, 0.1)", border: "1px solid rgba(239, 68, 68, 0.25)", borderRadius: "8px", padding: "10px 12px", fontSize: "0.85rem", color: "#fca5a5" }}>
              الصنف: <strong>{productName}</strong> {tableName ? `(${tableName})` : ""}<br />
              الكمية المحذوفة: <strong>{cancelQuantity}</strong>
              <div style={{ marginTop: "4px", fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                هذا الصنف تم تأكيده بالفعل؛ سيتم إصدار <strong>بون إلغاء رسمي</strong> وتدوين العملية وسببها في سجل الرقابة.
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <label style={{ fontSize: "0.88rem", fontWeight: "bold" }}>
                سبب الحذف الإجباري <span style={{ color: "var(--danger-color)" }}>*</span>:
              </label>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="اكتب سبب حذف الصنف هنا (إجباري)..."
                autoFocus
                required
                style={{
                  width: "100%",
                  padding: "10px",
                  borderRadius: "8px",
                  border: "1px solid var(--border-color)",
                  backgroundColor: "var(--bg-tertiary)",
                  color: "var(--text-primary)",
                  fontSize: "0.95rem",
                  resize: "none"
                }}
              />
            </div>

            <div>
              <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)", display: "block", marginBottom: "6px" }}>
                أسباب شائعة جاهزة:
              </span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                {presets.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setReason(p)}
                    style={{
                      background: reason === p ? "var(--danger-color)" : "var(--bg-tertiary)",
                      color: reason === p ? "white" : "var(--text-primary)",
                      border: "1px solid var(--border-color)",
                      borderRadius: "6px",
                      padding: "4px 10px",
                      fontSize: "0.8rem",
                      cursor: "pointer"
                    }}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="modal-footer" style={{ display: "flex", justifyContent: "space-between" }}>
            <button type="button" className="btn-secondary" onClick={onClose}>
              تراجع
            </button>
            <button
              type="submit"
              className="btn-primary"
              disabled={!isFormValid}
              style={{
                backgroundColor: isFormValid ? "var(--danger-color)" : "var(--border-color)",
                borderColor: isFormValid ? "var(--danger-color)" : "var(--border-color)",
                cursor: isFormValid ? "pointer" : "not-allowed"
              }}
            >
              تأكيد حذف الصنف
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
