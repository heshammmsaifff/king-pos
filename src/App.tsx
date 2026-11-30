import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import * as api from "./lib/api";
import { TableRoom } from "./lib/api";
import { ShiftReportModal } from "./components/ShiftReportModal";
import { TransferModal } from "./components/TransferModal";
import { WelcomeModal } from "./components/WelcomeModal";
import { InvoiceHistoryModal } from "./components/InvoiceHistoryModal";
import { ExpensesListModal } from "./components/ExpensesListModal";
import { WasteModal } from "./components/WasteModal";
import { buildReceiptText, formatDateTime12 } from "./lib/receipt";
import { playNotification } from "./lib/sound";
import { smartPrint } from "./lib/receipt-printer";
import { RoomCopyModal } from "./components/RoomCopyModal";
import { CancelItemModal } from "./components/CancelItemModal";
import { Header } from "./components/Header";
import { Categories } from "./components/Categories";
import { ProductGrid } from "./components/ProductGrid";
import { Cart, CartItem } from "./components/Cart";
import { PaymentModal } from "./components/PaymentModal";
import { TableSelectModal } from "./components/TableSelectModal";
import { PinModal } from "./components/PinModal";
import { InventoryModal } from "./components/InventoryModal";
import { AdminPage } from "./components/AdminPage";
import { Product, Category } from "./data/products";
import { Ingredient, UnitType } from "./data/inventory";
import toast, { Toaster, ToastBar } from "react-hot-toast";
import Swal from "sweetalert2";
import "./App.css";

type PendingAction =
  | { type: "update_quantity"; productId: string; delta: number; reason?: string }
  | { type: "remove_item"; productId: string; reason?: string }
  | { type: "clear_cart"; reason?: string }
  | { type: "open_admin" };

interface ShiftProductItem {
  productId: string;
  productName: string;
  quantity: number;
  price: number;
  destination?: string;
}

interface ExpenseItem {
  id: string;
  amount: number;
  reason: string;
  timestamp: string;
}

interface Shift {
  id: string;
  seq?: number; // sequential, human-friendly shift number
  openedBy: string;
  openedByName: string;
  openedAt: string;
  closedBy?: string;
  closedByName?: string;
  closedAt?: string;
  openingCash: number;
  totalSalesCash: number;
  totalSalesCard: number;
  /** Captain takeaway sales (finalized on the server), tracked separately but
   *  counted as cash in the expected drawer. */
  captainTakeaway?: number;
  /** Captain takeaway electronic sales (visa/instapay/vodafone) finalized on the server. */
  captainTakeawayCard?: number;
  salesCount: number;
  actualCash?: number;
  difference?: number;
  status: "open" | "closed";
  expenses?: ExpenseItem[];
  totalExpenses?: number;
  soldItems?: ShiftProductItem[];
  kitchenSales?: number;
  barSales?: number;
}

/** Compute kitchen and bar sales from a shift with fallbacks to soldItems */
function getShiftKitchenBar(sh: Shift, allProducts?: Product[]): { kitchen: number; bar: number } {
  let kitchen = sh.kitchenSales || 0;
  let bar = sh.barSales || 0;

  if (kitchen === 0 && bar === 0 && Array.isArray(sh.soldItems) && sh.soldItems.length > 0) {
    let k = 0;
    let b = 0;
    sh.soldItems.forEach((it) => {
      const dest =
        it.destination ||
        allProducts?.find((p) => p.id === it.productId)?.destination ||
        "kitchen";
      const total = (Number(it.price) || 0) * (Number(it.quantity) || 1);
      if (dest === "bar") b += total;
      else k += total;
    });
    return { kitchen: k, bar: b };
  }
  return { kitchen, bar };
}

/** Unified Toast component with quick 2.5s auto-dismiss & custom X close button */
function AppToaster() {
  return (
    <Toaster
      position="top-center"
      reverseOrder={false}
      toastOptions={{
        duration: 2500, // Disappears fast after 2.5 seconds
        style: {
          padding: "10px 14px",
          borderRadius: "8px",
          background: "#1e293b",
          color: "#fff",
          fontSize: "0.92rem",
          boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.4)",
        },
      }}
    >
      {(t) => (
        <ToastBar toast={t}>
          {({ icon, message }) => (
            <div style={{ display: "flex", alignItems: "center", gap: "10px", width: "100%" }}>
              {icon}
              <div style={{ flex: 1, textAlign: "right" }}>{message}</div>
              {t.type !== "loading" && t.duration !== Infinity && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toast.dismiss(t.id);
                  }}
                  style={{
                    background: "rgba(255, 255, 255, 0.1)",
                    border: "none",
                    borderRadius: "50%",
                    width: "22px",
                    height: "22px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#cbd5e1",
                    cursor: "pointer",
                    fontSize: "12px",
                    fontWeight: "bold",
                    lineHeight: 1,
                    padding: 0,
                    marginRight: "4px",
                    transition: "all 0.15s ease",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = "rgba(239, 68, 68, 0.25)";
                    e.currentTarget.style.color = "#ef4444";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = "rgba(255, 255, 255, 0.1)";
                    e.currentTarget.style.color = "#cbd5e1";
                  }}
                  title="إغلاق الإشعار"
                >
                  ✕
                </button>
              )}
            </div>
          )}
        </ToastBar>
      )}
    </Toaster>
  );
}

function CashierLogin({ cashiers, onLogin }: { cashiers: any[], onLogin: (user: string, pass: string) => void }) {
  const [selectedUser, setSelectedUser] = useState<string>("");
  const [password, setPassword] = useState<string>("");

  useEffect(() => {
    if (cashiers.length > 0) {
      setSelectedUser(cashiers[0].username);
    }
  }, [cashiers]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onLogin(selectedUser, password);
    setPassword("");
  };

  return (
    <div className="login-container">
      <div className="login-card">
        <div className="login-header-group">
          <h1 className="login-logo">nu</h1>
          <p className="login-subtitle">نظام إدارة وبيع التذاكر والمبيعات</p>
        </div>
        <form onSubmit={handleSubmit} className="login-form">
          <div className="login-input-group">
            <label className="login-label">اختر الكاشير:</label>
            <select
              className="login-select"
              value={selectedUser}
              onChange={(e) => setSelectedUser(e.target.value)}
            >
              {cashiers.map((c) => (
                <option key={c.username} value={c.username}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="login-input-group">
            <label className="login-label">كلمة المرور:</label>
            <input
              type="password"
              className="login-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="أدخل كلمة المرور"
              required
            />
          </div>
          <button type="submit" className="login-submit-btn">
            تسجيل الدخول
          </button>
        </form>
      </div>
    </div>
  );
}

function OpenShiftView({
  cashierName,
  onOpen,
  onShowAdmin,
  onLogout,
}: {
  cashierName: string;
  onOpen: (openingCash: number) => void;
  onShowAdmin: () => void;
  onLogout: () => void;
}) {
  const [openingCashInput, setOpeningCashInput] = useState<string>("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(openingCashInput);
    if (isNaN(val) || val < 0) {
      toast.error("الرجاء إدخال مبلغ عهدة صحيح!");
      return;
    }
    onOpen(val);
  };

  return (
    <div className="login-container">
      <div className="login-card" style={{ width: "460px" }}>
        <div style={{ position: "absolute", top: "15px", left: "15px" }}>
          <button
            onClick={onLogout}
            style={{
              background: "none",
              border: "none",
              color: "var(--danger-color)",
              fontSize: "0.85rem",
              cursor: "pointer",
              fontWeight: "bold",
              textDecoration: "underline",
            }}
          >
            خروج
          </button>
        </div>
        <div className="login-header-group">
          <h2 className="login-logo">فتح وردية جديدة</h2>
          <p className="login-subtitle">الكاشير: {cashierName}</p>
          <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginTop: "10px" }}>
            يرجى إدخال الرصيد الافتتاحي المتوفر في درج الكاش لبدء تلقي الطلبات.
          </p>
        </div>
        <form onSubmit={handleSubmit} className="login-form">
          <div className="login-input-group">
            <label className="login-label">مبلغ فتح الدرج الافتتاحي (ج.م):</label>
            <input
              type="number"
              step="0.01"
              min="0"
              className="login-input"
              value={openingCashInput}
              onChange={(e) => setOpeningCashInput(e.target.value)}
              placeholder="0.00"
              autoFocus
              required
            />
          </div>
          <div style={{ display: "flex", gap: "10px", marginTop: "10px" }}>
            <button type="submit" className="login-submit-btn" style={{ flex: 2, margin: 0 }}>
              فتح الوردية وبدء العمل
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={onShowAdmin}
              style={{ flex: 1, padding: "14px", height: "auto", borderRadius: "var(--radius-md)" }}
            >
              الإدارة
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CloseShiftModal({
  shift,
  products,
  onClose,
  onConfirm,
}: {
  shift: Shift;
  products?: Product[];
  onClose: () => void;
  onConfirm: (actualCash: number) => void;
}) {
  const [actualCashInput, setActualCashInput] = useState<string>("");
  const totalExp = shift.totalExpenses || 0;
  const cap = shift.captainTakeaway || 0;
  const capCard = shift.captainTakeawayCard || 0;
  const cashCombined = shift.totalSalesCash + cap;
  const expectedCash = shift.openingCash + cashCombined - totalExp;
  const totalSales = shift.totalSalesCash + shift.totalSalesCard + cap;
  const { kitchen: kitchenSales, bar: barSales } = getShiftKitchenBar(shift, products);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(actualCashInput);
    if (isNaN(val) || val < 0) {
      toast.error("الرجاء إدخال مبلغ صحيح!");
      return;
    }
    onConfirm(val);
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 999 }} onClick={onClose}>
      <div className="modal-content" style={{ maxWidth: "460px" }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header" style={{ backgroundColor: "var(--bg-tertiary)" }}>
          <h3 className="modal-title">إغلاق الوردية وجرد الدرج</h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "15px" }}>
            <div style={{ backgroundColor: "var(--bg-primary)", padding: "15px", borderRadius: "var(--radius-md)", fontSize: "0.9rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
                <span>رقم الوردية:</span>
                <strong>#{shift.seq ?? shift.id.replace("shift_", "")}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
                <span>الموظف:</span>
                <strong>{shift.openedByName}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
                <span>تاريخ البدء:</span>
                <span>{shift.openedAt}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
                <span>عهدة فتح الدرج:</span>
                <span>{shift.openingCash.toFixed(2)} ج.م</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", color: "var(--success-color)" }}>
                <span>مبيعات نقدي (كاشير):</span>
                <span>+{shift.totalSalesCash.toFixed(2)} ج.م</span>
              </div>
              {cap > 0 && (
                <>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", color: "#a855f7" }}>
                    <span>تيك أواي الكابتن (نقدي):</span>
                    <span>+{cap.toFixed(2)} ج.م</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", fontWeight: "bold" }}>
                    <span>إجمالي الكاش (كاشير + كابتن):</span>
                    <span>{cashCombined.toFixed(2)} ج.م</span>
                  </div>
                </>
              )}
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", color: "var(--accent-color)" }}>
                <span>مبيعات بطاقة (فيزا / إلكتروني):</span>
                <span>+{shift.totalSalesCard.toFixed(2)} ج.م</span>
              </div>
              {capCard > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", color: "#a855f7", fontSize: "0.85rem", paddingRight: "8px" }}>
                  <span>منها تيك أواي كابتن (إلكتروني):</span>
                  <span>+{capCard.toFixed(2)} ج.م</span>
                </div>
              )}
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", color: "#fb923c" }}>
                <span>مبيعات المطبخ:</span>
                <strong>+{kitchenSales.toFixed(2)} ج.م</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", color: "#38bdf8" }}>
                <span>مبيعات البار:</span>
                <strong>+{barSales.toFixed(2)} ج.م</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", fontWeight: "bold" }}>
                <span>إجمالي المبيعات:</span>
                <span>{totalSales.toFixed(2)} ج.م</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", color: "var(--danger-color)" }}>
                <span>إجمالي المصروفات:</span>
                <span>-{totalExp.toFixed(2)} ج.م</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px dashed var(--border-color)", paddingTop: "8px", fontWeight: "bold" }}>
                <span>الدرج المتوقع (كاش + عهدة - مصروفات):</span>
                <span>{expectedCash.toFixed(2)} ج.م</span>
              </div>
            </div>

            <div className="login-input-group">
              <label className="login-label">مبلغ الكاش الفعلي المتوفر بالدرج (ج.م):</label>
              <input
                type="number"
                step="0.01"
                min="0"
                className="login-input"
                value={actualCashInput}
                onChange={(e) => setActualCashInput(e.target.value)}
                placeholder="0.00"
                autoFocus
                required
              />
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn-secondary" onClick={onClose}>
              إلغاء
            </button>
            <button type="submit" className="btn-primary" style={{ backgroundColor: "var(--danger-color)" }}>
              تأكيد الإغلاق وطباعة التقرير
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ShiftStatusModal({
  shift,
  products,
  onClose,
}: {
  shift: Shift;
  products?: Product[];
  onClose: () => void;
}) {
  const totalExp = shift.totalExpenses || 0;
  const cap = shift.captainTakeaway || 0;
  const capCard = shift.captainTakeawayCard || 0;
  const cashCombined = shift.totalSalesCash + cap;
  const expectedCash = shift.openingCash + cashCombined - totalExp;
  const totalSales = shift.totalSalesCash + shift.totalSalesCard + cap;
  const { kitchen: kitchenSales, bar: barSales } = getShiftKitchenBar(shift, products);

  return (
    <div className="modal-overlay" style={{ zIndex: 999 }} onClick={onClose}>
      <div className="modal-content" style={{ maxWidth: "460px" }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header" style={{ backgroundColor: "var(--bg-tertiary)" }}>
          <h3 className="modal-title">تفاصيل وجرد الوردية الحالية</h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "15px" }}>
          <div style={{ backgroundColor: "var(--bg-primary)", padding: "15px", borderRadius: "var(--radius-md)", fontSize: "0.95rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "10px" }}>
              <span>رقم الوردية:</span>
              <strong>#{shift.seq ?? shift.id.replace("shift_", "")}</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "10px" }}>
              <span>الكاشير الحالي:</span>
              <strong>{shift.openedByName}</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "10px" }}>
              <span>تاريخ ووقت الفتح:</span>
              <span style={{ direction: "ltr" }}>{shift.openedAt}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "10px" }}>
              <span>عدد الفواتير الصادرة:</span>
              <strong style={{ color: "var(--accent-color)" }}>{shift.salesCount} فاتورة</strong>
            </div>
            <div style={{ borderTop: "1px dashed var(--border-color)", margin: "10px 0" }}></div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
              <span>مبلغ فتح الدرج (العهدة):</span>
              <span>{shift.openingCash.toFixed(2)} ج.م</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", color: "var(--success-color)" }}>
              <span>مبيعات نقدي (كاشير):</span>
              <span>+{shift.totalSalesCash.toFixed(2)} ج.م</span>
            </div>
            {cap > 0 && (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", color: "#a855f7" }}>
                  <span>تيك أواي الكابتن (نقدي):</span>
                  <span>+{cap.toFixed(2)} ج.م</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", fontWeight: "bold" }}>
                  <span>إجمالي الكاش (كاشير + كابتن):</span>
                  <span>{cashCombined.toFixed(2)} ج.م</span>
                </div>
              </>
            )}
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", color: "#38bdf8" }}>
              <span>مبيعات بطاقة (فيزا / إلكتروني):</span>
              <span>+{shift.totalSalesCard.toFixed(2)} ج.م</span>
            </div>
            {capCard > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", color: "#a855f7", fontSize: "0.85rem", paddingRight: "8px" }}>
                <span>منها تيك أواي كابتن (إلكتروني):</span>
                <span>+{capCard.toFixed(2)} ج.م</span>
              </div>
            )}
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", color: "#fb923c" }}>
              <span>مبيعات المطبخ:</span>
              <strong>{kitchenSales.toFixed(2)} ج.م</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", color: "#38bdf8" }}>
              <span>مبيعات البار:</span>
              <strong>{barSales.toFixed(2)} ج.م</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", fontWeight: "bold" }}>
              <span>إجمالي المبيعات:</span>
              <span>{totalSales.toFixed(2)} ج.م</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", color: "var(--danger-color)" }}>
              <span>إجمالي المصروفات:</span>
              <span>-{totalExp.toFixed(2)} ج.م</span>
            </div>
            <div style={{ borderTop: "2px solid var(--border-color)", paddingTop: "10px", marginTop: "10px", display: "flex", justifyContent: "space-between", fontSize: "1.05rem", fontWeight: "900" }}>
              <span>الدرج المتوقع (كاش + عهدة - مصروفات):</span>
              <span style={{ color: "var(--success-color)" }}>{expectedCash.toFixed(2)} ج.م</span>
            </div>
          </div>
        </div>
        <div className="modal-footer" style={{ justifyContent: "center" }}>
          <button type="button" className="btn-primary" onClick={onClose} style={{ width: "100%" }}>
            إغلاق النافذة
          </button>
        </div>
      </div>
    </div>
  );
}

