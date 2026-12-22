import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import initSqlJs from "sql.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const databasePath = process.env.SQLITE_DATABASE_PATH
  ? path.resolve(process.env.SQLITE_DATABASE_PATH)
  : path.join(directory, "data", "swifttrack.sqlite");
let database;

export async function initializeDatabase() {
  const SQL = await initSqlJs();
  fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  database = fs.existsSync(databasePath)
    ? new SQL.Database(fs.readFileSync(databasePath))
    : new SQL.Database();

  database.run(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS administrators (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS shipments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tracking_number TEXT NOT NULL UNIQUE,
      sender_name TEXT NOT NULL,
      sender_email TEXT NOT NULL DEFAULT '',
      sender_phone TEXT NOT NULL DEFAULT '',
      sender_address TEXT NOT NULL DEFAULT '',
      sender_city TEXT NOT NULL DEFAULT '',
      sender_country TEXT NOT NULL DEFAULT '',
      recipient_name TEXT NOT NULL,
      recipient_email TEXT NOT NULL DEFAULT '',
      recipient_phone TEXT NOT NULL DEFAULT '',
      recipient_address TEXT NOT NULL DEFAULT '',
      recipient_city TEXT NOT NULL DEFAULT '',
      recipient_country TEXT NOT NULL DEFAULT '',
      origin_city TEXT NOT NULL,
      origin_country TEXT NOT NULL DEFAULT '',
      destination_city TEXT NOT NULL,
      destination_country TEXT NOT NULL DEFAULT '',
      parcel_description TEXT NOT NULL DEFAULT '',
      parcel_weight REAL NOT NULL DEFAULT 0,
      reference_number TEXT NOT NULL DEFAULT '',
      shipment_type TEXT NOT NULL DEFAULT 'Parcel',
      shipping_method TEXT NOT NULL DEFAULT 'Road',
      priority INTEGER NOT NULL DEFAULT 0,
      service TEXT NOT NULL,
      estimated_delivery TEXT NOT NULL DEFAULT '',
      current_location TEXT NOT NULL,
      status TEXT NOT NULL,
      internal_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS shipment_parcels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      shipment_id INTEGER NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
      description TEXT NOT NULL,
      weight REAL NOT NULL,
      length_cm REAL,
      width_cm REAL,
      height_cm REAL
    );
    CREATE TABLE IF NOT EXISTS tracking_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      shipment_id INTEGER NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      description TEXT NOT NULL,
      location TEXT NOT NULL,
      occurred_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_shipments_tracking ON shipments(tracking_number);
    CREATE INDEX IF NOT EXISTS idx_shipments_status ON shipments(status);
    CREATE INDEX IF NOT EXISTS idx_shipments_updated ON shipments(updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_shipment_parcels_shipment ON shipment_parcels(shipment_id);
    CREATE INDEX IF NOT EXISTS idx_events_shipment_time ON tracking_events(shipment_id, occurred_at DESC);
  `);
  const shipmentColumns = new Set(all("PRAGMA table_info(shipments)").map((column) => column.name));
  const shipmentMigrations = {
    sender_phone: "TEXT NOT NULL DEFAULT ''",
    sender_address: "TEXT NOT NULL DEFAULT ''",
    sender_city: "TEXT NOT NULL DEFAULT ''",
    sender_country: "TEXT NOT NULL DEFAULT ''",
    recipient_phone: "TEXT NOT NULL DEFAULT ''",
    recipient_address: "TEXT NOT NULL DEFAULT ''",
    recipient_city: "TEXT NOT NULL DEFAULT ''",
    recipient_country: "TEXT NOT NULL DEFAULT ''",
    origin_country: "TEXT NOT NULL DEFAULT ''",
    destination_country: "TEXT NOT NULL DEFAULT ''",
    parcel_description: "TEXT NOT NULL DEFAULT ''",
    parcel_weight: "REAL NOT NULL DEFAULT 0",
    reference_number: "TEXT NOT NULL DEFAULT ''",
    shipment_type: "TEXT NOT NULL DEFAULT 'Parcel'",
    shipping_method: "TEXT NOT NULL DEFAULT 'Road'",
    priority: "INTEGER NOT NULL DEFAULT 0",
    internal_notes: "TEXT NOT NULL DEFAULT ''"
  };
  for (const [column, definition] of Object.entries(shipmentMigrations)) {
    if (!shipmentColumns.has(column)) database.run(`ALTER TABLE shipments ADD COLUMN ${column} ${definition}`);
  }
  database.run("CREATE UNIQUE INDEX IF NOT EXISTS idx_shipments_reference ON shipments(reference_number) WHERE reference_number <> ''");
  for (const shipment of all("SELECT id FROM shipments WHERE reference_number = ''")) {
    let referenceNumber;
    do {
      referenceNumber = `SR-${new Date().getFullYear()}-${crypto.randomBytes(4).toString("hex").slice(0, 6).toUpperCase()}`;
    } while (get("SELECT id FROM shipments WHERE reference_number = ?", [referenceNumber]));
    run("UPDATE shipments SET reference_number = ? WHERE id = ?", [referenceNumber, shipment.id]);
  }
  const shipmentsWithoutParcels = all(`SELECT s.id, s.parcel_description, s.parcel_weight
    FROM shipments s
    WHERE NOT EXISTS (SELECT 1 FROM shipment_parcels p WHERE p.shipment_id = s.id)`);
  for (const shipment of shipmentsWithoutParcels) {
    run("INSERT INTO shipment_parcels (shipment_id, description, weight) VALUES (?, ?, ?)",
      [shipment.id, shipment.parcel_description || "Parcel", Number(shipment.parcel_weight) || 0]);
  }
  persist();
}

export function run(sql, params = []) {
  database.run(sql, params);
  return database.getRowsModified();
}

export function get(sql, params = []) {
  const statement = database.prepare(sql);
  try {
    statement.bind(params);
    return statement.step() ? statement.getAsObject() : null;
  } finally {
    statement.free();
  }
}

export function all(sql, params = []) {
  const statement = database.prepare(sql);
  try {
    statement.bind(params);
    const rows = [];
    while (statement.step()) rows.push(statement.getAsObject());
    return rows;
  } finally {
    statement.free();
  }
}

export function persist() {
  const temporaryPath = `${databasePath}.tmp`;
  fs.writeFileSync(temporaryPath, Buffer.from(database.export()));
  fs.renameSync(temporaryPath, databasePath);
}
