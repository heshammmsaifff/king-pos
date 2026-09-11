//! Embedded HTTP server exposed on the local network (0.0.0.0:8080).
//! The Mobile Captain app talks to this directly to read the menu, place
//! orders, control PlayStation rooms and request the bill.

use crate::db;
use crate::models::{
    MenuResponse, MoveItem, NewOrder, OrderResult, StoredOrderItem, TableRoom,
};
use crate::print;
use axum::{
    extract::{Query, State},
    http::StatusCode,
    response::Json,
    routing::{get, post},
    Router,
};
use rusqlite::Connection;
use serde::Deserialize;
use serde_json::json;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};
use tower_http::cors::CorsLayer;

#[derive(Clone)]
pub struct AppState {
    pub db: Arc<Mutex<Connection>>,
    pub app: AppHandle,
}

type ApiError = (StatusCode, String);

fn err<E: std::fmt::Display>(e: E) -> ApiError {
    (StatusCode::INTERNAL_SERVER_ERROR, e.to_string())
}

/// Spawn the LAN server on the Tauri async runtime. Never returns while the app
/// is running; logs and exits its task if binding fails.
pub fn spawn(state: AppState) {
    tauri::async_runtime::spawn(async move {
        let err_app = state.app.clone();
        let app = Router::new()
            .route("/api/health", get(health))
            .route("/api/menu", get(menu))
            .route("/api/space", get(space))
            .route("/api/orders", post(create_order))
            .route("/api/room/start", post(room_start))
            .route("/api/room/pause", post(room_pause))
            .route("/api/room/stop", post(room_stop))
            .route("/api/transfer", post(transfer))
            .route("/api/request-check", post(request_check))
            .layer(CorsLayer::permissive())
            .with_state(state);

        match tokio::net::TcpListener::bind("0.0.0.0:8080").await {
            Ok(listener) => {
                println!("🌐 LAN server listening on http://0.0.0.0:8080");
                if let Err(e) = axum::serve(listener, app).await {
                    eprintln!("LAN server error: {}", e);
                }
            }
            Err(e) => {
                eprintln!("Failed to bind LAN server on :8080 — {}", e);
                use tauri_plugin_dialog::DialogExt;
                err_app
                    .dialog()
                    .message(format!(
                        "تحذير: تعذّر تشغيل خادم الاتصال مع تطبيق الكابتن على المنفذ 8080:\n{}\nتأكد من عدم وجود برنامج آخر يستخدم المنفذ أو إعادة تشغيل الجهاز.",
                        e
                    ))
                    .title("خطأ في شبكة الكابتن")
                    .kind(tauri_plugin_dialog::MessageDialogKind::Error)
                    .show(|_| {});
            }
        }
    });
}

async fn health() -> Json<serde_json::Value> {
    Json(json!({ "ok": true, "service": "ticket-pos-lan", "port": 8080 }))
}

async fn menu(State(state): State<AppState>) -> Result<Json<MenuResponse>, ApiError> {
    let conn = state.db.lock().map_err(err)?;
    let menu = db::get_menu(&conn).map_err(err)?;
    Ok(Json(menu))
}

#[derive(Deserialize)]
struct SpaceQuery {
    id: String,
}

/// A single table/room plus its current open ticket — lets the Captain app show
/// what's already there (time + confirmed items) before adding more.
async fn space(
    State(state): State<AppState>,
    Query(q): Query<SpaceQuery>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let conn = state.db.lock().map_err(err)?;
    let space = db::get_table(&conn, &q.id).map_err(err)?;
    let items = db::get_pending(&conn, &q.id).map_err(err)?;
    Ok(Json(json!({ "space": space, "items": items })))
}

