import React, { useState, useEffect } from "react";

interface HeaderProps {
  operatorName: string;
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
  onShowCustomers: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  operatorName,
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
  onShowCustomers,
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
          <img
            src="/king.png"
            alt="الملك للطباعة"
            style={{ height: "34px", width: "auto", objectFit: "contain" }}
          />
          <span>الملك للطباعة</span>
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
      </div>

      <div className="header-left">
        <div className="header-clock">{time}</div>
        
        <button className="header-btn" onClick={onShowCustomers}>
          العملاء
        </button>

        <button className="header-btn" onClick={onShowAdmin}>
          الإدارة
        </button>

        <button className="header-btn" onClick={onShowInventory}>
          المخزن
        </button>
      </div>
    </header>
  );
};
