import React, { useState } from "react";
import toast from "react-hot-toast";
import Swal from "sweetalert2";

interface ExpenseItem {
  id: string;
  amount: number;
  reason: string;
  timestamp: string;
}

interface Props {
  /** The current open shift (holds its expenses in memory). */
  shift: {
    seq?: number;
    id: string;
    openedByName: string;
    expenses?: ExpenseItem[];
    totalExpenses?: number;
  };
  restaurantName: string;
  printerName: string;
  onEditExpense: (id: string, amount: number, reason: string) => void;
  onDeleteExpense: (id: string) => void;
  onPrint: (content: string) => void;
  onClose: () => void;
}

const th: React.CSSProperties = { padding: "10px", textAlign: "right", color: "var(--text-secondary)", fontSize: "0.82rem" };
const td: React.CSSProperties = { padding: "10px", textAlign: "right", fontSize: "0.88rem" };

/** The current shift's expenses for the cashier: view, edit, delete and print. */
export const ExpensesListModal: React.FC<Props> = ({
  shift,
  restaurantName,
  printerName,
  onEditExpense,
  onDeleteExpense,
  onPrint,
  onClose,
}) => {
  const expenses = shift.expenses || [];
  const total = Number(shift.totalExpenses ?? expenses.reduce((s, e) => s + e.amount, 0));

  const [editId, setEditId] = useState<string | null>(null);
  const [editAmount, setEditAmount] = useState<string>("");
  const [editReason, setEditReason] = useState<string>("");

  const startEdit = (x: ExpenseItem) => {
    setEditId(x.id);
    setEditAmount(String(x.amount));
    setEditReason(x.reason);
  };

  const saveEdit = () => {
    const amount = parseFloat(editAmount);
    if (isNaN(amount) || amount <= 0) {
      toast.error("الرجاء إدخال مبلغ صحيح أكبر من الصفر.");
      return;
    }
    if (!editReason.trim()) {
      toast.error("الرجاء إدخال سبب المصروف.");
      return;
    }
    onEditExpense(editId!, amount, editReason.trim());
    setEditId(null);
  };

  const confirmDelete = (x: ExpenseItem) => {
    Swal.fire({
      title: "حذف المصروف؟",
      text: `سيتم حذف "${x.reason}" بقيمة ${x.amount.toFixed(2)} ج.م من الوردية.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#ef4444",
      cancelButtonColor: "#6b7280",
      confirmButtonText: "نعم، احذف",
      cancelButtonText: "إلغاء",
    }).then((r) => {
      if (r.isConfirmed) onDeleteExpense(x.id);
    });
  };

  // Print just the expenses sheet for this shift (separate from the receipt).
  const printExpenses = () => {
    if (!printerName.trim()) {
      toast.error("لم يتم تحديد طابعة الفواتير في الإعدادات.");
      return;
    }
    let content = `
==========================================
       ${restaurantName}
       كشف مصروفات الوردية
==========================================
رقم الوردية: ${shift.seq ?? shift.id.replace("shift_", "")}
الموظف     : ${shift.openedByName}
التاريخ    : ${new Date().toLocaleString("ar-EG")}
------------------------------------------
`;
    expenses.forEach((x) => {
      content += `${x.timestamp}  ${x.reason}\n   ${x.amount.toFixed(2)} ج.م\n`;
    });
    if (expenses.length === 0) content += `لا توجد مصروفات\n`;
    content += `------------------------------------------
إجمالي المصروفات: ${total.toFixed(2)} ج.م
==========================================
`;
    onPrint(content);
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 999 }} onClick={onClose}>
      <div className="modal-content" style={{ maxWidth: "600px", width: "95%", maxHeight: "92vh", display: "flex", flexDirection: "column" }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header" style={{ backgroundColor: "var(--bg-tertiary)" }}>
          <h3 className="modal-title">مصروفات الوردية الحالية</h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>

        <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "14px", overflowY: "auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", backgroundColor: "var(--bg-primary)", padding: "12px 15px", borderRadius: "var(--radius-md)", flexWrap: "wrap", gap: "8px" }}>
            <span>
              الوردية <strong>#{shift.seq ?? shift.id.replace("shift_", "")}</strong> — الكاشير: <strong>{shift.openedByName}</strong>
            </span>
            <span style={{ fontWeight: "900", color: "var(--danger-color)" }}>
              الإجمالي: {total.toFixed(2)} ج.م
            </span>
          </div>

          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "2px solid var(--border-color)" }}>
                  <th style={th}>التوقيت</th>
                  <th style={th}>البيان</th>
                  <th style={th}>المبلغ</th>
                  <th style={th}></th>
                </tr>
              </thead>
              <tbody>
                {expenses.map((x) => (
                  <React.Fragment key={x.id}>
                    <tr style={{ borderBottom: "1px solid var(--border-color)" }}>
                      <td style={{ ...td, direction: "ltr", textAlign: "right" }}>{x.timestamp}</td>
                      <td style={td}>{x.reason}</td>
                      <td style={{ ...td, color: "var(--danger-color)", fontWeight: "bold" }}>{x.amount.toFixed(2)} ج.م</td>
                      <td style={{ ...td, whiteSpace: "nowrap" }}>
                        <button
                          onClick={() => (editId === x.id ? setEditId(null) : startEdit(x))}
                          style={{ background: "none", border: "none", color: "var(--accent-color)", cursor: "pointer", fontWeight: "bold", fontSize: "0.8rem" }}
                        >
                          {editId === x.id ? "إلغاء" : "تعديل"}
                        </button>
                        <button
                          onClick={() => confirmDelete(x)}
                          style={{ background: "none", border: "none", color: "var(--danger-color)", cursor: "pointer", fontWeight: "bold", fontSize: "0.8rem", marginRight: "8px" }}
                        >
                          حذف
                        </button>
                      </td>
                    </tr>
                    {editId === x.id && (
                      <tr>
                        <td colSpan={4} style={{ padding: "8px 10px" }}>
                          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center", backgroundColor: "var(--bg-primary)", padding: "10px", borderRadius: "var(--radius-md)" }}>
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={editAmount}
                              onChange={(e) => setEditAmount(e.target.value)}
                              placeholder="المبلغ"
                              style={{ width: "110px", padding: "6px 10px", borderRadius: "6px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)" }}
                            />
                            <input
                              type="text"
                              value={editReason}
                              onChange={(e) => setEditReason(e.target.value)}
                              placeholder="البيان"
                              style={{ flex: 1, minWidth: "140px", padding: "6px 10px", borderRadius: "6px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)" }}
                            />
                            <button className="btn-primary" style={{ padding: "6px 16px", fontSize: "0.8rem" }} onClick={saveEdit}>
                              حفظ
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
                {expenses.length === 0 && (
                  <tr><td style={{ ...td, textAlign: "center", color: "var(--text-secondary)" }} colSpan={4}>لا توجد مصروفات مسجلة في هذه الوردية.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn-secondary" onClick={onClose}>إغلاق</button>
          <button className="btn-primary" onClick={printExpenses} style={{ backgroundColor: "#fb923c" }}>
            طباعة كشف المصروفات
          </button>
        </div>
      </div>
    </div>
  );
};
