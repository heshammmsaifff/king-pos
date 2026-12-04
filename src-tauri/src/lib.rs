mod arabic;
mod db;
mod models;
mod print;
mod raster;

use models::*;
use rusqlite::Connection;
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use tauri::{Manager, State};

/// Shared SQLite handle managed by Tauri.
pub struct DbState(pub Arc<Mutex<Connection>>);

/// Map any error to a String for the Tauri command boundary.
fn to_err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

// ---------------------------------------------------------------------------
// Catalog / inventory / rooms commands (used by the React Cashier UI)
// ---------------------------------------------------------------------------

#[tauri::command]
fn get_menu(state: State<'_, DbState>) -> Result<MenuResponse, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::get_menu(&conn).map_err(to_err)
}

#[tauri::command]
fn get_raw_materials(state: State<'_, DbState>) -> Result<Vec<RawMaterial>, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::get_raw_materials(&conn).map_err(to_err)
}

#[tauri::command]
fn save_category(state: State<'_, DbState>, category: Category) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::upsert_category(&conn, &category).map_err(to_err)
}

#[tauri::command]
fn delete_category(state: State<'_, DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::delete_category(&conn, &id).map_err(to_err)
}

#[tauri::command]
fn save_product(state: State<'_, DbState>, product: Product) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::upsert_product(&conn, &product).map_err(to_err)
}

#[tauri::command]
fn delete_product(state: State<'_, DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::delete_product(&conn, &id).map_err(to_err)
}

#[tauri::command]
fn save_raw_material(state: State<'_, DbState>, material: RawMaterial) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::upsert_raw_material(&conn, &material).map_err(to_err)
}

#[tauri::command]
fn delete_raw_material(state: State<'_, DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::delete_raw_material(&conn, &id).map_err(to_err)
}

#[tauri::command]
fn restock_material(state: State<'_, DbState>, id: String, amount: f64) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::restock(&conn, &id, amount).map_err(to_err)
}

#[tauri::command]
fn set_material_stock(state: State<'_, DbState>, id: String, stock: f64) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::set_stock(&conn, &id, stock).map_err(to_err)
}

#[tauri::command]
fn set_material_cost(state: State<'_, DbState>, id: String, cost: f64) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::set_cost(&conn, &id, cost).map_err(to_err)
}

#[tauri::command]
fn set_material_package(state: State<'_, DbState>, id: String, size: f64, label: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::set_package(&conn, &id, size, &label).map_err(to_err)
}

#[tauri::command]
fn change_material_unit(
    state: State<'_, DbState>,
    id: String,
    unit_type: String,
    unit_label: String,
    factor: f64,
) -> Result<(), String> {
    let mut conn = state.0.lock().map_err(to_err)?;
    db::change_unit(&mut conn, &id, &unit_type, &unit_label, factor).map_err(to_err)
}

#[tauri::command]
fn save_table(state: State<'_, DbState>, table: TableRoom) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::upsert_table(&conn, &table).map_err(to_err)
}

#[tauri::command]
fn delete_table(state: State<'_, DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::delete_table(&conn, &id).map_err(to_err)
}

/// Persist a new display order for tables/rooms (list of ids, first = position 1).
#[tauri::command]
fn reorder_tables(state: State<'_, DbState>, ids: Vec<String>) -> Result<(), String> {
    let mut conn = state.0.lock().map_err(to_err)?;
    db::reorder_tables(&mut conn, &ids).map_err(to_err)
}

#[tauri::command]
fn start_room(state: State<'_, DbState>, id: String) -> Result<TableRoom, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::start_room(&conn, &id).map_err(to_err)
}

/// Pause the timer, banking the elapsed time so resuming continues from it.
#[tauri::command]
fn pause_room(state: State<'_, DbState>, id: String) -> Result<TableRoom, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::pause_room(&conn, &id).map_err(to_err)
}

/// End the session and clear its banked time (used after the bill is settled).
#[tauri::command]
fn stop_room(state: State<'_, DbState>, id: String) -> Result<TableRoom, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::stop_room(&conn, &id).map_err(to_err)
}

