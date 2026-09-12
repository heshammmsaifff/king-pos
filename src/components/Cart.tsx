import React, { useState } from "react";
import { Product } from "../data/products";

export interface CartItem {
  product: Product;
  quantity: number;
  notes: string;
}

interface CartProps {
  items: CartItem[];
  orderType: "dine_in" | "takeaway";
  currentTable: string | null;
  taxEnabled: boolean;
  taxRate: number;
  isRoom?: boolean;
  /** The room has billable time (running or paused). */
  roomActive?: boolean;
  /** The timer is currently counting (false while paused). */
  roomRunning?: boolean;
  roomElapsedSeconds?: number;
  roomTimeCharge?: number;
  orderNote?: string;
  onOrderNoteChange?: (note: string) => void;
  onSetOrderType: (type: "dine_in" | "takeaway") => void;
  onUpdateQuantity: (productId: string, delta: number) => void;
  onRemoveItem: (productId: string) => void;
  onUpdateNotes: (productId: string, notes: string) => void;
  onClearCart: () => void;
  onHoldOrder: () => void;
  onPay: () => void;
  onShowTables: () => void;
  onTransfer?: () => void;
  onPrintCopy?: () => void;
  onCancelRoomTime?: () => void;
  onPauseRoomTime?: () => void;
  onResumeRoomTime?: () => void;
  onStartRoomTime?: () => void;
}

