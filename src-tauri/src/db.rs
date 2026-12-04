//! Local-first SQLite data layer (single source of truth for the desktop POS).

use crate::models::*;
use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use std::path::Path;

pub type DbResult<T> = rusqlite::Result<T>;

/// Open (creating if needed) the database at `path`, apply the schema and seed
/// default data on first run.
pub fn open(path: &Path) -> DbResult<Connection> {
    let conn = Connection::open(path)?;
    conn.busy_timeout(std::time::Duration::from_secs(5))?;
    conn.pragma_update(None, "journal_mode", "WAL")?;
    conn.pragma_update(None, "foreign_keys", "ON")?;
    init_schema(&conn)?;
    // Lightweight migrations for existing databases. Errors (column already
    // exists) are expected and ignored.
    let _ = conn.execute("ALTER TABLE orders ADD COLUMN room_charge REAL NOT NULL DEFAULT 0", []);
    let _ = conn.execute("ALTER TABLE orders ADD COLUMN discount REAL NOT NULL DEFAULT 0", []);
    // Which shift a paid order belongs to (frontend shift id, e.g. "shift_<ms>"),
    // so invoice history / shift reports can be filtered by shift.
    let _ = conn.execute("ALTER TABLE orders ADD COLUMN shift_id TEXT", []);
    let _ = conn.execute("ALTER TABLE categories ADD COLUMN destination TEXT NOT NULL DEFAULT 'kitchen'", []);
    let _ = conn.execute(
        "ALTER TABLE tables_and_rooms ADD COLUMN accumulated_seconds INTEGER NOT NULL DEFAULT 0",
        [],
    );
    // Manual display/creation ordering for tables & rooms (reorderable in Admin).
    let _ = conn.execute(
        "ALTER TABLE tables_and_rooms ADD COLUMN position INTEGER NOT NULL DEFAULT 0",
        [],
    );
    // Minimum allowed unit price after discount (0 = no limit). A table discount
    // is rejected if it would push any product's unit price below this floor.
    let _ = conn.execute(
        "ALTER TABLE products ADD COLUMN min_price REAL NOT NULL DEFAULT 0",
        [],
    );
    // Optional purchase package for a material (e.g. زجاجة = 750 ml): its size
    // in the material's base unit (0 = none) and its name. Used to restock and
    // read stock in packages; stock and recipes stay in the base unit.
    let _ = conn.execute(
        "ALTER TABLE raw_materials ADD COLUMN package_size REAL NOT NULL DEFAULT 0",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE raw_materials ADD COLUMN package_label TEXT NOT NULL DEFAULT ''",
        [],
    );
    // Customer credit & partial-payment tracking on orders + BOM unit cost snapshot on items.
    let _ = conn.execute("ALTER TABLE orders ADD COLUMN customer_id TEXT", []);
    let _ = conn.execute("ALTER TABLE orders ADD COLUMN paid_amount REAL NOT NULL DEFAULT 0", []);
    let _ = conn.execute("ALTER TABLE orders ADD COLUMN remaining_amount REAL NOT NULL DEFAULT 0", []);
    let _ = conn.execute("ALTER TABLE order_items ADD COLUMN unit_cost REAL NOT NULL DEFAULT 0", []);
    let _ = conn.execute(
        "UPDATE orders SET paid_amount = total WHERE status = 'paid' AND paid_amount = 0 AND remaining_amount = 0",
        [],
    );
    // Backfill positions for rows created before the `position` column existed so
    // ordering is stable (rowid order ≈ creation order).
    let _ = conn.execute(
        "UPDATE tables_and_rooms SET position = rowid WHERE position = 0",
        [],
    );
    seed_if_empty(&conn)?;
    backfill_stock_movements(&conn)?;
    backfill_order_item_costs(&conn)?;
    Ok(conn)
}

fn init_schema(conn: &Connection) -> DbResult<()> {
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS categories (
            id          TEXT PRIMARY KEY,
            name        TEXT NOT NULL,
            icon        TEXT NOT NULL DEFAULT '',
            sort_order  INTEGER NOT NULL DEFAULT 0,
            destination TEXT NOT NULL DEFAULT 'kitchen'
        );

        CREATE TABLE IF NOT EXISTS raw_materials (
            id              TEXT PRIMARY KEY,
            name            TEXT NOT NULL,
            unit_type       TEXT NOT NULL DEFAULT 'weight',
            unit_label      TEXT NOT NULL DEFAULT 'جرام',
            current_stock   REAL NOT NULL DEFAULT 0,
            cost_per_unit   REAL NOT NULL DEFAULT 0,
            min_stock_alert REAL NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS products (
            id          TEXT PRIMARY KEY,
            name        TEXT NOT NULL,
            price       REAL NOT NULL DEFAULT 0,
            category_id TEXT NOT NULL DEFAULT '',
            destination TEXT NOT NULL DEFAULT 'kitchen',
            icon        TEXT NOT NULL DEFAULT '',
            color       TEXT NOT NULL DEFAULT '#888888',
            -- Lowest allowed unit price after discount (0 = no limit).
            min_price   REAL NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS product_ingredients (
            product_id        TEXT NOT NULL,
            raw_material_id   TEXT NOT NULL,
            quantity_required REAL NOT NULL,
            PRIMARY KEY (product_id, raw_material_id)
        );

        CREATE TABLE IF NOT EXISTS tables_and_rooms (
            id          TEXT PRIMARY KEY,
            name        TEXT NOT NULL,
            type        TEXT NOT NULL DEFAULT 'table',
            hourly_rate REAL,
            status      TEXT NOT NULL DEFAULT 'available',
            start_time  TEXT,
            -- Seconds banked from previous play segments of the CURRENT session
            -- (a pause adds the running segment here). Reset only when the room
            -- session is closed/settled.
            accumulated_seconds INTEGER NOT NULL DEFAULT 0,
            -- Manual display order (assigned on creation, reorderable in Admin).
            position    INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS orders (
            id             TEXT PRIMARY KEY,
            order_number   INTEGER NOT NULL,
            type           TEXT NOT NULL DEFAULT 'takeaway',
            table_id       TEXT,
            status         TEXT NOT NULL DEFAULT 'pending',
            payment_method TEXT,
            subtotal       REAL NOT NULL DEFAULT 0,
            discount       REAL NOT NULL DEFAULT 0,
            tax            REAL NOT NULL DEFAULT 0,
            total          REAL NOT NULL DEFAULT 0,
            cashier        TEXT,
            source         TEXT NOT NULL DEFAULT 'cashier',
            created_at     TEXT NOT NULL,
            synced         INTEGER NOT NULL DEFAULT 0,
            shift_id       TEXT
        );

        CREATE TABLE IF NOT EXISTS order_items (
            id           TEXT PRIMARY KEY,
            order_id     TEXT NOT NULL,
            product_id   TEXT,
            product_name TEXT NOT NULL,
            quantity     INTEGER NOT NULL,
            price        REAL NOT NULL,
            destination  TEXT NOT NULL DEFAULT 'kitchen',
            notes        TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS settings (
            key   TEXT PRIMARY KEY,
            value TEXT
        );

        CREATE TABLE IF NOT EXISTS cashiers (
            username TEXT PRIMARY KEY,
            name     TEXT NOT NULL,
            password TEXT NOT NULL
        );

        -- A cashier shift (drawer session). The full shift aggregate — including
        -- its expenses and sold-items breakdown — is kept in `payload` (JSON);
        -- scalar columns are extracted for querying/reporting.
        CREATE TABLE IF NOT EXISTS shifts (
            id         TEXT PRIMARY KEY,
            status     TEXT NOT NULL DEFAULT 'open',
            opened_at  TEXT,
            closed_at  TEXT,
            payload    TEXT NOT NULL
        );

        -- The open (unpaid) ticket for each table/room: confirmed line items,
        -- aggregated by product. Shared between the cashier and the captain app;
        -- cleared when the cashier settles the bill.
        CREATE TABLE IF NOT EXISTS pending_items (
            space_id     TEXT NOT NULL,
            product_id   TEXT NOT NULL,
            product_name TEXT NOT NULL,
            price        REAL NOT NULL DEFAULT 0,
            quantity     INTEGER NOT NULL DEFAULT 0,
            notes        TEXT NOT NULL DEFAULT '',
            destination  TEXT NOT NULL DEFAULT 'kitchen',
            PRIMARY KEY (space_id, product_id)
        );

        -- Audit trail of item removals / quantity reductions on open tickets.
        -- Lives in the database (NOT localStorage) so it is tied to the data
        -- file: a fresh database starts with an empty log. Append-only.
        CREATE TABLE IF NOT EXISTS deletion_logs (
            id           TEXT PRIMARY KEY,
            created_at   TEXT NOT NULL,
            cashier_name TEXT NOT NULL DEFAULT '',
            space_name   TEXT NOT NULL DEFAULT '',
            action_type  TEXT NOT NULL DEFAULT '',
            product_name TEXT NOT NULL DEFAULT '',
            details      TEXT NOT NULL DEFAULT ''
        );

        -- Individual expense records, queryable by date for reports (also kept
        -- inside the shift aggregate for the shift close report).
        CREATE TABLE IF NOT EXISTS expenses (
            id         TEXT PRIMARY KEY,
            shift_id   TEXT,
            amount     REAL NOT NULL DEFAULT 0,
            reason     TEXT NOT NULL DEFAULT '',
            cashier    TEXT,
            created_at TEXT NOT NULL
        );

        -- Wasted / spoiled product entries ("الهدر"): each records a product,
        -- quantity, a free-text reason and the retail value lost. Recording a
        -- waste also deducts the product's raw materials from stock (via BOM).
        -- Every change to a raw material's stock (sale, waste, restock, manual
        -- adjustment), with the quantity and cost captured at that moment so
        -- reports don't change when a recipe or cost is edited later.
        CREATE TABLE IF NOT EXISTS stock_movements (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            material_id   TEXT NOT NULL,
            material_name TEXT NOT NULL DEFAULT '',
            kind          TEXT NOT NULL,
            quantity      REAL NOT NULL,
            cost_per_unit REAL NOT NULL DEFAULT 0,
            ref_id        TEXT,
            created_at    TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_stock_movements_created ON stock_movements(created_at);

        CREATE TABLE IF NOT EXISTS waste_logs (
            id           TEXT PRIMARY KEY,
            product_id   TEXT,
            product_name TEXT NOT NULL DEFAULT '',
            quantity     INTEGER NOT NULL DEFAULT 0,
            reason       TEXT NOT NULL DEFAULT '',
            cashier      TEXT,
            value        REAL NOT NULL DEFAULT 0,
            created_at   TEXT NOT NULL
        );

        -- Suppliers ("التجار"): stock deliveries and payments owed/paid.
        CREATE TABLE IF NOT EXISTS suppliers (
            id              TEXT PRIMARY KEY,
            name            TEXT NOT NULL,
            phone           TEXT NOT NULL DEFAULT '',
            notes           TEXT NOT NULL DEFAULT '',
            opening_balance REAL NOT NULL DEFAULT 0,
            created_at      TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS supplier_transactions (
            id          TEXT PRIMARY KEY,
            supplier_id TEXT NOT NULL,
            kind        TEXT NOT NULL,
            amount      REAL NOT NULL DEFAULT 0,
            paid_amount REAL NOT NULL DEFAULT 0,
            description TEXT NOT NULL DEFAULT '',
            cashier     TEXT,
            created_at  TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_supplier_tx_sup ON supplier_transactions(supplier_id, created_at);

        -- Customers ("العملاء"): optional assignment on orders, partial payments & balances.
        CREATE TABLE IF NOT EXISTS customers (
            id              TEXT PRIMARY KEY,
            name            TEXT NOT NULL,
            phone           TEXT NOT NULL DEFAULT '',
            notes           TEXT NOT NULL DEFAULT '',
            opening_balance REAL NOT NULL DEFAULT 0,
            created_at      TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS customer_payments (
            id             TEXT PRIMARY KEY,
            customer_id    TEXT NOT NULL,
            amount         REAL NOT NULL DEFAULT 0,
            payment_method TEXT NOT NULL DEFAULT 'cash',
            note           TEXT NOT NULL DEFAULT '',
            cashier        TEXT,
            shift_id       TEXT,
            created_at     TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_customer_pay_cust ON customer_payments(customer_id, created_at);
        "#,
    )
}

// ---------------------------------------------------------------------------
// Seeding
// ---------------------------------------------------------------------------

/// Seed a brand-new database with the minimum needed to start selling: default
/// settings (supervisor PIN 0000) and a single `admin` user (password 1111).
/// No catalog / inventory / tables — each client builds their own from Admin.
fn seed_if_empty(conn: &Connection) -> DbResult<()> {
    // First run is detected by an empty cashiers table.
    let count: i64 = conn.query_row("SELECT COUNT(*) FROM cashiers", [], |r| r.get(0))?;
    if count > 0 {
        return Ok(());
    }

    let defaults = [
        ("tax_enabled", "true"),
        ("tax_rate", "14"),
        ("supervisor_pin", "0000"),
        ("pin_protection_enabled", "true"),
        ("restaurant_name", "الملك للطباعة"),
        ("printer_name", ""),
        ("bar_printer_name", ""),
        ("kitchen_printer_name", ""),
        // Arabic code page the thermal printers understand (cp864 | cp1256 | utf8).
        ("printer_codepage", "cp864"),
    ];
    for (k, v) in defaults.iter() {
        conn.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![k, v],
        )?;
    }

    conn.execute(
        "INSERT INTO cashiers (username, name, password) VALUES ('admin', 'المدير', '1111')",
        [],
    )?;

    Ok(())
}

/// One-time: databases created before `stock_movements` existed get their past
/// sales and waste logged from the current recipes, so usage reports for old
/// periods keep working. Runs once, guarded by a settings flag.
fn backfill_stock_movements(conn: &Connection) -> DbResult<()> {
    if get_setting(conn, "stock_movements_backfilled")?.is_some() {
        return Ok(());
    }
    conn.execute_batch(
        "INSERT INTO stock_movements (material_id, material_name, kind, quantity, cost_per_unit, ref_id, created_at)
         SELECT rm.id, rm.name, 'sale', -(oi.quantity*pi.quantity_required), rm.cost_per_unit, o.id, o.created_at
         FROM order_items oi JOIN orders o ON oi.order_id=o.id
         JOIN product_ingredients pi ON pi.product_id=oi.product_id
         JOIN raw_materials rm ON rm.id=pi.raw_material_id
         WHERE o.status='paid';
         INSERT INTO stock_movements (material_id, material_name, kind, quantity, cost_per_unit, ref_id, created_at)
         SELECT rm.id, rm.name, 'waste', -(w.quantity*pi.quantity_required), rm.cost_per_unit, w.id, w.created_at
         FROM waste_logs w
         JOIN product_ingredients pi ON pi.product_id=w.product_id
         JOIN raw_materials rm ON rm.id=pi.raw_material_id;
         INSERT INTO settings (key, value) VALUES ('stock_movements_backfilled', 'true')
         ON CONFLICT(key) DO UPDATE SET value = excluded.value;",
    )
}

/// One-time: populate `order_items.unit_cost` on historical orders from current
/// BOM material costs so profit reports cover past orders too.
fn backfill_order_item_costs(conn: &Connection) -> DbResult<()> {
    if get_setting(conn, "order_item_costs_backfilled")?.is_some() {
        return Ok(());
    }
    conn.execute_batch(
        "UPDATE order_items
         SET unit_cost = COALESCE((
             SELECT SUM(pi.quantity_required * rm.cost_per_unit)
             FROM product_ingredients pi
             JOIN raw_materials rm ON rm.id = pi.raw_material_id
             WHERE pi.product_id = order_items.product_id
         ), 0)
         WHERE unit_cost = 0;
         INSERT INTO settings (key, value) VALUES ('order_item_costs_backfilled', 'true')
         ON CONFLICT(key) DO UPDATE SET value = excluded.value;",
    )
}

/// Append one row to the stock movement log. `quantity` is signed (negative =
/// taken out of stock).
fn log_movement(
    conn: &Connection,
    material_id: &str,
    kind: &str,
    quantity: f64,
    ref_id: Option<&str>,
    created_at: &str,
) -> DbResult<()> {
    conn.execute(
        "INSERT INTO stock_movements (material_id, material_name, kind, quantity, cost_per_unit, ref_id, created_at)
         SELECT id, name, ?2, ?3, cost_per_unit, ?4, ?5 FROM raw_materials WHERE id = ?1",
        params![material_id, kind, quantity, ref_id, created_at],
    )?;
    Ok(())
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

pub fn get_categories(conn: &Connection) -> DbResult<Vec<Category>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, icon, sort_order, destination FROM categories ORDER BY sort_order, name",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(Category {
            id: r.get(0)?,
            name: r.get(1)?,
            icon: r.get(2)?,
            sort_order: r.get(3)?,
            destination: r.get(4)?,
        })
    })?;
    rows.collect()
}

pub fn get_raw_materials(conn: &Connection) -> DbResult<Vec<RawMaterial>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, unit_type, unit_label, current_stock, cost_per_unit, min_stock_alert,
                package_size, package_label
         FROM raw_materials ORDER BY name",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(RawMaterial {
            id: r.get(0)?,
            name: r.get(1)?,
            unit_type: r.get(2)?,
            unit_label: r.get(3)?,
            current_stock: r.get(4)?,
            cost_per_unit: r.get(5)?,
            min_stock_alert: r.get(6)?,
            package_size: r.get(7)?,
            package_label: r.get(8)?,
        })
    })?;
    rows.collect()
}

