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
  onShowRooms: () => void;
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
  onShowRooms,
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
          <div className="table-select-badge" style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.9rem", padding: "4px 12px" }}>
            {currentTable}
            <button
              onClick={(e) => {
                e.stopPropagation();
                onClearTable();
              }}
              style={{
                background: "none",
                border: "none",
                color: "var(--danger-color)",
                cursor: "pointer",
                fontWeight: "bold",
                marginRight: "5px",
                fontSize: "1rem"
              }}
              title="إلغاء تحديد الطاولة"
            >
              ×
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

        <button className="header-btn" onClick={onShowRooms} style={{ position: "relative" }}>
          البلايستيشن
          {occupiedRoomsCount > 0 && (
            <span style={{
              position: "absolute",
              top: "-8px",
              right: "-8px",
              backgroundColor: "#a855f7",
              color: "white",
              fontSize: "0.75rem",
              fontWeight: "bold",
              borderRadius: "50%",
              width: "20px",
              height: "20px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              border: "2px solid var(--bg-secondary)"
            }}>
              {occupiedRoomsCount}
            </span>
          )}
        </button>

        <button className="header-btn" onClick={onShowTables} style={{ position: "relative" }}>
          خريطة الطاولات
          {occupiedTablesCount > 0 && (
            <span style={{
              position: "absolute",
              top: "-8px",
              right: "-8px",
              backgroundColor: "var(--accent-color)",
              color: "white",
              fontSize: "0.75rem",
              fontWeight: "bold",
              borderRadius: "50%",
              width: "20px",
              height: "20px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              border: "2px solid var(--bg-secondary)"
            }}>
              {occupiedTablesCount}
            </span>
          )}
        </button>
      </div>
    </header>
  );
};
