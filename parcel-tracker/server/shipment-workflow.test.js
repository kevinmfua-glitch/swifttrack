import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import initSqlJs from "sql.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function availablePort() {
  const listener = createServer();
  await new Promise((resolve, reject) => {
    listener.once("error", reject);
    listener.listen(0, "127.0.0.1", resolve);
  });
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function waitForServer(server, url) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`Test server exited with code ${server.exitCode}.`);
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      await wait(100);
    }
  }
  throw new Error("Test server did not become ready.");
}

test("shipment creation, event history, public tracking, and deletion work end to end", { timeout: 30000 }, async (t) => {
  const testDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "swifttrack-workflow-"));
  const databasePath = path.join(testDirectory, "swifttrack.sqlite");
  const port = await availablePort();
  const baseUrl = `http://127.0.0.1:${port}/api`;
  const email = "workflow-test@swifttrack.local";
  const password = "Workflow-Test-Password-9281!";
  const server = spawn(process.execPath, [path.join(root, "server", "index.js")], {
    cwd: root,
    env: {
      ...process.env,
      NODE_ENV: "test",
      PORT: String(port),
      JWT_SECRET: "workflow-test-secret-that-is-long-enough-123456",
      ADMIN_EMAIL: email,
      ADMIN_PASSWORD: password,
      SQLITE_DATABASE_PATH: databasePath
    },
    stdio: "ignore"
  });
  t.after(async () => {
    if (server.exitCode === null) {
      const exited = new Promise((resolve) => server.once("exit", resolve));
      server.kill();
      await Promise.race([exited, wait(3000)]);
    }
    fs.rmSync(testDirectory, { recursive: true, force: true });
  });

  await waitForServer(server, `${baseUrl}/health`);
  const invalidJson = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{"
  });
  assert.equal(invalidJson.status, 400);

  const invalidLogin = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "not-an-email", password: "wrong-password" })
  });
  assert.equal(invalidLogin.status, 400);

  const incorrectLogin = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "incorrect-password" })
  });
  assert.equal(incorrectLogin.status, 401);

  const unauthorizedDashboard = await fetch(`${baseUrl}/admin/dashboard`);
  assert.equal(unauthorizedDashboard.status, 401);

  const unauthorizedCreate = await fetch(`${baseUrl}/admin/shipments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({})
  });
  assert.equal(unauthorizedCreate.status, 401);

  const malformedTracking = await fetch(`${baseUrl}/track/${encodeURIComponent("1' OR 1=1 --")}`);
  assert.equal(malformedTracking.status, 400);
  const unknownTracking = await fetch(`${baseUrl}/track/ST-${new Date().getFullYear()}-AAAAAA`);
  assert.equal(unknownTracking.status, 404);

  const login = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password })
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);

  const payload = {
    senderName: "Workflow Sender",
    senderEmail: "sender@example.test",
    senderPhone: "+1 202 555 0135",
    senderAddress: "1 Sender Street",
    senderCity: "Origin City",
    senderCountry: "Origin Country",
    recipientName: "Workflow Recipient",
    recipientEmail: "recipient@example.test",
    recipientPhone: "+1 202 555 0184",
    recipientAddress: "2 Recipient Avenue",
    recipientCity: "Destination City",
    recipientCountry: "Destination Country",
    originCity: "Origin City",
    originCountry: "Origin Country",
    destinationCity: "Destination City",
    destinationCountry: "Destination Country",
    parcelDescription: "Workflow test parcel",
    parcelWeight: 2.5,
    shipmentType: "Freight",
    shippingMethod: "Air",
    priority: true,
    parcels: [
      { description: "Books", weight: 2.5, lengthCm: 30, widthCm: 20, heightCm: 10 },
      { description: "Documents", weight: 1.25 }
    ],
    service: "Express delivery",
    estimatedDelivery: "2030-10-10",
    currentLocation: "Origin Facility",
    status: "Shipment Registered",
    internalNotes: "Private workflow test note"
  };
  const adminRequest = (url, options = {}) => fetch(`${baseUrl}${url}`, {
    ...options,
    headers: {
      Cookie: cookie,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers
    }
  });

  const profile = await adminRequest("/auth/me");
  assert.equal(profile.status, 200);
  assert.equal((await profile.json()).admin.email, email);

  const invalidCreate = await adminRequest("/admin/shipments", {
    method: "POST",
    body: JSON.stringify({})
  });
  assert.equal(invalidCreate.status, 400);

  const dashboard = await adminRequest("/admin/dashboard");
  assert.equal(dashboard.status, 200);
  const { stats } = await dashboard.json();
  const initialList = await adminRequest("/admin/shipments");
  assert.equal(initialList.status, 200);
  assert.equal(stats.total, (await initialList.json()).shipments.length);

  const createdResponse = await adminRequest("/admin/shipments", {
    method: "POST",
    body: JSON.stringify(payload)
  });
  assert.equal(createdResponse.status, 201);
  const { shipment } = await createdResponse.json();
  assert.match(shipment.trackingNumber, new RegExp(`^ST-${new Date().getFullYear()}-[A-HJ-NP-Z2-9]{6}$`));
  assert.match(shipment.referenceNumber, new RegExp(`^SR-${new Date().getFullYear()}-[A-F0-9]{6}$`));
  assert.equal(shipment.shipmentType, "Freight");
  assert.equal(shipment.shippingMethod, "Air");
  assert.equal(shipment.priority, true);
  assert.equal(shipment.parcels.length, 2);
  assert.equal(shipment.totalParcelWeight, 3.75);
  assert.equal(shipment.parcels[0].lengthCm, 30);
  const updatedDashboard = await adminRequest("/admin/dashboard");
  assert.ok((await updatedDashboard.json()).activity.some((event) => event.trackingNumber === shipment.trackingNumber));

  const duplicateNumberAttempt = await adminRequest("/admin/shipments", {
    method: "POST",
    body: JSON.stringify({ ...payload, trackingNumber: shipment.trackingNumber })
  });
  assert.equal(duplicateNumberAttempt.status, 201);
  const { shipment: secondShipment } = await duplicateNumberAttempt.json();
  assert.notEqual(secondShipment.trackingNumber, shipment.trackingNumber);

  const initialTracking = await fetch(`${baseUrl}/track/${shipment.trackingNumber}`);
  assert.equal(initialTracking.status, 200);
  const initialData = await initialTracking.json();
  assert.equal(initialData.status, "Shipment Registered");
  assert.equal(initialData.statusDescription, "Shipment details have been recorded and are being prepared for dispatch.");
  assert.equal(initialData.referenceNumber, shipment.referenceNumber);
  assert.equal(initialData.parcels.length, 2);
  assert.equal(initialData.totalParcelWeight, 3.75);
  assert.equal(initialData.events.length, 1);
  for (const privateField of ["senderName", "senderEmail", "senderPhone", "senderAddress", "recipientName", "recipientEmail", "recipientPhone", "recipientAddress", "internalNotes"]) {
    assert.equal(privateField in initialData, false, `${privateField} must remain private`);
  }

  const search = await adminRequest(`/admin/shipments?q=${encodeURIComponent(shipment.trackingNumber)}`);
  assert.equal(search.status, 200);
  assert.equal((await search.json()).shipments[0].trackingNumber, shipment.trackingNumber);

  const recipientSearch = await adminRequest(`/admin/shipments?q=${encodeURIComponent("Workflow Recipient")}`);
  assert.ok((await recipientSearch.json()).shipments.some((record) => record.trackingNumber === shipment.trackingNumber));
  const referenceSearch = await adminRequest(`/admin/shipments?q=${encodeURIComponent(shipment.referenceNumber)}`);
  assert.ok((await referenceSearch.json()).shipments.some((record) => record.trackingNumber === shipment.trackingNumber));

  const statusFilter = await adminRequest("/admin/shipments?status=Shipment%20Registered");
  assert.equal(statusFilter.status, 200);
  assert.ok((await statusFilter.json()).shipments.some((record) => record.trackingNumber === shipment.trackingNumber));
  const dateFilter = await adminRequest(`/admin/shipments?from=${shipment.createdAt.slice(0, 10)}&to=${shipment.createdAt.slice(0, 10)}`);
  assert.ok((await dateFilter.json()).shipments.some((record) => record.trackingNumber === shipment.trackingNumber));
  assert.equal((await adminRequest("/admin/shipments?from=2026-02-31")).status, 400);
  assert.equal((await adminRequest("/admin/shipments?from=2026-12-02&to=2026-12-01")).status, 400);

  const invalidId = await adminRequest("/admin/shipments/not-a-number", {
    method: "PUT",
    body: JSON.stringify(payload)
  });
  assert.equal(invalidId.status, 400);
  const missingShipment = await adminRequest("/admin/shipments/999999", {
    method: "PUT",
    body: JSON.stringify(payload)
  });
  assert.equal(missingShipment.status, 404);

  const invalidEvent = await adminRequest(`/admin/shipments/${shipment.id}/events`, {
    method: "POST",
    body: JSON.stringify({ status: "Teleporting", description: "", location: "", occurredAt: "yesterday" })
  });
  assert.equal(invalidEvent.status, 400);

  const updatedPayload = {
    ...payload,
    status: "In Transit",
    currentLocation: "Central Sorting Facility",
    estimatedDelivery: "2030-10-12",
    internalNotes: "Updated private workflow note",
    eventDescription: "Parcel departed the origin facility",
    eventOccurredAt: new Date().toISOString(),
    parcels: [
      { description: "Repacked books", weight: 1.25, lengthCm: 32, widthCm: 21, heightCm: 11 },
      { description: "Documents", weight: 1 }
    ]
  };
  const update = await adminRequest(`/admin/shipments/${shipment.id}`, {
    method: "PUT",
    body: JSON.stringify(updatedPayload)
  });
  assert.equal(update.status, 200);
  const updatedShipment = (await update.json()).shipment;
  assert.equal(updatedShipment.internalNotes, "Updated private workflow note");
  assert.equal(updatedShipment.estimatedDelivery, "2030-10-12");
  assert.equal(updatedShipment.parcels.length, 2);
  assert.equal(updatedShipment.parcels[0].description, "Repacked books");
  assert.equal(updatedShipment.totalParcelWeight, 2.25);
  assert.equal(updatedShipment.parcels[0].lengthCm, 32);

  const eventUpdate = await adminRequest(`/admin/shipments/${shipment.id}/events`, {
    method: "POST",
    body: JSON.stringify({
      status: "Out for Delivery",
      description: "Parcel handed to the local delivery team",
      location: "Destination Facility",
      occurredAt: new Date().toISOString()
    })
  });
  assert.equal(eventUpdate.status, 201);

  const eventsResponse = await adminRequest(`/admin/shipments/${shipment.id}/events`);
  const { events } = await eventsResponse.json();
  assert.equal(eventsResponse.status, 200);
  assert.equal(events.length, 3);
  assert.ok(events.some((event) => event.status === "Shipment Registered"));
  assert.ok(events.some((event) => event.description === "Parcel departed the origin facility"));
  assert.ok(events.some((event) => event.description === "Parcel handed to the local delivery team"));

  const publicTracking = await fetch(`${baseUrl}/track/${shipment.trackingNumber}`);
  const publicData = await publicTracking.json();
  assert.equal(publicData.status, "Out for Delivery");
  assert.equal(publicData.currentLocation, "Destination Facility");
  assert.equal(publicData.estimatedDelivery, "2030-10-12");
  assert.equal(publicData.statusDescription, "The parcel is with the local delivery team.");
  assert.equal(publicData.totalParcelWeight, 2.25);
  assert.ok(publicData.events.some((event) => event.description === "Parcel departed the origin facility"));

  const { parcels: _parcels, ...legacyPayload } = payload;
  const legacyClientUpdate = await adminRequest(`/admin/shipments/${shipment.id}`, {
    method: "PUT",
    body: JSON.stringify({
      ...legacyPayload,
      status: "Out for Delivery",
      currentLocation: "Destination Facility",
      estimatedDelivery: "2030-10-12",
      parcelDescription: "Legacy client package",
      parcelWeight: 4
    })
  });
  assert.equal(legacyClientUpdate.status, 200);
  const legacyUpdatedShipment = (await legacyClientUpdate.json()).shipment;
  assert.equal(legacyUpdatedShipment.parcels.length, 2);
  assert.equal(legacyUpdatedShipment.parcels[0].description, "Legacy client package");
  assert.equal(legacyUpdatedShipment.totalParcelWeight, 5);

  const deletion = await adminRequest(`/admin/shipments/${shipment.id}`, { method: "DELETE" });
  assert.equal(deletion.status, 204);
  const deletedTracking = await fetch(`${baseUrl}/track/${shipment.trackingNumber}`);
  assert.equal(deletedTracking.status, 404);
  const secondDeletion = await adminRequest(`/admin/shipments/${secondShipment.id}`, { method: "DELETE" });
  assert.equal(secondDeletion.status, 204);

  const SQL = await initSqlJs();
  const db = new SQL.Database(fs.readFileSync(databasePath));
  for (const id of [shipment.id, secondShipment.id]) {
    const statement = db.prepare("SELECT COUNT(*) AS count FROM tracking_events WHERE shipment_id = ?");
    statement.bind([id]);
    statement.step();
    assert.equal(statement.getAsObject().count, 0);
    statement.free();
  }
  db.close();

  const logout = await adminRequest("/auth/logout", { method: "POST" });
  assert.equal(logout.status, 204);
  assert.match(logout.headers.get("set-cookie") || "", /Max-Age=0|Expires=/i);
  const loggedOutProfile = await fetch(`${baseUrl}/auth/me`);
  assert.equal(loggedOutProfile.status, 401);

  let rateLimited = false;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const response = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: "incorrect-password" })
    });
    if (response.status === 429) {
      rateLimited = true;
      break;
    }
  }
  assert.equal(rateLimited, true);
});