fn load_recipe(conn: &Connection, product_id: &str) -> DbResult<Vec<RecipeItem>> {
    let mut stmt = conn.prepare(
        "SELECT raw_material_id, quantity_required FROM product_ingredients WHERE product_id = ?1",
    )?;
    let rows = stmt.query_map([product_id], |r| {
        Ok(RecipeItem {
            raw_material_id: r.get(0)?,
            quantity_required: r.get(1)?,
        })
    })?;
    rows.collect()
}

pub fn get_products(conn: &Connection) -> DbResult<Vec<Product>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, price, category_id, destination, icon, color, min_price FROM products ORDER BY name",
    )?;
    let base: Vec<Product> = stmt
        .query_map([], |r| {
            Ok(Product {
                id: r.get(0)?,
                name: r.get(1)?,
                price: r.get(2)?,
                category_id: r.get(3)?,
                destination: r.get(4)?,
                icon: r.get(5)?,
                color: r.get(6)?,
                min_price: r.get(7)?,
                recipe: Vec::new(),
            })
        })?
        .collect::<DbResult<Vec<_>>>()?;

    let mut out = Vec::with_capacity(base.len());
    for mut p in base {
        p.recipe = load_recipe(conn, &p.id)?;
        out.push(p);
    }
    Ok(out)
}

pub fn get_tables(conn: &Connection) -> DbResult<Vec<TableRoom>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, type, hourly_rate, status, start_time, accumulated_seconds, position
         FROM tables_and_rooms ORDER BY position, rowid",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(TableRoom {
            id: r.get(0)?,
            name: r.get(1)?,
            kind: r.get(2)?,
            hourly_rate: r.get(3)?,
            status: r.get(4)?,
            start_time: r.get(5)?,
            accumulated_seconds: r.get(6)?,
            position: r.get(7)?,
        })
    })?;
    rows.collect()
}

pub fn get_menu(conn: &Connection) -> DbResult<MenuResponse> {
    let mut tables = get_tables(conn)?;

    // A plain table is "occupied" when it has an open ticket (rooms keep their
    // real session status). This lets the Captain app show table occupancy too.
    let occupied: std::collections::HashSet<String> = {
        let mut stmt = conn.prepare("SELECT DISTINCT space_id FROM pending_items")?;
        let ids = stmt
            .query_map([], |r| r.get::<_, String>(0))?
            .collect::<DbResult<Vec<_>>>();
        ids?.into_iter().collect()
    };
    for t in tables.iter_mut() {
        if t.kind == "table" && occupied.contains(&t.id) {
            t.status = "occupied".to_string();
        }
    }

    Ok(MenuResponse {
        categories: get_categories(conn)?,
        products: get_products(conn)?,
        tables,
    })
}

// ---------------------------------------------------------------------------
// Category / Product / Raw material writes
// ---------------------------------------------------------------------------

pub fn upsert_category(conn: &Connection, c: &Category) -> DbResult<()> {
    conn.execute(
        "INSERT INTO categories (id, name, icon, sort_order, destination) VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(id) DO UPDATE SET name=excluded.name, icon=excluded.icon,
            sort_order=excluded.sort_order, destination=excluded.destination",
        params![c.id, c.name, c.icon, c.sort_order, c.destination],
    )?;
    // A category owns its products' destination: re-route every product in it.
    conn.execute(
        "UPDATE products SET destination = ?1 WHERE category_id = ?2",
        params![c.destination, c.id],
    )?;
    Ok(())
}

pub fn delete_category(conn: &Connection, id: &str) -> DbResult<()> {
    // Refuse to delete a category that still has products assigned to it.
    let count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM products WHERE category_id = ?1",
        [id],
        |r| r.get(0),
    )?;
    if count > 0 {
        return Err(rusqlite::Error::InvalidParameterName(
            "لا يمكن حذف قسم يحتوي على منتجات".into(),
        ));
    }
    conn.execute("DELETE FROM categories WHERE id = ?1", [id])?;
    Ok(())
}