function CancelOrderModal({
  onClose,
  onConfirm,
  tableName,
  itemsCount,
}: {
  onClose: () => void;
  onConfirm: (reason: string) => void;
  tableName?: string;
  itemsCount: number;
}) {
  const [reason, setReason] = useState("");
  const presets = [
    "طلب العميل الإلغاء",
    "تسجيل بالخطأ",
    "تأخر تحضير الطلب",
    "تغيير الطاولة",
    "مغادرة العميل",
  ];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (!trimmed) {
      toast.error("يرجى كتابة سبب الإلغاء للمتابعة.");
      return;
    }
    onConfirm(trimmed);
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 1000 }} onClick={onClose}>
      <div className="modal-content" style={{ maxWidth: "440px" }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header" style={{ backgroundColor: "var(--bg-tertiary)" }}>
          <h3 className="modal-title" style={{ color: "var(--danger-color)", display: "flex", alignItems: "center", gap: "8px" }}>
            <span>⚠️</span>
            <span>إلغاء الطلب {tableName ? `(${tableName})` : ""}</span>
          </h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <div style={{ backgroundColor: "rgba(239, 68, 68, 0.1)", border: "1px solid rgba(239, 68, 68, 0.25)", borderRadius: "8px", padding: "10px 12px", fontSize: "0.85rem", color: "#fca5a5" }}>
              سيتم تفريغ الفاتورة ({itemsCount} صنف) وإرسال <strong>بون إلغاء رسمي</strong> للمطبخ والبار وتسجيل العملية في سجل المحذوفات.
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <label style={{ fontSize: "0.88rem", fontWeight: "bold" }}>
                سبب الإلغاء <span style={{ color: "var(--danger-color)" }}>*</span>:
              </label>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="اكتب سبب الإلغاء بالتفصيل..."
                autoFocus
                required
                style={{
                  width: "100%",
                  padding: "10px",
                  borderRadius: "8px",
                  border: "1px solid var(--border-color)",
                  backgroundColor: "var(--bg-tertiary)",
                  color: "var(--text-primary)",
                  fontSize: "0.95rem",
                  resize: "none"
                }}
              />
            </div>

            <div>
              <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)", display: "block", marginBottom: "6px" }}>
                أسباب سريعة:
              </span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                {presets.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setReason(p)}
                    style={{
                      padding: "4px 10px",
                      borderRadius: "6px",
                      border: "1px solid var(--border-color)",
                      backgroundColor: reason === p ? "var(--accent-color)" : "var(--bg-tertiary)",
                      color: reason === p ? "white" : "var(--text-primary)",
                      fontSize: "0.78rem",
                      cursor: "pointer",
                      transition: "all 0.15s"
                    }}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn-secondary" onClick={onClose}>
              تراجع
            </button>
            <button
              type="submit"
              className="btn-primary"
              style={{ backgroundColor: "var(--danger-color)" }}
              disabled={!reason.trim()}
            >
              تأكيد إلغاء الطلب
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function UnconfirmedOrderModal({
  tableName,
  unconfirmedItems,
  hasReductions,
  onDiscard,
  onSaveAndSend,
  onClose,
}: {
  tableName: string;
  unconfirmedItems: { name: string; quantity: number; price: number; destination: string }[];
  hasReductions: boolean;
  onDiscard: () => void;
  onSaveAndSend: () => void;
  onClose: () => void;
}) {
  return (
    <div className="modal-overlay" style={{ zIndex: 10000, backgroundColor: "rgba(0,0,0,0.7)" }} onClick={onClose}>
      <div
        className="modal-content"
        style={{
          maxWidth: "480px",
          width: "95%",
          backgroundColor: "var(--bg-secondary)",
          borderRadius: "var(--radius-lg)",
          boxShadow: "0 20px 25px -5px rgba(0,0,0,0.5)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header" style={{ backgroundColor: "var(--bg-tertiary)" }}>
          <h3 className="modal-title" style={{ fontSize: "1.05rem", display: "flex", alignItems: "center", gap: "8px" }}>
            <span>⚠️</span>
            <span>تنبيه: أصناف غير مؤكدة ({tableName})</span>
          </h3>
          <button className="modal-close" onClick={onClose} title="تراجع ومتابعة الطلب">×</button>
        </div>

        <div className="modal-body" style={{ padding: "18px", display: "flex", flexDirection: "column", gap: "14px" }}>
          <div
            style={{
              backgroundColor: "rgba(245, 158, 11, 0.12)",
              border: "1px solid rgba(245, 158, 11, 0.3)",
              borderRadius: "var(--radius-md)",
              padding: "12px 14px",
              fontSize: "0.88rem",
              color: "#f59e0b",
              lineHeight: 1.5,
            }}
          >
            توجد أصناف مضافة أو تعديلات على طلب <strong>{tableName}</strong> لم يتم تأكيدها أو إرسالها للتحضير بعد.
            يرجى تحديد الإجراء المطلوب:
          </div>

          {unconfirmedItems.length > 0 && (
            <div>
              <div style={{ fontSize: "0.82rem", fontWeight: "bold", color: "var(--text-secondary)", marginBottom: "8px" }}>
                الأصناف الجديدة التي لم يتم تأكيدها:
              </div>
              <div
                style={{
                  backgroundColor: "var(--bg-primary)",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--border-color)",
                  padding: "8px 12px",
                  maxHeight: "180px",
                  overflowY: "auto",
                }}
              >
                {unconfirmedItems.map((it, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "6px 0",
                      borderBottom: idx < unconfirmedItems.length - 1 ? "1px dashed var(--border-color)" : "none",
                      fontSize: "0.85rem",
                    }}
                  >
                    <span>
                      <strong>{it.name}</strong> × {it.quantity}
                    </span>
                    <span
                      style={{
                        fontSize: "0.75rem",
                        padding: "2px 8px",
                        borderRadius: "10px",
                        backgroundColor: it.destination === "bar" ? "rgba(56, 189, 248, 0.15)" : "rgba(249, 115, 22, 0.15)",
                        color: it.destination === "bar" ? "#38bdf8" : "#f97316",
                        fontWeight: "bold",
                      }}
                    >
                      {it.destination === "bar" ? "البار" : "المطبخ"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {hasReductions && (
            <div style={{ fontSize: "0.8rem", color: "var(--danger-color)" }}>
              • تم حذف أو تقليل بعض الأصناف المسجلة سابقاً على الطاولة.
            </div>
          )}
        </div>

        <div
          className="modal-footer"
          style={{
            display: "flex",
            justifyContent: "space-between",
            gap: "10px",
            padding: "14px 18px",
            backgroundColor: "var(--bg-tertiary)",
            flexWrap: "wrap",
          }}
        >
          <button
            type="button"
            className="btn-secondary"
            onClick={onClose}
            style={{ padding: "8px 14px", fontSize: "0.85rem" }}
          >
            تراجع ومتابعة التعديل
          </button>
          <div style={{ display: "flex", gap: "10px" }}>
            <button
              type="button"
              className="btn-danger"
              onClick={onDiscard}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                backgroundColor: "#dc2626",
                color: "white",
                padding: "8px 16px",
                fontSize: "0.85rem",
                borderRadius: "var(--radius-md)",
                border: "none",
                fontWeight: "bold",
                cursor: "pointer",
              }}
            >
              <span>✕</span>
              <span>إلغاء وعدم حفظ</span>
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={onSaveAndSend}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                backgroundColor: "#16a34a",
                color: "white",
                padding: "8px 18px",
                fontSize: "0.85rem",
                borderRadius: "var(--radius-md)",
                border: "none",
                fontWeight: "bold",
                cursor: "pointer",
              }}
            >
              <span>✓</span>
              <span>حفظ المنتجات وإرسالها</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ExpenseModal({
  onClose,
  onConfirm,
}: {
  onClose: () => void;
  onConfirm: (amount: number, reason: string) => void;
}) {
  const [amountInput, setAmountInput] = useState<string>("");
  const [reasonInput, setReasonInput] = useState<string>("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(amountInput);
    if (isNaN(val) || val <= 0) {
      toast.error("الرجاء إدخال مبلغ صحيح أكبر من الصفر!");
      return;
    }
    if (!reasonInput.trim()) {
      toast.error("الرجاء إدخال سبب المصروف!");
      return;
    }
    onConfirm(val, reasonInput.trim());
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 999 }} onClick={onClose}>
      <div className="modal-content" style={{ maxWidth: "420px" }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header" style={{ backgroundColor: "var(--bg-tertiary)" }}>
          <h3 className="modal-title">تسجيل مصروف جديد للوردية</h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "15px" }}>
            <div className="login-input-group">
              <label className="login-label">قيمة المصروف (ج.م):</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                className="login-input"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="0.00"
                required
                autoFocus
              />
            </div>
            <div className="login-input-group">
              <label className="login-label">السبب / البيان:</label>
              <input
                type="text"
                className="login-input"
                value={reasonInput}
                onChange={(e) => setReasonInput(e.target.value)}
                placeholder="مثال: شراء ثلج، مستلزمات..."
                required
              />
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn-secondary" onClick={onClose}>
              إلغاء
            </button>
            <button type="submit" className="btn-primary" style={{ backgroundColor: "#fb923c" }}>
              تسجيل المصروف
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// Merge incoming cart lines into an existing list, summing quantities by product.
function mergeCartLists(base: CartItem[], incoming: CartItem[]): CartItem[] {
  const out = base.map((i) => ({ ...i }));
  incoming.forEach((inItem) => {
    const idx = out.findIndex((e) => e.product.id === inItem.product.id);
    if (idx > -1) {
      out[idx] = { ...out[idx], quantity: out[idx].quantity + inItem.quantity };
    } else {
      out.push({ ...inItem });
    }
  });
  return out;
}

// CartItem[] → the flat shape the SQLite pending_items store expects.
function cartToPending(items: CartItem[]) {
  return items.map((it) => ({
    product_id: it.product.id,
    product_name: it.product.name,
    quantity: it.quantity,
    price: it.product.price,
    destination: (it.product.destination as string) || "kitchen",
    notes: it.notes || "",
  }));
}

// Flat pending rows (from SQLite) → the per-space cart map the UI uses.
function buildTableOrders(rows: any[], products: Product[]): Record<string, CartItem[]> {
  const map: Record<string, CartItem[]> = {};
  rows.forEach((r) => {
    const local = products.find((p) => p.id === r.product_id);
    const product: Product =
      local || {
        id: r.product_id,
        name: r.product_name,
        price: r.price,
        category: "",
        icon: "",
        color: "#888888",
        recipe: [],
        destination: (r.destination as "bar" | "kitchen") || "kitchen",
      };
    (map[r.space_id] = map[r.space_id] || []).push({
      product,
      quantity: r.quantity,
      notes: r.notes || "",
    });
  });
  return map;
}

function App() {
  // POS States
  const [tableOrders, setTableOrders] = useState<Record<string, CartItem[]>>({});
  const [savedItems, setSavedItems] = useState<CartItem[]>([]);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [inventory, setInventory] = useState<Ingredient[]>([]);
  
  // Dynamic Catalog States
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [rooms, setRooms] = useState<TableRoom[]>([]);
  const [spaces, setSpaces] = useState<TableRoom[]>([]); // all tables + rooms
  const [nowMs, setNowMs] = useState<number>(Date.now()); // ticks every second for live timers

  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [orderType, setOrderType] = useState<"dine_in" | "takeaway">("takeaway");
  const [currentTable, setCurrentTable] = useState<string | null>(null);
  const [orderNote, setOrderNote] = useState<string>(""); // general note for the current order
  
  // Modal states
  const [showPaymentModal, setShowPaymentModal] = useState<boolean>(false);
  const [showTableSelectModal, setShowTableSelectModal] = useState<boolean>(false);
  const [showTransferModal, setShowTransferModal] = useState<boolean>(false);
  const [showInventoryModal, setShowInventoryModal] = useState<boolean>(false);
  const [showCancelOrderModal, setShowCancelOrderModal] = useState<boolean>(false);
  const [showUnconfirmedModal, setShowUnconfirmedModal] = useState<boolean>(false);
  const [pendingTargetTableId, setPendingTargetTableId] = useState<string | null>(null);
  const [showRoomCopyModal, setShowRoomCopyModal] = useState<boolean>(false);
  const [cancelItemTarget, setCancelItemTarget] = useState<{
    productId: string;
    productName: string;
    quantity: number;
    delta?: number;
  } | null>(null);
  
  // Dynamic system configurations state
  const [taxEnabled, setTaxEnabled] = useState<boolean>(true);
  const [taxRate, setTaxRate] = useState<number>(14);
  const [supervisorPin, setSupervisorPin] = useState<string>("1234");
  const [pinProtectionEnabled, setPinProtectionEnabled] = useState<boolean>(true);
  const [restaurantName, setRestaurantName] = useState<string>("nu");
  const [printerName, setPrinterName] = useState<string>("");
  const [barPrinterName, setBarPrinterName] = useState<string>("");
  const [kitchenPrinterName, setKitchenPrinterName] = useState<string>("");
  const [showExpenseModal, setShowExpenseModal] = useState<boolean>(false);
  
  // Cashier and Views states
  const [cashiers, setCashiers] = useState<Array<{ username: string, name: string, password: string }>>([]);
  const [currentCashier, setCurrentCashier] = useState<{ username: string, name: string } | null>(null);
  const [currentView, setCurrentView] = useState<"pos" | "admin">("pos");
  const [onboardingDismissed, setOnboardingDismissed] = useState<boolean>(
    () => localStorage.getItem("onboarding_done") === "1"
  );

  // Shift states
  const [currentShift, setCurrentShift] = useState<Shift | null>(null);
  const [showCloseShiftModal, setShowCloseShiftModal] = useState<boolean>(false);
  const [showShiftStatusModal, setShowShiftStatusModal] = useState<boolean>(false);
  const [showShiftReportModal, setShowShiftReportModal] = useState<boolean>(false);
  const [showInvoiceHistoryModal, setShowInvoiceHistoryModal] = useState<boolean>(false);
  const [showExpensesListModal, setShowExpensesListModal] = useState<boolean>(false);
  const [showWasteModal, setShowWasteModal] = useState<boolean>(false);
  // Known shifts (id → seq) for the invoice-history shift filter.
  const [shiftsForFilter, setShiftsForFilter] = useState<{ id: string; seq: number }[]>([]);
  // Full shift payloads (current + history) for the shift-report picker.
  const [shiftReportShifts, setShiftReportShifts] = useState<any[]>([]);

  // PIN lock states
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [showPinModal, setShowPinModal] = useState<boolean>(false);

  // Success message state (after successful payment)
  const [successReceipt, setSuccessReceipt] = useState<{
    total: number;
    method: api.PaymentMethod;
    amountReceived: number;
    change: number;
    orderNumber: number;
  } | null>(null);

  // Filter products based on selected category and search term
  const filteredProducts = products.filter((product) => {
    const matchesCategory = activeCategory === "all" || product.category === activeCategory;
    const matchesSearch = product.name.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  // Load state from localStorage on mount
  // Reload catalog/inventory/settings/cashiers from the SQLite backend.
  const refreshCatalog = async () => {
    try {
      const menu = await api.loadMenu();
      setCategories(menu.categories);
      setProducts(menu.products);
      setRooms(menu.rooms);
      setSpaces(menu.spaces);
      setInventory(await api.getRawMaterials());

      const settings = await api.getSettings();
      setTaxEnabled(settings.taxEnabled);
      setTaxRate(settings.taxRate);
      setSupervisorPin(settings.supervisorPin);
      setPinProtectionEnabled(settings.pinProtectionEnabled);
      setRestaurantName(settings.restaurantName);
      setPrinterName(settings.printerName);
      setBarPrinterName(settings.barPrinterName);
      setKitchenPrinterName(settings.kitchenPrinterName);

      setCashiers(await api.getCashiers());
      await reloadTableOrders(menu.products);
    } catch (e) {
      console.error("Error loading data from SQLite backend:", e);
      toast.error("تعذّر تحميل البيانات من قاعدة البيانات المحلية.");
    }
  };

  // Rebuild the per-space open-ticket map from SQLite (source of truth).
  const reloadTableOrders = async (prods?: Product[]): Promise<Record<string, CartItem[]>> => {
    try {
      const rows = await api.getAllPending();
      const map = buildTableOrders(rows, prods || productsRef.current);
      setTableOrders(map);
      return map;
    } catch (e) {
      console.error("Error loading pending tickets:", e);
      return {};
    }
  };

  // Persist the open-ticket map to SQLite whenever it changes (so captain and
  // cashier share one source of truth that survives the UI closing).
  const prevSpacesRef = useRef<string[]>([]);
  useEffect(() => {
    const cur = Object.keys(tableOrders);
    const prev = prevSpacesRef.current;
    prev
      .filter((id) => !cur.includes(id))
      .forEach((id) => api.clearPending(id).catch((e) => console.error(e)));
    cur.forEach((id) =>
      api.setPending(id, cartToPending(tableOrders[id])).catch((e) => console.error(e))
    );
    prevSpacesRef.current = cur;
  }, [tableOrders]);

  const refreshRooms = async () => {
    try {
      const menu = await api.loadMenu();
      setRooms(menu.rooms);
      setSpaces(menu.spaces);
    } catch (e) {
      console.error("Error refreshing rooms:", e);
    }
  };

  // Live 1-second ticker so room timers/charges update on screen.
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const refreshInventory = async () => {
    try {
      setInventory(await api.getRawMaterials());
    } catch (e) {
      console.error("Error refreshing inventory:", e);
    }
  };

  // Initial load: persistent business data from SQLite; session state from localStorage.
  useEffect(() => {
    // Loads catalog + open tickets (tableOrders) from SQLite.
    refreshCatalog();

    const savedCurrentCashier = localStorage.getItem("pos_current_cashier");
    if (savedCurrentCashier) {
      try {
        setCurrentCashier(JSON.parse(savedCurrentCashier));
      } catch (e) {
        console.error("Error parsing saved current cashier:", e);
      }
    }

    // Active shift now lives in SQLite.
    api.getCurrentShift<Shift>()
      .then((s) => {
        if (s) setCurrentShift(s);
      })
      .catch((e) => console.error("Error loading current shift:", e));
  }, []);

  // Latest values for use inside the stable event listeners below.
  const productsRef = useRef<Product[]>([]);
  useEffect(() => {
    productsRef.current = products;
  }, [products]);
  const currentTableRef = useRef<string | null>(null);
  useEffect(() => {
    currentTableRef.current = currentTable;
  }, [currentTable]);
  const spacesRef = useRef<TableRoom[]>([]);
  useEffect(() => {
    spacesRef.current = spaces;
  }, [spaces]);
  // Latest handleSelectTable, callable from long-lived event listeners without
  // capturing a stale closure (used by the persistent "request check" toast).
  const handleSelectTableRef = useRef<(id: string) => void>(() => {});
  // Latest open shift, for event listeners (captain takeaway → drawer).
  const currentShiftRef = useRef<Shift | null>(null);
  useEffect(() => {
    currentShiftRef.current = currentShift;
  }, [currentShift]);

  // Live feed: react to events pushed by the LAN server (Captain app).
  useEffect(() => {
    let cancelled = false;
    const subs: Array<() => void> = [];
    // Unsubscribe even if the async listen() resolves after cleanup — guards
    // against StrictMode's double-mount registering duplicate listeners.
    const track = (p: Promise<() => void>) => {
      p.then((un) => {
        if (cancelled) un();
        else subs.push(un);
      });
    };

    track(
      listen<any>("captain-order", (event) => {
        const o = event.payload;
        const tableId: string | null = o.table_id ?? null;
        const spaceName = tableId
          ? spacesRef.current.find((s) => s.id === tableId)?.name || tableId
          : null;
        playNotification(false);
        // A captain takeaway (no table) is finalized + printed server-side.
        // The server atomically records it into the open shift in SQLite and
        // sends back the updated shift aggregate.
        if (!tableId) {
          toast.success(`تم تسجيل وطباعة تيك أواي من الكابتن (${api.paymentMethodLabel(o.payment_method)}) — #${o.order_number}`, { duration: 6000 });
          if (o.updated_shift) {
            currentShiftRef.current = o.updated_shift;
            setCurrentShift(o.updated_shift);
          } else {
            // Fallback: sync directly from SQLite
            api.getCurrentShift<Shift>().then((fresh) => {
              if (fresh) {
                currentShiftRef.current = fresh;
                setCurrentShift(fresh);
              }
            }).catch((e) => console.error("Error refreshing shift after captain takeaway:", e));
          }
          return;
        }
        toast.success(`طلب جديد من الكابتن (طاولة ${spaceName}) — #${o.order_number}`, { duration: 6000 });

        if (!Array.isArray(o.items)) return;

        // Reconstruct cart lines from the pushed items (use the local product
        // when known, otherwise a minimal stand-in).
        const incoming: CartItem[] = o.items.map((it: any) => {
          const local = productsRef.current.find((p) => p.id === it.product_id);
          const product: Product =
            local || {
              id: it.product_id,
              name: it.product_name || "صنف",
              price: it.price || 0,
              category: "",
              icon: "",
              color: "#888888",
              recipe: [],
              destination: (it.destination as "bar" | "kitchen") || "kitchen",
            };
          return { product, quantity: it.quantity || 1, notes: it.notes || "" };
        });

        // Merge into the table's stored order (marks it occupied). The
        // tableOrders→SQLite effect persists it; the server already appended the
        // same items to the ticket, so this stays consistent.
        setTableOrders((prev) => ({
          ...prev,
          [tableId]: mergeCartLists(prev[tableId] || [], incoming),
        }));

        // If the cashier has this exact table open, reflect it live in the cart.
        if (currentTableRef.current === tableId) {
          setCartItems((prev) => mergeCartLists(prev, incoming));
          setSavedItems((prev) => mergeCartLists(prev, incoming));
        }
      })
    );

    track(
      listen<any>("request-check", (event) => {
        const p = event.payload;
        const spaceId = p.table_id as string;
        const spaceName = p.table_name || p.table_id;
        playNotification(true);
        // Persistent toast (never auto-dismisses): the cashier either closes it
        // with the ✕, or clicks it to open that table/room and print the check.
        toast(
          (t) => (
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <span
                style={{ fontWeight: "bold", cursor: "pointer" }}
                onClick={() => {
                  setCurrentView("pos");
                  handleSelectTableRef.current(spaceId);
                  toast.dismiss(t.id);
                }}
              >
                🔔 {spaceName} طلب الشيك! (اضغط لفتح الطاولة)
              </span>
              <button
                onClick={() => toast.dismiss(t.id)}
                style={{ background: "none", border: "none", color: "var(--danger-color)", fontWeight: "bold", fontSize: "1.1rem", cursor: "pointer", lineHeight: 1 }}
                title="إغلاق"
              >
                ✕
              </button>
            </div>
          ),
          { duration: Infinity, icon: "🧾" }
        );
      })
    );

    track(listen<any>("room-updated", () => refreshRooms()));

    // A captain merge/move/split changed the tickets — reload and refresh the
    // open cart if it was one of the affected spaces.
    track(
      listen<any>("pending-updated", async (event) => {
        const p = event.payload || {};
        const map = await reloadTableOrders();
        const openId = currentTableRef.current;
        if (openId && (openId === p.from || openId === p.to)) {
          const items = (map[openId] || []).map((i: CartItem) => ({ ...i }));
          setCartItems(items);
          setSavedItems(items.map((i) => ({ ...i })));
        }
      })
    );

    return () => {
      cancelled = true;
      subs.forEach((un) => un());
    };
  }, []);

  // Save settings handler
  const handleSaveSettings = async (settings: api.AppSettings) => {
    setTaxEnabled(settings.taxEnabled);
    setTaxRate(settings.taxRate);
    setSupervisorPin(settings.supervisorPin);
    setPinProtectionEnabled(settings.pinProtectionEnabled);
    setRestaurantName(settings.restaurantName);
    setPrinterName(settings.printerName);
    setBarPrinterName(settings.barPrinterName);
    setKitchenPrinterName(settings.kitchenPrinterName);
    try {
      await api.saveSettings(settings);
      toast.success("تم حفظ الإعدادات العامة بنجاح!");
    } catch (e) {
      console.error(e);
      toast.error("تعذّر حفظ الإعدادات في قاعدة البيانات.");
    }
  };

  // Cashiers handlers
  const handleAddCashier = async (username: string, name: string, password: string) => {
    if (cashiers.some(c => c.username === username)) {
      toast.error("اسم المستخدم هذا مسجل بالفعل كاشير!");
      return;
    }
    try {
      await api.saveCashier({ username, name, password });
      setCashiers(await api.getCashiers());
      toast.success("تم إضافة حساب الكاشير الجديد بنجاح!");
    } catch (e) {
      console.error(e);
      toast.error("تعذّر إضافة الكاشير.");
    }
  };

  const handleDeleteCashier = async (username: string) => {
    if (currentCashier && currentCashier.username === username) {
      toast.error("لا يمكن حذف حساب الكاشير الذي تستخدمه حالياً!");
      return;
    }
    try {
      await api.deleteCashier(username);
      setCashiers(await api.getCashiers());
      toast.success("تم حذف حساب الكاشير بنجاح!");
    } catch (e) {
      console.error(e);
      toast.error("تعذّر حذف الكاشير.");
    }
  };

  // Edit an existing cashier's name / password (save_cashier is an upsert).
  const handleUpdateCashier = async (username: string, name: string, password: string) => {
    try {
      await api.saveCashier({ username, name, password });
      const updated = await api.getCashiers();
      setCashiers(updated);
      // Keep the header name fresh if the logged-in cashier edited themselves.
      if (currentCashier && currentCashier.username === username) {
        const info = { username, name };
        setCurrentCashier(info);
        localStorage.setItem("pos_current_cashier", JSON.stringify(info));
      }
      toast.success("تم تحديث بيانات الكاشير بنجاح!");
    } catch (e) {
      console.error(e);
      toast.error("تعذّر تحديث بيانات الكاشير.");
    }
  };

  const handleLogin = (username: string, pass: string) => {
    const cashier = cashiers.find(c => c.username === username && c.password === pass);
    if (cashier) {
      const info = { username: cashier.username, name: cashier.name };
      setCurrentCashier(info);
      localStorage.setItem("pos_current_cashier", JSON.stringify(info));
      toast.success(`أهلاً بك، ${cashier.name}! تم تسجيل الدخول بنجاح.`);
    } else {
      toast.error("اسم المستخدم أو كلمة المرور غير صحيحة!");
    }
  };

  const handleLogout = () => {
    setCurrentCashier(null);
    localStorage.removeItem("pos_current_cashier");
    setCurrentView("pos");
    toast.success("تم تسجيل الخروج بنجاح.");
  };

  const handleOpenShift = async (openingCash: number) => {
    const now = new Date();
    const formattedDate = now.toLocaleString("ar-EG", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true
    });

    // Assign a persistent sequential shift number so each close is numbered
    // 1, 2, 3… regardless of how many orders were made.
    let seq = 1;
    try {
      const raw = await api.getRawSettings();
      seq = (parseInt(raw.shift_counter || "0", 10) || 0) + 1;
      await api.setSettingValue("shift_counter", String(seq));
    } catch (e) {
      console.error("Error assigning shift number:", e);
    }

    const newShift: Shift = {
      id: `shift_${Date.now()}`,
      seq,
      openedBy: currentCashier?.username || "unknown",
      openedByName: currentCashier?.name || "unknown",
      openedAt: formattedDate,
      openingCash: openingCash,
      totalSalesCash: 0,
      totalSalesCard: 0,
      captainTakeaway: 0,
      captainTakeawayCard: 0,
      salesCount: 0,
      status: "open",
      expenses: [],
      totalExpenses: 0,
      soldItems: [],
      kitchenSales: 0,
      barSales: 0,
    };

    setCurrentShift(newShift);
    api.saveShift(newShift).catch((e) => {
      console.error(e);
      toast.error("تعذّر حفظ الوردية في قاعدة البيانات.");
    });
    toast.success("تم فتح الوردية بنجاح! مبيعات موفقة.");
  };

  const handleAddExpense = (amount: number, reason: string) => {
    if (!currentShift) {
      toast.error("عذراً، يجب فتح الوردية أولاً قبل تسجيل أي مصروفات!");
      return;
    }

    const expenseId = `exp_${Date.now()}`;
    const newExpense: ExpenseItem = {
      id: expenseId,
      amount,
      reason,
      timestamp: new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })
    };

    const currentExpenses = currentShift.expenses || [];
    const updatedExpenses = [...currentExpenses, newExpense];
    const totalExpenses = updatedExpenses.reduce((sum, item) => sum + item.amount, 0);

    const updatedShift = {
      ...currentShift,
      expenses: updatedExpenses,
      totalExpenses
    };

    setCurrentShift(updatedShift);
    api.saveShift(updatedShift).catch((e) => console.error("Error saving expense to shift:", e));
    // Also persist as a standalone, date-queryable expense record for reports.
    api
      .recordExpense(
        expenseId,
        currentShift.id,
        amount,
        reason,
        currentCashier?.name || "",
        new Date().toISOString()
      )
      .catch((e) => console.error("Error recording expense:", e));

    if (printerName.trim()) {
      let printText = `
==========================================
       ${restaurantName}
       إيصال مصروفات الوردية
==========================================
رقم الوردية: ${updatedShift.seq ?? updatedShift.id.replace("shift_", "")}
الموظف     : ${updatedShift.openedByName}
التوقيت    : ${newExpense.timestamp}
------------------------------------------
المبلغ     : ${amount.toFixed(2)} ج.م
البيان     : ${reason}
==========================================
`;
      invoke("print_raw_to_printer", {
        printerName: printerName,
        content: printText
      }).catch((err: any) => console.error("Error printing expense:", err));
    }

    setShowExpenseModal(false);
    toast.success(`تم تسجيل مصروف بقيمة ${amount.toFixed(2)} ج.م بنجاح!`);
  };

  // Edit an expense already recorded on the open shift (updates both the shift
  // aggregate and the queryable expenses table).
  const handleEditExpense = (id: string, amount: number, reason: string) => {
    if (!currentShift) return;
    const updatedExpenses = (currentShift.expenses || []).map((x) =>
      x.id === id ? { ...x, amount, reason } : x
    );
    const totalExpenses = updatedExpenses.reduce((sum, x) => sum + x.amount, 0);
    const updatedShift = { ...currentShift, expenses: updatedExpenses, totalExpenses };

    setCurrentShift(updatedShift);
    api.saveShift(updatedShift).catch((e) => console.error("Error saving shift after expense edit:", e));
    api.updateExpense(id, amount, reason).catch((e) => console.error("Error updating expense:", e));
    toast.success("تم تعديل المصروف.");
  };

  const handleDeleteExpense = (id: string) => {
    if (!currentShift) return;
    const updatedExpenses = (currentShift.expenses || []).filter((x) => x.id !== id);
    const totalExpenses = updatedExpenses.reduce((sum, x) => sum + x.amount, 0);
    const updatedShift = { ...currentShift, expenses: updatedExpenses, totalExpenses };

    setCurrentShift(updatedShift);
    api.saveShift(updatedShift).catch((e) => console.error("Error saving shift after expense delete:", e));
    api.deleteExpense(id).catch((e) => console.error("Error deleting expense:", e));
    toast.success("تم حذف المصروف.");
  };

  const handleConfirmCloseShift = (actualCash: number) => {
    if (!currentShift) return;

    const now = new Date();
    const formattedDate = now.toLocaleString("ar-EG", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true
    });

    const totalExp = currentShift.totalExpenses || 0;
    const cap = currentShift.captainTakeaway || 0;
    const cashCombined = currentShift.totalSalesCash + cap;
    const expectedCash = currentShift.openingCash + cashCombined - totalExp;
    const difference = actualCash - expectedCash;

    const closedShift: Shift = {
      ...currentShift,
      closedBy: currentCashier?.username,
      closedByName: currentCashier?.name,
      closedAt: formattedDate,
      actualCash: actualCash,
      difference: difference,
      status: "closed"
    };

    // Persist the closed shift in SQLite (status "closed" files it into history).
    api.saveShift(closedShift).catch((e) => {
      console.error(e);
      toast.error("تعذّر حفظ الوردية المغلقة في قاعدة البيانات.");
    });

    const capCard = closedShift.captainTakeawayCard || 0;
    const salesTotal = closedShift.totalSalesCash + closedShift.totalSalesCard + cap;
    const diffText = closedShift.difference === 0 ? "متطابق" : closedShift.difference! < 0 ? `عجز (${closedShift.difference} ج.م)` : `زيادة (+${closedShift.difference} ج.م)`;
    const { kitchen: closedKitchenSales, bar: closedBarSales } = getShiftKitchenBar(closedShift, productsRef.current);

    let printText = `
==========================================
       ${restaurantName}
       تقرير إغلاق الوردية
==========================================
رقم الوردية: ${closedShift.seq ?? closedShift.id.replace("shift_", "")}
الموظف     : ${closedShift.openedByName}
تاريخ الفتح: ${closedShift.openedAt}
تاريخ القفل: ${closedShift.closedAt}
------------------------------------------
مبلغ فتح الدرج  : ${closedShift.openingCash.toFixed(2)} ج.م
مبيعات كاش (كاشير): ${closedShift.totalSalesCash.toFixed(2)} ج.م
${cap > 0 ? `تيك أواي كابتن (نقدي): ${cap.toFixed(2)} ج.م\nإجمالي الكاش       : ${cashCombined.toFixed(2)} ج.م\n` : ""}مبيعات فيزا/إلكتروني: ${closedShift.totalSalesCard.toFixed(2)} ج.م
${capCard > 0 ? `منها تيك أواي كابتن: ${capCard.toFixed(2)} ج.م\n` : ""}مبيعات المطبخ    : ${closedKitchenSales.toFixed(2)} ج.م
مبيعات البار     : ${closedBarSales.toFixed(2)} ج.م
مجموع المبيعات  : ${salesTotal.toFixed(2)} ج.م
عدد الفواتير    : ${closedShift.salesCount}
إجمالي المصروفات: ${totalExp.toFixed(2)} - ج.م
------------------------------------------
الدرج المتوقع   : ${expectedCash.toFixed(2)} ج.م
الدرج الفعلي    : ${closedShift.actualCash?.toFixed(2)} ج.م
------------------------------------------
النتيجة        : ${diffText}
==========================================
`;

    if (printerName.trim()) {
      invoke("print_raw_to_printer", {
        printerName: printerName,
        content: printText
      }).catch((err: any) => console.error("Error printing shift report:", err));
    }

    invoke("simulate_shift_print", {
      data: {
        id: closedShift.id,
        opened_by: closedShift.openedByName,
        opened_at: closedShift.openedAt,
        closed_at: closedShift.closedAt || "",
        opening_cash: closedShift.openingCash,
        sales_cash: closedShift.totalSalesCash,
        sales_card: closedShift.totalSalesCard,
        actual_cash: closedShift.actualCash,
        difference: closedShift.difference,
        sales_count: closedShift.salesCount
      }
    })
      .then((msg: any) => console.log(msg))
      .catch((err: any) => console.error("Error invoking simulate_shift_print:", err));

    setCurrentShift(null);

    setCurrentCashier(null);
    localStorage.removeItem("pos_current_cashier");
    setCurrentView("pos");
    setShowCloseShiftModal(false);

    toast.success("تم إغلاق الوردية بنجاح وطباعة التقرير المالي.");
  };

  // Append to the void/deletion audit trail. Stored in SQLite (not localStorage)
  // so the log belongs to the database file: a fresh database starts empty.
  const logDeletion = (tableName: string, actionType: string, productName: string, details: string) => {
    api
      .addDeletionLog(
        currentCashier?.name || "غير معروف",
        tableName,
        actionType,
        productName,
        details
      )
      .catch((e) => console.error("Error writing deletion log:", e));
  };

  // Restock an ingredient (persisted in SQLite)
  const handleRestock = async (ingredientId: string, amountToAdd: number) => {
    // Optimistic UI update, then persist + reconcile.
    setInventory((prev) =>
      prev.map((item) =>
        item.id === ingredientId ? { ...item, stock: item.stock + amountToAdd } : item
      )
    );
    try {
      await api.restockMaterial(ingredientId, amountToAdd);
      await refreshInventory();
    } catch (e) {
      console.error(e);
      toast.error("تعذّر تحديث المخزون.");
    }
  };

  // Overwrite an ingredient's stock (manual correction or reset to zero)
  const handleSetStock = async (ingredientId: string, newStock: number) => {
    try {
      await api.setMaterialStock(ingredientId, newStock);
      await refreshInventory();
    } catch (e) {
      console.error(e);
      toast.error("تعذّر تعديل الرصيد.");
    }
  };

  // Change an ingredient's unit (converts stock, recipes and cost)
  const handleChangeUnit = async (ingredientId: string, unitType: UnitType, unitLabel: string, factor: number) => {
    try {
      await api.changeMaterialUnit(ingredientId, unitType, unitLabel, factor);
      await Promise.all([refreshInventory(), refreshCatalog()]);
      toast.success("تم تغيير الوحدة وتحويل الرصيد والوصفات.");
    } catch (e) {
      console.error(e);
      toast.error("تعذّر تغيير الوحدة.");
    }
  };

  // Set an ingredient's purchase package (size 0 clears it)
  const handleSetPackage = async (ingredientId: string, size: number, label: string) => {
    try {
      await api.setMaterialPackage(ingredientId, size, label);
      await refreshInventory();
    } catch (e) {
      console.error(e);
      toast.error("تعذّر حفظ حجم العبوة.");
    }
  };

  // Set an ingredient's cost (per lowest unit)
  const handleSetCost = async (ingredientId: string, cost: number) => {
    try {
      await api.setMaterialCost(ingredientId, cost);
      await refreshInventory();
    } catch (e) {
      console.error(e);
      toast.error("تعذّر تعديل التكلفة.");
    }
  };

  // Dynamic Categories Management Actions
  const handleAddCategory = async (newCat: Category) => {
    try {
      await api.saveCategory(newCat);
      await refreshCatalog();
    } catch (e) {
      console.error(e);
      toast.error("تعذّر إضافة القسم.");
    }
  };

  const handleDeleteCategory = async (catId: string) => {
    try {
      await api.deleteCategory(catId);
      await refreshCatalog();
      toast.success("تم حذف القسم بنجاح!");
    } catch (e) {
      console.error(e);
      // The backend refuses to delete a category that still has products.
      toast.error("لا يمكن حذف قسم يحتوي على منتجات. انقل أو احذف منتجاته أولاً.");
    }
  };

  // Dynamic Products Management Actions
  const handleAddProductAdmin = async (newProd: Product) => {
    try {
      await api.saveProduct(newProd);
      await refreshCatalog();
    } catch (e) {
      console.error(e);
      toast.error("تعذّر حفظ المنتج.");
    }
  };

  const handleDeleteProductAdmin = async (prodId: string) => {
    try {
      await api.deleteProduct(prodId);
      await refreshCatalog();
    } catch (e) {
      console.error(e);
      toast.error("تعذّر حذف المنتج.");
    }
  };

  // Dynamic Ingredients Management Actions
  const handleAddIngredientAdmin = async (newIng: Ingredient) => {
    try {
      await api.saveMaterial(newIng);
      await refreshInventory();
    } catch (e) {
      console.error(e);
      toast.error("تعذّر إضافة الخامة.");
    }
  };

  const handleDeleteIngredientAdmin = async (ingId: string) => {
    try {
      await api.deleteMaterial(ingId);
      await refreshInventory();
      toast.success("تم حذف الخامة بنجاح!");
    } catch (e) {
      console.error(e);
      // The backend refuses to delete a material still used in a product recipe.
      toast.error("لا يمكن حذف خامة مستخدمة في منتجات. عدّل وصفات المنتجات أولاً.");
    }
  };

  // Dynamic Tables Management Actions
  // Add a table with a display name/number.
  const handleAddTableNamed = async (name: string) => {
    try {
      await api.addTableNamed(name);
      await refreshCatalog();
      toast.success("تم إضافة الطاولة.");
    } catch (e) {
      console.error(e);
      toast.error("تعذّر إضافة الطاولة.");
    }
  };

  // Add a PlayStation room with a name + hourly rate.
  const handleAddRoom = async (name: string, hourlyRate: number) => {
    try {
      await api.addRoomNamed(name, hourlyRate);
      await refreshCatalog();
      toast.success("تم إضافة الغرفة.");
    } catch (e) {
      console.error(e);
      toast.error("تعذّر إضافة الغرفة.");
    }
  };

  // Edit an existing space's name / hourly rate.
  const handleUpdateSpace = async (space: TableRoom) => {
    try {
      await api.updateSpace(space);
      await refreshCatalog();
      toast.success("تم حفظ التعديلات.");
    } catch (e) {
      console.error(e);
      toast.error("تعذّر حفظ التعديلات.");
    }
  };

  // Persist a new display order for tables/rooms, then reload the catalog.
  const handleReorderSpaces = async (ids: string[]) => {
    try {
      await api.reorderTables(ids);
      await refreshCatalog();
    } catch (e) {
      console.error(e);
      toast.error("تعذّر إعادة ترتيب الطاولات.");
    }
  };

  const handleDeleteTable = async (tableId: string) => {
    try {
      await api.deleteTable(tableId);
      await refreshCatalog();
    } catch (e) {
      console.error(e);
      toast.error("تعذّر حذف الطاولة.");
    }

    // Clean up working cart on this table if active
    if (tableOrders[tableId]) {
      const updatedTableOrders = { ...tableOrders };
      delete updatedTableOrders[tableId];
      setTableOrders(updatedTableOrders);
      localStorage.setItem("table_orders", JSON.stringify(updatedTableOrders));
    }

    if (currentTable === tableId) {
      setCurrentTable(null);
      setCartItems([]);
    }
  };

  // Persist a completed sale to SQLite. The Rust backend records the order and
  // decrements raw-material stock via the BOM, returning any low-stock warnings.
  const recordSaleOrder = async (items: CartItem[], method: api.PaymentMethod, roomCharge: number, discountPercent: number = 0) => {
    try {
      const result = await api.createOrder({
        order_type: currentTable ? "dine_in" : "takeaway",
        table_id: currentTable,
        items: items.map((it) => ({
          product_id: it.product.id,
          quantity: it.quantity,
          notes: it.notes || "",
        })),
        payment_method: method,
        cashier: currentCashier?.name || null,
        source: "cashier",
        paid: true,
        room_charge: roomCharge,
        discount_percent: discountPercent,
        shift_id: currentShift?.id ?? null,
      });
      await refreshInventory();
      if (result.low_stock.length > 0) {
        setTimeout(() => {
          toast.error(
            `تنبيه: قارب مخزون المواد التالية على النفاد:\n- ${result.low_stock.join("\n- ")}`,
            { duration: 5000 }
          );
        }, 800);
      }
    } catch (e) {
      console.error("Error recording sale order:", e);
      toast.error("تعذّر تسجيل الطلب في قاعدة البيانات المحلية.");
    }
  };

  // PlayStation room session handlers
  // Pause a running PS-room session
  const handlePauseRoom = async (id: string) => {
    try {
      await api.pauseRoom(id);
      await refreshRooms();
      toast.success("تم إيقاف وقت الغرفة مؤقتاً ⏸️");
    } catch (e) {
      console.error("Error pausing room:", e);
      toast.error("تعذّر إيقاف وقت الغرفة مؤقتاً.");
    }
  };

  // Resume a paused PS-room session
  const handleResumeRoom = async (id: string) => {
    try {
      await api.startRoom(id);
      await refreshRooms();
      toast.success("تم استئناف وقت الغرفة ▶️");
    } catch (e) {
      console.error("Error resuming room:", e);
      toast.error("تعذّر استئناف وقت الغرفة.");
    }
  };

  // Start a PS-room session (or resume if already paused).
  const handleStartRoom = async (id: string) => {
    const room = spaces.find((s) => s.id === id);
    const isPaused = !room?.start_time && (room?.accumulated_seconds || 0) > 0;
    if (isPaused) {
      return handleResumeRoom(id);
    }
    const result = await Swal.fire({
      title: "بدء وقت الغرفة؟",
      html: `سيبدأ احتساب الوقت الآن لـ <strong>${room?.name || "الغرفة"}</strong>${
        room?.hourly_rate ? ` بسعر <strong>${room.hourly_rate} ج.م/ساعة</strong>` : ""
      }.`,
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#7e22ce",
      cancelButtonColor: "#6b7280",
      confirmButtonText: "نعم، ابدأ الوقت",
      cancelButtonText: "إلغاء",
    });
    if (!result.isConfirmed) return;
    try {
      await api.startRoom(id);
      await refreshRooms();
      toast.success("تم بدء جلسة البلايستيشن.");
    } catch (e) {
      console.error(e);
      toast.error("تعذّر بدء الجلسة.");
    }
  };

  // Cancel a room's timer completely with a confirmation warning
  const handleCancelRoomTime = async (roomId: string) => {
    const room = spaces.find((s) => s.id === roomId);
    const result = await Swal.fire({
      title: "تحذير: إلغاء وقت الغرفة تماماً؟",
      html: `هل أنت متأكد من رغبتك في إلغاء وتصفير وقت <strong>${room?.name || "الغرفة"}</strong> تماماً؟<br/><span style="color: #ef4444; font-size: 0.9rem;">سيتم تصفير العداد إلى 0 وإلغاء حساب وقت اللعب نهائياً دون تسجيل أي مبيعات.</span>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#ef4444",
      cancelButtonColor: "#6b7280",
      confirmButtonText: "نعم، إلغاء الوقت نهائياً",
      cancelButtonText: "تراجع",
    });
    if (!result.isConfirmed) return;
    try {
      await api.stopRoom(roomId);
      await refreshRooms();
      logDeletion(
        room?.name || "غرفة",
        "إلغاء وقت غرفة",
        room?.name || "غرفة",
        "تم تصفير وإلغاء وقت الجلسة بالكامل بطلب من الكاشير"
      );
      toast.success("تم إلغاء وتصفير وقت الغرفة بنجاح.");
    } catch (e) {
      console.error("Error cancelling room time:", e);
      toast.error("تعذّر إلغاء وقت الغرفة.");
    }
  };

  // Merge / move / split: move item quantities and/or room session time
  // from one space to another via SQLite, then reconcile in-memory map and cart.
  const handleTransfer = async (
    fromId: string,
    toId: string,
    moves: { product_id: string; quantity: number }[],
    transferRoomTime: boolean = false
  ) => {
    if (fromId === toId) return;
    if (moves.length === 0 && !transferRoomTime) return;
    try {
      if (moves.length > 0) {
        await api.transferPending(fromId, toId, moves);
      }
      if (transferRoomTime) {
        await api.transferRoomSession(fromId, toId);
        await refreshRooms();
      }
      const map = await reloadTableOrders();
      const openId = currentTableRef.current;
      if (openId === fromId || openId === toId) {
        const items = (map[openId] || []).map((i) => ({ ...i }));
        setCartItems(items.map((i) => ({ ...i })));
        setSavedItems(items.map((i) => ({ ...i })));
        if (items.length === 0 && (!transferRoomTime || openId === fromId)) {
          setCurrentTable(null);
          setOrderType("takeaway");
        }
      }
      setShowTransferModal(false);
      toast.success("تمت عملية النقل والدمج بنجاح.");
    } catch (e) {
      console.error(e);
      toast.error("تعذّرت عملية النقل.");
    }
  };

  // Sync current cartItems to tableOrders when cart items change
  const updateCartAndSyncTable = (newItems: CartItem[]) => {
    setCartItems(newItems);
    if (currentTable) {
      const updatedTableOrders = { ...tableOrders, [currentTable]: newItems };
      if (newItems.length === 0) {
        delete updatedTableOrders[currentTable];
      }
      setTableOrders(updatedTableOrders);
      localStorage.setItem("table_orders", JSON.stringify(updatedTableOrders));
    }
  };

  // Inspect if current table has unconfirmed changes
  const getUnconfirmedOrderDetails = () => {
    const unconfirmedItems: { name: string; quantity: number; price: number; destination: string }[] = [];
    cartItems.forEach((item) => {
      const saved = savedItems.find((si) => si.product.id === item.product.id);
      const savedQty = saved ? saved.quantity : 0;
      const addedQty = item.quantity - savedQty;
      if (addedQty > 0) {
        unconfirmedItems.push({
          name: item.product.name,
          quantity: addedQty,
          price: item.product.price,
          destination: item.product.destination || "kitchen",
        });
      }
    });

    const hasReductions = savedItems.some((savedItem) => {
      const current = cartItems.find((ci) => ci.product.id === savedItem.product.id);
      const currentQty = current ? current.quantity : 0;
      return savedItem.quantity > currentQty;
    });

    return {
      unconfirmedItems,
      hasReductions,
      hasChanges: unconfirmedItems.length > 0 || hasReductions,
    };
  };

  // Directly select and load a table into state
  const doSelectTable = (tableId: string, ordersMap?: Record<string, CartItem[]>) => {
    if (typeof tableId !== "string" || !tableId.trim()) {
      console.warn("doSelectTable received invalid tableId:", tableId);
      return;
    }
    const cleanId = tableId.trim();
    setCurrentTable(cleanId);
    setOrderType("dine_in");
    setOrderNote("");

    const map = ordersMap || tableOrders;
    const targetOrder = map[cleanId] || [];
    setCartItems(targetOrder.map((i) => ({ ...i })));
    setSavedItems(targetOrder.map((i) => ({ ...i })));
  };

  // Select a table and load its order (prompts if unconfirmed changes exist on current table)
  const handleSelectTable = (tableId: string) => {
    // 1. If clicking the currently active table, keep working cart and saved items intact!
    if (currentTable === tableId) {
      setShowTableSelectModal(false);
      return;
    }

    // 2. If current table has unconfirmed changes, prompt before switching
    if (currentTable) {
      const { hasChanges } = getUnconfirmedOrderDetails();
      if (hasChanges) {
        setPendingTargetTableId(tableId);
        setShowTableSelectModal(false);
        setShowUnconfirmedModal(true);
        return;
      }
    }

    setShowTableSelectModal(false);
    doSelectTable(tableId);
  };
  // Keep the ref pointing at the latest handleSelectTable for event listeners.
  handleSelectTableRef.current = handleSelectTable;

  // Clear current table (Exit to Takeaway mode)
  const handleClearTable = () => {
    let updatedTableOrders = { ...tableOrders };
    if (currentTable) {
      if (savedItems.length > 0) {
        updatedTableOrders[currentTable] = savedItems;
      } else {
        delete updatedTableOrders[currentTable];
      }
    }
    setTableOrders(updatedTableOrders);
    localStorage.setItem("table_orders", JSON.stringify(updatedTableOrders));

    setCurrentTable(null);
    setOrderType("takeaway");
    setCartItems([]);
    setSavedItems([]);
    setOrderNote("");
  };

  // Request to close/clear table: prompts if unconfirmed changes exist
  const handleRequestClearTable = () => {
    if (!currentTable) {
      handleClearTable();
      return;
    }

    const { hasChanges } = getUnconfirmedOrderDetails();
    if (hasChanges) {
      setPendingTargetTableId(null);
      setShowUnconfirmedModal(true);
      return;
    }

    handleClearTable();
  };

  // User chooses "إلغاء وعدم حفظ"
  const handleDiscardUnconfirmedAndClear = () => {
    let updatedTableOrders = { ...tableOrders };
    if (currentTable) {
      if (savedItems.length > 0) {
        updatedTableOrders[currentTable] = savedItems;
      } else {
        delete updatedTableOrders[currentTable];
      }
      setTableOrders(updatedTableOrders);
      localStorage.setItem("table_orders", JSON.stringify(updatedTableOrders));
    }

    const nextTable = pendingTargetTableId;
    setPendingTargetTableId(null);
    setShowUnconfirmedModal(false);

    if (nextTable) {
      doSelectTable(nextTable, updatedTableOrders);
      toast("تم إلغاء الأصناف غير المؤكدة وفتح الطاولة المطلوبة.");
    } else {
      setCurrentTable(null);
      setOrderType("takeaway");
      setCartItems([]);
      setSavedItems([]);
      setOrderNote("");
      toast("تم إلغاء الأصناف غير المؤكدة والعودة للوضع الافتراضي.");
    }
  };

  // User chooses "حفظ المنتجات وإرسالها"
  const handleSaveAndSendAndClear = () => {
    const nextTable = pendingTargetTableId;
    setPendingTargetTableId(null);
    setShowUnconfirmedModal(false);
    handleHoldOrder(nextTable);
  };

  // Handle Order Type Tab changes
  const handleSetOrderType = (type: "dine_in" | "takeaway") => {
    if (type === "takeaway") {
      handleRequestClearTable();
    } else {
      setShowTableSelectModal(true);
    }
  };

  // Add item to cart
  const handleAddProduct = (product: Product) => {
    const updated = [...cartItems];
    const existingIndex = updated.findIndex((item) => item.product.id === product.id);

    if (existingIndex > -1) {
      updated[existingIndex] = {
        ...updated[existingIndex],
        quantity: updated[existingIndex].quantity + 1,
      };
    } else {
      updated.push({ product, quantity: 1, notes: "" });
    }

    updateCartAndSyncTable(updated);
  };

  // Actual actions that run after PIN validation or direct check
  const executeUpdateQuantity = (
    productId: string,
    delta: number,
    savedQty: number,
    newQty: number,
    reason?: string
  ) => {
    const item = cartItems.find((it) => it.product.id === productId);
    if (!item) return;

    const updated = cartItems
      .map((it) => {
        if (it.product.id === productId) {
          return { ...it, quantity: newQty };
        }
        return it;
      })
      .filter((it): it is CartItem => it.quantity > 0);

    updateCartAndSyncTable(updated);

    // If part of a confirmed (already-printed) quantity was removed, fire a
    // cancellation ticket to its destination and mark that amount as no longer
    // outstanding so it isn't re-cancelled on hold/pay.
    const cancelQty = Math.max(0, savedQty - Math.max(0, newQty));
    if (cancelQty > 0) {
      printPrepTickets(
        [{ name: item.product.name, quantity: cancelQty, notes: item.notes || "", destination: (item.product.destination || "kitchen") }],
        currentTable,
        "إلغاء أصناف",
        reason
      );
      setSavedItems((prev) =>
        prev
          .map((si) => (si.product.id === productId ? { ...si, quantity: newQty } : si))
          .filter((si) => si.quantity > 0)
      );
    }

    // Audit Log Void/Reduction
    logDeletion(
      currentTable || "تيك اواي",
      "تقليل كمية",
      item.product.name,
      `تقليل كمية الصنف بمقدار (${delta}) من (${savedQty}) إلى (${newQty}) — سبب الإلغاء: ${reason || "غير محدد"}`
    );
  };

  const executeRemoveItem = (productId: string, savedQty: number, reason?: string) => {
    const item = cartItems.find((it) => it.product.id === productId);
    if (!item) return;

    const updated = cartItems.filter((it) => it.product.id !== productId);

    updateCartAndSyncTable(updated);

    // Cancel the confirmed quantity of the removed item on its destination.
    if (savedQty > 0) {
      printPrepTickets(
        [{ name: item.product.name, quantity: savedQty, notes: item.notes || "", destination: (item.product.destination || "kitchen") }],
        currentTable,
        "إلغاء أصناف",
        reason
      );
      setSavedItems((prev) => prev.filter((si) => si.product.id !== productId));
    }

    // Audit Log Remove
    logDeletion(
      currentTable || "تيك اواي",
      "حذف صنف",
      item.product.name,
      `حذف الصنف بالكامل وكان مسجلاً منه (${savedQty}) حبة — سبب الحذف: ${reason || "غير محدد"}`
    );
  };

  const executeClearCart = (cancelReason?: string) => {
    // Print cancellation for all currently saved items
    const cancelledItemsToPrint: any[] = [];
    savedItems.forEach((savedItem) => {
      if (savedItem.quantity > 0) {
        cancelledItemsToPrint.push({
          name: `${savedItem.product.name} (إلغاء/حذف)`,
          quantity: savedItem.quantity,
          notes: savedItem.notes,
        });
      }
    });

    if (cancelledItemsToPrint.length > 0 && currentTable) {
      invoke("simulate_kitchen_print", {
        orderType,
        table: currentTable,
        items: cancelledItemsToPrint,
      }).catch((err: any) => console.error("Error invoking simulate_kitchen_print for clear cart:", err));
      // Real cancellation bons, split by destination (bar/kitchen).
      const prep = savedItems
        .filter((si) => si.quantity > 0)
        .map((si) => ({
          name: si.product.name,
          quantity: si.quantity,
          notes: si.notes || "",
          destination: (si.product.destination || "kitchen") as "bar" | "kitchen",
        }));
      if (prep.length > 0) printPrepTickets(prep, currentTable, "إلغاء أصناف", cancelReason);
      toast.success("تم تفريغ الفاتورة وإرسال بونات إلغاء الأصناف للمطبخ/البار!");
    } else {
      toast.success("تم تفريغ الفاتورة بنجاح.");
    }

    // Log deletion for the cancelled order with its reason
    logDeletion(
      currentTable || "تيك اواي",
      "إلغاء أوردر",
      "كامل الطلب",
      `سبب الإلغاء: ${cancelReason || "غير محدد"} — عدد الأصناف: ${cartItems.length}`
    );

    // Log deletion for each saved item
    cartItems.forEach((item) => {
      const savedQty = savedItems.find((si) => si.product.id === item.product.id)?.quantity || 0;
      if (savedQty > 0) {
        logDeletion(
          currentTable || "تيك اواي",
          "حذف صنف",
          item.product.name,
          `إلغاء الطلب (${cancelReason || "غير محدد"}) - الصنف المسجل منه (${savedQty}) حبة`
        );
      }
    });

    setCartItems([]);
    setSavedItems([]);
    if (currentTable) {
      const updatedTableOrders = { ...tableOrders };
      delete updatedTableOrders[currentTable];
      setTableOrders(updatedTableOrders);
      localStorage.setItem("table_orders", JSON.stringify(updatedTableOrders));
    }
  };

  // Update item quantity (Intercept with mandatory reason and PIN if reducing saved quantity)
  const handleUpdateQuantity = (productId: string, delta: number) => {
    const item = cartItems.find((item) => item.product.id === productId);
    if (!item) return;

    const newQty = item.quantity + delta;
    const savedQty = savedItems.find((si) => si.product.id === productId)?.quantity || 0;

    if (newQty < savedQty) {
      // Reducing an already-confirmed (printed) item requires mandatory reason:
      setCancelItemTarget({
        productId,
        productName: item.product.name,
        quantity: Math.abs(delta),
        delta,
      });
    } else {
      const updated = cartItems
        .map((item) => {
          if (item.product.id === productId) {
            return { ...item, quantity: newQty };
          }
          return item;
        })
        .filter((item): item is CartItem => item.quantity > 0);

      updateCartAndSyncTable(updated);
    }
  };

  // Remove item from cart (Intercept with mandatory reason and PIN if it has saved quantity)
  const handleRemoveItem = (productId: string) => {
    const savedQty = savedItems.find((si) => si.product.id === productId)?.quantity || 0;
    const item = cartItems.find((ci) => ci.product.id === productId);

    if (savedQty > 0) {
      // Removing an already-confirmed item requires mandatory reason:
      setCancelItemTarget({
        productId,
        productName: item?.product.name || "صنف",
        quantity: savedQty,
      });
    } else {
      const updated = cartItems.filter((item) => item.product.id !== productId);
      updateCartAndSyncTable(updated);
    }
  };

  // Process confirmed item deletion/reduction after reason is entered
  const handleConfirmCancelItem = (reason: string) => {
    if (!cancelItemTarget) return;
    const { productId, quantity, delta } = cancelItemTarget;
    setCancelItemTarget(null);

    if (delta !== undefined) {
      // Quantity reduction
      const savedQty = savedItems.find((si) => si.product.id === productId)?.quantity || 0;
      const currentQty = cartItems.find((ci) => ci.product.id === productId)?.quantity || 0;
      if (pinProtectionEnabled) {
        setPendingAction({ type: "update_quantity", productId, delta, reason });
        setShowPinModal(true);
      } else {
        executeUpdateQuantity(productId, delta, savedQty, currentQty + delta, reason);
      }
    } else {
      // Full removal
      if (pinProtectionEnabled) {
        setPendingAction({ type: "remove_item", productId, reason });
        setShowPinModal(true);
      } else {
        executeRemoveItem(productId, quantity, reason);
      }
    }
  };

  // Clear / Cancel current order (Prompts for mandatory cancellation reason)
  const handleClearCart = () => {
    if (cartItems.length === 0) return;
    setShowCancelOrderModal(true);
  };

  const handleConfirmCancelOrder = (reason: string) => {
    setShowCancelOrderModal(false);
    const hasSavedItems = cartItems.some((item) =>
      savedItems.some((si) => si.product.id === item.product.id && si.quantity > 0)
    );

    if (hasSavedItems && pinProtectionEnabled) {
      setPendingAction({ type: "clear_cart", reason });
      setShowPinModal(true);
    } else {
      executeClearCart(reason);
    }
  };

  // Execute the authorized pending action after PIN validation
  const handlePinSuccess = () => {
    if (!pendingAction) return;

    if (pendingAction.type === "update_quantity") {
      const { productId, delta, reason } = pendingAction;
      const savedQty = savedItems.find((si) => si.product.id === productId)?.quantity || 0;
      const currentQty = cartItems.find((ci) => ci.product.id === productId)?.quantity || 0;
      executeUpdateQuantity(productId, delta, savedQty, currentQty + delta, reason);

    } else if (pendingAction.type === "remove_item") {
      const { productId, reason } = pendingAction;
      const savedQty = savedItems.find((si) => si.product.id === productId)?.quantity || 0;
      executeRemoveItem(productId, savedQty, reason);

    } else if (pendingAction.type === "clear_cart") {
      executeClearCart(pendingAction.reason);

    } else if (pendingAction.type === "open_admin") {
      setCurrentView("admin");
    }

    setPendingAction(null);
    setShowPinModal(false);
  };

  // Update item custom notes
  const handleUpdateNotes = (productId: string, notes: string) => {
    const updated = cartItems.map((item) =>
      item.product.id === productId ? { ...item, notes } : item
    );
    updateCartAndSyncTable(updated);
  };

  // Split preparation items by destination and print each group to its own
  // printer: bar items → bar printer, kitchen items → kitchen printer. A
  // destination with no items prints nothing; with no dedicated printer set it
  // falls back to the main (receipt) printer.
  const printPrepTickets = (
    items: { name: string; quantity: number; notes: string; destination: "bar" | "kitchen" }[],
    spaceId: string | null,
    headerLabel: string,
    note?: string
  ) => {
    const spaceName = spaceId ? spaces.find((s) => s.id === spaceId)?.name || spaceId : null;
    const generalNote = (note || "").trim();
    const groups: { dest: "bar" | "kitchen"; label: string; printer: string }[] = [
      { dest: "bar", label: "البار", printer: (barPrinterName || printerName).trim() },
      { dest: "kitchen", label: "المطبخ", printer: (kitchenPrinterName || printerName).trim() },
    ];
    const isCancellation = headerLabel.includes("إلغاء");

    groups.forEach((g) => {
      const groupItems = items.filter((it) => (it.destination || "kitchen") === g.dest);
      if (groupItems.length === 0 || !g.printer) return;

      const L: string[] = [
        "#!compact",
        "#!doc:rtl",
      ];
      if (isCancellation) {
        L.push("[black_bar]");
        L.push(`#!h ${g.label}`);
        L.push("#!hx *** بون إلغاء ***");
      } else {
        L.push(`#!h ${g.label}`);
        L.push(`#!b ${headerLabel}`);
      }
      L.push(`#!c ${formatDateTime12(new Date())}`);
      L.push(spaceName ? `#!hx ${spaceName}` : "#!c تيك أواي");
      if (isCancellation && generalNote) {
        L.push(`#!bs سبب الإلغاء: ${generalNote}`);
      } else if (generalNote) {
        L.push(`#!bs ملاحظة عامة: ${generalNote}`);
      }
      L.push("[hr]", "#!bs الصنف\tالعدد", "[hr]");
      // Two BOLD larger columns: item name on the RIGHT, quantity on the LEFT (no ×).
      // A horizontal rule separates every item from the next.
      groupItems.forEach((it, idx) => {
        L.push(`#!bs ${it.name}\t${it.quantity}`);
        if (it.notes) L.push(`#!bs   - ملاحظة: ${it.notes}`);
        if (idx < groupItems.length - 1) L.push("[hr]");
      });
      L.push("[hr]");
      const text = L.join("\n") + "\n";
      smartPrint(g.printer, text).catch((err: any) =>
        console.error(`Error printing ${g.label} ticket:`, err)
      );
    });
  };

  // Suspend current order (Hold Order / Send to kitchen/bar)
  const handleHoldOrder = (targetTableAfterSave?: string | null) => {
    const nextTableId =
      typeof targetTableAfterSave === "string" && targetTableAfterSave.trim().length > 0
        ? targetTableAfterSave.trim()
        : null;

    if (cartItems.length === 0) return;

    if (!currentTable) {
      toast.error("الرجاء تحديد طاولة أولاً لتعليق الطلب عليها.");
      setShowTableSelectModal(true);
      return;
    }

    // 1. Calculate new items to print
    const newItemsToPrint: any[] = [];
    cartItems.forEach((item) => {
      const saved = savedItems.find((si) => si.product.id === item.product.id);
      const savedQty = saved ? saved.quantity : 0;
      const addedQty = item.quantity - savedQty;

      if (addedQty > 0) {
        newItemsToPrint.push({
          name: item.product.name,
          quantity: addedQty,
          notes: item.notes,
          destination: item.product.destination || "kitchen",
        });
      }
    });

    // 2. Calculate cancelled/reduced items to print
    const cancelledItemsToPrint: any[] = [];
    savedItems.forEach((savedItem) => {
      const current = cartItems.find((item) => item.product.id === savedItem.product.id);
      const currentQty = current ? current.quantity : 0;
      const reducedQty = savedItem.quantity - currentQty;

      if (reducedQty > 0) {
        cancelledItemsToPrint.push({
          name: `${savedItem.product.name} (إلغاء/حذف)`,
          quantity: reducedQty,
          notes: current?.notes || "",
          destination: savedItem.product.destination || "kitchen",
        });
      }
    });

    const updatedTableOrders = { ...tableOrders, [currentTable]: cartItems };
    setTableOrders(updatedTableOrders);
    localStorage.setItem("table_orders", JSON.stringify(updatedTableOrders));

    // Print new items to their destination printers (bar/kitchen)
    if (newItemsToPrint.length > 0) {
      invoke("simulate_kitchen_print", {
        orderType,
        table: currentTable,
        items: newItemsToPrint,
      }).catch((err: any) => console.error("Error invoking simulate_kitchen_print:", err));
      printPrepTickets(newItemsToPrint, currentTable, "بون تحضير", orderNote);
    }

    // Print cancelled items to their destination printers
    if (cancelledItemsToPrint.length > 0) {
      invoke("simulate_kitchen_print", {
        orderType,
        table: currentTable,
        items: cancelledItemsToPrint,
      }).catch((err: any) => console.error("Error invoking simulate_kitchen_print for cancellations:", err));
      printPrepTickets(cancelledItemsToPrint, currentTable, "إلغاء أصناف");
    }

    // Toast notifications based on what actually happened
    if (newItemsToPrint.length > 0 && cancelledItemsToPrint.length > 0) {
      toast.success("تم تحديث الطلب وإرسال التعديلات (إضافة وإلغاء) للمطبخ/البار!");
    } else if (newItemsToPrint.length > 0) {
      toast.success("تم حفظ الطلب وإرسال الأصناف الجديدة للمطبخ/البار!");
    } else if (cancelledItemsToPrint.length > 0) {
      toast.success("تم تعديل الطلب وإرسال بون الإلغاء للمطبخ/البار!");
    } else {
      toast.success("تم حفظ الطلب دون تغييرات جديدة.");
    }

    if (nextTableId) {
      doSelectTable(nextTableId, updatedTableOrders);
    } else {
      setCartItems([]);
      setSavedItems([]);
      setCurrentTable(null);
      setOrderType("takeaway");
      setOrderNote("");
    }
  };

  // Complete checkout payment
  const handlePaymentComplete = (
    method: api.PaymentMethod,
    amountReceived: number,
    change: number,
    printReceipt: boolean = true,
    hourlyRateOverride?: number,
    discountPercent: number = 0,
    roomSecondsOverride?: number
  ) => {
    const subtotal = cartItems.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
    // Discount % off subtotal; tax applies to the discounted amount (matches
    // the backend create_order calculation).
    const discountAmount = subtotal * (Math.min(100, Math.max(0, discountPercent)) / 100);
    const taxable = Math.max(0, subtotal - discountAmount);
    const tax = taxEnabled ? (taxable * (taxRate / 100)) : 0;

    // Bill any PS-room time on this space — running OR paused (banked) — and
    // end the session afterwards. The cashier may override the hourly rate for
    // this bill only; the charge is always rounded up to a whole pound.
    const payingRoom =
      currentSpace && currentSpace.type === "ps_room" && roomElapsedSeconds > 0
        ? currentSpace
        : null;
    const effectiveRate =
      hourlyRateOverride !== undefined && hourlyRateOverride >= 0
        ? hourlyRateOverride
        : currentSpace?.hourly_rate ?? 0;
    // The cashier can override the billed time (hours/minutes) in the payment
    // dialog, otherwise the actual elapsed time is used.
    const paidRoomSeconds = payingRoom
      ? (roomSecondsOverride !== undefined && roomSecondsOverride >= 0 ? roomSecondsOverride : roomElapsedSeconds)
      : 0;
    const paidRoomCharge = payingRoom ? api.roomCharge(paidRoomSeconds, effectiveRate) : 0;
    const total = taxable + tax + paidRoomCharge;

    // Call Rust to simulate kitchen/bar print for any unsaved items on checkout
    const newItemsToPrint: any[] = [];
    cartItems.forEach((item) => {
      const saved = savedItems.find((si) => si.product.id === item.product.id);
      const savedQty = saved ? saved.quantity : 0;
      const addedQty = item.quantity - savedQty;

      if (addedQty > 0) {
        newItemsToPrint.push({
          name: item.product.name,
          quantity: addedQty,
          notes: item.notes,
          destination: item.product.destination || "kitchen",
        });
      }
    });

    if (newItemsToPrint.length > 0) {
      invoke("simulate_kitchen_print", {
        orderType,
        table: currentTable,
        items: newItemsToPrint,
      }).catch((err: any) => console.error("Error invoking simulate_kitchen_print:", err));
      printPrepTickets(newItemsToPrint, currentTable, "بون تحضير", orderNote);
    }

    // Record the paid order in SQLite (incl. any room time charge) and deduct
    // raw-material stock (via BOM).
    recordSaleOrder(cartItems, method, paidRoomCharge, discountPercent);

    // Update current shift sales statistics
    if (currentShift) {
      const currentSoldItems = currentShift.soldItems || [];
      let saleKitchen = 0;
      let saleBar = 0;
      const newSoldItems: ShiftProductItem[] = cartItems.map((item) => {
        const lineTotal = item.product.price * item.quantity;
        const dest = (item.product.destination as string) || "kitchen";
        if (dest === "bar") saleBar += lineTotal;
        else saleKitchen += lineTotal;
        return {
          productId: item.product.id,
          productName: item.product.name,
          quantity: item.quantity,
          price: item.product.price,
          destination: dest,
        };
      });

      const updatedShift: Shift = {
        ...currentShift,
        totalSalesCash: currentShift.totalSalesCash + (method === "cash" ? total : 0),
        totalSalesCard: currentShift.totalSalesCard + (method !== "cash" ? total : 0),
        kitchenSales: (currentShift.kitchenSales || 0) + saleKitchen,
        barSales: (currentShift.barSales || 0) + saleBar,
        salesCount: currentShift.salesCount + 1,
        soldItems: [...currentSoldItems, ...newSoldItems],
      };
      setCurrentShift(updatedShift);
      api.saveShift(updatedShift).catch((e) => console.error("Error saving shift after sale:", e));
    }

    const orderNumber = Math.floor(Math.random() * 900) + 100;

    // Real Customer Invoice Print — only when the cashier chose to print a
    // receipt. Payment is recorded and the drawer settled either way; kitchen/
    // bar prep bons for new items already printed above.
    if (printReceipt && printerName.trim()) {
      const printText = buildReceiptText({
        restaurantName,
        orderNumber,
        dateStr: formatDateTime12(new Date()),
        cashier: currentCashier?.name,
        method,
        tableLabel: currentTable ? (currentSpace?.name || currentTable) : undefined,
        items: cartItems.map((item) => ({
          name: item.product.name,
          price: item.product.price,
          quantity: item.quantity,
        })),
        subtotal,
        discountPercent,
        discountAmount,
        roomCharge: paidRoomCharge,
        taxEnabled,
        taxRate,
        tax,
        total,
        note: orderNote,
      });

      smartPrint(printerName, printText).catch((err: any) => console.error("Error printing customer invoice:", err));
    }

    // Show simulated success receipt
    setSuccessReceipt({
      total,
      method,
      amountReceived,
      change,
      orderNumber
    });

    // Clean up table order as it is paid
    let updatedTableOrders = { ...tableOrders };
    if (currentTable) {
      delete updatedTableOrders[currentTable];
    }
    setTableOrders(updatedTableOrders);
    localStorage.setItem("table_orders", JSON.stringify(updatedTableOrders));

    setShowPaymentModal(false);

    // Reset state
    setCartItems([]);
    setSavedItems([]);
    setCurrentTable(null);
    setOrderType("takeaway");
    setOrderNote("");

    // Stop the room timer now that its bill is settled.
    if (payingRoom) {
      api
        .stopRoom(payingRoom.id)
        .then(() => refreshRooms())
        .catch((e) => console.error("Error stopping room after payment:", e));
    }
  };

  // Print a copy of the CURRENT bill without settling it: no payment, no stock
  // deduction, the table stays open and the cart untouched. Same layout as the
  // paid receipt but marked "(نسخة)" and without a payment method.
  // Supports rateOverride, secondsOverride, and discountPercentOverride for room adjustments.
  const handlePrintCopy = (
    rateOverride?: number,
    secondsOverride?: number,
    discountPercentOverride?: number
  ) => {
    const hasRoom =
      currentSpace && currentSpace.type === "ps_room" && (currentSpace.status === "occupied" || roomElapsedSeconds > 0);
    if (cartItems.length === 0 && !hasRoom) {
      toast.error("لا يوجد ما يُطبع في الفاتورة الحالية.");
      return;
    }
    if (!printerName.trim()) {
      toast.error("لم يتم تحديد طابعة الفواتير في الإعدادات.");
      return;
    }

    const sub = cartItems.reduce((s, i) => s + i.product.price * i.quantity, 0);
    const discPct = discountPercentOverride !== undefined ? discountPercentOverride : 0;
    const discAmt = discPct > 0 ? sub * (discPct / 100) : 0;
    const taxable = Math.max(0, sub - discAmt);
    const tax = taxEnabled ? taxable * (taxRate / 100) : 0;

    const effectiveRate = rateOverride !== undefined ? rateOverride : (currentSpace?.hourly_rate || 0);
    const effectiveSeconds = secondsOverride !== undefined ? secondsOverride : roomElapsedSeconds;
    const roomCharge = hasRoom ? Math.ceil((effectiveSeconds / 3600) * effectiveRate) : 0;
    const total = taxable + tax + roomCharge;

    const printText = buildReceiptText({
      restaurantName,
      orderNumber: "—",
      dateStr: formatDateTime12(new Date()),
      cashier: currentCashier?.name,
      tableLabel: currentTable ? (currentSpace?.name || currentTable) : undefined,
      items: cartItems.map((item) => ({
        name: item.product.name,
        price: item.product.price,
        quantity: item.quantity,
      })),
      subtotal: sub,
      discountPercent: discPct > 0 ? discPct : undefined,
      discountAmount: discAmt > 0 ? discAmt : undefined,
      roomCharge,
      taxEnabled,
      taxRate,
      tax,
      total,
      copyNote: "COPY",
      note: orderNote,
    });

    smartPrint(printerName, printText)
      .then(() => toast.success("تمت طباعة نسخة من الفاتورة."))
      .catch((err: any) => {
        console.error("Error printing invoice copy:", err);
        toast.error("تعذّرت طباعة النسخة.");
      });
  };

  const subtotalSum = cartItems.reduce((sum, item) => sum + item.product.price * item.quantity, 0);

  // The currently selected space (table or PS room), if any.
  const currentSpace = currentTable ? spaces.find((s) => s.id === currentTable) || null : null;

  // Live time for a PS room: banked (paused) seconds + the running segment, so
  // pausing and resuming continues instead of restarting. The charge is always
  // rounded UP to a whole pound (no fractions).
  const isRoom = currentSpace?.type === "ps_room";
  const roomElapsedSeconds = isRoom ? api.roomElapsed(currentSpace, nowMs) : 0;
  // A paused room still owes its banked time, so bill whenever any time exists.
  const roomTimeCharge = isRoom ? api.roomCharge(roomElapsedSeconds, currentSpace?.hourly_rate) : 0;

  // First-run onboarding: shown while the catalog is still empty.
  const showOnboarding = !onboardingDismissed && products.length === 0;
  const dismissOnboarding = () => {
    setOnboardingDismissed(true);
    localStorage.setItem("onboarding_done", "1");
  };

  // If cashier is not logged in, render login view
  if (!currentCashier) {
    return (
      <>
        <AppToaster />
        <CashierLogin cashiers={cashiers} onLogin={handleLogin} />
      </>
    );
  }

  // If cashier is logged in but no active shift is open, show OpenShiftView.
  // (Admin stays reachable without a shift so first-time setup works.)
  if (!currentShift && currentView !== "admin") {
    return (
      <>
        <AppToaster />
        <OpenShiftView
          cashierName={currentCashier.name}
          onOpen={handleOpenShift}
          onShowAdmin={() => {
            setPendingAction({ type: "open_admin" });
            setShowPinModal(true);
          }}
          onLogout={handleLogout}
        />
        {/* First-run onboarding guide (shown while the catalog is empty). */}
        {showOnboarding && (
          <WelcomeModal
            onOpenAdmin={() => setCurrentView("admin")}
            onDismiss={dismissOnboarding}
          />
        )}
        {/* Render PIN Verification Modal if manager wants to access Admin directly from OpenShiftView */}
        {showPinModal && (
          <PinModal
            title="تأكيد هوية المشرف"
            correctPin={supervisorPin}
            onClose={() => {
              setPendingAction(null);
              setShowPinModal(false);
            }}
            onSuccess={handlePinSuccess}
          />
        )}
      </>
    );
  }

  // If Admin page is open
  if (currentView === "admin") {
    return (
      <>
        <AppToaster />
        <AdminPage
          categories={categories}
          products={products}
          ingredients={inventory}
          spaces={spaces}
          taxEnabled={taxEnabled}
          taxRate={taxRate}
          supervisorPin={supervisorPin}
          pinProtectionEnabled={pinProtectionEnabled}
          restaurantName={restaurantName}
          printerName={printerName}
          barPrinterName={barPrinterName}
          kitchenPrinterName={kitchenPrinterName}
          cashiers={cashiers}

          onClose={() => setCurrentView("pos")}
          onAddCategory={handleAddCategory}
          onDeleteCategory={handleDeleteCategory}
          onAddProduct={handleAddProductAdmin}
          onDeleteProduct={handleDeleteProductAdmin}
          onAddIngredient={handleAddIngredientAdmin}
          onDeleteIngredient={handleDeleteIngredientAdmin}
          onRestock={handleRestock}
          onSetStock={handleSetStock}
          onSetCost={handleSetCost}
          onChangeUnit={handleChangeUnit}
          onSetPackage={handleSetPackage}
          onAddTableNamed={handleAddTableNamed}
          onAddRoom={handleAddRoom}
          onUpdateSpace={handleUpdateSpace}
          onDeleteSpace={handleDeleteTable}
          onReorderSpaces={handleReorderSpaces}
          onSaveSettings={handleSaveSettings}
          onAddCashier={handleAddCashier}
          onUpdateCashier={handleUpdateCashier}
          onDeleteCashier={handleDeleteCashier}
        />
      </>
    );
  }

  return (
    <div className="pos-container">
      <AppToaster />
      {/* 1. Header Area */}
      <Header
        operatorName={currentCashier.name}
        currentTable={currentSpace ? currentSpace.name : currentTable}
        onShowTables={() => setShowTableSelectModal(true)}
        occupiedTablesCount={Object.keys(tableOrders).length}
        onShowInventory={() => setShowInventoryModal(true)}
        onShowAdmin={() => {
          setPendingAction({ type: "open_admin" });
          setShowPinModal(true);
        }}
        onLogout={handleLogout}
        onCloseShift={() => setShowCloseShiftModal(true)}
        onShowShiftStatus={() => setShowShiftStatusModal(true)}
        onShiftReport={async () => {
          setShowShiftReportModal(true);
          try {
            const history = await api.getShiftHistory<any>();
            setShiftReportShifts(history);
          } catch (e) {
            console.error("Error loading shift history:", e);
          }
        }}
        onAddExpense={() => setShowExpenseModal(true)}
        onShowExpensesList={() => setShowExpensesListModal(true)}
        onShowInvoices={async () => {
          setShowInvoiceHistoryModal(true);
          try {
            const history = await api.getShiftHistory<any>();
            const list = [
              ...(currentShift ? [{ id: currentShift.id, seq: currentShift.seq }] : []),
              ...history.map((s: any) => ({ id: s.id, seq: s.seq })),
            ];
            setShiftsForFilter(list);
          } catch (e) {
            console.error("Error loading shifts for filter:", e);
          }
        }}
        onShowWaste={() => setShowWasteModal(true)}
        occupiedRoomsCount={rooms.filter((r) => r.status === "occupied" || !!r.start_time || (r.accumulated_seconds || 0) > 0).length}
      />

      {/* 2. Main Workspace Layout */}
      <div className="pos-workspace">
        {/* Left Column: Cart */}
        <Cart
          items={cartItems}
          orderType={orderType}
          currentTable={currentSpace ? currentSpace.name : currentTable}
          taxEnabled={taxEnabled}
          taxRate={taxRate}
          isRoom={isRoom}
          roomActive={isRoom && roomElapsedSeconds > 0}
          roomRunning={isRoom && !!currentSpace?.start_time}
          roomElapsedSeconds={roomElapsedSeconds}
          roomTimeCharge={roomTimeCharge}
          orderNote={orderNote}
          hasUnconfirmed={getUnconfirmedOrderDetails().hasChanges}
          onCloseTable={handleRequestClearTable}
          onOrderNoteChange={setOrderNote}
          onSetOrderType={handleSetOrderType}
          onUpdateQuantity={handleUpdateQuantity}
          onRemoveItem={handleRemoveItem}
          onUpdateNotes={handleUpdateNotes}
          onClearCart={handleClearCart}
          onHoldOrder={() => handleHoldOrder()}
          onPay={() => setShowPaymentModal(true)}
          onShowTables={() => setShowTableSelectModal(true)}
          onTransfer={() => setShowTransferModal(true)}
          onPrintCopy={() => {
            if (isRoom && (currentSpace?.status === "occupied" || roomElapsedSeconds > 0)) {
              setShowRoomCopyModal(true);
            } else {
              handlePrintCopy();
            }
          }}
          onCancelRoomTime={
            isRoom && (currentSpace?.status === "occupied" || roomElapsedSeconds > 0) && currentTable
              ? () => handleCancelRoomTime(currentTable)
              : undefined
          }
          onPauseRoomTime={
            isRoom && !!currentSpace?.start_time && currentTable
              ? () => handlePauseRoom(currentTable)
              : undefined
          }
          onResumeRoomTime={
            isRoom && !currentSpace?.start_time && (currentSpace?.accumulated_seconds || 0) > 0 && currentTable
              ? () => handleResumeRoom(currentTable)
              : undefined
          }
          onStartRoomTime={
            isRoom && !currentSpace?.start_time && (currentSpace?.accumulated_seconds || 0) === 0 && currentTable
              ? () => handleStartRoom(currentTable)
              : undefined
          }
        />

        {/* Right Column: Menu categories + grid */}
        <div className="menu-column">
          <Categories
            categories={categories}
            activeCategory={activeCategory}
            onSelectCategory={setActiveCategory}
          />
          <ProductGrid
            products={filteredProducts}
            onAddProduct={handleAddProduct}
            searchTerm={searchTerm}
            onSearchChange={setSearchTerm}
          />
        </div>
      </div>

      {/* Modals & Popups */}

      {/* Payment Modal */}
      {showPaymentModal && (
        <PaymentModal
          subtotal={subtotalSum}
          taxEnabled={taxEnabled}
          taxRate={taxRate}
          items={cartItems.map((it) => ({ price: it.product.price, minPrice: it.product.minPrice || 0, quantity: it.quantity }))}
          isRoom={isRoom}
          roomName={currentSpace?.name || ""}
          roomSeconds={roomElapsedSeconds}
          roomDefaultRate={currentSpace?.hourly_rate || 0}
          onClose={() => setShowPaymentModal(false)}
          onPrintCopyWithOverrides={(rate, seconds, disc) => {
            handlePrintCopy(rate, seconds, disc);
          }}
          onPaymentComplete={handlePaymentComplete}
        />
      )}

      {/* First-run onboarding guide (POS view) */}
      {showOnboarding && (
        <WelcomeModal
          onOpenAdmin={() => setCurrentView("admin")}
          onDismiss={dismissOnboarding}
        />
      )}

      {/* Transfer / merge / split modal */}
      {showTransferModal && currentTable && (
        <TransferModal
          fromSpaceId={currentTable}
          fromSpaceName={currentSpace ? currentSpace.name : currentTable}
          items={cartItems}
          spaces={spaces}
          occupiedIds={Object.keys(tableOrders)}
          isRoom={isRoom}
          roomSeconds={roomElapsedSeconds}
          onClose={() => setShowTransferModal(false)}
          onConfirm={(toId, moves, transferTime) => handleTransfer(currentTable, toId, moves, transferTime)}
        />
      )}

      {/* Tables & Rooms Map */}
      {showTableSelectModal && (
        <TableSelectModal
          spaces={spaces}
          occupiedTables={Object.keys(tableOrders)}
          selectedTable={currentTable}
          nowMs={nowMs}
          onClose={() => setShowTableSelectModal(false)}
          onSelectTable={handleSelectTable}
          onStartRoom={handleStartRoom}
          onPauseRoom={handlePauseRoom}
          onResumeRoom={handleResumeRoom}
          onCancelRoomTime={handleCancelRoomTime}
        />
      )}

      {/* Room Copy Modal (Custom Time & Hourly Rate) */}
      {showRoomCopyModal && currentSpace && (
        <RoomCopyModal
          roomName={currentSpace.name}
          actualSeconds={roomElapsedSeconds}
          defaultRate={currentSpace.hourly_rate || 0}
          itemsSubtotal={subtotalSum}
          taxEnabled={taxEnabled}
          taxRate={taxRate}
          onClose={() => setShowRoomCopyModal(false)}
          onConfirmPrint={(rateOverride, secondsOverride) => {
            setShowRoomCopyModal(false);
            handlePrintCopy(rateOverride, secondsOverride);
          }}
        />
      )}

      {/* Cancel Confirmed Item Modal (Mandatory Reason) */}
      {cancelItemTarget && (
        <CancelItemModal
          productName={cancelItemTarget.productName}
          cancelQuantity={cancelItemTarget.quantity}
          tableName={currentSpace ? currentSpace.name : (currentTable || undefined)}
          onClose={() => setCancelItemTarget(null)}
          onConfirm={handleConfirmCancelItem}
        />
      )}

      {/* PIN Verification Modal */}
      {showPinModal && (
        <PinModal
          title="تأكيد هوية المشرف"
          correctPin={supervisorPin}
          onClose={() => {
            setPendingAction(null);
            setShowPinModal(false);
          }}
          onSuccess={handlePinSuccess}
        />
      )}

      {/* Inventory Management Modal */}
      {showInventoryModal && (
        <InventoryModal
          inventory={inventory}
          onClose={() => setShowInventoryModal(false)}
        />
      )}

      {/* Close Shift Modal */}
      {showCloseShiftModal && currentShift && (
        <CloseShiftModal
          shift={currentShift}
          products={products}
          onClose={() => setShowCloseShiftModal(false)}
          onConfirm={handleConfirmCloseShift}
        />
      )}

      {/* Cancel Order Modal (Required Reason) */}
      {showCancelOrderModal && (
        <CancelOrderModal
          tableName={currentSpace ? currentSpace.name : (currentTable || undefined)}
          itemsCount={cartItems.length}
          onClose={() => setShowCancelOrderModal(false)}
          onConfirm={handleConfirmCancelOrder}
        />
      )}

      {/* Unconfirmed Order on Close Modal */}
      {showUnconfirmedModal && currentTable && (
        <UnconfirmedOrderModal
          tableName={currentSpace ? currentSpace.name : currentTable}
          unconfirmedItems={getUnconfirmedOrderDetails().unconfirmedItems}
          hasReductions={getUnconfirmedOrderDetails().hasReductions}
          onDiscard={handleDiscardUnconfirmedAndClear}
          onSaveAndSend={handleSaveAndSendAndClear}
          onClose={() => {
            setPendingTargetTableId(null);
            setShowUnconfirmedModal(false);
          }}
        />
      )}

      {/* Expense Modal */}
      {showExpenseModal && (
        <ExpenseModal
          onClose={() => setShowExpenseModal(false)}
          onConfirm={handleAddExpense}
        />
      )}

      {/* Shift Status Details Modal */}
      {showShiftStatusModal && currentShift && (
        <ShiftStatusModal
          shift={currentShift}
          products={products}
          onClose={() => setShowShiftStatusModal(false)}
        />
      )}

      {/* Current-shift report (from shift open until now) with PDF export */}
      {showShiftReportModal && currentShift && (
        <ShiftReportModal
          shift={currentShift}
          shifts={[currentShift, ...shiftReportShifts]}
          spaces={spaces}
          restaurantName={restaurantName}
          onClose={() => setShowShiftReportModal(false)}
        />
      )}

      {/* Current-shift expenses list (available to the cashier) */}
      {showExpensesListModal && currentShift && (
        <ExpensesListModal
          shift={currentShift}
          restaurantName={restaurantName}
          printerName={printerName}
          onEditExpense={handleEditExpense}
          onDeleteExpense={handleDeleteExpense}
          onPrint={(content) =>
            smartPrint(printerName, content)
              .then(() => toast.success("تمت طباعة كشف المصروفات."))
              .catch((err: any) => {
                console.error("Error printing expenses:", err);
                toast.error("تعذّرت الطباعة.");
              })
          }
          onClose={() => setShowExpensesListModal(false)}
        />
      )}

      {/* Waste ("الهدر") — record a wasted product; deducts BOM stock */}
      {showWasteModal && (
        <WasteModal
          products={products}
          cashierName={currentCashier?.name || ""}
          onClose={() => setShowWasteModal(false)}
          onRecorded={() => refreshInventory()}
        />
      )}

      {/* Invoice history + reprint (available to the cashier) */}
      {showInvoiceHistoryModal && (
        <InvoiceHistoryModal
          restaurantName={restaurantName}
          taxEnabled={taxEnabled}
          taxRate={taxRate}
          printerName={printerName}
          shifts={shiftsForFilter}
          currentShiftId={currentShift?.id ?? null}
          spaces={spaces}
          onShiftUpdated={(updatedShift) => {
            if (updatedShift) {
              if (currentShift && updatedShift.id === currentShift.id) {
                setCurrentShift(updatedShift);
              }
              setShiftReportShifts((prev) =>
                prev.map((s) => (s.id === updatedShift.id ? updatedShift : s))
              );
            }
          }}
          onClose={() => setShowInvoiceHistoryModal(false)}
        />
      )}

      {/* Checkout Success simulated receipt modal */}
      {successReceipt && (
        <div className="modal-overlay" onClick={() => setSuccessReceipt(null)}>
          <div className="modal-content" style={{ maxWidth: "380px" }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header" style={{ backgroundColor: "var(--success-color)", color: "white" }}>
              <h3 className="modal-title" style={{ textAlign: "center", width: "100%" }}>تم الدفع بنجاح</h3>
            </div>
            <div className="modal-body" style={{ backgroundColor: "#fff", color: "#111", padding: "25px", fontFamily: "monospace" }}>
              <div style={{ textAlign: "center", marginBottom: "15px" }}>
                <h2 style={{ fontSize: "1.4rem", margin: "5px 0" }}>{restaurantName}</h2>
              </div>

              <div style={{ borderTop: "1px dashed #ccc", borderBottom: "1px dashed #ccc", padding: "10px 0", margin: "10px 0", fontSize: "0.85rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>رقم الطلب:</span>
                  <strong>#{successReceipt.orderNumber}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: "5px" }}>
                  <span>الوردية:</span>
                  <strong>#{currentShift?.seq ?? "-"}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: "5px" }}>
                  <span>التاريخ:</span>
                  <span>{new Date().toLocaleDateString("ar-EG")}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: "5px" }}>
                  <span>الكاشير:</span>
                  <span>{currentCashier.name}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: "5px" }}>
                  <span>طريقة الدفع:</span>
                  <span>{api.paymentMethodLabel(successReceipt.method)}</span>
                </div>
              </div>

              <div style={{ fontSize: "0.9rem", margin: "15px 0" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontWeight: "bold" }}>
                  <span>الإجمالي{taxEnabled ? ` (شامل الضريبة ${taxRate}%)` : ""}:</span>
                  <span>{successReceipt.total.toFixed(2)} ج.م</span>
                </div>
                {successReceipt.method === "cash" && (
                  <>
                    <div style={{ display: "flex", justifyContent: "space-between", marginTop: "5px", color: "#555" }}>
                      <span>المبلغ المستلم:</span>
                      <span>{successReceipt.amountReceived.toFixed(2)} ج.م</span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", marginTop: "5px", fontWeight: "bold", color: "green" }}>
                      <span>المتبقي:</span>
                      <span>{successReceipt.change.toFixed(2)} ج.م</span>
                    </div>
                  </>
                )}
              </div>

              <div style={{ textAlign: "center", marginTop: "20px", fontSize: "0.8rem", color: "#888", borderTop: "1px dashed #ccc", paddingTop: "15px" }}>
                <p>شكراً لزيارتكم</p>
                <p>نتشرف بزيارتكم مرة أخرى</p>
              </div>
            </div>
            <div className="modal-footer" style={{ justifyContent: "center" }}>
              <button
                className="btn-primary"
                onClick={() => setSuccessReceipt(null)}
                style={{ backgroundColor: "var(--success-color)", width: "100%" }}
              >
                إغلاق وطباعة
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