export const Cart: React.FC<CartProps> = ({
  items,
  orderType,
  currentTable,
  taxEnabled,
  taxRate,
  isRoom = false,
  roomActive = false,
  roomRunning = false,
  roomElapsedSeconds = 0,
  roomTimeCharge = 0,
  orderNote = "",
  onOrderNoteChange,
  onSetOrderType,
  onUpdateQuantity,
  onRemoveItem,
  onUpdateNotes,
  onClearCart,
  onHoldOrder,
  onPay,
  onShowTables,
  onTransfer,
  onPrintCopy,
  onCancelRoomTime,
  onPauseRoomTime,
  onResumeRoomTime,
  onStartRoomTime,
}) => {
  const [editingNotesId, setEditingNotesId] = useState<string | null>(null);
  const [tempNotes, setTempNotes] = useState<string>("");

  const subtotal = items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const tax = taxEnabled ? (subtotal * (taxRate / 100)) : 0;
  const total = subtotal + tax + (roomActive ? roomTimeCharge : 0);

  const elapsedLabel = (() => {
    const h = Math.floor(roomElapsedSeconds / 3600);
    const m = Math.floor((roomElapsedSeconds % 3600) / 60);
    const s = roomElapsedSeconds % 60;
    const p = (n: number) => n.toString().padStart(2, "0");
    return `${p(h)}:${p(m)}:${p(s)}`;
  })();

  // A room with a running timer can be checked out even with no items.
  const showSummary = items.length > 0 || (isRoom && roomActive);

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

      {/* Dine-in vs Takeaway tabs */}
      <div className="order-type-tabs">
        <div
          className={`order-type-tab ${orderType === "takeaway" ? "active" : ""}`}
          onClick={() => onSetOrderType("takeaway")}
        >
          تيك اواي
        </div>
        <div
          className={`order-type-tab ${orderType === "dine_in" ? "active" : ""}`}
          onClick={() => {
            onSetOrderType("dine_in");
            if (!currentTable) {
              onShowTables();
            }
          }}
        >
          صالة {currentTable ? `(${currentTable})` : ""}
        </div>
      </div>

      {/* Active Table indicator with clear Close button */}
      {currentTable && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "8px 12px",
            backgroundColor: "rgba(239, 68, 68, 0.08)",
            border: "1px solid rgba(239, 68, 68, 0.25)",
            borderRadius: "var(--radius-md)",
            marginTop: "6px",
          }}
        >
          <span style={{ fontSize: "0.85rem", fontWeight: "bold", color: "var(--text-primary)", display: "flex", alignItems: "center", gap: "5px" }}>
            <span>{isRoom ? "🎮" : "🪑"}</span>
            <span>{currentTable}</span>
          </span>
          <button
            type="button"
            onClick={() => onSetOrderType("takeaway")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              backgroundColor: "#ef4444",
              color: "white",
              border: "none",
              borderRadius: "5px",
              padding: "4px 10px",
              fontSize: "0.78rem",
              fontWeight: "bold",
              cursor: "pointer",
              boxShadow: "0 1px 2px rgba(0,0,0,0.1)",
            }}
            title="إغلاق الطاولة والعودة للتيك أواي"
          >
            <span>✕</span>
            <span>إغلاق الطاولة</span>
          </button>
        </div>
      )}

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
                      {item.notes ? `ملاحظة: ${item.notes}` : "+ ملاحظات (سكر، تعديل...)"}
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
          placeholder="ملاحظة عامة على الطلب (تظهر في البون)..."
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
            {isRoom && roomActive && (
              <div
                className="summary-row"
                style={{
                  color: roomRunning ? "#a855f7" : "#f59e0b",
                  fontWeight: "bold",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: "4px",
                  padding: "4px 0",
                }}
              >
                <span>
                  وقت اللعب ({elapsedLabel}){!roomRunning ? " — موقوف مؤقتاً ⏸️" : " ⏱️"}:
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <span>{roomTimeCharge.toFixed(2)} ج.م</span>
                  {roomRunning && onPauseRoomTime && (
                    <button
                      type="button"
                      onClick={onPauseRoomTime}
                      title="إيقاف وقت الغرفة مؤقتاً"
                      style={{
                        background: "rgba(245, 158, 11, 0.15)",
                        border: "1px solid #f59e0b",
                        color: "#f59e0b",
                        borderRadius: "4px",
                        padding: "2px 6px",
                        fontSize: "0.72rem",
                        cursor: "pointer",
                        fontWeight: "bold",
                      }}
                    >
                      ⏸️ إيقاف مؤقت
                    </button>
                  )}
                  {!roomRunning && onResumeRoomTime && (
                    <button
                      type="button"
                      onClick={onResumeRoomTime}
                      title="استئناف وقت الغرفة"
                      style={{
                        background: "rgba(34, 197, 94, 0.15)",
                        border: "1px solid #22c55e",
                        color: "#22c55e",
                        borderRadius: "4px",
                        padding: "2px 6px",
                        fontSize: "0.72rem",
                        cursor: "pointer",
                        fontWeight: "bold",
                      }}
                    >
                      ▶️ استئناف
                    </button>
                  )}
                  {onCancelRoomTime && (
                    <button
                      type="button"
                      onClick={onCancelRoomTime}
                      title="إلغاء وتصفير وقت الغرفة تماماً"
                      style={{
                        background: "rgba(239, 68, 68, 0.15)",
                        border: "1px solid var(--danger-color)",
                        color: "var(--danger-color)",
                        borderRadius: "4px",
                        padding: "2px 6px",
                        fontSize: "0.72rem",
                        cursor: "pointer",
                        fontWeight: "bold",
                      }}
                    >
                      إلغاء الوقت
                    </button>
                  )}
                </div>
              </div>
            )}
            {isRoom && !roomActive && onStartRoomTime && (
              <div
                className="summary-row"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "4px 0",
                }}
              >
                <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                  وقت الغرفة: لم يبدأ بعد
                </span>
                <button
                  type="button"
                  onClick={onStartRoomTime}
                  style={{
                    background: "#7e22ce",
                    color: "white",
                    border: "none",
                    borderRadius: "4px",
                    padding: "3px 8px",
                    fontSize: "0.75rem",
                    cursor: "pointer",
                    fontWeight: "bold",
                  }}
                >
                  ▶️ بدء وقت الغرفة
                </button>
              </div>
            )}
            <div className="summary-row total">
              <span>الإجمالي:</span>
              <span>{total.toFixed(2)} ج.م</span>
            </div>
          </div>

          <div className="cart-footer">
            <div className="cart-actions" style={{ padding: 0 }}>
              <button className="btn-secondary" onClick={onHoldOrder} disabled={items.length === 0}>
                حفظ وتعليق
              </button>
              <button className="btn-primary" onClick={onPay}>
                دفع الحساب
              </button>
            </div>

            {/* Secondary actions: small and below the main buttons so the check
                items stay readable on a small cashier screen. */}
            {(onPrintCopy || (currentTable && onTransfer && (items.length > 0 || (isRoom && roomActive)))) && (
              <div className="cart-mini-actions">
                {onPrintCopy && (
                  <button className="cart-mini-btn" onClick={onPrintCopy} title="طباعة نسخة من الفاتورة بدون تقفيل">
                    طباعة نسخة
                  </button>
                )}
                {currentTable && onTransfer && (items.length > 0 || (isRoom && roomActive)) && (
                  <button
                    className="cart-mini-btn"
                    onClick={onTransfer}
                    style={{ color: "#a855f7", borderColor: "#a855f7" }}
                    title="نقل / دمج / تقسيم الطاولة أو الغرفة"
                  >
                    نقل / دمج
                  </button>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
