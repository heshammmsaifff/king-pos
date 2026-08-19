import React, { useState } from "react";
import { CartItem } from "./Cart";
import { TableRoom, MoveItem } from "../lib/api";

interface Props {
  fromSpaceId: string;
  fromSpaceName: string;
  items: CartItem[];
  spaces: TableRoom[];
  occupiedIds: string[];
  onClose: () => void;
  onConfirm: (toSpaceId: string, moves: MoveItem[]) => void;
}

/** Merge / move / split a table: pick a target and how many of each item to move. */
export const TransferModal: React.FC<Props> = ({
  fromSpaceId,
  fromSpaceName,
  items,
  spaces,
  occupiedIds,
  onClose,
  onConfirm,
}) => {
  const [toId, setToId] = useState<string>("");
  // Per-product quantity to move (defaults to 0 → the cashier picks).
  const [qty, setQty] = useState<Record<string, number>>({});

  const targets = spaces.filter((s) => s.id !== fromSpaceId);

  const setAll = (full: boolean) => {
    const next: Record<string, number> = {};
    items.forEach((it) => (next[it.product.id] = full ? it.quantity : 0));
    setQty(next);
  };

  const change = (id: string, max: number, delta: number) => {
    setQty((prev) => {
      const cur = prev[id] ?? 0;
      return { ...prev, [id]: Math.max(0, Math.min(max, cur + delta)) };
    });
  };

  const moves: MoveItem[] = items
    .map((it) => ({ product_id: it.product.id, quantity: qty[it.product.id] ?? 0 }))
    .filter((m) => m.quantity > 0);

  const totalMoving = moves.reduce((s, m) => s + m.quantity, 0);

  const confirm = () => {
    if (!toId || moves.length === 0) return;
    onConfirm(toId, moves);
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 1000 }} onClick={onClose}>
      <div className="modal-content" style={{ maxWidth: "500px" }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header" style={{ backgroundColor: "var(--bg-tertiary)" }}>
          <h3 className="modal-title">نقل / دمج / تقسيم — {fromSpaceName}</h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>

        <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
            <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>انقل إلى:</label>
            <select
              value={toId}
              onChange={(e) => setToId(e.target.value)}
              style={{ padding: "10px", borderRadius: "var(--radius-md)", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)" }}
            >
              <option value="">اختر الطاولة / الغرفة الهدف...</option>
              {targets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} {occupiedIds.includes(s.id) ? "(بها طلب — دمج)" : "(متاحة)"}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: "flex", gap: "8px", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>حدد الكمية المنقولة لكل صنف:</span>
            <div style={{ display: "flex", gap: "8px" }}>
              <button className="btn-secondary" style={{ padding: "5px 12px", fontSize: "0.8rem" }} onClick={() => setAll(true)}>نقل الكل</button>
              <button className="btn-secondary" style={{ padding: "5px 12px", fontSize: "0.8rem" }} onClick={() => setAll(false)}>تصفير</button>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "8px", maxHeight: "300px", overflowY: "auto" }}>
            {items.map((it) => {
              const moving = qty[it.product.id] ?? 0;
              return (
                <div key={it.product.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", backgroundColor: "var(--bg-primary)", borderRadius: "var(--radius-md)", padding: "8px 12px" }}>
                  <div>
                    <strong style={{ fontSize: "0.9rem" }}>{it.product.name}</strong>
                    <span style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginRight: "6px" }}>(الموجود: {it.quantity})</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <button className="qty-btn" onClick={() => change(it.product.id, it.quantity, -1)}>-</button>
                    <span style={{ minWidth: "24px", textAlign: "center", fontWeight: "bold" }}>{moving}</span>
                    <button className="qty-btn" onClick={() => change(it.product.id, it.quantity, 1)}>+</button>
                  </div>
                </div>
              );
            })}
            {items.length === 0 && <span style={{ color: "var(--text-secondary)" }}>لا توجد أصناف على هذه الطاولة.</span>}
          </div>

          <p style={{ fontSize: "0.75rem", color: "var(--text-secondary)", margin: 0 }}>
            نقل جزء من الأصناف = تقسيم. نقل الكل لطاولة بها طلب = دمج. نقل الكل لطاولة متاحة = نقل الزبون.
          </p>
        </div>

        <div className="modal-footer">
          <button className="btn-secondary" onClick={onClose}>إلغاء</button>
          <button className="btn-primary" onClick={confirm} disabled={!toId || totalMoving === 0}>
            تأكيد النقل ({totalMoving})
          </button>
        </div>
      </div>
    </div>
  );
};
