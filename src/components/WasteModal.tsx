import React, { useState } from "react";
import { Product } from "../data/products";
import * as api from "../lib/api";
import toast from "react-hot-toast";

interface WasteModalProps {
  products: Product[];
  cashierName: string;
  onClose: () => void;
  /** Called after a waste is recorded, so the parent can refresh inventory. */
  onRecorded: () => void;
}

/** Record a wasted / spoiled product ("الهدر"): product + quantity + reason.
 *  Recording deducts the product's raw materials from stock (via BOM) and files
 *  the entry into the waste report shown in Admin. */
export const WasteModal: React.FC<WasteModalProps> = ({ products, cashierName, onClose, onRecorded }) => {
  const [productId, setProductId] = useState<string>("");
  const [productSearch, setProductSearch] = useState<string>("");
  const [showList, setShowList] = useState<boolean>(false);
  const [qty, setQty] = useState<string>("1");
  const [reason, setReason] = useState<string>("");

  const q = productSearch.trim().toLowerCase();
  const filteredProducts = q
    ? products.filter((p) => p.name.toLowerCase().includes(q))
    : products;
  const selectedName = products.find((p) => p.id === productId)?.name || "";
  const [saving, setSaving] = useState<boolean>(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const quantity = parseInt(qty, 10);
    if (!productId) {
      toast.error("اختر المنتج الهادر أولاً.");
      return;
    }
    if (isNaN(quantity) || quantity <= 0) {
      toast.error("أدخل كمية صحيحة أكبر من الصفر.");
      return;
    }
    if (!reason.trim()) {
      toast.error("اكتب سبب الهدر.");
      return;
    }
    setSaving(true);
    try {
      const lowStock = await api.recordWaste(productId, quantity, reason.trim(), cashierName || "");
      toast.success("تم تسجيل الهدر وخصمه من المخزون.");
      if (lowStock.length > 0) {
        setTimeout(() => {
          toast.error(`تنبيه: قارب مخزون المواد التالية على النفاد:\n- ${lowStock.join("\n- ")}`, { duration: 5000 });
        }, 600);
      }
      onRecorded();
      onClose();
    } catch (err: any) {
      console.error("record waste failed", err);
      toast.error(typeof err === "string" ? err : "تعذّر تسجيل الهدر.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "460px" }}>
        <div className="modal-header">
          <h3 className="modal-title">تسجيل هدر (منتج هادر)</h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "5px", position: "relative" }}>
              <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>المنتج الهادر:</label>
              <input
                type="text"
                value={showList ? productSearch : selectedName}
                onChange={(e) => { setProductSearch(e.target.value); setShowList(true); if (productId) setProductId(""); }}
                onFocus={() => { setShowList(true); setProductSearch(""); }}
                onBlur={() => setTimeout(() => setShowList(false), 150)}
                placeholder="ابحث واختر المنتج..."
                style={{ padding: "9px 12px", borderRadius: "var(--radius-md)", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)", fontSize: "0.95rem" }}
              />
              {showList && (
                <div style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 10, marginTop: "2px", maxHeight: "220px", overflowY: "auto", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)", borderRadius: "var(--radius-md)", boxShadow: "0 8px 20px rgba(0,0,0,0.25)" }}>
                  {filteredProducts.length === 0 && (
                    <div style={{ padding: "10px 12px", color: "var(--text-secondary)", fontSize: "0.85rem" }}>لا توجد منتجات مطابقة.</div>
                  )}
                  {filteredProducts.map((p) => (
                    <div
                      key={p.id}
                      onMouseDown={(e) => { e.preventDefault(); setProductId(p.id); setProductSearch(""); setShowList(false); }}
                      style={{ padding: "9px 12px", cursor: "pointer", fontSize: "0.9rem", backgroundColor: p.id === productId ? "var(--bg-tertiary)" : "transparent", borderBottom: "1px solid var(--border-color)" }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--bg-tertiary)")}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = p.id === productId ? "var(--bg-tertiary)" : "transparent")}
                    >
                      {p.name}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
              <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>الكمية:</label>
              <input
                type="number"
                step="1"
                min="1"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                style={{ padding: "9px 12px", borderRadius: "var(--radius-md)", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)", fontSize: "0.95rem" }}
              />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
              <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>سبب الهدر:</label>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="مثال: سقط على الأرض، انتهت صلاحيته، خطأ في التحضير..."
                rows={3}
                style={{ padding: "9px 12px", borderRadius: "var(--radius-md)", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)", fontSize: "0.95rem", resize: "vertical" }}
              />
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn-secondary" onClick={onClose}>إلغاء</button>
            <button type="submit" className="btn-primary" disabled={saving} style={{ backgroundColor: "#dc2626" }}>
              {saving ? "جاري الحفظ..." : "تسجيل الهدر"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