/// Transfer or merge an active room session from one room to another.
#[tauri::command]
fn transfer_room_session(state: State<'_, DbState>, from_id: String, to_id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::transfer_room_session(&conn, &from_id, &to_id).map_err(to_err)
}

#[tauri::command]
fn create_order(state: State<'_, DbState>, order: NewOrder) -> Result<OrderResult, String> {
    let mut conn = state.0.lock().map_err(to_err)?;
    db::create_order(&mut conn, &order).map_err(to_err)
}

// ---------------------------------------------------------------------------
// Settings & cashiers
// ---------------------------------------------------------------------------

#[tauri::command]
fn get_settings(state: State<'_, DbState>) -> Result<HashMap<String, String>, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::get_all_settings(&conn).map_err(to_err)
}

#[tauri::command]
fn save_settings(state: State<'_, DbState>, settings: HashMap<String, String>) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    for (k, v) in settings.iter() {
        db::set_setting(&conn, k, v).map_err(to_err)?;
    }
    Ok(())
}

#[tauri::command]
fn get_cashiers(state: State<'_, DbState>) -> Result<Vec<serde_json::Value>, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::get_cashiers(&conn).map_err(to_err)
}

#[tauri::command]
fn save_cashier(
    state: State<'_, DbState>,
    username: String,
    name: String,
    password: String,
) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::upsert_cashier(&conn, &username, &name, &password).map_err(to_err)
}

#[tauri::command]
fn delete_cashier(state: State<'_, DbState>, username: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::delete_cashier(&conn, &username).map_err(to_err)
}

// ---------------------------------------------------------------------------
// Shifts & expenses
// ---------------------------------------------------------------------------

#[tauri::command]
fn save_shift(state: State<'_, DbState>, shift: serde_json::Value) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::save_shift(&conn, &shift).map_err(to_err)
}

#[tauri::command]
fn get_current_shift(state: State<'_, DbState>) -> Result<Option<serde_json::Value>, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::get_current_shift(&conn).map_err(to_err)
}

#[tauri::command]
fn get_shift_history(state: State<'_, DbState>) -> Result<Vec<serde_json::Value>, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::get_shift_history(&conn).map_err(to_err)
}

#[tauri::command]
fn clear_shift_history(state: State<'_, DbState>) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::clear_shift_history(&conn).map_err(to_err)
}

// ---------------------------------------------------------------------------
// Pending tickets (open order per table/room)
// ---------------------------------------------------------------------------

#[tauri::command]
fn get_all_pending(state: State<'_, DbState>) -> Result<Vec<serde_json::Value>, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::get_all_pending(&conn).map_err(to_err)
}

#[tauri::command]
fn get_pending(state: State<'_, DbState>, space_id: String) -> Result<Vec<StoredOrderItem>, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::get_pending(&conn, &space_id).map_err(to_err)
}

#[tauri::command]
fn set_pending(
    state: State<'_, DbState>,
    space_id: String,
    items: Vec<StoredOrderItem>,
) -> Result<(), String> {
    let mut conn = state.0.lock().map_err(to_err)?;
    db::set_pending(&mut conn, &space_id, &items).map_err(to_err)
}

#[tauri::command]
fn clear_pending(state: State<'_, DbState>, space_id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::clear_pending(&conn, &space_id).map_err(to_err)
}

#[tauri::command]
fn transfer_pending(
    state: State<'_, DbState>,
    from_space: String,
    to_space: String,
    moves: Vec<MoveItem>,
) -> Result<(), String> {
    let mut conn = state.0.lock().map_err(to_err)?;
    db::transfer_pending(&mut conn, &from_space, &to_space, &moves).map_err(to_err)
}

// ---------------------------------------------------------------------------
// Local backup
// ---------------------------------------------------------------------------

/// Write a consistent, standalone copy of the database into a `backups` folder
/// inside the app data directory. Returns the full path of the created file.
#[tauri::command]
fn backup_database(app: tauri::AppHandle, state: State<'_, DbState>) -> Result<String, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(to_err)?
        .join("backups");
    std::fs::create_dir_all(&dir).map_err(to_err)?;

    let ts = chrono::Local::now().format("%Y-%m-%d_%H-%M-%S");
    let dest = dir.join(format!("pos_backup_{}.db", ts));
    let dest_str = dest.to_string_lossy().to_string();

    let conn = state.0.lock().map_err(to_err)?;
    // VACUUM INTO produces a single, consistent DB file (WAL-safe).
    conn.execute_batch(&format!("VACUUM INTO '{}'", dest_str.replace('\'', "''")))
        .map_err(to_err)?;

    Ok(dest_str)
}