pub fn upsert_product(conn: &Connection, p: &Product) -> DbResult<()> {
    // A product's destination is inherited from its category (the category is
    // where "bar vs kitchen" is configured). Fall back to "kitchen".
    let destination: String = conn
        .query_row(
            "SELECT destination FROM categories WHERE id = ?1",
            [&p.category_id],
            |r| r.get(0),
        )
        .optional()?
        .unwrap_or_else(|| "kitchen".to_string());
    conn.execute(
        "INSERT INTO products (id, name, price, category_id, destination, icon, color, min_price)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
         ON CONFLICT(id) DO UPDATE SET name=excluded.name, price=excluded.price,
            category_id=excluded.category_id,
            destination=excluded.destination, icon=excluded.icon, color=excluded.color,
            min_price=excluded.min_price",
        params![p.id, p.name, p.price, p.category_id, destination, p.icon, p.color, p.min_price],
    )?;
    conn.execute("DELETE FROM product_ingredients WHERE product_id = ?1", [&p.id])?;
    for item in &p.recipe {
        conn.execute(
            "INSERT INTO product_ingredients (product_id, raw_material_id, quantity_required) VALUES (?1, ?2, ?3)",
            params![p.id, item.raw_material_id, item.quantity_required],
        )?;
    }
    Ok(())
}

pub fn delete_product(conn: &Connection, id: &str) -> DbResult<()> {
    conn.execute("DELETE FROM product_ingredients WHERE product_id = ?1", [id])?;
    conn.execute("DELETE FROM products WHERE id = ?1", [id])?;
    Ok(())
}

pub fn upsert_raw_material(conn: &Connection, m: &RawMaterial) -> DbResult<()> {
    conn.execute(
        "INSERT INTO raw_materials (id, name, unit_type, unit_label, current_stock, cost_per_unit, min_stock_alert)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(id) DO UPDATE SET name=excluded.name, unit_type=excluded.unit_type,
            unit_label=excluded.unit_label, current_stock=excluded.current_stock,
            cost_per_unit=excluded.cost_per_unit, min_stock_alert=excluded.min_stock_alert",
        params![m.id, m.name, m.unit_type, m.unit_label, m.current_stock, m.cost_per_unit, m.min_stock_alert],
    )?;
    Ok(())
}

pub fn delete_raw_material(conn: &Connection, id: &str) -> DbResult<()> {
    // Refuse to delete a raw material that is still used in a product recipe.
    let count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM product_ingredients WHERE raw_material_id = ?1",
        [id],
        |r| r.get(0),
    )?;
    if count > 0 {
        return Err(rusqlite::Error::InvalidParameterName(
            "لا يمكن حذف خامة مستخدمة في منتجات".into(),
        ));
    }
    conn.execute("DELETE FROM raw_materials WHERE id = ?1", [id])?;
    Ok(())
}

pub fn restock(conn: &Connection, id: &str, amount: f64) -> DbResult<()> {
    conn.execute(
        "UPDATE raw_materials SET current_stock = current_stock + ?1 WHERE id = ?2",
        params![amount, id],
    )?;
    log_movement(conn, id, "restock", amount, None, &Utc::now().to_rfc3339())
}

/// Overwrite a material's current stock (manual count / correction / reset to
/// zero), logging the difference as an `adjust` movement.
pub fn set_stock(conn: &Connection, id: &str, new_stock: f64) -> DbResult<()> {
    let before: f64 =
        conn.query_row("SELECT current_stock FROM raw_materials WHERE id = ?1", [id], |r| r.get(0))?;
    conn.execute(
        "UPDATE raw_materials SET current_stock = ?1 WHERE id = ?2",
        params![new_stock, id],
    )?;
    log_movement(conn, id, "adjust", new_stock - before, None, &Utc::now().to_rfc3339())
}

/// Change a material's unit (e.g. bottle → ml). `factor` = how many new units
/// one old unit equals (1 bottle = 750 ml → 750). Stock, alert threshold,
/// recipe quantities and past movements are scaled so nothing changes in real
/// terms; costs are divided so values stay the same.
pub fn change_unit(
    conn: &mut Connection,
    id: &str,
    unit_type: &str,
    unit_label: &str,
    factor: f64,
) -> DbResult<()> {
    if !(factor > 0.0) || !factor.is_finite() {
        return Err(rusqlite::Error::InvalidParameterName(
            "معامل التحويل يجب أن يكون أكبر من الصفر".into(),
        ));
    }
    let tx = conn.transaction()?;
    let n = tx.execute(
        "UPDATE raw_materials SET unit_type = ?1, unit_label = ?2,
            current_stock = current_stock * ?3, min_stock_alert = min_stock_alert * ?3,
            cost_per_unit = cost_per_unit / ?3, package_size = package_size * ?3
         WHERE id = ?4",
        params![unit_type, unit_label, factor, id],
    )?;
    if n == 0 {
        return Err(rusqlite::Error::QueryReturnedNoRows);
    }
    tx.execute(
        "UPDATE product_ingredients SET quantity_required = quantity_required * ?1 WHERE raw_material_id = ?2",
        params![factor, id],
    )?;
    tx.execute(
        "UPDATE stock_movements SET quantity = quantity * ?1, cost_per_unit = cost_per_unit / ?1
         WHERE material_id = ?2",
        params![factor, id],
    )?;
    tx.commit()
}

/// Set (or clear with size 0) a material's purchase package, e.g. زجاجة = 750.
pub fn set_package(conn: &Connection, id: &str, size: f64, label: &str) -> DbResult<()> {
    let (size, label) = if size > 0.0 { (size, label) } else { (0.0, "") };
    conn.execute(
        "UPDATE raw_materials SET package_size = ?1, package_label = ?2 WHERE id = ?3",
        params![size, label, id],
    )?;
    Ok(())
}

/// Update only a material's cost per base unit (g / ml / piece), leaving its
/// stock untouched. Past movements keep the cost they were logged with.
pub fn set_cost(conn: &Connection, id: &str, cost_per_unit: f64) -> DbResult<()> {
    conn.execute(
        "UPDATE raw_materials SET cost_per_unit = ?1 WHERE id = ?2",
        params![cost_per_unit, id],
    )?;
    Ok(())
}

// ---------------------------------------------------------------------------
// Tables & PlayStation rooms
// ---------------------------------------------------------------------------

pub fn upsert_table(conn: &Connection, t: &TableRoom) -> DbResult<()> {
    // A brand-new space is appended at the end (next position); updating an
    // existing space keeps its current position untouched.
    conn.execute(
        "INSERT INTO tables_and_rooms (id, name, type, hourly_rate, status, start_time, position)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6,
                 (SELECT COALESCE(MAX(position),0)+1 FROM tables_and_rooms))
         ON CONFLICT(id) DO UPDATE SET name=excluded.name, type=excluded.type,
            hourly_rate=excluded.hourly_rate",
        params![t.id, t.name, t.kind, t.hourly_rate, t.status, t.start_time],
    )?;
    Ok(())
}

/// Set the display order of tables/rooms from an ordered list of ids (index →
/// position). Ids not present keep their old position but sort after these.
pub fn reorder_tables(conn: &mut Connection, ordered_ids: &[String]) -> DbResult<()> {
    let tx = conn.transaction()?;
    for (idx, id) in ordered_ids.iter().enumerate() {
        tx.execute(
            "UPDATE tables_and_rooms SET position = ?1 WHERE id = ?2",
            params![(idx as i64) + 1, id],
        )?;
    }
    tx.commit()?;
    Ok(())
}

pub fn delete_table(conn: &Connection, id: &str) -> DbResult<()> {
    conn.execute("DELETE FROM tables_and_rooms WHERE id = ?1", [id])?;
    Ok(())
}

/// Start (or resume) a PS-room session: record the UTC start time and mark it
/// occupied. Any previously banked time in `accumulated_seconds` is kept, so
/// resuming after a pause continues from where it stopped.
pub fn start_room(conn: &Connection, id: &str) -> DbResult<TableRoom> {
    let row: Option<Option<String>> = conn
        .query_row(
            "SELECT start_time FROM tables_and_rooms WHERE id = ?1",
            [id],
            |r| r.get(0),
        )
        .optional()?;

    // If it's already actively ticking, do not overwrite start_time!
    if let Some(Some(_)) = row {
        return get_table(conn, id);
    }

    let now = Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE tables_and_rooms SET status = 'occupied', start_time = ?1 WHERE id = ?2",
        params![now, id],
    )?;
    get_table(conn, id)
}

/// Pause a running session: bank the elapsed seconds of the current segment
/// into `accumulated_seconds` and clear the running timer (`start_time = NULL`).
/// The room remains `occupied` so it cannot be assigned to another customer.
/// Resuming with `start_room` continues from the banked total without losing a second.
pub fn pause_room(conn: &Connection, id: &str) -> DbResult<TableRoom> {
    let row: Option<(Option<String>, i64)> = conn
        .query_row(
            "SELECT start_time, accumulated_seconds FROM tables_and_rooms WHERE id = ?1",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;

    if let Some((start_time, banked)) = row {
        let extra = start_time
            .and_then(|s| chrono::DateTime::parse_from_rfc3339(&s).ok())
            .map(|t| (Utc::now() - t.with_timezone(&Utc)).num_seconds().max(0))
            .unwrap_or(0);
        conn.execute(
            "UPDATE tables_and_rooms SET status = 'occupied', start_time = NULL,
                accumulated_seconds = ?1 WHERE id = ?2",
            params![banked + extra, id],
        )?;
    }
    get_table(conn, id)
}

/// End a session completely (after the bill is settled, or to cancel it):
/// clear the running timer AND the banked time so the next session starts at 0.
pub fn stop_room(conn: &Connection, id: &str) -> DbResult<TableRoom> {
    conn.execute(
        "UPDATE tables_and_rooms SET status = 'available', start_time = NULL,
            accumulated_seconds = 0 WHERE id = ?1",
        [id],
    )?;
    get_table(conn, id)
}

pub fn get_table(conn: &Connection, id: &str) -> DbResult<TableRoom> {
    conn.query_row(
        "SELECT id, name, type, hourly_rate, status, start_time, accumulated_seconds, position
         FROM tables_and_rooms WHERE id = ?1",
        [id],
        |r| {
            Ok(TableRoom {
                id: r.get(0)?,
                name: r.get(1)?,
                kind: r.get(2)?,
                hourly_rate: r.get(3)?,
                status: r.get(4)?,
                start_time: r.get(5)?,
                accumulated_seconds: r.get(6)?,
                position: r.get(7)?,
            })
        },
    )
}

// ---------------------------------------------------------------------------
// Settings & cashiers
// ---------------------------------------------------------------------------

pub fn get_setting(conn: &Connection, key: &str) -> DbResult<Option<String>> {
    conn.query_row("SELECT value FROM settings WHERE key = ?1", [key], |r| r.get(0))
        .optional()
}

pub fn get_all_settings(conn: &Connection) -> DbResult<std::collections::HashMap<String, String>> {
    let mut stmt = conn.prepare("SELECT key, value FROM settings")?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?.unwrap_or_default())))?;
    let mut map = std::collections::HashMap::new();
    for row in rows {
        let (k, v) = row?;
        map.insert(k, v);
    }
    Ok(map)
}

