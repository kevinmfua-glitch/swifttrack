import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { all, get, initializeDatabase, persist, run } from "./database.js";
import { isPlaceholderValue } from "./security-config.js";
import { generateTrackingNumber } from "./tracking-number.js";
import { eventSchema, shipmentSchema, shipmentUpdateSchema, STATUSES, STATUS_DESCRIPTIONS, trackingNumberSchema } from "./validation.js";

const app = express();
const port = Number(process.env.PORT) || 3001;
const clientDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist");
const isProduction = process.env.NODE_ENV === "production";
const configuredSecret = process.env.JWT_SECRET?.trim();
const configuredAdminEmail = process.env.ADMIN_EMAIL?.trim();
const configuredAdminPassword = process.env.ADMIN_PASSWORD;
const secret = configuredSecret || (isProduction ? "" : crypto.randomBytes(32).toString("base64url"));
const cookieName = "swifttrack_session";

if (!secret || isPlaceholderValue(secret) || (isProduction && secret.length < 32)) {
  throw new Error("Set JWT_SECRET to a non-placeholder value of at least 32 characters before starting in production.");
}
if (configuredAdminPassword !== undefined && (configuredAdminPassword.length < 12 || isPlaceholderValue(configuredAdminPassword))) {
  throw new Error("ADMIN_PASSWORD must be a non-placeholder value of at least 12 characters.");
}

app.disable("x-powered-by");
app.set("trust proxy", process.env.TRUST_PROXY === "1" ? 1 : false);
app.use(helmet());
app.use(express.json({ limit: "20kb" }));
app.use(cookieParser());

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false });
const trackingLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false });
const tokenOptions = { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/" };

function respondError(res, status, message) {
  return res.status(status).json({ error: message });
}

function authenticated(req, res, next) {
  try {
    const token = req.cookies[cookieName];
    if (!token) return respondError(res, 401, "Please sign in to continue.");
    req.admin = jwt.verify(token, secret);
    next();
  } catch {
    res.clearCookie(cookieName, tokenOptions);
    return respondError(res, 401, "Your session has expired. Please sign in again.");
  }
}

function shipmentById(id) {
  return get("SELECT * FROM shipments WHERE id = ?", [id]);
}

function createTrackingNumber() {
  return generateTrackingNumber((number) => Boolean(get("SELECT id FROM shipments WHERE tracking_number = ?", [number])));
}

function createReferenceNumber() {
  const year = new Date().getFullYear();
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const reference = `SR-${year}-${crypto.randomBytes(4).toString("hex").slice(0, 6).toUpperCase()}`;
    if (!get("SELECT id FROM shipments WHERE reference_number = ?", [reference])) return reference;
  }
  throw new Error("Unable to generate a unique shipment reference.");
}

function shipmentParcels(shipmentId) {
  return all(
    "SELECT id, description, weight, length_cm AS lengthCm, width_cm AS widthCm, height_cm AS heightCm FROM shipment_parcels WHERE shipment_id = ? ORDER BY id",
    [shipmentId]
  );
}

function replaceShipmentParcels(shipmentId, parcels) {
  run("DELETE FROM shipment_parcels WHERE shipment_id = ?", [shipmentId]);
  for (const parcel of parcels) {
    run(`INSERT INTO shipment_parcels
      (shipment_id, description, weight, length_cm, width_cm, height_cm)
      VALUES (?, ?, ?, ?, ?, ?)`,
    [shipmentId, parcel.description, parcel.weight, parcel.lengthCm ?? null, parcel.widthCm ?? null, parcel.heightCm ?? null]);
  }
}

function updateFirstShipmentParcel(shipmentId, description, weight) {
  const firstParcel = get("SELECT id FROM shipment_parcels WHERE shipment_id = ? ORDER BY id LIMIT 1", [shipmentId]);
  if (firstParcel) {
    run("UPDATE shipment_parcels SET description = ?, weight = ? WHERE id = ?",
      [description || "Parcel", weight, firstParcel.id]);
  } else {
    replaceShipmentParcels(shipmentId, [{ description: description || "Parcel", weight }]);
  }
}