/// Stage a replacement database (sent from the frontend as base64) to be applied
/// on the next launch. We can't overwrite the live `pos.db` while it's open, so
/// the file is validated and written to `pos.db.import`; `apply_pending_import`
/// swaps it in at startup (keeping a safety backup of the old one).
#[tauri::command]
fn restore_database(app: tauri::AppHandle, base64_data: String) -> Result<String, String> {
    use base64::Engine;
    use rusqlite::OpenFlags;

    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64_data.as_bytes())
        .map_err(to_err)?;

    let data_dir = app.path().app_data_dir().map_err(to_err)?;
    std::fs::create_dir_all(&data_dir).ok();

    // Write to a temp file and validate it is a real POS database before we
    // accept it (must be a valid SQLite file with the core tables).
    let tmp = data_dir.join("pos.db.import.tmp");
    std::fs::write(&tmp, &bytes).map_err(to_err)?;

    let valid = (|| -> rusqlite::Result<i64> {
        let conn = rusqlite::Connection::open_with_flags(&tmp, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
        conn.query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type='table'
             AND name IN ('settings','cashiers','products','orders')",
            [],
            |r| r.get(0),
        )
    })();

    match valid {
        Ok(n) if n >= 4 => {
            let import = data_dir.join("pos.db.import");
            let _ = std::fs::remove_file(&import);
            std::fs::rename(&tmp, &import).map_err(to_err)?;
            Ok("تم استلام قاعدة البيانات الجديدة. أعد تشغيل البرنامج لتطبيقها.".to_string())
        }
        _ => {
            let _ = std::fs::remove_file(&tmp);
            Err("الملف المحدد ليس قاعدة بيانات صالحة للنظام.".to_string())
        }
    }
}

/// If a staged import (`pos.db.import`) exists, back up the current DB and swap
/// the import in. Runs once at startup, before the DB is opened.
fn apply_pending_import(data_dir: &std::path::Path, db_path: &std::path::Path) {
    let import = data_dir.join("pos.db.import");
    if !import.exists() {
        return;
    }

    // Safety backup of the current database before replacing it.
    if db_path.exists() {
        let backups = data_dir.join("backups");
        std::fs::create_dir_all(&backups).ok();
        let ts = chrono::Local::now().format("%Y-%m-%d_%H-%M-%S");
        let _ = std::fs::copy(db_path, backups.join(format!("pos_before_restore_{}.db", ts)));
    }

    // Remove the old DB and its WAL side files, then move the import into place.
    let _ = std::fs::remove_file(db_path);
    let _ = std::fs::remove_file(data_dir.join("pos.db-wal"));
    let _ = std::fs::remove_file(data_dir.join("pos.db-shm"));
    if let Err(e) = std::fs::rename(&import, db_path) {
        eprintln!("Failed to apply pending DB import: {}", e);
    }
}

/// Save a PDF (sent from the frontend as base64) to the Downloads folder.
/// Needed because the WebView doesn't handle the browser blob-download flow.
#[tauri::command]
fn save_pdf(app: tauri::AppHandle, filename: String, base64_data: String) -> Result<String, String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64_data.as_bytes())
        .map_err(to_err)?;

    // Prefer the Downloads folder; fall back to the app data directory.
    let dir = app
        .path()
        .download_dir()
        .or_else(|_| app.path().app_data_dir())
        .map_err(to_err)?;
    std::fs::create_dir_all(&dir).ok();

    let safe: String = filename
        .chars()
        .map(|c| if "/\\:*?\"<>|".contains(c) { '_' } else { c })
        .collect();
    let dest = dir.join(if safe.is_empty() { "report.pdf".to_string() } else { safe });
    std::fs::write(&dest, &bytes).map_err(to_err)?;
    Ok(dest.to_string_lossy().to_string())
}