async fn create_order(
    State(state): State<AppState>,
    Json(mut payload): Json<NewOrder>,
) -> Result<Json<OrderResult>, ApiError> {
    // Orders arriving over the LAN are from a captain.
    payload.source = "captain".to_string();
    // A takeaway from the captain has no table for the cashier to settle later,
    // so it is FINALIZED here (persisted + stock deducted + customer receipt
    // printed immediately). Dine-in/room orders stay preview-only and are
    // settled at the cashier.
    let is_takeaway = payload.table_id.is_none();

    let (result, printer_name, bar_printer, kitchen_printer, restaurant_name, table_name, receipt_text) = {
        let mut conn = state.db.lock().map_err(err)?;
        let printer = db::get_setting(&conn, "printer_name").map_err(err)?.unwrap_or_default();
        let bar = db::get_setting(&conn, "bar_printer_name").map_err(err)?.unwrap_or_default();
        let kitchen = db::get_setting(&conn, "kitchen_printer_name").map_err(err)?.unwrap_or_default();
        let name = db::get_setting(&conn, "restaurant_name")
            .map_err(err)?
            .unwrap_or_else(|| "nu".to_string());

        let (result, receipt_text) = if is_takeaway {
            // Require an active open cashier shift for takeaway orders to ensure
            // drawer accounting and shift totals remain 100% accurate.
            let cur_shift = db::get_current_shift(&conn).map_err(err)?;
            let shift_id = match cur_shift.and_then(|s| s.get("id").and_then(|v| v.as_str()).map(|x| x.to_string())) {
                Some(id) => id,
                None => {
                    return Err((
                        StatusCode::BAD_REQUEST,
                        "لا يمكن تسجيل تيك أواي حالياً: لا توجد وردية كاشير مفتوحة. يرجى فتح الوردية أولاً.".to_string(),
                    ));
                }
            };
            payload.shift_id = Some(shift_id);
            payload.paid = true;
            // Default the payment method to cash if the captain didn't pick one.
            if payload.payment_method.as_deref().unwrap_or("").is_empty() {
                payload.payment_method = Some("cash".to_string());
            }

            let tax_enabled = db::get_setting(&conn, "tax_enabled")
                .map_err(err)?
                .map(|v| v == "true")
                .unwrap_or(true);
            let tax_rate: f64 = db::get_setting(&conn, "tax_rate")
                .map_err(err)?
                .and_then(|v| v.parse().ok())
                .unwrap_or(14.0);

            let mut result = db::create_order(&mut conn, &payload).map_err(err)?;
            let is_cash = payload.payment_method.as_deref().unwrap_or("cash") == "cash";
            let updated_shift = db::record_shift_captain_takeaway(&conn, &result, is_cash).map_err(err)?;
            result.updated_shift = updated_shift;

            let text = build_takeaway_receipt(&result, &payload, tax_enabled, tax_rate);
            (result, Some(text))
        } else {
            payload.paid = false;
            // Resolve items only (stock deducts when the cashier settles).
            let result = db::preview_order(&conn, &payload).map_err(err)?;
            // Persist onto the table/room's open ticket so it survives even if
            // the cashier UI is closed. Additive only (captain can't remove).
            if let Some(space_id) = &payload.table_id {
                db::add_pending(&conn, space_id, &payload.items).map_err(err)?;
            }
            (result, None)
        };

        // Friendly table/room name for the kitchen ticket (fallback to the id).
        let tname = payload
            .table_id
            .as_ref()
            .map(|id| db::get_table(&conn, id).map(|t| t.name).unwrap_or_else(|_| id.clone()));
        (result, printer, bar, kitchen, name, tname, receipt_text)
    };

    // Fire a separate preparation ticket to each destination that has items:
    // bar items → bar printer, kitchen items → kitchen printer. Empty groups are
    // skipped; if a destination has no dedicated printer it falls back to the
    // main printer.
    let bar_target = if bar_printer.trim().is_empty() { &printer_name } else { &bar_printer };
    let kitchen_target = if kitchen_printer.trim().is_empty() { &printer_name } else { &kitchen_printer };
    for (dest, label, target) in [
        ("bar", "البار", bar_target),
        ("kitchen", "المطبخ", kitchen_target),
    ] {
        if let Some(ticket) = format_dest_ticket(
            &restaurant_name,
            &result.items,
            table_name.as_deref(),
            result.order_number,
            dest,
            "بون تحضير (كابتن)",
            &payload.note,
        ) {
            if let Err(e) = print::print_image(target, &ticket) {
                eprintln!("{} print failed: {}", label, e);
            }
        }
    }

    // For a finalized takeaway, print the customer receipt immediately on the
    // main printer (the prep bons already printed above).
    if let Some(text) = &receipt_text {
        if !printer_name.trim().is_empty() {
            if let Err(e) = print::print_image(&printer_name, text) {
                eprintln!("takeaway receipt print failed: {}", e);
            }
        }
    }

    // Notify the Cashier UI so the live feed updates.
    let _ = state.app.emit("captain-order", &result);

    Ok(Json(result))
}