function mapShipmentParcels(rows) {
  if (!rows.length) return new Map();
  const grouped = new Map();
  for (let offset = 0; offset < rows.length; offset += 500) {
    const ids = rows.slice(offset, offset + 500).map((row) => row.id);
    const parcels = all(
      `SELECT shipment_id, id, description, weight, length_cm AS lengthCm, width_cm AS widthCm, height_cm AS heightCm
       FROM shipment_parcels WHERE shipment_id IN (${ids.map(() => "?").join(",")}) ORDER BY id`,
      ids
    );
    for (const parcel of parcels) {
      if (!grouped.has(parcel.shipment_id)) grouped.set(parcel.shipment_id, []);
      grouped.get(parcel.shipment_id).push({
        id: parcel.id,
        description: parcel.description,
        weight: parcel.weight,
        lengthCm: parcel.lengthCm,
        widthCm: parcel.widthCm,
        heightCm: parcel.heightCm
      });
    }
  }
  return grouped;
}

function adminShipment(row, parcels = shipmentParcels(row.id)) {
  return {
    id: row.id,
    trackingNumber: row.tracking_number,
    referenceNumber: row.reference_number,
    shipmentType: row.shipment_type,
    shippingMethod: row.shipping_method,
    priority: Boolean(row.priority),
    parcels,
    totalParcelWeight: parcels.reduce((sum, parcel) => sum + (Number(parcel.weight) || 0), 0),
    senderName: row.sender_name,
    senderEmail: row.sender_email,
    senderPhone: row.sender_phone,
    senderAddress: row.sender_address,
    senderCity: row.sender_city,
    senderCountry: row.sender_country,
    recipientName: row.recipient_name,
    recipientEmail: row.recipient_email,
    recipientPhone: row.recipient_phone,
    recipientAddress: row.recipient_address,
    recipientCity: row.recipient_city,
    recipientCountry: row.recipient_country,
    originCity: row.origin_city,
    originCountry: row.origin_country,
    destinationCity: row.destination_city,
    destinationCountry: row.destination_country,
    parcelDescription: row.parcel_description,
    parcelWeight: row.parcel_weight,
    service: row.service,
    estimatedDelivery: row.estimated_delivery,
    currentLocation: row.current_location,
    status: row.status,
    internalNotes: row.internal_notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function adminShipments(rows) {
  const parcelsByShipment = mapShipmentParcels(rows);
  return rows.map((row) => adminShipment(row, parcelsByShipment.get(row.id) || []));
}

function validDateOnly(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}

function insertShipment(input) {
  const now = new Date().toISOString();
  const trackingNumber = createTrackingNumber();
  const referenceNumber = createReferenceNumber();
  const parcels = input.parcels || [{ description: input.parcelDescription, weight: input.parcelWeight }];
  const firstParcel = parcels[0];
  run(`INSERT INTO shipments
    (tracking_number, sender_name, sender_email, sender_phone, sender_address, sender_city, sender_country,
     recipient_name, recipient_email, recipient_phone, recipient_address, recipient_city, recipient_country,
     origin_city, origin_country, destination_city, destination_country, parcel_description, parcel_weight,
     reference_number, shipment_type, shipping_method, priority, service, estimated_delivery, current_location,
     status, internal_notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  [trackingNumber, input.senderName, input.senderEmail, input.senderPhone, input.senderAddress, input.senderCity, input.senderCountry,
    input.recipientName, input.recipientEmail, input.recipientPhone, input.recipientAddress, input.recipientCity, input.recipientCountry,
    input.originCity, input.originCountry, input.destinationCity, input.destinationCountry, firstParcel.description, firstParcel.weight,
    referenceNumber, input.shipmentType, input.shippingMethod, input.priority ? 1 : 0, input.service, input.estimatedDelivery,
    input.currentLocation, input.status, input.internalNotes, now, now]);
  const shipment = get("SELECT * FROM shipments WHERE tracking_number = ?", [trackingNumber]);
  replaceShipmentParcels(shipment.id, parcels);
  run("INSERT INTO tracking_events (shipment_id, status, description, location, occurred_at) VALUES (?, ?, ?, ?, ?)",
    [shipment.id, input.status, input.status, input.currentLocation, now]);
  persist();
  return shipment;
}

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));

app.post("/api/auth/login", loginLimiter, async (req, res, next) => {
  try {
    const parsed = z.object({ email: z.string().trim().email().max(254), password: z.string().min(1).max(200) }).safeParse(req.body);
    if (!parsed.success) return respondError(res, 400, "Enter a valid email address and password.");
    const admin = get("SELECT id, email, password_hash FROM administrators WHERE email = ?", [parsed.data.email]);
    const valid = admin ? await bcrypt.compare(parsed.data.password, admin.password_hash) : await bcrypt.compare(parsed.data.password, "$2a$10$invalid.invalid.invalid.invalid.invalid.invalid.invalid.invalid");
    if (!valid || !admin) return respondError(res, 401, "Email or password is incorrect.");
    const token = jwt.sign({ id: admin.id, email: admin.email }, secret, { expiresIn: "8h" });
    res.cookie(cookieName, token, { ...tokenOptions, maxAge: 8 * 60 * 60 * 1000 });
    res.json({ admin: { email: admin.email } });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/logout", (_req, res) => {
  res.clearCookie(cookieName, tokenOptions);
  res.status(204).end();
});

app.get("/api/auth/me", authenticated, (req, res) => res.json({ admin: { email: req.admin.email } }));

app.get("/api/track/:trackingNumber", trackingLimiter, (req, res) => {
  const trackingNumber = req.params.trackingNumber.trim().toUpperCase();
  if (!trackingNumberSchema(trackingNumber)) return respondError(res, 400, "Enter a valid tracking number.");
  const shipment = get("SELECT * FROM shipments WHERE tracking_number = ?", [trackingNumber]);
  if (!shipment) return respondError(res, 404, "We couldn't find a shipment with that tracking number.");
  const events = all(
    "SELECT status, description, location, occurred_at AS occurredAt FROM tracking_events WHERE shipment_id = ? ORDER BY occurred_at DESC, id DESC",
    [shipment.id]
  );
  const parcels = shipmentParcels(shipment.id);
  res.json({
    trackingNumber: shipment.tracking_number,
    referenceNumber: shipment.reference_number,
    shipmentType: shipment.shipment_type,
    shippingMethod: shipment.shipping_method,
    priority: Boolean(shipment.priority),
    parcels,
    totalParcelWeight: parcels.reduce((sum, parcel) => sum + (Number(parcel.weight) || 0), 0),
    status: shipment.status,
    statusDescription: STATUS_DESCRIPTIONS[shipment.status] || "Shipment status is being updated.",
    origin: [shipment.origin_city, shipment.origin_country].filter(Boolean).join(", "),
    destination: [shipment.destination_city, shipment.destination_country].filter(Boolean).join(", "),
    service: shipment.service,
    estimatedDelivery: shipment.estimated_delivery,
    currentLocation: shipment.current_location,
    createdAt: shipment.created_at,
    updatedAt: shipment.updated_at,
    events
  });
});

app.use("/api/admin", authenticated);

app.get("/api/admin/dashboard", (_req, res) => {
  const counts = all("SELECT status, COUNT(*) AS count FROM shipments GROUP BY status");
  const byStatus = Object.fromEntries(counts.map((row) => [row.status, row.count]));
  const total = counts.reduce((sum, row) => sum + row.count, 0);
  const delayed = get(
    `SELECT COUNT(*) AS count FROM shipments
     WHERE status IN ('On Hold', 'Delivery Attempt Failed')
        OR (estimated_delivery <> '' AND estimated_delivery < date('now') AND status NOT IN ('Delivered', 'Cancelled'))`
  );
  const activity = all(`SELECT e.id, e.status, e.description, e.location, e.occurred_at AS occurredAt,
      s.id AS shipmentId, s.tracking_number AS trackingNumber
    FROM tracking_events e
    JOIN shipments s ON s.id = e.shipment_id
    ORDER BY e.occurred_at DESC, e.id DESC
    LIMIT 6`);
  res.json({
    stats: {
      total,
      delivered: byStatus.Delivered || 0,
      inTransit: (byStatus["In Transit"] || 0) + (byStatus["Arrived at Facility"] || 0) + (byStatus["Customs Clearance"] || 0) + (byStatus["Out for Delivery"] || 0),
      pending: (byStatus["Shipment Registered"] || 0) + (byStatus["Parcel Received"] || 0) + (byStatus.Processing || 0),
      delayed: delayed.count
    },
    recent: adminShipments(all("SELECT * FROM shipments ORDER BY updated_at DESC LIMIT 6")),
    activity
  });
});

app.get("/api/admin/shipments", (req, res) => {
  const query = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
  const status = typeof req.query.status === "string" && STATUSES.includes(req.query.status) ? req.query.status : "";
  const from = req.query.from === undefined ? "" : req.query.from;
  const to = req.query.to === undefined ? "" : req.query.to;
  if (typeof from !== "string" || typeof to !== "string" || (from && !validDateOnly(from)) || (to && !validDateOnly(to))) {
    return respondError(res, 400, "Enter valid shipment date filters.");
  }
  if (from && to && from > to) return respondError(res, 400, "Start date must be on or before end date.");
  const rows = all(
    `SELECT * FROM shipments
     WHERE (? = '' OR status = ?)
       AND (? = '' OR tracking_number LIKE ? OR reference_number LIKE ? OR sender_name LIKE ? OR recipient_name LIKE ? OR origin_city LIKE ? OR destination_city LIKE ?)
       AND (? = '' OR date(created_at) >= ?)
       AND (? = '' OR date(created_at) <= ?)
     ORDER BY updated_at DESC`,
    [status, status, query, `%${query}%`, `%${query}%`, `%${query}%`, `%${query}%`, `%${query}%`, `%${query}%`,
      from, from, to, to]
  );
  res.json({ shipments: adminShipments(rows) });
});

app.post("/api/admin/shipments", (req, res) => {
  const parsed = shipmentSchema.safeParse(req.body);
  if (!parsed.success) return respondError(res, 400, parsed.error.issues[0]?.message || "Check the shipment details.");
  res.status(201).json({ shipment: adminShipment(insertShipment(parsed.data)) });
});

app.put("/api/admin/shipments/:id", (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return respondError(res, 400, "Invalid shipment.");
  const parsed = shipmentUpdateSchema.safeParse(req.body);
  if (!parsed.success) return respondError(res, 400, parsed.error.issues[0]?.message || "Check the shipment details.");
  const current = shipmentById(id);
  if (!current) return respondError(res, 404, "Shipment not found.");
  const input = parsed.data;
  const parcels = input.parcels;
  const firstParcel = parcels?.[0];
  const legacyParcelChanged = input.parcelDescription !== current.parcel_description || input.parcelWeight !== current.parcel_weight;
  const now = new Date().toISOString();
  run(`UPDATE shipments SET sender_name = ?, sender_email = ?, sender_phone = ?, sender_address = ?, sender_city = ?, sender_country = ?,
    recipient_name = ?, recipient_email = ?, recipient_phone = ?, recipient_address = ?, recipient_city = ?, recipient_country = ?,
    origin_city = ?, origin_country = ?, destination_city = ?, destination_country = ?, parcel_description = ?, parcel_weight = ?,
    shipment_type = ?, shipping_method = ?, priority = ?, service = ?, estimated_delivery = ?, current_location = ?,
    status = ?, internal_notes = ?, updated_at = ? WHERE id = ?`,
  [input.senderName, input.senderEmail, input.senderPhone, input.senderAddress, input.senderCity, input.senderCountry,
    input.recipientName, input.recipientEmail, input.recipientPhone, input.recipientAddress, input.recipientCity, input.recipientCountry,
    input.originCity, input.originCountry, input.destinationCity, input.destinationCountry,
    firstParcel?.description ?? input.parcelDescription, firstParcel?.weight ?? input.parcelWeight,
    input.shipmentType, input.shippingMethod, input.priority ? 1 : 0, input.service, input.estimatedDelivery,
    input.currentLocation, input.status, input.internalNotes, now, id]);
  if (parcels) replaceShipmentParcels(id, parcels);
  else if (legacyParcelChanged) updateFirstShipmentParcel(id, input.parcelDescription, input.parcelWeight);
  if (input.status !== current.status || input.currentLocation !== current.current_location || input.eventDescription) {
    run("INSERT INTO tracking_events (shipment_id, status, description, location, occurred_at) VALUES (?, ?, ?, ?, ?)",
      [id, input.status, input.eventDescription || input.status, input.currentLocation, input.eventOccurredAt || now]);
  }
  persist();
  res.json({ shipment: adminShipment(shipmentById(id)) });
});

app.delete("/api/admin/shipments/:id", (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return respondError(res, 400, "Invalid shipment.");
  if (!shipmentById(id)) return respondError(res, 404, "Shipment not found.");
  run("DELETE FROM shipments WHERE id = ?", [id]);
  persist();
  res.status(204).end();
});

app.get("/api/admin/shipments/:id/events", (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || !shipmentById(id)) return respondError(res, 404, "Shipment not found.");
  res.json({ events: all("SELECT id, status, description, location, occurred_at AS occurredAt FROM tracking_events WHERE shipment_id = ? ORDER BY occurred_at DESC, id DESC", [id]) });
});

app.post("/api/admin/shipments/:id/events", (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1 || !shipmentById(id)) return respondError(res, 404, "Shipment not found.");
  const parsed = eventSchema.safeParse(req.body);
  if (!parsed.success) return respondError(res, 400, parsed.error.issues[0]?.message || "Check the tracking event.");
  const event = parsed.data;
  run("INSERT INTO tracking_events (shipment_id, status, description, location, occurred_at) VALUES (?, ?, ?, ?, ?)",
    [id, event.status, event.description, event.location, event.occurredAt]);
  run("UPDATE shipments SET status = ?, current_location = ?, updated_at = ? WHERE id = ?",
    [event.status, event.location, new Date().toISOString(), id]);
  persist();
  res.status(201).json({ ok: true });
});

app.use("/api", (_req, res) => respondError(res, 404, "API endpoint not found."));

if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get(/^(?!\/api(?:\/|$)).*/, (_req, res, next) => {
    res.sendFile(path.join(clientDist, "index.html"), (error) => {
      if (error) next(error);
    });
  });
}

app.use((error, _req, res, _next) => {
  if (error instanceof SyntaxError && "body" in error) {
    return respondError(res, 400, "Request body must be valid JSON.");
  }
  if (error?.type === "entity.too.large") {
    return respondError(res, 413, "Request body is too large.");
  }
  console.error("Request failed:", error.message);
  if (res.headersSent) return;
  res.status(500).json({ error: "Something went wrong. Please try again." });
});

await initializeDatabase();
if (process.env.NODE_ENV !== "production" && !get("SELECT id FROM shipments LIMIT 1")) {
  const now = new Date();
  const recent = (days, hours = 0) => new Date(now.getTime() - (days * 24 + hours) * 60 * 60 * 1000).toISOString();
  const deliveryDate = (days) => new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const demoShipments = [
    {
      tracking: "SW-12AB34-CD56", sender: "Morgan Lee", senderEmail: "morgan@example.test", recipient: "Jordan Kim",
      recipientEmail: "jordan@example.test", origin: "Douala, Cameroon", destination: "Yaounde, Cameroon",
      service: "Express delivery", eta: deliveryDate(2), location: "Douala Sorting Centre", status: "In Transit",
      events: [
        ["Shipment Registered", "Shipment details received", "Douala, Cameroon", recent(2, 4)],
        ["Parcel Received", "Parcel accepted at origin facility", "Douala Collection Centre", recent(2)],
        ["In Transit", "Parcel departed the sorting centre", "Douala Sorting Centre", recent(0, 3)]
      ]
    },
    {
      tracking: "SW-6F93A2-884C", sender: "Avery Njoroge", senderEmail: "avery@example.test", recipient: "Sam Okafor",
      recipientEmail: "sam@example.test", origin: "Bafoussam, Cameroon", destination: "Yaounde, Cameroon",
      service: "Standard delivery", eta: deliveryDate(-1), location: "Yaounde, Cameroon", status: "Delivered",
      events: [
        ["Shipment Registered", "Shipment details received", "Bafoussam, Cameroon", recent(4)],
        ["In Transit", "Parcel departed the origin facility", "Bafoussam Sorting Centre", recent(3)],
        ["Out for Delivery", "Parcel is with the local delivery team", "Yaounde Delivery Centre", recent(1, 2)],
        ["Delivered", "Parcel handed over at destination", "Yaounde, Cameroon", recent(1)]
      ]
    },
    {
      tracking: "SW-8CD741-A2F0", sender: "Taylor Mensah", senderEmail: "taylor@example.test", recipient: "Casey Bello",
      recipientEmail: "casey@example.test", origin: "Kribi, Cameroon", destination: "Douala, Cameroon",
      service: "Standard delivery", eta: deliveryDate(3), location: "Kribi Collection Centre", status: "Shipment Registered",
      events: [["Shipment Registered", "Shipment details received", "Kribi Collection Centre", recent(0, 2)]]
    }
  ];
  for (const item of demoShipments) {
    const createdAt = item.events[0][3];
    run(`INSERT INTO shipments
      (tracking_number, sender_name, sender_email, recipient_name, recipient_email, origin_city, destination_city, service, estimated_delivery, current_location, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [item.tracking, item.sender, item.senderEmail, item.recipient, item.recipientEmail, item.origin, item.destination, item.service, item.eta, item.location, item.status, createdAt, item.events[item.events.length - 1][3]]);
    const shipment = get("SELECT id FROM shipments WHERE tracking_number = ?", [item.tracking]);
    replaceShipmentParcels(shipment.id, [{ description: "Parcel", weight: 0 }]);
    for (const [status, description, location, occurredAt] of item.events) {
      run("INSERT INTO tracking_events (shipment_id, status, description, location, occurred_at) VALUES (?, ?, ?, ?, ?)",
        [shipment.id, status, description, location, occurredAt]);
    }
  }
  persist();
}

const existingAdmins = get("SELECT COUNT(*) AS count FROM administrators").count;
if (!existingAdmins) {
  if (isProduction && (!configuredAdminEmail || !configuredAdminPassword)) {
    throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD before initializing the production administrator.");
  }
  const email = configuredAdminEmail || "admin@swifttrack.local";
  if (!z.string().email().safeParse(email).success) {
    throw new Error("ADMIN_EMAIL must be a valid email address.");
  }
  const password = configuredAdminPassword || crypto.randomBytes(18).toString("base64url");
  if (password.length < 12) throw new Error("ADMIN_PASSWORD must contain at least 12 characters.");
  run("INSERT INTO administrators (email, password_hash) VALUES (?, ?)", [email, await bcrypt.hash(password, 12)]);
  persist();
  console.log(`Initial administrator: ${email}`);
  if (!process.env.ADMIN_PASSWORD) console.log(`One-time administrator password: ${password}`);
}

const host = process.env.HOST || (isProduction ? "0.0.0.0" : "127.0.0.1");
app.listen(port, host, () => console.log(`SwiftTrack API listening on http://${host}:${port}`));
