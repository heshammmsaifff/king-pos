import React from "react";

interface Props {
  onOpenAdmin: () => void;
  onDismiss: () => void;
}

const step = (n: number, title: string, desc: string) => (
  <div style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
    <div
      style={{
        flexShrink: 0,
        width: "28px",
        height: "28px",
        borderRadius: "50%",
        backgroundColor: "var(--accent-color)",
        color: "#fff",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontWeight: "900",
      }}
    >
      {n}
    </div>
    <div>
      <strong style={{ display: "block", fontSize: "0.95rem" }}>{title}</strong>
      <span style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>{desc}</span>
    </div>
  </div>
);

/** First-run guide shown while the shop's catalog is still empty. */
export const WelcomeModal: React.FC<Props> = ({ onOpenAdmin, onDismiss }) => {
  return (
    <div className="modal-overlay" style={{ zIndex: 1100 }}>
      <div className="modal-content" style={{ maxWidth: "520px" }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header" style={{ backgroundColor: "var(--accent-color)", color: "#fff" }}>
          <h3 className="modal-title" style={{ width: "100%", textAlign: "center" }}>
            أهلاً بك في نظام الملك للطباعة 👋
          </h3>
        </div>

        <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "16px", padding: "22px" }}>
          <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: "0.9rem", textAlign: "center" }}>
            لإعداد المحل لأول مرة، اتبع الخطوات التالية من لوحة الإدارة:
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            {step(1, "غيّر بيانات الدخول", "من «إدارة الكاشيرية» غيّر كلمة مرور المستخدم admin، ومن «الإعدادات العامة» غيّر رمز المشرف (الافتراضي 0000).")}
            {step(2, "أضف الأقسام والمنتجات", "من «إدارة الأقسام» ثم «إدارة المنتجات» أضف أصناف المحل وأسعارها.")}
            {step(3, "أضف خامات المخزن (اختياري)", "من «إدارة خامات المخزن» لو حابب تتبع استهلاك الخامات وتكلفتها تلقائيًا عند البيع.")}
            {step(4, "اضبط الطابعة", "من «الإعدادات العامة» أدخل اسم طابعة الفواتير/الكاشير وجرّبها.")}
          </div>

          <div style={{ backgroundColor: "var(--bg-primary)", borderRadius: "var(--radius-md)", padding: "12px", fontSize: "0.82rem", color: "var(--text-secondary)" }}>
            بيانات الدخول الحالية: المستخدم <strong style={{ color: "var(--text-primary)" }}>admin</strong> / كلمة المرور
            <strong style={{ color: "var(--text-primary)" }}> 1111</strong> — رمز المشرف <strong style={{ color: "var(--text-primary)" }}>0000</strong>.
          </div>
        </div>

        <div className="modal-footer" style={{ gap: "10px" }}>
          <button className="btn-secondary" onClick={onDismiss}>
            تخطّي
          </button>
          <button className="btn-primary" onClick={onOpenAdmin} style={{ flex: 1 }}>
            افتح لوحة الإدارة
          </button>
        </div>
      </div>
    </div>
  );
};