pub fn set_setting(conn: &Connection, key: &str, value: &str) -> DbResult<()> {
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )?;
    Ok(())
}

pub fn get_cashiers(conn: &Connection) -> DbResult<Vec<serde_json::Value>> {
    let mut stmt = conn.prepare("SELECT username, name, password FROM cashiers ORDER BY name")?;
    let rows = stmt.query_map([], |r| {
        Ok(serde_json::json!({
            "username": r.get::<_, String>(0)?,
            "name": r.get::<_, String>(1)?,
            "password": r.get::<_, String>(2)?,
        }))
    })?;
    rows.collect()
}

pub fn upsert_cashier(conn: &Connection, username: &str, name: &str, password: &str) -> DbResult<()> {
    conn.execute(
        "INSERT INTO cashiers (username, name, password) VALUES (?1, ?2, ?3)
         ON CONFLICT(username) DO UPDATE SET name=excluded.name, password=excluded.password",
        params![username, name, password],
    )?;
    Ok(())
}

pub fn delete_cashier(conn: &Connection, username: &str) -> DbResult<()> {
    conn.execute("DELETE FROM cashiers WHERE username = ?1", [username])?;
    Ok(())
}

// ---------------------------------------------------------------------------
// Orders + stock deduction
// ---------------------------------------------------------------------------

/// Create an order: compute totals from current product prices, persist the
/// order and its items, and decrement raw-material stock via the BOM.
/// Requires `&mut Connection` because it runs inside a transaction.
pub fn create_order(conn: &mut Connection, order: &NewOrder) -> DbResult<OrderResult> {
    let tax_enabled = get_setting(conn, "tax_enabled")?
        .map(|v| v == "true")
        .unwrap_or(true);
    let tax_rate: f64 = get_setting(conn, "tax_rate")?
        .and_then(|v| v.parse().ok())
        .unwrap_or(14.0);

    let tx = conn.transaction()?;

    let order_number: i64 =
        tx.query_row("SELECT COALESCE(MAX(order_number), 100) + 1 FROM orders", [], |r| r.get(0))?;
    let order_id = uuid::Uuid::new_v4().to_string();
    let created_at = Utc::now().to_rfc3339();
    let status = if order.paid { "paid" } else { "printed" };

    let mut stored_items: Vec<StoredOrderItem> = Vec::new();
    let mut subtotal = 0.0_f64;
    let mut low_stock: Vec<String> = Vec::new();

    let discount_pct_check = order.discount_percent.clamp(0.0, 100.0);
    for item in &order.items {
        if item.quantity <= 0 {
            continue;
        }
        // Look up product price/name/destination/min-price.
        let (name, price, destination, min_price): (String, f64, String, f64) = tx.query_row(
            "SELECT name, price, destination, min_price FROM products WHERE id = ?1",
            [&item.product_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )?;

        // Enforce the per-product minimum price: reject the whole order if the
        // requested discount would push this product's unit price below its floor.
        if discount_pct_check > 0.0 && min_price > 0.0 {
            let discounted = price * (1.0 - discount_pct_check / 100.0);
            if discounted < min_price - 0.001 {
                return Err(rusqlite::Error::InvalidParameterName(format!(
                    "الخصم مرفوض: سعر \"{}\" بعد الخصم ({:.2}) أقل من الحد المسموح ({:.2})",
                    name, discounted, min_price
                )));
            }
        }

        subtotal += price * item.quantity as f64;

        // Snapshot the product's BOM material cost per 1 unit at the time of sale.
        let unit_cost: f64 = tx.query_row(
            "SELECT COALESCE(SUM(pi.quantity_required * rm.cost_per_unit), 0)
             FROM product_ingredients pi
             JOIN raw_materials rm ON rm.id = pi.raw_material_id
             WHERE pi.product_id = ?1",
            [&item.product_id],
            |r| r.get(0),
        )?;

        tx.execute(
            "INSERT INTO order_items (id, order_id, product_id, product_name, quantity, price, destination, notes, unit_cost)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![
                uuid::Uuid::new_v4().to_string(),
                order_id,
                item.product_id,
                name,
                item.quantity,
                price,
                destination,
                item.notes,
                unit_cost
            ],
        )?;

        // Deduct stock via BOM for this product.
        deduct_for_product(&tx, &item.product_id, item.quantity, "sale", &order_id, &created_at, &mut low_stock)?;

        stored_items.push(StoredOrderItem {
            product_id: item.product_id.clone(),
            product_name: name,
            quantity: item.quantity,
            price,
            destination,
            notes: item.notes.clone(),
            unit_cost,
        });
    }

    // Discount is a percentage off the items subtotal; tax applies to the
    // discounted amount. Room time charge is added after tax.
    let discount_pct = order.discount_percent.clamp(0.0, 100.0);
    let discount = subtotal * discount_pct / 100.0;
    let taxable = (subtotal - discount).max(0.0);
    let tax = if tax_enabled { taxable * tax_rate / 100.0 } else { 0.0 };
    let room_charge = order.room_charge.max(0.0);
    let total = taxable + tax + room_charge;

    let (actual_paid, remaining_amount) = if order.customer_id.as_deref().map(|s| !s.trim().is_empty()).unwrap_or(false) {
        let requested = order.paid_amount.unwrap_or(total);
        let paid_clamped = requested.clamp(0.0, total);
        let rem = (total - paid_clamped).max(0.0);
        (paid_clamped, rem)
    } else {
        (total, 0.0)
    };

    tx.execute(
        "INSERT INTO orders (id, order_number, type, table_id, status, payment_method, subtotal, discount, tax, total, cashier, source, created_at, synced, room_charge, shift_id, customer_id, paid_amount, remaining_amount)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, 0, ?14, ?15, ?16, ?17, ?18)",
        params![
            order_id,
            order_number,
            order.order_type,
            order.table_id,
            status,
            order.payment_method,
            subtotal,
            discount,
            tax,
            total,
            order.cashier,
            order.source,
            created_at,
            room_charge,
            order.shift_id,
            order.customer_id,
            actual_paid,
            remaining_amount
        ],
    )?;

    tx.commit()?;

    Ok(OrderResult {
        id: order_id,
        order_number,
        order_type: order.order_type.clone(),
        table_id: order.table_id.clone(),
        items: stored_items,
        subtotal,
        tax,
        total,
        status: status.to_string(),
        source: order.source.clone(),
        created_at,
        payment_method: order.payment_method.clone(),
        low_stock,
        updated_shift: None,
        customer_id: order.customer_id.clone(),
        paid_amount: actual_paid,
        remaining_amount,
    })
}

