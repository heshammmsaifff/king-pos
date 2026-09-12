import React from "react";
import { TableRoom, roomElapsed, roomCharge } from "../lib/api";

interface TableSelectModalProps {
  spaces: TableRoom[];
  occupiedTables: string[]; // ids that currently hold a working order
  selectedTable: string | null;
  nowMs: number;
  onClose: () => void;
  onSelectTable: (id: string) => void;
  onStartRoom: (id: string) => void;
  onPauseRoom?: (id: string) => void;
  onResumeRoom?: (id: string) => void;
  onCancelRoomTime?: (id: string) => void;
}

function fmtDuration(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const p = (n: number) => n.toString().padStart(2, "0");
  return `${p(h)}:${p(m)}:${p(s)}`;
}

export const TableSelectModal: React.FC<TableSelectModalProps> = ({
  spaces,
  occupiedTables,
  selectedTable,
  nowMs,
  onClose,
  onSelectTable,
  onStartRoom,
  onPauseRoom,
  onResumeRoom,
  onCancelRoomTime,
}) => {
  const tables = spaces.filter((s) => s.type === "table");
  const rooms = spaces.filter((s) => s.type === "ps_room");

  const openOrder = (id: string) => {
    onSelectTable(id);
    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" style={{ maxWidth: "720px" }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">خريطة الطاولات والغرف</h3>
          <button
            className="modal-close"
            onClick={onClose}
            title="إغلاق النافذة"
            style={{ fontSize: "1.4rem", fontWeight: "bold" }}
          >
            ×
          </button>
        </div>

        <div className="modal-body">
          {/* Tables */}
          <h4 style={{ margin: "0 0 12px", fontWeight: "bold" }}>الطاولات</h4>
          <div className="table-grid">
            {tables.map((t) => {
              const isOccupied = occupiedTables.includes(t.id);
              const isSelected = selectedTable === t.id;
              let cls = "table-item";
              if (isOccupied) cls += " occupied";
              if (isSelected) cls += " selected";
              return (
                <div key={t.id} className={cls} onClick={() => openOrder(t.id)}>
                  <span style={{ fontSize: "0.9rem", fontWeight: "bold" }}>{t.name}</span>
                  <span className="table-status">
                    {isSelected ? "محددة" : isOccupied ? "مشغولة" : "متاحة"}
                  </span>
                </div>
              );
            })}
            {tables.length === 0 && (
              <span style={{ color: "var(--text-secondary)" }}>لا توجد طاولات — أضِفها من الإدارة.</span>
            )}
          </div>

          {/* PlayStation rooms */}
          <h4 style={{ margin: "22px 0 12px", fontWeight: "bold" }}>غرف البلايستيشن</h4>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))", gap: "10px" }}>
            {rooms.map((r) => {
              const isRunning = !!r.start_time;
              const isPaused = !r.start_time && (r.accumulated_seconds || 0) > 0;
              const hasOrder = occupiedTables.includes(r.id);
              const secs = roomElapsed(r, nowMs);
              const cost = roomCharge(secs, r.hourly_rate);
              const isSelected = selectedTable === r.id;

              const borderColor = isSelected
                ? "var(--accent-color)"
                : isRunning
                ? "#a855f7"
                : isPaused
                ? "#f59e0b"
                : "var(--border-color)";

              const badgeBg = isRunning
                ? "#a855f7"
                : isPaused
                ? "#f59e0b"
                : "var(--success-color)";

              const badgeText = isRunning
                ? "تعمل ⏱️"
                : isPaused
                ? "موقوفة مؤقتاً ⏸️"
                : "متاحة";

              return (
                <div
                  key={r.id}
                  style={{
                    backgroundColor: "var(--bg-secondary)",
                    border: `2px solid ${borderColor}`,
                    borderRadius: "var(--radius-md)",
                    padding: "8px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "4px" }}>
                    <strong style={{ fontSize: "0.85rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.name}</strong>
                    <span
                      style={{
                        fontSize: "0.62rem",
                        fontWeight: "bold",
                        color: "white",
                        backgroundColor: badgeBg,
                        borderRadius: "999px",
                        padding: "1px 6px",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {badgeText}
                    </span>
                  </div>
                  <span style={{ fontSize: "0.68rem", color: "var(--text-secondary)" }}>
                    {(r.hourly_rate || 0).toFixed(0)} ج.م/س {hasOrder ? "• بها طلب" : ""}
                  </span>

                  {secs > 0 && (
                    <div style={{ textAlign: "center", backgroundColor: "var(--bg-primary)", borderRadius: "6px", padding: "4px" }}>
                      <div style={{ fontFamily: "monospace", fontSize: "0.95rem", fontWeight: 900, direction: "ltr", color: isPaused ? "#f59e0b" : "var(--text-primary)" }}>
                        {fmtDuration(secs)}
                      </div>
                      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: "4px" }}>
                        <span style={{ color: isPaused ? "#f59e0b" : "var(--success-color)", fontWeight: "bold", fontSize: "0.72rem" }}>
                          {cost.toFixed(0)} ج.م
                        </span>
                        {isPaused && (
                          <span style={{ fontSize: "0.62rem", color: "#f59e0b", fontWeight: "bold" }}>
                            (موقوف)
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  <div style={{ display: "flex", gap: "4px" }}>
                    <button className="btn-primary" style={{ flex: 1, padding: "5px", fontSize: "0.7rem" }} onClick={() => openOrder(r.id)}>
                      الطلب
                    </button>
                    {isRunning ? (
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ flex: 1.2, padding: "5px", fontSize: "0.7rem", backgroundColor: "#d97706" }}
                        onClick={() => onPauseRoom && onPauseRoom(r.id)}
                        title="إيقاف وقت الغرفة مؤقتاً"
                      >
                        ⏸️ إيقاف
                      </button>
                    ) : isPaused ? (
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ flex: 1.2, padding: "5px", fontSize: "0.7rem", backgroundColor: "#16a34a" }}
                        onClick={() => onResumeRoom ? onResumeRoom(r.id) : onStartRoom(r.id)}
                        title="استئناف وقت الغرفة"
                      >
                        ▶️ استئناف
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ flex: 1.2, padding: "5px", fontSize: "0.7rem", backgroundColor: "#7e22ce" }}
                        onClick={() => onStartRoom(r.id)}
                      >
                        بدء الوقت
                      </button>
                    )}
                  </div>

                  {secs > 0 && onCancelRoomTime && (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{
                        padding: "3px",
                        fontSize: "0.65rem",
                        color: "var(--danger-color)",
                        borderColor: "var(--danger-color)",
                        fontWeight: "bold",
                      }}
                      onClick={() => onCancelRoomTime(r.id)}
                      title="إلغاء وتصفير وقت الغرفة تماماً"
                    >
                      إلغاء الوقت وتصفيره
                    </button>
                  )}
                </div>
              );
            })}
            {rooms.length === 0 && (
              <span style={{ color: "var(--text-secondary)" }}>لا توجد غرف — أضِفها من الإدارة.</span>
            )}
          </div>
        </div>

        <div className="modal-footer" style={{ justifyContent: "center" }}>
          <button
            className="btn-secondary"
            onClick={onClose}
            style={{
              padding: "8px 28px",
              fontSize: "0.9rem",
              fontWeight: "bold",
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
            }}
          >
            <span>✕</span>
            <span>إغلاق النافذة</span>
          </button>
        </div>
      </div>
    </div>
  );
};
