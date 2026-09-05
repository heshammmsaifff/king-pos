import React, { useState } from "react";
import { CartItem } from "./Cart";
import { TableRoom, MoveItem } from "../lib/api";

interface Props {
  fromSpaceId: string;
  fromSpaceName: string;
  items: CartItem[];
  spaces: TableRoom[];
  occupiedIds: string[];
  isRoom?: boolean;
  roomSeconds?: number;
  onClose: () => void;
  onConfirm: (toSpaceId: string, moves: MoveItem[], transferTime: boolean) => void;
}

/** Merge / move / split a table or room: pick a target, choose whether to transfer room time, and how many of each item to move. */
export const TransferModal: React.FC<Props> = ({
  fromSpaceId,
  fromSpaceName,
  items,
  spaces,
  occupiedIds,
  isRoom = false,
  roomSeconds = 0,
  onClose,
  onConfirm,
}) => {
  const [toId, setToId] = useState<string>("");
  const [transferTime, setTransferTime] = useState<boolean>(isRoom && roomSeconds > 0);
  // Per-product quantity to move (defaults to 0 → the cashier picks).
  const [qty, setQty] = useState<Record<string, number>>({});

  const targets = spaces.filter((s) => s.id !== fromSpaceId);
  const targetSpace = targets.find((s) => s.id === toId);
  const targetIsRoom = targetSpace?.type === "ps_room";

  const hasRoomTime = isRoom && roomSeconds > 0;
  const timeLabel = (() => {
    const h = Math.floor(roomSeconds / 3600);
    const m = Math.floor((roomSeconds % 3600) / 60);
    const s = roomSeconds % 60;
    const p = (n: number) => n.toString().padStart(2, "0");
    return `${p(h)}:${p(m)}:${p(s)}`;
  })();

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
  const canSubmit = toId && (totalMoving > 0 || (hasRoomTime && transferTime && targetIsRoom));

  const confirm = () => {
    if (!canSubmit) return;
    onConfirm(toId, moves, Boolean(hasRoomTime && transferTime && targetIsRoom));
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

          {hasRoomTime && (
            <div style={{ backgroundColor: "rgba(168, 85, 247, 0.12)", border: "1px solid #a855f7", borderRadius: "var(--radius-md)", padding: "10px 12px", display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "0.88rem", fontWeight: "bold", color: "#c084fc" }}>وقت جلسة الغرفة: {timeLabel}</span>
                {targetIsRoom ? (
                  <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", fontSize: "0.85rem", fontWeight: "bold", color: "var(--text-primary)" }}>
                    <input
                      type="checkbox"
                      checked={transferTime}
                      onChange={(e) => setTransferTime(e.target.checked)}
                      style={{ width: "16px", height: "16px", cursor: "pointer" }}
                    />
                    <span>نقل / دمج وقت الغرفة</span>
                  </label>
                ) : (
                  <span style={{ fontSize: "0.78rem", color: "var(--danger-color)" }}>
                    {toId ? "⚠️ الهدف طاولة عادية (الأصناف فقط تُنقل)" : "اختر غرفة لنقل الوقت"}
                  </span>
                )}
              </div>
              {targetIsRoom && transferTime && (
                <span style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>
                  {occupiedIds.includes(toId)
                    ? "سيتم دمج وقت هذه الغرفة مع وقت الغرفة الهدف وتصفير الغرفة الحالية."
                    : "سيتم نقل وقت الغرفة وبدء تشغيل الغرفة الهدف وتصفير الحالية."}
                </span>
              )}
            </div>
          )}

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
            {items.length === 0 && <span style={{ color: "var(--text-secondary)" }}>لا توجد أصناف طلبات (نقل الوقت فقط).</span>}
          </div>

          <p style={{ fontSize: "0.75rem", color: "var(--text-secondary)", margin: 0 }}>
            نقل جزء من الأصناف = تقسيم. نقل الكل لمكان به طلب = دمج. نقل الكل لمكان متاح = نقل الزبون.
          </p>
        </div>

        <div className="modal-footer">
          <button className="btn-secondary" onClick={onClose}>إلغاء</button>
          <button className="btn-primary" onClick={confirm} disabled={!canSubmit}>
            تأكيد {transferTime && targetIsRoom ? "نقل ودمج الغرفة" : "النقل"} ({totalMoving > 0 ? `${totalMoving} صنف` : "الوقت"})
          </button>
        </div>
      </div>
    </div>
  );
};
