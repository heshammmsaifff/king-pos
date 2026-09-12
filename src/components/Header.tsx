import React, { useState, useEffect } from "react";

interface HeaderProps {
  operatorName: string;
  currentTable: string | null;
  onClearTable: () => void;
  onShowTables: () => void;
  occupiedTablesCount: number;
  onShowInventory: () => void;
  onShowAdmin: () => void;
  onLogout: () => void;
  onCloseShift: () => void;
  onShowShiftStatus: () => void;
  onShiftReport: () => void;
  onAddExpense: () => void;
  onShowExpensesList: () => void;
  onShowInvoices: () => void;
  onShowWaste: () => void;
  onShowRooms?: () => void;
  occupiedRoomsCount: number;
}

export const Header: React.FC<HeaderProps> = ({
  operatorName,
  currentTable,
  onClearTable,
  onShowTables,
  occupiedTablesCount,
  onShowInventory,
  onShowAdmin,
  onLogout,
  onCloseShift,
  onShowShiftStatus,
  onShiftReport,
  onAddExpense,
  onShowExpensesList,
  onShowInvoices,
  onShowWaste,
  occupiedRoomsCount,
}) => {
  const [time, setTime] = useState<string>("");

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setTime(
        now.toLocaleTimeString("ar-SA", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      );
    };

    updateClock();
    const interval = setInterval(updateClock, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <header className="pos-header">
      <div className="header-right">
        <div className="header-logo">
          <span>nu</span>
        </div>
        <div className="operator-info" style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          الكاشير: <strong>{operatorName}</strong>
          <button 
            onClick={onShowShiftStatus}
            style={{
              background: "none",
              border: "none",
              color: "var(--success-color)",
              fontSize: "0.8rem",
              cursor: "pointer",
              fontWeight: "bold",
              textDecoration: "underline",
              padding: 0
            }}
          >
            تفاصيل الوردية
          </button>
          <span style={{ color: "var(--border-color)" }}>|</span>
          <button
            onClick={onShiftReport}
            style={{
              background: "none",
              border: "none",
              color: "#38bdf8",
              fontSize: "0.8rem",
              cursor: "pointer",
              fontWeight: "bold",
              textDecoration: "underline",
              padding: 0
            }}
          >
            تقرير الوردية PDF
          </button>
          <span style={{ color: "var(--border-color)" }}>|</span>
          <button
            onClick={onAddExpense}
            style={{
              background: "none",
              border: "none",
              color: "#fb923c",
              fontSize: "0.8rem",
              cursor: "pointer",
              fontWeight: "bold",
              textDecoration: "underline",
              padding: 0
            }}
          >
            تسجيل مصروف
          </button>
          <span style={{ color: "var(--border-color)" }}>|</span>
          <button
            onClick={onShowExpensesList}
            style={{
              background: "none",
              border: "none",
              color: "#fb923c",
              fontSize: "0.8rem",
              cursor: "pointer",
              fontWeight: "bold",
              textDecoration: "underline",
              padding: 0
            }}
          >
            عرض المصروفات
          </button>
          <span style={{ color: "var(--border-color)" }}>|</span>
          <button
            onClick={onShowInvoices}
            style={{
              background: "none",
              border: "none",
              color: "#38bdf8",
              fontSize: "0.8rem",
              cursor: "pointer",
              fontWeight: "bold",
              textDecoration: "underline",
              padding: 0
            }}
          >
            سجل الفواتير
          </button>
          <span style={{ color: "var(--border-color)" }}>|</span>
          <button
            onClick={onShowWaste}
            style={{
              background: "none",
              border: "none",
              color: "#f87171",
              fontSize: "0.8rem",
              cursor: "pointer",
              fontWeight: "bold",
              textDecoration: "underline",
              padding: 0
            }}
          >
            الهدر
          </button>
          <span style={{ color: "var(--border-color)" }}>|</span>
          <button
            onClick={onCloseShift}
            style={{
              background: "none",
              border: "none",
              color: "var(--accent-color)",
              fontSize: "0.8rem",
              cursor: "pointer",
              fontWeight: "bold",
              textDecoration: "underline",
              padding: 0
            }}
          >
            إغلاق الوردية
          </button>
          <span style={{ color: "var(--border-color)" }}>|</span>
          <button 
            onClick={onLogout}
            style={{
              background: "none",
              border: "none",
              color: "var(--danger-color)",
              fontSize: "0.8rem",
              cursor: "pointer",
              fontWeight: "bold",
              textDecoration: "underline",
              padding: 0
            }}
          >
            خروج
          </button>
        </div>
        {currentTable && (
          <div
            className="table-select-badge"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              fontSize: "0.9rem",
              padding: "4px 8px 4px 12px",
              backgroundColor: "rgba(59, 130, 246, 0.12)",
              border: "1.5px solid var(--accent-color)",
              borderRadius: "var(--radius-md)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <span style={{ fontSize: "1rem" }}>🪑</span>
              <span style={{ fontWeight: "bold", color: "var(--text-primary)" }}>{currentTable}</span>
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onClearTable();
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                backgroundColor: "#ef4444",
                color: "white",
                border: "none",
                borderRadius: "6px",
                padding: "4px 10px",
                fontSize: "0.8rem",
                fontWeight: "bold",
                cursor: "pointer",
                boxShadow: "0 1px 2px rgba(0,0,0,0.15)",
                transition: "background-color 0.15s ease",
              }}
              title="إغلاق الطاولة والعودة للسفري"
            >
              <span style={{ fontSize: "0.85rem", lineHeight: 1 }}>✕</span>
              <span>إغلاق الطاولة</span>
            </button>
          </div>
        )}
      </div>

      <div className="header-left">
        <div className="header-clock">{time}</div>
        
        <button className="header-btn" onClick={onShowAdmin}>
          الإدارة
        </button>

        <button className="header-btn" onClick={onShowInventory}>
          المخزن
        </button>

        <button
          className="header-btn"
          onClick={onShowTables}
          style={{
            position: "relative",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
          }}
          title="خريطة الطاولات وغرف البلايستيشن"
        >
          <span>خريطة الطاولات والغرف</span>
          {(occupiedTablesCount > 0 || (occupiedRoomsCount || 0) > 0) && (
            <span
              style={{
                position: "absolute",
                top: "-8px",
                right: "-8px",
                backgroundColor: (occupiedRoomsCount || 0) > 0 ? "#a855f7" : "var(--accent-color)",
                color: "white",
                fontSize: "0.75rem",
                fontWeight: "bold",
                borderRadius: "10px",
                minWidth: "20px",
                height: "20px",
                padding: "0 5px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                border: "2px solid var(--bg-secondary)",
              }}
            >
              {occupiedTablesCount + (occupiedRoomsCount || 0)}
            </span>
          )}
        </button>
      </div>
    </header>
  );
};