/// Write a base64 PDF to an EXACT path the user picked via the Save dialog.
/// Used so the user chooses where each report is saved (instead of Downloads).
#[tauri::command]
fn save_pdf_to(path: String, base64_data: String) -> Result<String, String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64_data.as_bytes())
        .map_err(to_err)?;
    // Ensure the parent directory exists (the picker usually guarantees this).
    if let Some(parent) = std::path::Path::new(&path).parent() {
        std::fs::create_dir_all(parent).ok();
    }
    std::fs::write(&path, &bytes).map_err(to_err)?;
    Ok(path)
}

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------

#[tauri::command]
fn report_sales(
    state: State<'_, DbState>,
    from: String,
    to: String,
    tz_offset_minutes: i64,
) -> Result<serde_json::Value, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::report_sales(&conn, &from, &to, tz_offset_minutes).map_err(to_err)
}

#[tauri::command]
fn report_inventory(state: State<'_, DbState>) -> Result<serde_json::Value, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::report_inventory(&conn).map_err(to_err)
}

#[tauri::command]
fn record_expense(
    state: State<'_, DbState>,
    id: String,
    shift_id: String,
    amount: f64,
    reason: String,
    cashier: String,
    created_at: String,
) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::record_expense(&conn, &id, &shift_id, amount, &reason, &cashier, &created_at).map_err(to_err)
}

#[tauri::command]
fn update_expense(
    state: State<'_, DbState>,
    id: String,
    amount: f64,
    reason: String,
) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::update_expense(&conn, &id, amount, &reason).map_err(to_err)
}

#[tauri::command]
fn delete_expense(state: State<'_, DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::delete_expense(&conn, &id).map_err(to_err)
}

#[tauri::command]
fn report_expenses(
    state: State<'_, DbState>,
    from: String,
    to: String,
) -> Result<serde_json::Value, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::report_expenses(&conn, &from, &to).map_err(to_err)
}

#[tauri::command]
fn list_orders(
    state: State<'_, DbState>,
    from: String,
    to: String,
) -> Result<Vec<serde_json::Value>, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::list_orders(&conn, &from, &to).map_err(to_err)
}

#[tauri::command]
fn update_order_payment_method(
    state: State<'_, DbState>,
    order_id: String,
    payment_method: String,
) -> Result<serde_json::Value, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::update_order_payment_method(&conn, &order_id, &payment_method).map_err(to_err)
}

// ---------------------------------------------------------------------------
// Suppliers & Customers
// ---------------------------------------------------------------------------

#[tauri::command]
fn list_suppliers(state: State<'_, DbState>) -> Result<Vec<serde_json::Value>, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::list_suppliers(&conn).map_err(to_err)
}

#[tauri::command]
fn save_supplier(
    state: State<'_, DbState>,
    id: String,
    name: String,
    phone: String,
    notes: String,
    opening_balance: f64,
) -> Result<String, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::save_supplier(&conn, &id, &name, &phone, &notes, opening_balance).map_err(to_err)
}

#[tauri::command]
fn delete_supplier(state: State<'_, DbState>, id: String) -> Result<(), String> {
    let mut conn = state.0.lock().map_err(to_err)?;
    db::delete_supplier(&mut conn, &id).map_err(to_err)
}

#[tauri::command]
fn add_supplier_transaction(
    state: State<'_, DbState>,
    supplier_id: String,
    kind: String,
    amount: f64,
    paid_amount: f64,
    description: String,
    cashier: Option<String>,
) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::add_supplier_transaction(
        &conn,
        &supplier_id,
        &kind,
        amount,
        paid_amount,
        &description,
        cashier.as_deref(),
    )
    .map_err(to_err)
}

#[tauri::command]
fn get_supplier_transactions(
    state: State<'_, DbState>,
    supplier_id: String,
) -> Result<Vec<serde_json::Value>, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::get_supplier_transactions(&conn, &supplier_id).map_err(to_err)
}

#[tauri::command]
fn delete_supplier_transaction(state: State<'_, DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::delete_supplier_transaction(&conn, &id).map_err(to_err)
}

