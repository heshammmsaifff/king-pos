import React, { useState } from "react";

interface PinModalProps {
  title: string;
  onClose: () => void;
  onSuccess: () => void;
  correctPin?: string;
}

export const PinModal: React.FC<PinModalProps> = ({
  title,
  onClose,
  onSuccess,
  correctPin = "1234",
}) => {
  const [pin, setPin] = useState<string>("");
  const [error, setError] = useState<string>("");
  const pinLength = correctPin.length;

  const handleKeyPress = (num: string) => {
    setError("");
    if (pin.length < pinLength) {
      setPin((prev) => prev + num);
    }
  };

  const handleDelete = () => {
    setError("");
    setPin((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    setError("");
    setPin("");
  };

  const handleVerify = () => {
    if (pin === correctPin) {
      onSuccess();
    } else {
      setError("رمز المرور خاطئ! يرجى المحاولة مرة أخرى.");
      setPin("");
    }
  };

  return (
    // Above every other modal (incl. the first-run WelcomeModal at 1100), so the
    // "الإدارة" button still works while the onboarding guide is on screen.
    <div className="modal-overlay" style={{ zIndex: 2000 }}>
      <div
        className="modal-content"
        style={{
          maxWidth: "340px",
          padding: "20px",
          textAlign: "center",
          backgroundColor: "var(--bg-secondary)",
          border: "1px solid var(--border-color)",
          borderRadius: "var(--radius-xl)"
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "15px" }}>
          <h3 style={{ fontSize: "1.15rem", fontWeight: "900", margin: 0 }}>{title}</h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>

        <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginBottom: "15px" }}>
          مطلوب صلاحية المشرف للتعديل.
        </p>

        {/* Display Dots for Pin */}
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            gap: "15px",
            margin: "20px 0",
            height: "20px"
          }}
        >
          {Array.from({ length: pinLength }).map((_, index) => (
            <div
              key={index}
              style={{
                width: "16px",
                height: "16px",
                borderRadius: "50%",
                border: "2px solid var(--border-color)",
                backgroundColor: index < pin.length ? "var(--accent-color)" : "transparent",
                transition: "all 0.15s ease"
              }}
            ></div>
          ))}
        </div>

        {/* Error message */}
        {error && (
          <div style={{ color: "var(--danger-color)", fontSize: "0.8rem", marginBottom: "15px", fontWeight: "bold" }}>
            {error}
          </div>
        )}

        {/* PIN Pad Grid */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gap: "10px",
            justifyContent: "center",
            margin: "0 auto 15px auto",
            maxWidth: "240px"
          }}
        >
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => handleKeyPress(num)}
              style={{
                aspectRatio: "1",
                borderRadius: "50%",
                border: "1px solid var(--border-color)",
                backgroundColor: "var(--bg-tertiary)",
                color: "var(--text-primary)",
                fontSize: "1.3rem",
                fontWeight: "bold",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                transition: "all 0.2s"
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--border-color)")}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "var(--bg-tertiary)")}
            >
              {num}
            </button>
          ))}
          
          {/* Action Row */}
          <button
            type="button"
            onClick={handleClear}
            style={{
              aspectRatio: "1",
              borderRadius: "50%",
              border: "1px solid var(--border-color)",
              backgroundColor: "rgba(239, 68, 68, 0.08)",
              color: "var(--danger-color)",
              fontSize: "0.95rem",
              fontWeight: "bold",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transition: "all 0.2s"
            }}
          >
            تفريغ
          </button>
          
          <button
            type="button"
            onClick={() => handleKeyPress("0")}
            style={{
              aspectRatio: "1",
              borderRadius: "50%",
              border: "1px solid var(--border-color)",
              backgroundColor: "var(--bg-tertiary)",
              color: "var(--text-primary)",
              fontSize: "1.3rem",
              fontWeight: "bold",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transition: "all 0.2s"
            }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--border-color)")}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "var(--bg-tertiary)")}
          >
            0
          </button>
          
          <button
            type="button"
            onClick={handleDelete}
            style={{
              aspectRatio: "1",
              borderRadius: "50%",
              border: "1px solid var(--border-color)",
              backgroundColor: "var(--bg-tertiary)",
              color: "var(--text-secondary)",
              fontSize: "1.1rem",
              fontWeight: "bold",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transition: "all 0.2s"
            }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--border-color)")}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "var(--bg-tertiary)")}
          >
            ⌫
          </button>
        </div>

        {/* Verification & Close buttons */}
        <div style={{ display: "flex", gap: "10px", marginTop: "15px" }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={onClose}
            style={{ flex: 1, padding: "10px" }}
          >
            إلغاء
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={handleVerify}
            style={{ flex: 2, padding: "10px", backgroundColor: "var(--success-color)", boxShadow: "none" }}
            disabled={pin.length < pinLength}
          >
            تحقق وتأكيد
          </button>
        </div>
      </div>
    </div>
  );
};