/// Decrement raw-material stock for `quantity` units of one product, logging
/// each deduction as a `kind` movement and recording any material that crosses
/// its low-stock threshold into `low_stock`. Stock may go negative so a
/// shortage (selling more than was counted in) stays visible.
fn deduct_for_product(
    tx: &rusqlite::Transaction,
    product_id: &str,
    quantity: i64,
    kind: &str,
    ref_id: &str,
    created_at: &str,
    low_stock: &mut Vec<String>,
) -> DbResult<()> {
    let mut stmt = tx.prepare(
        "SELECT raw_material_id, quantity_required FROM product_ingredients WHERE product_id = ?1",
    )?;
    let ingredients: Vec<(String, f64)> = stmt
        .query_map([product_id], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<DbResult<Vec<_>>>()?;
    drop(stmt);

    for (mat_id, qty_required) in ingredients {
        let needed = qty_required * quantity as f64;
        let (before, alert, name): (f64, f64, String) = tx.query_row(
            "SELECT current_stock, min_stock_alert, name FROM raw_materials WHERE id = ?1",
            [&mat_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )?;
        let after = before - needed;
        tx.execute(
            "UPDATE raw_materials SET current_stock = ?1 WHERE id = ?2",
            params![after, mat_id],
        )?;
        log_movement(tx, &mat_id, kind, -needed, Some(ref_id), created_at)?;
        if after <= alert && before > alert && !low_stock.contains(&name) {
            low_stock.push(name);
        }
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Shifts & expenses
// ---------------------------------------------------------------------------

/// Insert or update a shift. The whole shift aggregate (with its expenses and
/// sold items) is passed as JSON; a few scalar fields are pulled out for
/// querying. Setting `status` to "closed" moves it into history.
pub fn save_shift(conn: &Connection, shift: &serde_json::Value) -> DbResult<()> {
    let id = shift.get("id").and_then(|v| v.as_str()).unwrap_or_default();
    if id.is_empty() {
        return Err(rusqlite::Error::InvalidParameterName(
            "shift payload missing id".into(),
        ));
    }
    let status = shift.get("status").and_then(|v| v.as_str()).unwrap_or("open");
    let opened_at = shift.get("openedAt").and_then(|v| v.as_str());
    let closed_at = shift.get("closedAt").and_then(|v| v.as_str());
    let payload = shift.to_string();

    conn.execute(
        "INSERT INTO shifts (id, status, opened_at, closed_at, payload)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(id) DO UPDATE SET status=excluded.status,
            opened_at=excluded.opened_at, closed_at=excluded.closed_at,
            payload=excluded.payload",
        params![id, status, opened_at, closed_at, payload],
    )?;
    Ok(())
}

/// The currently open shift, if any.
pub fn get_current_shift(conn: &Connection) -> DbResult<Option<serde_json::Value>> {
    let payload: Option<String> = conn
        .query_row(
            "SELECT payload FROM shifts WHERE status = 'open' ORDER BY opened_at DESC LIMIT 1",
            [],
            |r| r.get(0),
        )
        .optional()?;
    Ok(payload.and_then(|p| serde_json::from_str(&p).ok()))
}

/// All closed shifts, most recently closed first.
pub fn get_shift_history(conn: &Connection) -> DbResult<Vec<serde_json::Value>> {
    let mut stmt =
        conn.prepare("SELECT payload FROM shifts WHERE status = 'closed' ORDER BY closed_at DESC")?;
    let rows = stmt.query_map([], |r| r.get::<_, String>(0))?;
    let mut out = Vec::new();
    for row in rows {
        if let Ok(v) = serde_json::from_str(&row?) {
            out.push(v);
        }
    }
    Ok(out)
}

pub fn clear_shift_history(conn: &Connection) -> DbResult<()> {
    conn.execute("DELETE FROM shifts WHERE status = 'closed'", [])?;
    Ok(())
}

// ---------------------------------------------------------------------------
// Pending tickets (open order per table/room)
// ---------------------------------------------------------------------------

/// The confirmed items currently on one space's open ticket.
pub fn get_pending(conn: &Connection, space_id: &str) -> DbResult<Vec<StoredOrderItem>> {
    let mut stmt = conn.prepare(
        "SELECT product_id, product_name, quantity, price, destination, notes
         FROM pending_items WHERE space_id = ?1 ORDER BY product_name",
    )?;
    let rows = stmt.query_map([space_id], |r| {
        Ok(StoredOrderItem {
            product_id: r.get(0)?,
            product_name: r.get(1)?,
            quantity: r.get(2)?,
            price: r.get(3)?,
            destination: r.get(4)?,
            notes: r.get(5)?,
            unit_cost: 0.0,
        })
    })?;
    rows.collect()
}

/// Every open ticket, as flat rows tagged with their space id (for the cashier
/// to rebuild its table map on load).
pub fn get_all_pending(conn: &Connection) -> DbResult<Vec<serde_json::Value>> {
    let mut stmt = conn.prepare(
        "SELECT space_id, product_id, product_name, quantity, price, destination, notes FROM pending_items",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(serde_json::json!({
            "space_id": r.get::<_, String>(0)?,
            "product_id": r.get::<_, String>(1)?,
            "product_name": r.get::<_, String>(2)?,
            "quantity": r.get::<_, i64>(3)?,
            "price": r.get::<_, f64>(4)?,
            "destination": r.get::<_, String>(5)?,
            "notes": r.get::<_, String>(6)?,
        }))
    })?;
    rows.collect()
}

/// Replace a space's whole ticket with the given items (used by the cashier,
/// who is the only actor allowed to remove/reduce lines).
pub fn set_pending(conn: &mut Connection, space_id: &str, items: &[StoredOrderItem]) -> DbResult<()> {
    let tx = conn.transaction()?;
    tx.execute("DELETE FROM pending_items WHERE space_id = ?1", [space_id])?;
    for it in items {
        if it.quantity <= 0 {
            continue;
        }
        tx.execute(
            "INSERT INTO pending_items (space_id, product_id, product_name, price, quantity, notes, destination)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
             ON CONFLICT(space_id, product_id) DO UPDATE SET
                product_name=excluded.product_name, price=excluded.price,
                quantity=excluded.quantity, notes=excluded.notes, destination=excluded.destination",
            params![space_id, it.product_id, it.product_name, it.price, it.quantity, it.notes, it.destination],
        )?;
    }
    tx.commit()?;
    Ok(())
}

pub fn clear_pending(conn: &Connection, space_id: &str) -> DbResult<()> {
    conn.execute("DELETE FROM pending_items WHERE space_id = ?1", [space_id])?;
    Ok(())
}

/// Move quantities of products from one ticket to another. Covers merge/move
/// (move everything) and split (move part). Quantities are clamped to what the
/// source actually has.
pub fn transfer_pending(
    conn: &mut Connection,
    from: &str,
    to: &str,
    moves: &[MoveItem],
) -> DbResult<()> {
    if from == to {
        return Ok(());
    }
    let tx = conn.transaction()?;
    for m in moves {
        if m.quantity <= 0 {
            continue;
        }
        let row: Option<(String, f64, String, String, i64)> = tx
            .query_row(
                "SELECT product_name, price, notes, destination, quantity
                 FROM pending_items WHERE space_id = ?1 AND product_id = ?2",
                params![from, m.product_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
            )
            .optional()?;
        let Some((name, price, notes, destination, have)) = row else {
            continue;
        };
        let mv = m.quantity.min(have);
        if mv <= 0 {
            continue;
        }
        if have - mv <= 0 {
            tx.execute(
                "DELETE FROM pending_items WHERE space_id = ?1 AND product_id = ?2",
                params![from, m.product_id],
            )?;
        } else {
            tx.execute(
                "UPDATE pending_items SET quantity = quantity - ?3 WHERE space_id = ?1 AND product_id = ?2",
                params![from, m.product_id, mv],
            )?;
        }
        tx.execute(
            "INSERT INTO pending_items (space_id, product_id, product_name, price, quantity, notes, destination)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
             ON CONFLICT(space_id, product_id) DO UPDATE SET quantity = pending_items.quantity + excluded.quantity",
            params![to, m.product_id, name, price, mv, notes, destination],
        )?;
    }
    tx.commit()?;
    Ok(())
}

/// Transfer or merge a room session (elapsed time) to another room:
/// - If target is available: start target room with source's total elapsed seconds.
/// - If target is occupied: merge source's total elapsed seconds into target's accumulated_seconds.
/// - In both cases, resets source room via stop_room.
pub fn transfer_room_session(conn: &Connection, from_id: &str, to_id: &str) -> DbResult<()> {
    if from_id == to_id {
        return Ok(());
    }

    let from_row: Option<(String, Option<String>, i64)> = conn
        .query_row(
            "SELECT status, start_time, accumulated_seconds FROM tables_and_rooms WHERE id = ?1 AND type = 'ps_room'",
            [from_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;

    let Some((from_status, from_start_time, from_banked)) = from_row else {
        return Ok(());
    };

    let from_running_extra = if from_status == "occupied" {
        from_start_time
            .and_then(|s| chrono::DateTime::parse_from_rfc3339(&s).ok())
            .map(|t| (Utc::now() - t.with_timezone(&Utc)).num_seconds().max(0))
            .unwrap_or(0)
    } else {
        0
    };
    let total_from_seconds = from_banked + from_running_extra;

    let to_row: Option<(String, Option<String>, i64)> = conn
        .query_row(
            "SELECT status, start_time, accumulated_seconds FROM tables_and_rooms WHERE id = ?1 AND type = 'ps_room'",
            [to_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;

    if let Some((to_status, _to_start_time, to_banked)) = to_row {
        if to_status == "occupied" {
            conn.execute(
                "UPDATE tables_and_rooms SET accumulated_seconds = ?1 WHERE id = ?2",
                params![to_banked + total_from_seconds, to_id],
            )?;
        } else {
            let now_str = Utc::now().to_rfc3339();
            conn.execute(
                "UPDATE tables_and_rooms SET status = 'occupied', start_time = ?1, accumulated_seconds = ?2 WHERE id = ?3",
                params![now_str, total_from_seconds, to_id],
            )?;
        }
    }

    stop_room(conn, from_id)?;
    Ok(())
}

// ---------------------------------------------------------------------------
// Expenses
// ---------------------------------------------------------------------------

pub fn record_expense(
    conn: &Connection,
    id: &str,
    shift_id: &str,
    amount: f64,
    reason: &str,
    cashier: &str,
    created_at: &str,
) -> DbResult<()> {
    conn.execute(
        "INSERT INTO expenses (id, shift_id, amount, reason, cashier, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![id, shift_id, amount, reason, cashier, created_at],
    )?;
    Ok(())
}

/// Edit an existing expense record (amount / reason).
pub fn update_expense(conn: &Connection, id: &str, amount: f64, reason: &str) -> DbResult<()> {
    conn.execute(
        "UPDATE expenses SET amount = ?2, reason = ?3 WHERE id = ?1",
        params![id, amount, reason],
    )?;
    Ok(())
}

/// Remove an expense record.
pub fn delete_expense(conn: &Connection, id: &str) -> DbResult<()> {
    conn.execute("DELETE FROM expenses WHERE id = ?1", [id])?;
    Ok(())
}

/// Expenses within [from, to] plus their total.
pub fn report_expenses(conn: &Connection, from: &str, to: &str) -> DbResult<serde_json::Value> {
    let total: f64 = conn.query_row(
        "SELECT COALESCE(SUM(amount),0) FROM expenses WHERE created_at >= ?1 AND created_at <= ?2",
        params![from, to],
        |r| r.get(0),
    )?;
    let items = {
        let mut s = conn.prepare(
            "SELECT amount, reason, cashier, created_at FROM expenses
             WHERE created_at >= ?1 AND created_at <= ?2 ORDER BY created_at DESC",
        )?;
        let v = s
            .query_map(params![from, to], |r| {
                Ok(serde_json::json!({
                    "amount": r.get::<_, f64>(0)?,
                    "reason": r.get::<_, String>(1)?,
                    "cashier": r.get::<_, Option<String>>(2)?,
                    "created_at": r.get::<_, String>(3)?,
                }))
            })?
            .collect::<DbResult<Vec<_>>>();
        v
    }?;
    Ok(serde_json::json!({ "total": total, "items": items }))
}

// ---------------------------------------------------------------------------
// Waste / spoilage ("الهدر")
// ---------------------------------------------------------------------------

/// Record a wasted quantity of a product: log it (with the retail value lost)
/// and deduct its raw materials from stock via the BOM. Returns the names of any
/// materials that dropped to/under their low-stock threshold.
pub fn record_waste(
    conn: &mut Connection,
    product_id: &str,
    quantity: i64,
    reason: &str,
    cashier: &str,
) -> DbResult<Vec<String>> {
    if quantity <= 0 {
        return Err(rusqlite::Error::InvalidParameterName(
            "الكمية يجب أن تكون أكبر من الصفر".into(),
        ));
    }
    let (name, price): (String, f64) = conn.query_row(
        "SELECT name, price FROM products WHERE id = ?1",
        [product_id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;

    let tx = conn.transaction()?;
    let mut low_stock: Vec<String> = Vec::new();
    let waste_id = uuid::Uuid::new_v4().to_string();
    let created_at = Utc::now().to_rfc3339();
    deduct_for_product(&tx, product_id, quantity, "waste", &waste_id, &created_at, &mut low_stock)?;
    tx.execute(
        "INSERT INTO waste_logs (id, product_id, product_name, quantity, reason, cashier, value, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            waste_id,
            product_id,
            name,
            quantity,
            reason,
            cashier,
            price * quantity as f64,
            created_at
        ],
    )?;
    tx.commit()?;
    Ok(low_stock)
}

/// Waste entries within [from, to] with the total quantity and value lost.
pub fn report_waste(conn: &Connection, from: &str, to: &str) -> DbResult<serde_json::Value> {
    let (total_qty, total_value): (i64, f64) = conn.query_row(
        "SELECT COALESCE(SUM(quantity),0), COALESCE(SUM(value),0) FROM waste_logs
         WHERE created_at >= ?1 AND created_at <= ?2",
        params![from, to],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let items = {
        let mut s = conn.prepare(
            "SELECT product_name, quantity, reason, cashier, value, created_at FROM waste_logs
             WHERE created_at >= ?1 AND created_at <= ?2 ORDER BY created_at DESC",
        )?;
        let v = s
            .query_map(params![from, to], |r| {
                Ok(serde_json::json!({
                    "product_name": r.get::<_, String>(0)?,
                    "quantity": r.get::<_, i64>(1)?,
                    "reason": r.get::<_, String>(2)?,
                    "cashier": r.get::<_, Option<String>>(3)?,
                    "value": r.get::<_, f64>(4)?,
                    "created_at": r.get::<_, String>(5)?,
                }))
            })?
            .collect::<DbResult<Vec<_>>>();
        v
    }?;
    Ok(serde_json::json!({ "total_qty": total_qty, "total_value": total_value, "items": items }))
}

// ---------------------------------------------------------------------------
// Reports (built from the authoritative orders / order_items tables)
// ---------------------------------------------------------------------------

/// Comprehensive sales report for [from, to] (UTC RFC3339 bounds).
/// `tz_offset_minutes` shifts UTC timestamps to local time for day/hour buckets.
pub fn report_sales(
    conn: &Connection,
    from: &str,
    to: &str,
    tz_offset_minutes: i64,
) -> DbResult<serde_json::Value> {
    let tzmod = format!("{:+} minutes", tz_offset_minutes);

    let summary = conn.query_row(
        "SELECT COUNT(*), COALESCE(SUM(subtotal),0), COALESCE(SUM(tax),0), COALESCE(SUM(total),0),
                COALESCE(SUM(CASE WHEN payment_method='cash' THEN paid_amount ELSE 0 END),0),
                COALESCE(SUM(CASE WHEN payment_method IS NOT NULL AND payment_method<>'cash' THEN paid_amount ELSE 0 END),0),
                COALESCE(SUM(room_charge),0),
                COALESCE(SUM(discount),0),
                COALESCE(SUM(paid_amount),0),
                COALESCE(SUM(remaining_amount),0)
         FROM orders WHERE status='paid' AND created_at >= ?1 AND created_at <= ?2",
        params![from, to],
        |r| {
            let count: i64 = r.get(0)?;
            let subtotal: f64 = r.get(1)?;
            let total: f64 = r.get(3)?;
            let discount: f64 = r.get(7)?;
            let net_sales = (subtotal - discount).max(0.0);
            let total_cost: f64 = conn.query_row(
                "SELECT COALESCE(SUM(oi.quantity * oi.unit_cost), 0)
                 FROM order_items oi JOIN orders o ON oi.order_id = o.id
                 WHERE o.status='paid' AND o.created_at >= ?1 AND o.created_at <= ?2",
                params![from, to],
                |cr| cr.get(0),
            ).unwrap_or(0.0);
            Ok(serde_json::json!({
                "order_count": count,
                "subtotal": subtotal,
                "discount": discount,
                "net_sales": net_sales,
                "total_cost": total_cost,
                "total_profit": net_sales - total_cost,
                "tax": r.get::<_, f64>(2)?,
                "total": total,
                "collected": r.get::<_, f64>(8)?,
                "remaining": r.get::<_, f64>(9)?,
                "cash": r.get::<_, f64>(4)?,
                // "card" = every non-cash (electronic) method, for backwards compat.
                "card": r.get::<_, f64>(5)?,
                "room": r.get::<_, f64>(6)?,
                "avg": if count > 0 { total / count as f64 } else { 0.0 },
            }))
        },
    )?;

    // Totals per exact payment method (cash / visa / instapay / vodafone_cash…).
    let by_payment = {
        let mut s = conn.prepare(
            "SELECT COALESCE(payment_method,'—'), COUNT(*), COALESCE(SUM(total),0) FROM orders
             WHERE status='paid' AND created_at >= ?1 AND created_at <= ?2
             GROUP BY payment_method ORDER BY SUM(total) DESC",
        )?;
        let __rows = s.query_map(params![from, to], |r| {
            Ok(serde_json::json!({ "method": r.get::<_, String>(0)?, "count": r.get::<_, i64>(1)?, "total": r.get::<_, f64>(2)? }))
        })?
        .collect::<DbResult<Vec<_>>>();
        __rows
    }?;

    let by_day = {
        let mut s = conn.prepare(
            "SELECT substr(datetime(substr(created_at,1,19), ?3),1,10) AS d, COUNT(*), COALESCE(SUM(total),0)
             FROM orders WHERE status='paid' AND created_at >= ?1 AND created_at <= ?2
             GROUP BY d ORDER BY d",
        )?;
        let __rows = s.query_map(params![from, to, tzmod], |r| {
            Ok(serde_json::json!({ "day": r.get::<_, String>(0)?, "count": r.get::<_, i64>(1)?, "total": r.get::<_, f64>(2)? }))
        })?
        .collect::<DbResult<Vec<_>>>();
        __rows
    }?;

    let by_hour = {
        let mut s = conn.prepare(
            "SELECT substr(datetime(substr(created_at,1,19), ?3),12,2) AS h, COUNT(*), COALESCE(SUM(total),0)
             FROM orders WHERE status='paid' AND created_at >= ?1 AND created_at <= ?2
             GROUP BY h ORDER BY h",
        )?;
        let __rows = s.query_map(params![from, to, tzmod], |r| {
            Ok(serde_json::json!({ "hour": r.get::<_, String>(0)?, "count": r.get::<_, i64>(1)?, "total": r.get::<_, f64>(2)? }))
        })?
        .collect::<DbResult<Vec<_>>>();
        __rows
    }?;

    let by_type = {
        let mut s = conn.prepare(
            "SELECT type, COUNT(*), COALESCE(SUM(total),0) FROM orders
             WHERE status='paid' AND created_at >= ?1 AND created_at <= ?2 GROUP BY type",
        )?;
        let __rows = s.query_map(params![from, to], |r| {
            Ok(serde_json::json!({ "type": r.get::<_, String>(0)?, "count": r.get::<_, i64>(1)?, "total": r.get::<_, f64>(2)? }))
        })?
        .collect::<DbResult<Vec<_>>>();
        __rows
    }?;

    // Every sold product with its net revenue (after order discount), BOM cost,
    // and net profit.
    let by_product = {
        let mut s = conn.prepare(
            "SELECT oi.product_id, oi.product_name, SUM(oi.quantity),
                    SUM(oi.quantity*oi.price),
                    SUM(oi.quantity*oi.price * CASE WHEN o.subtotal > 0 THEN (o.subtotal - o.discount) / o.subtotal ELSE 1.0 END),
                    SUM(oi.quantity*oi.unit_cost),
                    oi.destination,
                    COALESCE(c.name,'بدون تصنيف')
             FROM order_items oi JOIN orders o ON oi.order_id=o.id
             LEFT JOIN products p ON p.id=oi.product_id
             LEFT JOIN categories c ON c.id=p.category_id
             WHERE o.status='paid' AND o.created_at >= ?1 AND o.created_at <= ?2
             GROUP BY oi.product_id, oi.destination ORDER BY SUM(oi.quantity) DESC",
        )?;
        let __rows = s.query_map(params![from, to], |r| {
            let qty: i64 = r.get(2)?;
            let gross_rev: f64 = r.get(3)?;
            let net_rev: f64 = r.get(4)?;
            let cost: f64 = r.get(5)?;
            let qf = if qty > 0 { qty as f64 } else { 1.0 };
            Ok(serde_json::json!({
                "product_id": r.get::<_, Option<String>>(0)?,
                "name": r.get::<_, String>(1)?,
                "qty": qty,
                "gross_revenue": gross_rev,
                "revenue": net_rev,
                "cost": cost,
                "profit": net_rev - cost,
                "avg_price": net_rev / qf,
                "unit_cost": cost / qf,
                "destination": r.get::<_, String>(6)?,
                "category": r.get::<_, String>(7)?,
            }))
        })?
        .collect::<DbResult<Vec<_>>>();
        __rows
    }?;

    // Split totals by preparation destination (bar vs kitchen) so the owner can
    // see how each side performs. Room time is not part of either.
    let by_destination = {
        let mut s = conn.prepare(
            "SELECT oi.destination, SUM(oi.quantity), SUM(oi.quantity*oi.price)
             FROM order_items oi JOIN orders o ON oi.order_id=o.id
             WHERE o.status='paid' AND o.created_at >= ?1 AND o.created_at <= ?2
             GROUP BY oi.destination",
        )?;
        let __rows = s.query_map(params![from, to], |r| {
            Ok(serde_json::json!({
                "destination": r.get::<_, String>(0)?,
                "qty": r.get::<_, i64>(1)?,
                "revenue": r.get::<_, f64>(2)?,
            }))
        })?
        .collect::<DbResult<Vec<_>>>();
        __rows
    }?;

    let by_category = {
        let mut s = conn.prepare(
            "SELECT COALESCE(c.name,'بدون تصنيف'), SUM(oi.quantity), SUM(oi.quantity*oi.price)
             FROM order_items oi JOIN orders o ON oi.order_id=o.id
             LEFT JOIN products p ON p.id=oi.product_id
             LEFT JOIN categories c ON c.id=p.category_id
             WHERE o.status='paid' AND o.created_at >= ?1 AND o.created_at <= ?2
             GROUP BY c.name ORDER BY SUM(oi.quantity*oi.price) DESC",
        )?;
        let __rows = s.query_map(params![from, to], |r| {
            Ok(serde_json::json!({ "category": r.get::<_, String>(0)?, "qty": r.get::<_, i64>(1)?, "revenue": r.get::<_, f64>(2)? }))
        })?
        .collect::<DbResult<Vec<_>>>();
        __rows
    }?;

    let by_cashier = {
        let mut s = conn.prepare(
            "SELECT COALESCE(cashier,'—'), COUNT(*), COALESCE(SUM(total),0) FROM orders
             WHERE status='paid' AND created_at >= ?1 AND created_at <= ?2
             GROUP BY cashier ORDER BY SUM(total) DESC",
        )?;
        let __rows = s.query_map(params![from, to], |r| {
            Ok(serde_json::json!({ "cashier": r.get::<_, String>(0)?, "count": r.get::<_, i64>(1)?, "total": r.get::<_, f64>(2)? }))
        })?
        .collect::<DbResult<Vec<_>>>();
        __rows
    }?;

    let by_room = {
        let mut s = conn.prepare(
            "SELECT tr.name, COALESCE(SUM(o.room_charge),0), COALESCE(SUM(o.subtotal+o.tax),0), COUNT(*)
             FROM orders o JOIN tables_and_rooms tr ON tr.id = o.table_id AND tr.type='ps_room'
             WHERE o.status='paid' AND o.created_at >= ?1 AND o.created_at <= ?2
             GROUP BY o.table_id ORDER BY SUM(o.room_charge) DESC",
        )?;
        let v = s
            .query_map(params![from, to], |r| {
                let room_rev: f64 = r.get(1)?;
                let items_rev: f64 = r.get(2)?;
                Ok(serde_json::json!({
                    "name": r.get::<_, String>(0)?,
                    "room_revenue": room_rev,
                    "items_revenue": items_rev,
                    "total": room_rev + items_rev,
                    "orders": r.get::<_, i64>(3)?,
                }))
            })?
            .collect::<DbResult<Vec<_>>>();
        v
    }?;

    Ok(serde_json::json!({
        "summary": summary,
        "by_day": by_day,
        "by_hour": by_hour,
        "by_type": by_type,
        "by_payment": by_payment,
        "by_product": by_product,
        "by_destination": by_destination,
        "by_category": by_category,
        "by_cashier": by_cashier,
        "by_room": by_room,
    }))
}

/// Current inventory valuation + low-stock list.
pub fn report_inventory(conn: &Connection) -> DbResult<serde_json::Value> {
    let mats = get_raw_materials(conn)?;
    let mut total_value = 0.0_f64;
    let mut low = 0;
    let items: Vec<serde_json::Value> = mats
        .iter()
        .map(|m| {
            let value = m.current_stock * m.cost_per_unit;
            total_value += value;
            let is_low = m.current_stock <= m.min_stock_alert;
            if is_low {
                low += 1;
            }
            serde_json::json!({
                "id": m.id, "name": m.name, "unit_type": m.unit_type, "unit_label": m.unit_label,
                "current_stock": m.current_stock, "cost_per_unit": m.cost_per_unit,
                "min_stock_alert": m.min_stock_alert, "value": value, "low": is_low,
            })
        })
        .collect();
    Ok(serde_json::json!({
        "items": items, "total_value": total_value, "count": items.len(), "low_count": low,
    }))
}

/// Raw-material consumption over [from, to] (sales + waste), read from the
/// stock movement log so it reflects the recipes and costs at that time.
pub fn report_material_usage(conn: &Connection, from: &str, to: &str) -> DbResult<Vec<serde_json::Value>> {
    let mut s = conn.prepare(
        "SELECT sm.material_id, MAX(sm.material_name), COALESCE(MAX(rm.unit_label), ''),
                -SUM(CASE WHEN sm.kind='sale' THEN sm.quantity ELSE 0 END),
                -SUM(CASE WHEN sm.kind='waste' THEN sm.quantity ELSE 0 END),
                -SUM(sm.quantity*sm.cost_per_unit)
         FROM stock_movements sm LEFT JOIN raw_materials rm ON rm.id=sm.material_id
         WHERE sm.kind IN ('sale','waste') AND sm.created_at >= ?1 AND sm.created_at <= ?2
         GROUP BY sm.material_id ORDER BY -SUM(sm.quantity) DESC",
    )?;
    let rows = s.query_map(params![from, to], |r| {
        let sold: f64 = r.get(3)?;
        let wasted: f64 = r.get(4)?;
        Ok(serde_json::json!({
            "id": r.get::<_, String>(0)?, "name": r.get::<_, String>(1)?,
            "unit_label": r.get::<_, String>(2)?, "used": sold + wasted,
            "sold": sold, "wasted": wasted, "cost": r.get::<_, f64>(5)?,
        }))
    })?;
    rows.collect()
}

// ---------------------------------------------------------------------------
// Invoice history (paid orders + their lines) for on-demand reprint
// ---------------------------------------------------------------------------

/// Paid orders within [from, to] (UTC RFC3339 bounds), newest first, each with
/// its line items embedded — the single place the cashier reviews and reprints
/// past invoices.
pub fn list_orders(conn: &Connection, from: &str, to: &str) -> DbResult<Vec<serde_json::Value>> {
    let orders: Vec<(
        String,
        i64,
        String,
        Option<String>,
        Option<String>,
        f64,
        f64,
        f64,
        f64,
        f64,
        Option<String>,
        String,
        Option<String>,
        Option<String>,
        Option<String>,
        Option<String>,
        f64,
        f64,
    )> = {
        let mut s = conn.prepare(
            "SELECT o.id, o.order_number, o.type, o.table_id, o.payment_method, o.subtotal, o.discount, o.tax, o.total,
                    o.room_charge, o.cashier, o.created_at, o.shift_id, tr.name,
                    o.customer_id, c.name, o.paid_amount, o.remaining_amount
             FROM orders o
             LEFT JOIN tables_and_rooms tr ON tr.id = o.table_id
             LEFT JOIN customers c ON c.id = o.customer_id
             WHERE o.status='paid' AND o.created_at >= ?1 AND o.created_at <= ?2
             ORDER BY o.created_at DESC",
        )?;
        let v = s
            .query_map(params![from, to], |r| {
                Ok((
                    r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?,
                    r.get(5)?, r.get(6)?, r.get(7)?, r.get(8)?, r.get(9)?,
                    r.get(10)?, r.get(11)?, r.get(12)?, r.get(13)?,
                    r.get(14)?, r.get(15)?, r.get(16)?, r.get(17)?,
                ))
            })?
            .collect::<DbResult<Vec<_>>>();
        v
    }?;

    let mut out = Vec::with_capacity(orders.len());
    for (id, number, otype, table_id, method, subtotal, discount, tax, total, room_charge, cashier, created_at, shift_id, table_name, customer_id, customer_name, paid_amount, remaining_amount) in orders {
        let items: Vec<serde_json::Value> = {
            let mut s = conn.prepare(
                "SELECT product_name, quantity, price, destination, notes, unit_cost
                 FROM order_items WHERE order_id = ?1",
            )?;
            let v = s
                .query_map([&id], |r| {
                    Ok(serde_json::json!({
                        "product_name": r.get::<_, String>(0)?,
                        "quantity": r.get::<_, i64>(1)?,
                        "price": r.get::<_, f64>(2)?,
                        "destination": r.get::<_, String>(3)?,
                        "notes": r.get::<_, String>(4)?,
                        "unit_cost": r.get::<_, f64>(5)?,
                    }))
                })?
                .collect::<DbResult<Vec<_>>>();
            v
        }?;

        out.push(serde_json::json!({
            "id": id,
            "order_number": number,
            "order_type": otype,
            "table_id": table_id,
            "table_name": table_name,
            "customer_id": customer_id,
            "customer_name": customer_name,
            "paid_amount": paid_amount,
            "remaining_amount": remaining_amount,
            "payment_method": method,
            "subtotal": subtotal,
            "discount": discount,
            "tax": tax,
            "total": total,
            "room_charge": room_charge,
            "cashier": cashier,
            "created_at": created_at,
            "shift_id": shift_id,
            "items": items,
        }));
    }
    Ok(out)
}

/// Update the payment method for an order and recalculate active shift totals.
pub fn update_order_payment_method(
    conn: &Connection,
    order_id: &str,
    new_method: &str,
) -> DbResult<serde_json::Value> {
    // 1. Fetch current order (move the collected `paid_amount` when switching cash <-> card).
    let (old_method, total, paid_amount, remaining_amount, shift_id, source): (Option<String>, f64, f64, f64, Option<String>, Option<String>) = conn.query_row(
        "SELECT payment_method, total, paid_amount, remaining_amount, shift_id, source FROM orders WHERE id = ?1",
        [order_id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)),
    )?;
    let moved_amount = if paid_amount > 0.0 || remaining_amount > 0.0 { paid_amount } else { total };

    let old_method_str = old_method.unwrap_or_else(|| "cash".to_string());
    let source_str = source.unwrap_or_else(|| "cashier".to_string());

    // 2. Update orders table
    conn.execute(
        "UPDATE orders SET payment_method = ?1 WHERE id = ?2",
        params![new_method, order_id],
    )?;

    // 3. If there is a shift_id, adjust the shift totals in SQLite shifts table
    let mut updated_shift_json: Option<serde_json::Value> = None;
    if let Some(s_id) = &shift_id {
        let shift_payload: Option<String> = conn
            .query_row(
                "SELECT payload FROM shifts WHERE id = ?1",
                [s_id],
                |r| r.get(0),
            )
            .optional()?;

        if let Some(raw_payload) = shift_payload {
            if let Ok(mut shift) = serde_json::from_str::<serde_json::Value>(&raw_payload) {
                let old_is_cash = old_method_str == "cash";
                let new_is_cash = new_method == "cash";

                if old_is_cash != new_is_cash {
                    let old_cash = shift.get("totalSalesCash").and_then(|v| v.as_f64()).unwrap_or(0.0);
                    let old_card = shift.get("totalSalesCard").and_then(|v| v.as_f64()).unwrap_or(0.0);
                    let old_cap = shift.get("captainTakeaway").and_then(|v| v.as_f64()).unwrap_or(0.0);
                    let old_cap_card = shift.get("captainTakeawayCard").and_then(|v| v.as_f64()).unwrap_or(0.0);

                    if old_is_cash && !new_is_cash {
                        // Moving from cash to electronic (card/visa/instapay/vodafone_cash)
                        if source_str == "cashier" {
                            shift["totalSalesCash"] = serde_json::json!((old_cash - moved_amount).max(0.0));
                            shift["totalSalesCard"] = serde_json::json!(old_card + moved_amount);
                        } else {
                            // captain takeaway
                            shift["captainTakeaway"] = serde_json::json!((old_cap - moved_amount).max(0.0));
                            shift["captainTakeawayCard"] = serde_json::json!(old_cap_card + moved_amount);
                            shift["totalSalesCard"] = serde_json::json!(old_card + moved_amount);
                        }
                    } else if !old_is_cash && new_is_cash {
                        // Moving from electronic to cash
                        if source_str == "cashier" {
                            shift["totalSalesCard"] = serde_json::json!((old_card - moved_amount).max(0.0));
                            shift["totalSalesCash"] = serde_json::json!(old_cash + moved_amount);
                        } else {
                            // captain takeaway
                            shift["totalSalesCard"] = serde_json::json!((old_card - moved_amount).max(0.0));
                            shift["captainTakeawayCard"] = serde_json::json!((old_cap_card - moved_amount).max(0.0));
                            shift["captainTakeaway"] = serde_json::json!(old_cap + moved_amount);
                        }
                    }

                    let new_payload = shift.to_string();
                    conn.execute(
                        "UPDATE shifts SET payload = ?1 WHERE id = ?2",
                        params![new_payload, s_id],
                    )?;
                }
                updated_shift_json = Some(shift);
            }
        }
    }

    Ok(serde_json::json!({
        "order_id": order_id,
        "payment_method": new_method,
        "updated_shift": updated_shift_json,
    }))
}

// ---------------------------------------------------------------------------
// Suppliers ("التجار والموردين")
// ---------------------------------------------------------------------------

pub fn list_suppliers(conn: &Connection) -> DbResult<Vec<serde_json::Value>> {
    let mut s = conn.prepare(
        "SELECT sup.id, sup.name, sup.phone, sup.notes, sup.opening_balance, sup.created_at,
                COALESCE((SELECT SUM(amount) FROM supplier_transactions WHERE supplier_id = sup.id), 0),
                COALESCE((SELECT SUM(paid_amount) FROM supplier_transactions WHERE supplier_id = sup.id), 0)
         FROM suppliers sup
         ORDER BY sup.name",
    )?;
    let rows = s.query_map([], |r| {
        let opening: f64 = r.get(4)?;
        let purchases: f64 = r.get(6)?;
        let paid: f64 = r.get(7)?;
        let balance = opening + purchases - paid;
        Ok(serde_json::json!({
            "id": r.get::<_, String>(0)?,
            "name": r.get::<_, String>(1)?,
            "phone": r.get::<_, String>(2)?,
            "notes": r.get::<_, String>(3)?,
            "opening_balance": opening,
            "created_at": r.get::<_, String>(5)?,
            "total_purchases": opening + purchases,
            "total_paid": paid,
            "balance": balance,
        }))
    })?;
    rows.collect()
}

pub fn save_supplier(
    conn: &Connection,
    id: &str,
    name: &str,
    phone: &str,
    notes: &str,
    opening_balance: f64,
) -> DbResult<String> {
    let sup_id = if id.trim().is_empty() {
        format!("sup_{}", uuid::Uuid::new_v4())
    } else {
        id.to_string()
    };
    let created_at = Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO suppliers (id, name, phone, notes, opening_balance, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            phone = excluded.phone,
            notes = excluded.notes,
            opening_balance = excluded.opening_balance",
        params![sup_id, name.trim(), phone.trim(), notes.trim(), opening_balance.max(0.0), created_at],
    )?;
    Ok(sup_id)
}

pub fn delete_supplier(conn: &mut Connection, id: &str) -> DbResult<()> {
    let tx = conn.transaction()?;
    tx.execute("DELETE FROM supplier_transactions WHERE supplier_id = ?1", [id])?;
    tx.execute("DELETE FROM suppliers WHERE id = ?1", [id])?;
    tx.commit()
}

pub fn add_supplier_transaction(
    conn: &Connection,
    supplier_id: &str,
    kind: &str,
    amount: f64,
    paid_amount: f64,
    description: &str,
    cashier: Option<&str>,
) -> DbResult<()> {
    let tx_id = uuid::Uuid::new_v4().to_string();
    let created_at = Utc::now().to_rfc3339();
    let (amt, paid) = if kind == "payment" {
        (0.0, paid_amount.max(0.0))
    } else {
        (amount.max(0.0), paid_amount.max(0.0))
    };
    conn.execute(
        "INSERT INTO supplier_transactions (id, supplier_id, kind, amount, paid_amount, description, cashier, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![tx_id, supplier_id, kind, amt, paid, description.trim(), cashier, created_at],
    )?;
    Ok(())
}

pub fn get_supplier_transactions(conn: &Connection, supplier_id: &str) -> DbResult<Vec<serde_json::Value>> {
    let mut s = conn.prepare(
        "SELECT id, supplier_id, kind, amount, paid_amount, description, cashier, created_at
         FROM supplier_transactions WHERE supplier_id = ?1 ORDER BY created_at DESC",
    )?;
    let rows = s.query_map([supplier_id], |r| {
        Ok(serde_json::json!({
            "id": r.get::<_, String>(0)?,
            "supplier_id": r.get::<_, String>(1)?,
            "kind": r.get::<_, String>(2)?,
            "amount": r.get::<_, f64>(3)?,
            "paid_amount": r.get::<_, f64>(4)?,
            "description": r.get::<_, String>(5)?,
            "cashier": r.get::<_, Option<String>>(6)?,
            "created_at": r.get::<_, String>(7)?,
        }))
    })?;
    rows.collect()
}

pub fn delete_supplier_transaction(conn: &Connection, id: &str) -> DbResult<()> {
    conn.execute("DELETE FROM supplier_transactions WHERE id = ?1", [id])?;
    Ok(())
}

// ---------------------------------------------------------------------------
// Customers ("العملاء وحساباتهم")
// ---------------------------------------------------------------------------

pub fn list_customers(conn: &Connection) -> DbResult<Vec<serde_json::Value>> {
    let mut s = conn.prepare(
        "SELECT c.id, c.name, c.phone, c.notes, c.opening_balance, c.created_at,
                COALESCE((SELECT SUM(total) FROM orders WHERE customer_id = c.id AND status = 'paid'), 0),
                COALESCE((SELECT SUM(paid_amount) FROM orders WHERE customer_id = c.id AND status = 'paid'), 0),
                COALESCE((SELECT SUM(amount) FROM customer_payments WHERE customer_id = c.id), 0),
                (SELECT COUNT(*) FROM orders WHERE customer_id = c.id AND status = 'paid')
         FROM customers c
         ORDER BY c.name",
    )?;
    let rows = s.query_map([], |r| {
        let opening: f64 = r.get(4)?;
        let orders_total: f64 = r.get(6)?;
        let orders_paid: f64 = r.get(7)?;
        let later_paid: f64 = r.get(8)?;
        let total_billed = opening + orders_total;
        let total_paid = orders_paid + later_paid;
        let balance = total_billed - total_paid;
        Ok(serde_json::json!({
            "id": r.get::<_, String>(0)?,
            "name": r.get::<_, String>(1)?,
            "phone": r.get::<_, String>(2)?,
            "notes": r.get::<_, String>(3)?,
            "opening_balance": opening,
            "created_at": r.get::<_, String>(5)?,
            "orders_count": r.get::<_, i64>(9)?,
            "total_billed": total_billed,
            "total_paid": total_paid,
            "balance": balance,
        }))
    })?;
    rows.collect()
}

pub fn save_customer(
    conn: &Connection,
    id: &str,
    name: &str,
    phone: &str,
    notes: &str,
    opening_balance: f64,
) -> DbResult<String> {
    let cust_id = if id.trim().is_empty() {
        format!("cust_{}", uuid::Uuid::new_v4())
    } else {
        id.to_string()
    };
    let created_at = Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO customers (id, name, phone, notes, opening_balance, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            phone = excluded.phone,
            notes = excluded.notes,
            opening_balance = excluded.opening_balance",
        params![cust_id, name.trim(), phone.trim(), notes.trim(), opening_balance.max(0.0), created_at],
    )?;
    Ok(cust_id)
}

pub fn delete_customer(conn: &Connection, id: &str) -> DbResult<()> {
    let orders_count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM orders WHERE customer_id = ?1",
        [id],
        |r| r.get(0),
    )?;
    let pay_count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM customer_payments WHERE customer_id = ?1",
        [id],
        |r| r.get(0),
    )?;
    if orders_count > 0 || pay_count > 0 {
        return Err(rusqlite::Error::InvalidParameterName(
            "لا يمكن حذف عميل مرتبط بفواتير أو دفعات سابقة.".to_string(),
        ));
    }
    conn.execute("DELETE FROM customers WHERE id = ?1", [id])?;
    Ok(())
}

pub fn add_customer_payment(
    conn: &Connection,
    customer_id: &str,
    amount: f64,
    payment_method: &str,
    note: &str,
    cashier: Option<&str>,
    shift_id: Option<&str>,
) -> DbResult<serde_json::Value> {
    let pay_amt = amount.max(0.0);
    let pay_id = uuid::Uuid::new_v4().to_string();
    let created_at = Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO customer_payments (id, customer_id, amount, payment_method, note, cashier, shift_id, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![pay_id, customer_id, pay_amt, payment_method, note.trim(), cashier, shift_id, created_at],
    )?;

    // Also credit the open shift's collection totals if a shift_id is supplied.
    let mut updated_shift: Option<serde_json::Value> = None;
    if let Some(s_id) = shift_id {
        let raw_payload: Option<String> = conn
            .query_row("SELECT payload FROM shifts WHERE id = ?1", [s_id], |r| r.get(0))
            .optional()?;
        if let Some(raw) = raw_payload {
            if let Ok(mut shift) = serde_json::from_str::<serde_json::Value>(&raw) {
                if payment_method == "cash" {
                    let prev = shift.get("customerCollectionsCash").and_then(|v| v.as_f64()).unwrap_or(0.0);
                    shift["customerCollectionsCash"] = serde_json::json!(prev + pay_amt);
                } else {
                    let prev = shift.get("customerCollectionsCard").and_then(|v| v.as_f64()).unwrap_or(0.0);
                    shift["customerCollectionsCard"] = serde_json::json!(prev + pay_amt);
                }
                conn.execute(
                    "UPDATE shifts SET payload = ?1 WHERE id = ?2",
                    params![shift.to_string(), s_id],
                )?;
                updated_shift = Some(shift);
            }
        }
    }

    Ok(serde_json::json!({ "id": pay_id, "updated_shift": updated_shift }))
}

pub fn get_customer_ledger(conn: &Connection, customer_id: &str) -> DbResult<serde_json::Value> {
    let (name, phone, notes, opening): (String, String, String, f64) = conn.query_row(
        "SELECT name, phone, notes, opening_balance FROM customers WHERE id = ?1",
        [customer_id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
    )?;

    let orders: Vec<serde_json::Value> = {
        let mut s = conn.prepare(
            "SELECT id, order_number, total, paid_amount, remaining_amount, payment_method, cashier, created_at
             FROM orders WHERE customer_id = ?1 AND status = 'paid' ORDER BY created_at DESC",
        )?;
        let v = s.query_map([customer_id], |r| {
            Ok(serde_json::json!({
                "kind": "order",
                "id": r.get::<_, String>(0)?,
                "order_number": r.get::<_, i64>(1)?,
                "total": r.get::<_, f64>(2)?,
                "paid_amount": r.get::<_, f64>(3)?,
                "remaining_amount": r.get::<_, f64>(4)?,
                "payment_method": r.get::<_, Option<String>>(5)?,
                "cashier": r.get::<_, Option<String>>(6)?,
                "created_at": r.get::<_, String>(7)?,
            }))
        })?
        .collect::<DbResult<Vec<_>>>();
        v
    }?;

    let payments: Vec<serde_json::Value> = {
        let mut s = conn.prepare(
            "SELECT id, amount, payment_method, note, cashier, created_at
             FROM customer_payments WHERE customer_id = ?1 ORDER BY created_at DESC",
        )?;
        let v = s.query_map([customer_id], |r| {
            Ok(serde_json::json!({
                "kind": "payment",
                "id": r.get::<_, String>(0)?,
                "amount": r.get::<_, f64>(1)?,
                "payment_method": r.get::<_, String>(2)?,
                "note": r.get::<_, String>(3)?,
                "cashier": r.get::<_, Option<String>>(4)?,
                "created_at": r.get::<_, String>(5)?,
            }))
        })?
        .collect::<DbResult<Vec<_>>>();
        v
    }?;

    Ok(serde_json::json!({
        "customer": { "id": customer_id, "name": name, "phone": phone, "notes": notes, "opening_balance": opening },
        "orders": orders,
        "payments": payments,
    }))
}

pub fn delete_customer_payment(conn: &Connection, id: &str) -> DbResult<()> {
    conn.execute("DELETE FROM customer_payments WHERE id = ?1", [id])?;
    Ok(())
}