#[tauri::command]
fn list_customers(state: State<'_, DbState>) -> Result<Vec<serde_json::Value>, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::list_customers(&conn).map_err(to_err)
}

#[tauri::command]
fn save_customer(
    state: State<'_, DbState>,
    id: String,
    name: String,
    phone: String,
    notes: String,
    opening_balance: f64,
) -> Result<String, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::save_customer(&conn, &id, &name, &phone, &notes, opening_balance).map_err(to_err)
}

#[tauri::command]
fn delete_customer(state: State<'_, DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::delete_customer(&conn, &id).map_err(to_err)
}

#[tauri::command]
fn add_customer_payment(
    state: State<'_, DbState>,
    customer_id: String,
    amount: f64,
    payment_method: String,
    note: String,
    cashier: Option<String>,
    shift_id: Option<String>,
) -> Result<serde_json::Value, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::add_customer_payment(
        &conn,
        &customer_id,
        amount,
        &payment_method,
        &note,
        cashier.as_deref(),
        shift_id.as_deref(),
    )
    .map_err(to_err)
}

#[tauri::command]
fn get_customer_ledger(
    state: State<'_, DbState>,
    customer_id: String,
) -> Result<serde_json::Value, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::get_customer_ledger(&conn, &customer_id).map_err(to_err)
}

#[tauri::command]
fn delete_customer_payment(state: State<'_, DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::delete_customer_payment(&conn, &id).map_err(to_err)
}

#[tauri::command]
fn report_material_usage(
    state: State<'_, DbState>,
    from: String,
    to: String,
) -> Result<Vec<serde_json::Value>, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::report_material_usage(&conn, &from, &to).map_err(to_err)
}

/// Record a wasted product (deducts BOM stock). Returns any now-low materials.
#[tauri::command]
fn record_waste(
    state: State<'_, DbState>,
    product_id: String,
    quantity: i64,
    reason: String,
    cashier: String,
) -> Result<Vec<String>, String> {
    let mut conn = state.0.lock().map_err(to_err)?;
    db::record_waste(&mut conn, &product_id, quantity, &reason, &cashier).map_err(to_err)
}

#[tauri::command]
fn report_waste(
    state: State<'_, DbState>,
    from: String,
    to: String,
) -> Result<serde_json::Value, String> {
    let conn = state.0.lock().map_err(to_err)?;
    db::report_waste(&conn, &from, &to).map_err(to_err)
}

// ---------------------------------------------------------------------------
// Printing (unchanged behaviour, now backed by the shared print module)
// ---------------------------------------------------------------------------

#[derive(serde::Deserialize, Debug)]
struct PrintItem {
    name: String,
    quantity: u32,
    notes: String,
}

#[tauri::command]
fn simulate_kitchen_print(
    order_type: &str,
    table: Option<&str>,
    items: Vec<PrintItem>,
) -> Result<String, String> {
    println!("\n==========================================");
    println!("   🖨️  بون تحضير جديد (تذكرة مطبخ/بار)   ");
    println!("==========================================");
    println!(
        "نوع الطلب : {}",
        if order_type == "dine_in" { "صالة 🍽️" } else { "تيك اواي 🥡" }
    );
    if let Some(t) = table {
        println!("رقم الطاولة: {}", t);
    }
    println!("------------------------------------------");
    for item in &items {
        let note_str = if item.notes.is_empty() {
            "".to_string()
        } else {
            format!("  ⚠️ (ملاحظة: {})", item.notes)
        };
        println!("  [x{}] {} {}", item.quantity, item.name, note_str);
    }
    println!("==========================================\n");
    Ok("تم إرسال بون التحضير للطباعة صامتًا عبر Rust".to_string())
}

#[derive(serde::Deserialize, Debug)]
struct ShiftPrintData {
    id: String,
    opened_by: String,
    opened_at: String,
    closed_at: String,
    opening_cash: f64,
    sales_cash: f64,
    sales_card: f64,
    actual_cash: f64,
    difference: f64,
    sales_count: u32,
}

