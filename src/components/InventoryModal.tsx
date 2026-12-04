import React, { useState } from "react";
import { Ingredient, formatStock } from "../data/inventory";

interface InventoryModalProps {
  inventory: Ingredient[];
  onClose: () => void;
}

export const InventoryModal: React.FC<InventoryModalProps> = ({
  inventory,
  onClose,
}) => {
  const [searchTerm, setSearchTerm] = useState<string>("");

  const filteredInventory = inventory.filter((item) =>
    item.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="modal-overlay" style={{ zIndex: 180 }}>
      <div className="modal-content" style={{ maxWidth: "700px", width: "95%" }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">رصيد المخزن والخامات</h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>

        <div className="modal-body" style={{ maxHeight: "70vh", overflowY: "auto" }}>
          {/* Search bar */}
          <div style={{ marginBottom: "15px" }}>
            <input
              type="text"
              className="search-input"
              placeholder="ابحث عن خامة (بانر، حبر، ورق، حلقات...)"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {filteredInventory.map((item) => {
              const isLowStock = item.stock <= item.minStockAlert;
              const isEmpty = item.stock <= 0;

              let statusColor = "var(--success-color)";
              let statusBg = "rgba(16, 185, 129, 0.08)";
              let statusText = "متوفر";

              if (isEmpty) {
                statusColor = "var(--danger-color)";
                statusBg = "rgba(239, 68, 68, 0.12)";
                statusText = "نافد!";
              } else if (isLowStock) {
                statusColor = "#f59e0b"; // Amber warning
                statusBg = "rgba(245, 158, 11, 0.12)";
                statusText = "منخفض";
              }

              return (
                <div
                  key={item.id}
                  style={{
                    backgroundColor: "var(--bg-tertiary)",
                    border: `1px solid ${isLowStock ? statusColor : "var(--border-color)"}`,
                    borderRadius: "var(--radius-md)",
                    padding: "15px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "10px",
                    transition: "all 0.2s"
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    {/* Name */}
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <strong style={{ fontSize: "1rem" }}>{item.name}</strong>
                    </div>

                    {/* Stock Display & Badges */}
                    <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                      <div
                        style={{
                          fontSize: "0.8rem",
                          fontWeight: "bold",
                          color: statusColor,
                          backgroundColor: statusBg,
                          padding: "2px 8px",
                          borderRadius: "var(--radius-sm)"
                        }}
                      >
                        {statusText}
                      </div>
                      <span style={{ fontSize: "1.1rem", fontWeight: "900", color: isLowStock ? statusColor : "var(--text-primary)" }}>
                        {formatStock(item.stock, item.unitType, item.unitLabel)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn-secondary" onClick={onClose}>
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
};