/// Build the customer receipt (English-layout check with Arabic item names) for
/// a captain takeaway that is finalized server-side. Mirrors the frontend
/// `buildReceiptText` so both paths print the same layout.
fn build_takeaway_receipt(
    result: &OrderResult,
    payload: &NewOrder,
    tax_enabled: bool,
    tax_rate: f64,
) -> String {
    let datetime = chrono::Local::now().format("%Y/%m/%d %I:%M %P").to_string();
    let pay = match payload.payment_method.as_deref() {
        Some("cash") => "CASH",
        Some("visa") => "VISA",
        Some("instapay") => "INSTAPAY",
        Some("vodafone_cash") => "VF CASH",
        Some("card") => "CARD",
        _ => "",
    };

    let mut l = String::new();
    l.push_str("#!doc:ltr\n[logo]\n#!cs Café & Restaurant\n[hr]\n");
    l.push_str("#!c TAKEAWAY - تيك أواي\n");
    l.push_str(&format!("#!b Order #{}\t{}\n", result.order_number, pay));
    l.push_str(&format!("Date\t{}\n", datetime));
    if let Some(c) = &payload.cashier {
        if !c.trim().is_empty() {
            l.push_str(&format!("Captain\t{}\n", c.trim()));
        }
    }
    if !payload.note.trim().is_empty() {
        l.push_str(&format!("Note\t{}\n", payload.note.trim()));
    }
    l.push_str("[hr]\n#!b ITEM\tQTY\tTOTAL\n[hr]\n");
    for it in &result.items {
        l.push_str(&format!(
            "{} ({:.2})\t{}\t{:.2}\n",
            it.product_name,
            it.price,
            it.quantity,
            it.price * it.quantity as f64
        ));
    }
    l.push_str("[hr]\n");
    l.push_str(&format!("Subtotal\t{:.2}\n", result.subtotal));
    let disc_pct = payload.discount_percent.clamp(0.0, 100.0);
    if disc_pct > 0.0 {
        let amt = result.subtotal * disc_pct / 100.0;
        l.push_str(&format!("Discount ({}%)\t-{:.2}\n", disc_pct, amt));
    }
    if tax_enabled {
        l.push_str(&format!("Tax ({}%)\t{:.2}\n", tax_rate, result.tax));
    }
    l.push_str(&format!("#!bs TOTAL\t{:.2} EGP\n", result.total));
    l.push_str("[hr]\n#!c Thank you!\n#!c شكراً لزيارتكم\n[hr]\n");
    l.push_str("#!r شارع كفر العدوي - برج ابو درهوس\n#!l 01067674340 - 01214447212\n");
    l
}

#[derive(Deserialize)]
struct RoomBody {
    id: String,
}

async fn room_start(
    State(state): State<AppState>,
    Json(body): Json<RoomBody>,
) -> Result<Json<TableRoom>, ApiError> {
    let room = {
        let conn = state.db.lock().map_err(err)?;
        db::start_room(&conn, &body.id).map_err(err)?
    };
    let _ = state.app.emit("room-updated", &room);
    Ok(Json(room))
}

/// Pause the timer (banks elapsed time; resuming continues from it).
async fn room_pause(
    State(state): State<AppState>,
    Json(body): Json<RoomBody>,
) -> Result<Json<TableRoom>, ApiError> {
    let room = {
        let conn = state.db.lock().map_err(err)?;
        db::pause_room(&conn, &body.id).map_err(err)?
    };
    let _ = state.app.emit("room-updated", &room);
    Ok(Json(room))
}

async fn room_stop(
    State(state): State<AppState>,
    Json(body): Json<RoomBody>,
) -> Result<Json<TableRoom>, ApiError> {
    let room = {
        let conn = state.db.lock().map_err(err)?;
        db::stop_room(&conn, &body.id).map_err(err)?
    };
    let _ = state.app.emit("room-updated", &room);
    Ok(Json(room))
}

