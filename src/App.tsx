import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import * as api from "./lib/api";
import { ShiftReportModal } from "./components/ShiftReportModal";
import { WelcomeModal } from "./components/WelcomeModal";
import { InvoiceHistoryModal } from "./components/InvoiceHistoryModal";
import { ExpensesListModal } from "./components/ExpensesListModal";
import { WasteModal } from "./components/WasteModal";
import { CustomersModal } from "./components/CustomersModal";
import { buildReceiptText, formatDateTime12 } from "./lib/receipt";
import { smartPrint } from "./lib/receipt-printer";
import { Header } from "./components/Header";
import { Categories } from "./components/Categories";
import { ProductGrid } from "./components/ProductGrid";
import { Cart, CartItem } from "./components/Cart";
import { PaymentModal } from "./components/PaymentModal";
import { PinModal } from "./components/PinModal";
import { InventoryModal } from "./components/InventoryModal";
import { AdminPage } from "./components/AdminPage";
import { Product, Category } from "./data/products";
import { Ingredient, UnitType } from "./data/inventory";
import toast, { Toaster, ToastBar } from "react-hot-toast";
import "./App.css";

type PendingAction =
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
  captainTakeaway?: number;
  captainTakeawayCard?: number;
  customerCollectionsCash?: number;
  customerCollectionsCard?: number;
  salesCount: number;
  actualCash?: number;
  difference?: number;
  status: "open" | "closed";
  expenses?: ExpenseItem[];
  totalExpenses?: number;
  soldItems?: ShiftProductItem[];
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
          <img
            src="/king.png"
            alt="الملك للطباعة"
            style={{ height: "86px", width: "auto", objectFit: "contain", marginBottom: "8px" }}
          />
          <h1 className="login-logo">الملك للطباعة</h1>
          <p className="login-subtitle">نظام نقاط البيع وإدارة المبيعات</p>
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
  onClose,
  onConfirm,
}: {
  shift: Shift;
  onClose: () => void;
  onConfirm: (actualCash: number) => void;
}) {
  const [actualCashInput, setActualCashInput] = useState<string>("");
  const totalExp = shift.totalExpenses || 0;
  const cashCombined = shift.totalSalesCash + (shift.captainTakeaway || 0);
  const custCash = shift.customerCollectionsCash || 0;
  const custCard = shift.customerCollectionsCard || 0;
  const expectedCash = shift.openingCash + cashCombined + custCash - totalExp;
  const totalSales = cashCombined + shift.totalSalesCard;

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
                <span>مبيعات نقدي (كاش):</span>
                <span>+{cashCombined.toFixed(2)} ج.م</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", color: "var(--accent-color)" }}>
                <span>مبيعات بطاقة (فيزا / إلكتروني):</span>
                <span>+{shift.totalSalesCard.toFixed(2)} ج.م</span>
              </div>
              {custCash > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", color: "var(--success-color)" }}>
                  <span>تحصيلات عملاء (كاش):</span>
                  <span>+{custCash.toFixed(2)} ج.م</span>
                </div>
              )}
              {custCard > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", color: "#38bdf8" }}>
                  <span>تحصيلات عملاء (إلكتروني):</span>
                  <span>+{custCard.toFixed(2)} ج.م</span>
                </div>
              )}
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
  onClose,
}: {
  shift: Shift;
  onClose: () => void;
}) {
  const totalExp = shift.totalExpenses || 0;
  const cashCombined = shift.totalSalesCash + (shift.captainTakeaway || 0);
  const custCash = shift.customerCollectionsCash || 0;
  const custCard = shift.customerCollectionsCard || 0;
  const expectedCash = shift.openingCash + cashCombined + custCash - totalExp;
  const totalSales = cashCombined + shift.totalSalesCard;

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
              <span>مبيعات نقدي (كاش):</span>
              <span>+{cashCombined.toFixed(2)} ج.م</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", color: "#38bdf8" }}>
              <span>مبيعات بطاقة (فيزا / إلكتروني):</span>
              <span>+{shift.totalSalesCard.toFixed(2)} ج.م</span>
            </div>
            {custCash > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", color: "var(--success-color)" }}>
                <span>تحصيلات عملاء (كاش):</span>
                <span>+{custCash.toFixed(2)} ج.م</span>
              </div>
            )}
            {custCard > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", color: "#38bdf8" }}>
                <span>تحصيلات عملاء (إلكتروني):</span>
                <span>+{custCard.toFixed(2)} ج.م</span>
              </div>
            )}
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
                placeholder="مثال: شراء أحبار، مستلزمات طباعة، صيانة..."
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

