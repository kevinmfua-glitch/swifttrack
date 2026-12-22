import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import initSqlJs from "sql.js";

test("database migration adds shipment attributes and backfills existing single parcels", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "swifttrack-migration-"));
  const databasePath = path.join(directory, "legacy.sqlite");
  const priorDatabasePath = process.env.SQLITE_DATABASE_PATH;
  const SQL = await initSqlJs();
  const legacyDb = new SQL.Database();
  legacyDb.run(`CREATE TABLE shipments (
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
    service TEXT NOT NULL,
    estimated_delivery TEXT NOT NULL DEFAULT '',
    current_location TEXT NOT NULL,
    status TEXT NOT NULL,
    internal_notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`);
  legacyDb.run(`INSERT INTO shipments
    (tracking_number, sender_name, recipient_name, origin_city, destination_city, parcel_description,
     parcel_weight, service, current_location, status, created_at, updated_at)
    VALUES ('ST-2026-LEGACY', 'Legacy Sender', 'Legacy Recipient', 'Origin', 'Destination',
     'Legacy books', 2.5, 'Standard', 'Origin Facility', 'In Transit', '2026-01-01T10:00:00.000Z', '2026-01-01T10:00:00.000Z')`);
  fs.writeFileSync(databasePath, Buffer.from(legacyDb.export()));
  legacyDb.close();

  try {
    process.env.SQLITE_DATABASE_PATH = databasePath;
    const database = await import(`./database.js?migration=${Date.now()}`);
    await database.initializeDatabase();
    const shipment = database.get("SELECT reference_number, shipment_type, shipping_method, priority FROM shipments WHERE tracking_number = ?", ["ST-2026-LEGACY"]);
    assert.match(shipment.reference_number, /^SR-\d{4}-[A-F0-9]{6}$/);
    assert.equal(shipment.shipment_type, "Parcel");
    assert.equal(shipment.shipping_method, "Road");
    assert.equal(shipment.priority, 0);
    assert.deepEqual(database.all("SELECT description, weight FROM shipment_parcels WHERE shipment_id = 1"), [
      { description: "Legacy books", weight: 2.5 }
    ]);
  } finally {
    if (priorDatabasePath === undefined) delete process.env.SQLITE_DATABASE_PATH;
    else process.env.SQLITE_DATABASE_PATH = priorDatabasePath;
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