#[derive(Deserialize)]
struct TransferBody {
    from: String,
    to: String,
    #[serde(default)]
    items: Vec<MoveItem>,
}

/// Merge / move / split: move item quantities from one ticket to another.
async fn transfer(
    State(state): State<AppState>,
    Json(body): Json<TransferBody>,
) -> Result<Json<serde_json::Value>, ApiError> {
    {
        let mut conn = state.db.lock().map_err(err)?;
        db::transfer_pending(&mut conn, &body.from, &body.to, &body.items).map_err(err)?;
    }
    // Tell the Cashier UI to reload its table map.
    let _ = state.app.emit("pending-updated", &json!({ "from": body.from, "to": body.to }));
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct CheckBody {
    table_id: String,
    #[serde(default)]
    note: String,
}

async fn request_check(
    State(state): State<AppState>,
    Json(body): Json<CheckBody>,
) -> Result<Json<serde_json::Value>, ApiError> {
    // Resolve a friendly name for the table if we can.
    let name = {
        let conn = state.db.lock().map_err(err)?;
        db::get_table(&conn, &body.table_id)
            .map(|t| t.name)
            .unwrap_or_else(|_| body.table_id.clone())
    };
    let payload = json!({ "table_id": body.table_id, "table_name": name, "note": body.note });
    let _ = state.app.emit("request-check", &payload);
    Ok(Json(json!({ "ok": true })))
}

/// Build a ticket (preparation or cancellation) for ONE destination
/// ("bar" or "kitchen") from a set of line items. `header` is the ticket title
/// (e.g. "بون تحضير (كابتن)" or "إلغاء أصناف (كابتن) - البار"). An
/// `order_number` of 0 omits the order number line. Returns None when there are
/// no items for that destination (so its printer receives nothing).
fn format_dest_ticket(
    restaurant: &str,
    all_items: &[StoredOrderItem],
    table_name: Option<&str>,
    order_number: i64,
    dest: &str,
    header: &str,
    note: &str,
) -> Option<String> {
    let items: Vec<_> = all_items.iter().filter(|i| i.destination == dest).collect();
    if items.is_empty() {
        return None;
    }

    let _ = restaurant; // header already includes the destination label
    let title = if dest == "bar" { "البار" } else { "المطبخ" };
    let datetime = chrono::Local::now().format("%Y/%m/%d %I:%M %P").to_string();
    let is_cancellation = header.contains("إلغاء");
    let mut out = String::from("#!compact\n#!doc:rtl\n");
    if is_cancellation {
        out.push_str("[black_bar]\n");
        out.push_str(&format!("#!h {}\n", title));
        out.push_str("#!hx *** بون إلغاء ***\n");
    } else {
        out.push_str(&format!("#!h {}\n", title));
        out.push_str(&format!("#!b {}\n", header));
    }
    out.push_str(&format!("#!c {}\n", datetime));
    if order_number > 0 {
        out.push_str(&format!("#!c طلب #{}\n", order_number));
    }
    match table_name {
        Some(t) => out.push_str(&format!("#!hx {}\n", t)),
        None => out.push_str("#!c تيك أواي\n"),
    }
    if !note.trim().is_empty() {
        out.push_str(&format!("#!bs ملاحظة عامة: {}\n", note.trim()));
    }
    out.push_str("[hr]\n");
    out.push_str("#!bs الصنف\tالعدد\n");
    out.push_str("[hr]\n");
    // Two bold larger columns: item name on the RIGHT, quantity on the LEFT (no ×).
    // A horizontal rule separates every item from the next.
    let last = items.len().saturating_sub(1);
    for (idx, it) in items.iter().enumerate() {
        out.push_str(&format!("#!bs {}\t{}\n", it.product_name, it.quantity));
        if !it.notes.is_empty() {
            out.push_str(&format!("#!bs   - ملاحظة: {}\n", it.notes));
        }
        if idx < last {
            out.push_str("[hr]\n");
        }
    }
    out.push_str("[hr]\n");
    Some(out)
}