#[tauri::command]
fn simulate_shift_print(data: ShiftPrintData) -> Result<String, String> {
    println!("\n==========================================");
    println!("       🖨️  تقرير إغلاق الوردية        ");
    println!("==========================================");
    println!("رقم الوردية: {}", data.id);
    println!("الموظف     : {}", data.opened_by);
    println!("تاريخ الفتح: {}", data.opened_at);
    println!("تاريخ القفل: {}", data.closed_at);
    println!("------------------------------------------");
    println!("مبلغ فتح الدرج  : {:.2} ج.م", data.opening_cash);
    println!("مبيعات كاش (نقدي): {:.2} ج.م", data.sales_cash);
    println!("مبيعات فيزا (بطاقة): {:.2} ج.م", data.sales_card);
    println!("مجموع المبيعات  : {:.2} ج.م", data.sales_cash + data.sales_card);
    println!("عدد الفواتير    : {}", data.sales_count);
    println!("------------------------------------------");
    println!("الدرج المتوقع   : {:.2} ج.م", data.opening_cash + data.sales_cash);
    println!("الدرج الفعلي    : {:.2} ج.م", data.actual_cash);
    println!("------------------------------------------");
    if data.difference == 0.0 {
        println!("النتيجة        : متطابق ومثالي (0.00 ج.م)");
    } else if data.difference < 0.0 {
        println!("النتيجة        : عجز في الدرج ({:.2} ج.م)", data.difference);
    } else {
        println!("النتيجة        : زيادة في الدرج (+{:.2} ج.م)", data.difference);
    }
    println!("==========================================\n");
    Ok("تم إرسال تقرير الوردية للطباعة صامتًا عبر Rust".to_string())
}

#[tauri::command]
fn print_raw_to_printer(
    printer_name: &str,
    content: &str,
) -> Result<String, String> {
    // Arabic prints as a rendered image, so it works on any printer.
    print::print_image(printer_name, content)
}

#[tauri::command]
fn print_bytes_to_printer(
    printer_name: &str,
    data: Vec<u8>,
) -> Result<String, String> {
    print::print_bytes(printer_name, &data)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.show();
                let _ = win.unminimize();
                let _ = win.set_focus();
            } else {
                for (_, win) in app.webview_windows() {
                    let _ = win.show();
                    let _ = win.unminimize();
                    let _ = win.set_focus();
                }
            }
        }))
        .setup(|app| {
            // Resolve (and create) the app data directory for the SQLite file.
            let data_dir = app
                .path()
                .app_data_dir()
                .expect("failed to resolve app data dir");
            std::fs::create_dir_all(&data_dir).ok();
            let db_path = data_dir.join("pos.db");

            // Apply a pending database import (from the "restore database" button)
            // before opening, since the live file can't be swapped while open.
            apply_pending_import(&data_dir, &db_path);

            let conn = db::open(&db_path).expect("failed to open database");
            let shared = Arc::new(Mutex::new(conn));

            app.manage(DbState(shared));

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_menu,
            get_raw_materials,
            save_category,
            delete_category,
            save_product,
            delete_product,
            save_raw_material,
            delete_raw_material,
            restock_material,
            set_material_stock,
            set_material_cost,
            change_material_unit,
            set_material_package,
            save_table,
            delete_table,
            reorder_tables,
            start_room,
            pause_room,
            stop_room,
            transfer_room_session,
            create_order,
            get_settings,
            save_settings,
            get_cashiers,
            save_cashier,
            delete_cashier,
            save_shift,
            get_current_shift,
            get_shift_history,
            clear_shift_history,
            get_all_pending,
            get_pending,
            set_pending,
            clear_pending,
            transfer_pending,
            report_sales,
            report_inventory,
            report_material_usage,
            record_waste,
            report_waste,
            list_orders,
            update_order_payment_method,
            list_suppliers,
            save_supplier,
            delete_supplier,
            add_supplier_transaction,
            get_supplier_transactions,
            delete_supplier_transaction,
            list_customers,
            save_customer,
            delete_customer,
            add_customer_payment,
            get_customer_ledger,
            delete_customer_payment,
            record_expense,
            update_expense,
            delete_expense,
            report_expenses,
            backup_database,
            restore_database,
            save_pdf,
            save_pdf_to,
            simulate_kitchen_print,
            simulate_shift_print,
            print_raw_to_printer,
            print_bytes_to_printer
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

