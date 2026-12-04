import React, { useState } from "react";
import { Product } from "../data/products";

export interface CartItem {
  product: Product;
  quantity: number;
  notes: string;
}

interface CartProps {
  items: CartItem[];
  taxEnabled: boolean;
  taxRate: number;
  orderNote?: string;
  onOrderNoteChange?: (note: string) => void;
  onUpdateQuantity: (productId: string, delta: number) => void;
  onRemoveItem: (productId: string) => void;
  onUpdateNotes: (productId: string, notes: string) => void;
  onClearCart: () => void;
  onPay: () => void;
  onPrintCopy?: () => void;
}

export const Cart: React.FC<CartProps> = ({
  items,
  taxEnabled,
  taxRate,
  orderNote = "",
  onOrderNoteChange,
  onUpdateQuantity,
  onRemoveItem,
  onUpdateNotes,
  onClearCart,
  onPay,
  onPrintCopy,
}) => {
  const [editingNotesId, setEditingNotesId] = useState<string | null>(null);
  const [tempNotes, setTempNotes] = useState<string>("");

  const subtotal = items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const tax = taxEnabled ? (subtotal * (taxRate / 100)) : 0;
  const total = subtotal + tax;

  const showSummary = items.length > 0;

  const handleStartEditing = (item: CartItem) => {
    setEditingNotesId(item.product.id);
    setTempNotes(item.notes);
  };

  const handleSaveNotes = (productId: string) => {
    onUpdateNotes(productId, tempNotes);
    setEditingNotesId(null);
  };

  return (
    <div className="cart-column">
      {/* Header of Cart */}
      <div className="cart-header">
        <h2 className="cart-title">الطلب الحالي</h2>
        <button
          className="item-delete-btn"
          onClick={onClearCart}
          disabled={items.length === 0}
          title="مسح السلة"
          style={{ opacity: items.length === 0 ? 0.4 : 1, fontSize: "0.85rem", padding: "4px 8px" }}
        >
          تفريغ
        </button>
      </div>

      {/* Cart Items list */}
      <div className="cart-items-container">
        {items.length === 0 ? (
          <div className="cart-empty">
            <p style={{ fontWeight: "bold" }}>السلة فارغة</p>
            <p style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>اختر بعض المنتجات من القائمة لبدء الطلب</p>
          </div>
        ) : (
          items.map((item) => (
            <div key={item.product.id} className="cart-item">
              <div className="cart-item-header">
                <div>
                  <div className="cart-item-name">{item.product.name}</div>
                  {editingNotesId === item.product.id ? (
                    <div style={{ display: "flex", gap: "5px", marginTop: "5px" }}>
                      <input
                        type="text"
                        value={tempNotes}
                        onChange={(e) => setTempNotes(e.target.value)}
                        placeholder="إضافة ملاحظة..."
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleSaveNotes(item.product.id);
                          if (e.key === "Escape") setEditingNotesId(null);
                        }}
                        style={{
                          background: "var(--bg-primary)",
                          border: "1px solid var(--border-color)",
                          color: "var(--text-primary)",
                          padding: "2px 6px",
                          borderRadius: "4px",
                          fontSize: "0.8rem",
                          flex: 1
                        }}
                      />
                      <button
                        onClick={() => handleSaveNotes(item.product.id)}
                        style={{
                          background: "var(--accent-color)",
                          color: "white",
                          border: "none",
                          borderRadius: "4px",
                          padding: "2px 8px",
                          cursor: "pointer",
                          fontSize: "0.8rem"
                        }}
                      >
                        حفظ
                      </button>
                    </div>
                  ) : (
                    <div
                      className="cart-item-notes"
                      onClick={() => handleStartEditing(item)}
                      style={{ cursor: "pointer", fontSize: "0.8rem" }}
                      title="اضغط لتعديل الملاحظة"
                    >
                      {item.notes ? `ملاحظة: ${item.notes}` : "+ ملاحظات على الصنف..."}
                    </div>
                  )}
                </div>
                <div className="cart-item-price">
                  {(item.product.price * item.quantity).toFixed(2)} ج.م
                </div>
              </div>

              <div className="cart-item-footer">
                <div className="quantity-controls">
                  <button className="qty-btn" onClick={() => onUpdateQuantity(item.product.id, -1)}>
                    -
                  </button>
                  <span className="qty-val">{item.quantity}</span>
                  <button className="qty-btn" onClick={() => onUpdateQuantity(item.product.id, 1)}>
                    +
                  </button>
                </div>

                <button
                  className="item-delete-btn"
                  onClick={() => onRemoveItem(item.product.id)}
                  style={{ fontSize: "1.1rem", fontWeight: "bold", padding: "2px 8px" }}
                >
                  ×
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* General order note (prints on the prep ticket + the receipt) */}
      {showSummary && onOrderNoteChange && (
        <input
          type="text"
          value={orderNote}
          onChange={(e) => onOrderNoteChange(e.target.value)}
          placeholder="ملاحظة عامة على الطلب (تظهر في الفاتورة)..."
          style={{
            width: "100%",
            boxSizing: "border-box",
            marginBottom: "8px",
            padding: "8px 10px",
            borderRadius: "var(--radius-md)",
            border: "1px solid var(--border-color)",
            backgroundColor: "var(--bg-primary)",
            color: "var(--text-primary)",
            fontSize: "0.85rem",
          }}
        />
      )}

      {/* Cart Summary */}
      {showSummary && (
        <>
          <div className="cart-summary">
            <div className="summary-row">
              <span>المجموع الفرعي:</span>
              <span>{subtotal.toFixed(2)} ج.م</span>
            </div>
            {taxEnabled && (
              <div className="summary-row">
                <span>ضريبة القيمة المضافة ({taxRate}%):</span>
                <span>{tax.toFixed(2)} ج.م</span>
              </div>
            )}
            <div className="summary-row total">
              <span>الإجمالي:</span>
              <span>{total.toFixed(2)} ج.م</span>
            </div>
          </div>

          <div className="cart-footer">
            <div className="cart-actions" style={{ padding: 0, gridTemplateColumns: "1fr" }}>
              <button className="btn-primary" onClick={onPay}>
                دفع الحساب
              </button>
            </div>

            {onPrintCopy && (
              <div className="cart-mini-actions">
                <button className="cart-mini-btn" onClick={onPrintCopy} title="طباعة نسخة من الفاتورة بدون تقفيل">
                  طباعة نسخة
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