function App() {
  // POS States
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [inventory, setInventory] = useState<Ingredient[]>([]);

  // Dynamic Catalog States
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [orderNote, setOrderNote] = useState<string>(""); // general note for the current order

  // Modal states
  const [showPaymentModal, setShowPaymentModal] = useState<boolean>(false);
  const [showInventoryModal, setShowInventoryModal] = useState<boolean>(false);

  // Dynamic system configurations state
  const [taxEnabled, setTaxEnabled] = useState<boolean>(true);
  const [taxRate, setTaxRate] = useState<number>(14);
  const [supervisorPin, setSupervisorPin] = useState<string>("1234");
  const [pinProtectionEnabled, setPinProtectionEnabled] = useState<boolean>(true);
  const [restaurantName, setRestaurantName] = useState<string>("الملك للطباعة");
  const [printerName, setPrinterName] = useState<string>("");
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
  const [showCustomersModal, setShowCustomersModal] = useState<boolean>(false);
  const [customers, setCustomers] = useState<api.Customer[]>([]);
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
    customerName?: string;
    paidAmount?: number;
    remainingAmount?: number;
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
      setInventory(await api.getRawMaterials());

      const settings = await api.getSettings();
      setTaxEnabled(settings.taxEnabled);
      setTaxRate(settings.taxRate);
      setSupervisorPin(settings.supervisorPin);
      setPinProtectionEnabled(settings.pinProtectionEnabled);
      setRestaurantName(settings.restaurantName);
      setPrinterName(settings.printerName);

      setCashiers(await api.getCashiers());
      setCustomers(await api.listCustomers());
    } catch (e) {
      console.error("Error loading data from SQLite backend:", e);
      toast.error("تعذّر تحميل البيانات من قاعدة البيانات المحلية.");
    }
  };

  const refreshInventory = async () => {
    try {
      setInventory(await api.getRawMaterials());
    } catch (e) {
      console.error("Error refreshing inventory:", e);
    }
  };

  const refreshCustomers = async () => {
    try {
      setCustomers(await api.listCustomers());
    } catch (e) {
      console.error("Error refreshing customers:", e);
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

  // Save settings handler
  const handleSaveSettings = async (settings: api.AppSettings) => {
    setTaxEnabled(settings.taxEnabled);
    setTaxRate(settings.taxRate);
    setSupervisorPin(settings.supervisorPin);
    setPinProtectionEnabled(settings.pinProtectionEnabled);
    setRestaurantName(settings.restaurantName);
    setPrinterName(settings.printerName);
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
      salesCount: 0,
      status: "open",
      expenses: [],
      totalExpenses: 0,
      soldItems: [],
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
    const cashCombined = currentShift.totalSalesCash + (currentShift.captainTakeaway || 0);
    const custCash = currentShift.customerCollectionsCash || 0;
    const custCard = currentShift.customerCollectionsCard || 0;
    const expectedCash = currentShift.openingCash + cashCombined + custCash - totalExp;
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

    const salesTotal = cashCombined + closedShift.totalSalesCard;
    const diffText = closedShift.difference === 0 ? "متطابق" : closedShift.difference! < 0 ? `عجز (${closedShift.difference} ج.م)` : `زيادة (+${closedShift.difference} ج.م)`;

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
مبيعات كاش      : ${cashCombined.toFixed(2)} ج.م
مبيعات إلكتروني : ${closedShift.totalSalesCard.toFixed(2)} ج.م
${custCash > 0 ? `تحصيل عملاء كاش : ${custCash.toFixed(2)} ج.م\n` : ""}${custCard > 0 ? `تحصيل إلكتروني  : ${custCard.toFixed(2)} ج.م\n` : ""}مجموع المبيعات  : ${salesTotal.toFixed(2)} ج.م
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
      toast.success("تم تغيير الوحدة وتحويل الرصيد وتكلفة المنتجات.");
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
      toast.error("لا يمكن حذف خامة مستخدمة في منتجات. عدّل خامات المنتجات أولاً.");
    }
  };

  // Persist a completed sale to SQLite. The Rust backend records the order and
  // decrements raw-material stock via the BOM, returning any low-stock warnings.
  const recordSaleOrder = async (
    items: CartItem[],
    method: api.PaymentMethod,
    discountPercent: number = 0,
    customerId?: string | null,
    paidAmount?: number | null
  ): Promise<api.OrderResult | null> => {
    try {
      const result = await api.createOrder({
        order_type: "takeaway",
        table_id: null,
        items: items.map((it) => ({
          product_id: it.product.id,
          quantity: it.quantity,
          notes: it.notes || "",
        })),
        payment_method: method,
        cashier: currentCashier?.name || null,
        source: "cashier",
        paid: true,
        room_charge: 0,
        discount_percent: discountPercent,
        shift_id: currentShift?.id ?? null,
        customer_id: customerId ?? null,
        paid_amount: paidAmount ?? null,
      });
      await refreshInventory();
      if (customerId) {
        await refreshCustomers();
      }
      if (result.low_stock.length > 0) {
        setTimeout(() => {
          toast.error(
            `تنبيه: قارب مخزون المواد التالية على النفاد:\n- ${result.low_stock.join("\n- ")}`,
            { duration: 5000 }
          );
        }, 800);
      }
      return result;
    } catch (e) {
      console.error("Error recording sale order:", e);
      toast.error("تعذّر تسجيل الطلب في قاعدة البيانات المحلية.");
      return null;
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

    setCartItems(updated);
  };

  // Update item quantity
  const handleUpdateQuantity = (productId: string, delta: number) => {
    const updated = cartItems
      .map((item) => {
        if (item.product.id === productId) {
          return { ...item, quantity: item.quantity + delta };
        }
        return item;
      })
      .filter((item): item is CartItem => item.quantity > 0);

    setCartItems(updated);
  };

  // Remove item from cart
  const handleRemoveItem = (productId: string) => {
    setCartItems(cartItems.filter((item) => item.product.id !== productId));
  };

  // Clear current cart directly
  const handleClearCart = () => {
    if (cartItems.length === 0) return;
    setCartItems([]);
    setOrderNote("");
    toast.success("تم تفريغ السلة.");
  };

  // Execute the authorized pending action after PIN validation
  const handlePinSuccess = () => {
    if (!pendingAction) return;

    if (pendingAction.type === "open_admin") {
      setCurrentView("admin");
    }

    setPendingAction(null);
    setShowPinModal(false);
  };

  // Update item custom notes
  const handleUpdateNotes = (productId: string, notes: string) => {
    setCartItems(
      cartItems.map((item) =>
        item.product.id === productId ? { ...item, notes } : item
      )
    );
  };

  // Complete checkout payment
  const handlePaymentComplete = async (
    method: api.PaymentMethod,
    amountReceived: number,
    change: number,
    printReceipt: boolean = true,
    discountPercent: number = 0,
    customerId?: string | null,
    paidAmount?: number
  ) => {
    const subtotal = cartItems.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
    // Discount % off subtotal; tax applies to the discounted amount (matches
    // the backend create_order calculation).
    const discountAmount = subtotal * (Math.min(100, Math.max(0, discountPercent)) / 100);
    const taxable = Math.max(0, subtotal - discountAmount);
    const tax = taxEnabled ? (taxable * (taxRate / 100)) : 0;
    const total = taxable + tax;

    // Record the paid/partial order in SQLite and deduct raw-material stock (via BOM).
    const orderResult = await recordSaleOrder(cartItems, method, discountPercent, customerId, paidAmount);

    const actualPaid = orderResult ? orderResult.paid_amount : (customerId ? Math.min(total, Math.max(0, paidAmount ?? total)) : total);
    const remainingAmt = orderResult ? orderResult.remaining_amount : Math.max(0, total - actualPaid);
    const orderNumber = orderResult ? orderResult.order_number : Math.floor(Math.random() * 900) + 100;
    const customerName = customerId ? customers.find((c) => c.id === customerId)?.name : undefined;

    // Update current shift sales statistics (credit actual money collected into drawer/electronic totals)
    if (currentShift) {
      const currentSoldItems = currentShift.soldItems || [];
      const newSoldItems: ShiftProductItem[] = cartItems.map((item) => ({
        productId: item.product.id,
        productName: item.product.name,
        quantity: item.quantity,
        price: item.product.price,
      }));

      const updatedShift: Shift = {
        ...currentShift,
        totalSalesCash: currentShift.totalSalesCash + (method === "cash" ? actualPaid : 0),
        totalSalesCard: currentShift.totalSalesCard + (method !== "cash" ? actualPaid : 0),
        salesCount: currentShift.salesCount + 1,
        soldItems: [...currentSoldItems, ...newSoldItems],
      };
      setCurrentShift(updatedShift);
      api.saveShift(updatedShift).catch((e) => console.error("Error saving shift after sale:", e));
    }

    // Real Customer Invoice Print — only when the cashier chose to print a receipt.
    if (printReceipt && printerName.trim()) {
      const printText = buildReceiptText({
        restaurantName,
        orderNumber,
        dateStr: formatDateTime12(new Date()),
        cashier: currentCashier?.name,
        method,
        items: cartItems.map((item) => ({
          name: item.product.name,
          price: item.product.price,
          quantity: item.quantity,
        })),
        subtotal,
        discountPercent,
        discountAmount,
        taxEnabled,
        taxRate,
        tax,
        total,
        customerName,
        paidAmount: actualPaid,
        remainingAmount: remainingAmt,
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
      orderNumber,
      customerName,
      paidAmount: actualPaid,
      remainingAmount: remainingAmt,
    });

    setShowPaymentModal(false);

    // Reset state
    setCartItems([]);
    setOrderNote("");
  };

  // Print a copy of the CURRENT bill without settling it: no payment, no stock
  // deduction, the cart remains untouched.
  const handlePrintCopy = (discountPercentOverride?: number) => {
    if (cartItems.length === 0) {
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
    const total = taxable + tax;

    const printText = buildReceiptText({
      restaurantName,
      orderNumber: "—",
      dateStr: formatDateTime12(new Date()),
      cashier: currentCashier?.name,
      items: cartItems.map((item) => ({
        name: item.product.name,
        price: item.product.price,
        quantity: item.quantity,
      })),
      subtotal: sub,
      discountPercent: discPct > 0 ? discPct : undefined,
      discountAmount: discAmt > 0 ? discAmt : undefined,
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
          taxEnabled={taxEnabled}
          taxRate={taxRate}
          supervisorPin={supervisorPin}
          pinProtectionEnabled={pinProtectionEnabled}
          restaurantName={restaurantName}
          printerName={printerName}
          cashiers={cashiers}
          cashierName={currentCashier.name}
          activeShiftId={currentShift?.id ?? null}
          onCustomersChanged={(updatedShift) => {
            refreshCustomers();
            if (updatedShift && currentShift && updatedShift.id === currentShift.id) {
              setCurrentShift(updatedShift);
            }
          }}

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
        onShowCustomers={() => setShowCustomersModal(true)}
      />

      {/* 2. Main Workspace Layout */}
      <div className="pos-workspace">
        {/* Left Column: Cart */}
        <Cart
          items={cartItems}
          taxEnabled={taxEnabled}
          taxRate={taxRate}
          orderNote={orderNote}
          onOrderNoteChange={setOrderNote}
          onUpdateQuantity={handleUpdateQuantity}
          onRemoveItem={handleRemoveItem}
          onUpdateNotes={handleUpdateNotes}
          onClearCart={handleClearCart}
          onPay={() => setShowPaymentModal(true)}
          onPrintCopy={() => handlePrintCopy()}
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
          customers={customers}
          onCustomerAdded={refreshCustomers}
          onClose={() => setShowPaymentModal(false)}
          onPrintCopyWithOverrides={(disc) => {
            handlePrintCopy(disc);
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
          onClose={() => setShowCloseShiftModal(false)}
          onConfirm={handleConfirmCloseShift}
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
          onClose={() => setShowShiftStatusModal(false)}
        />
      )}

      {/* Current-shift report (from shift open until now) with PDF export */}
      {showShiftReportModal && currentShift && (
        <ShiftReportModal
          shift={currentShift}
          shifts={[currentShift, ...shiftReportShifts]}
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

      {/* Customers & Credit Accounts Modal */}
      {showCustomersModal && (
        <CustomersModal
          cashierName={currentCashier?.name || ""}
          activeShiftId={currentShift?.id ?? null}
          onCustomersChanged={(updatedShift) => {
            refreshCustomers();
            if (updatedShift && currentShift && updatedShift.id === currentShift.id) {
              setCurrentShift(updatedShift);
            }
          }}
          onClose={() => setShowCustomersModal(false)}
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
                <img
                  src="/king.png"
                  alt="الملك للطباعة"
                  style={{ height: "64px", width: "auto", objectFit: "contain", marginBottom: "6px" }}
                />
                <h2 style={{ fontSize: "1.3rem", margin: "4px 0" }}>{restaurantName}</h2>
                <div style={{ fontSize: "0.75rem", color: "#555", lineHeight: 1.5 }}>
                  <div>فاقوس. شارع الدروس. أمام فرع اتصالات</div>
                  <div>بجوار مدرسة المنشأة</div>
                  <div style={{ fontWeight: "bold", marginTop: "2px" }}>01061514136</div>
                </div>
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
                {successReceipt.customerName && (
                  <div style={{ display: "flex", justifyContent: "space-between", marginTop: "5px" }}>
                    <span>العميل:</span>
                    <strong>{successReceipt.customerName}</strong>
                  </div>
                )}
              </div>

              <div style={{ fontSize: "0.9rem", margin: "15px 0" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontWeight: "bold" }}>
                  <span>الإجمالي{taxEnabled ? ` (شامل الضريبة ${taxRate}%)` : ""}:</span>
                  <span>{successReceipt.total.toFixed(2)} ج.م</span>
                </div>
                {(successReceipt.remainingAmount ?? 0) > 0.005 && (
                  <>
                    <div style={{ display: "flex", justifyContent: "space-between", marginTop: "5px", color: "green" }}>
                      <span>المدفوع الآن:</span>
                      <span>{(successReceipt.paidAmount ?? 0).toFixed(2)} ج.م</span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", marginTop: "5px", fontWeight: "bold", color: "#b45309" }}>
                      <span>المتبقي على الحساب:</span>
                      <span>{(successReceipt.remainingAmount ?? 0).toFixed(2)} ج.م</span>
                    </div>
                  </>
                )}
                {successReceipt.method === "cash" && (successReceipt.paidAmount ?? successReceipt.total) > 0 && (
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
                <p>شكراً لتعاملكم معنا</p>
                <p>نتشرف بخدمتكم دائماً</p>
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
