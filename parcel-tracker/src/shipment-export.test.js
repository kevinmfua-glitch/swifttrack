import assert from "node:assert/strict";
import test from "node:test";
import { shipmentsToCsv } from "./shipment-export.js";

test("shipment CSV includes persisted shipment fields and escapes spreadsheet formulas", () => {
  const csv = shipmentsToCsv([{
    referenceNumber: "SR-2026-AB12CD",
    trackingNumber: "ST-2026-AB12CD",
    shipmentType: "Parcel",
    priority: true,
    recipientName: '=HYPERLINK("unsafe")',
    originCity: "Douala",
    originCountry: "Cameroon",
    destinationCity: "Yaounde",
    destinationCountry: "Cameroon",
    status: "In Transit",
    shippingMethod: "Air",
    parcels: [{ description: 'Books, "A"' }],
    totalParcelWeight: 2.5,
    createdAt: "2026-12-01T10:00:00.000Z",
    estimatedDelivery: "2026-12-05"
  }]);

  assert.match(csv, /^"Reference number","Tracking number"/);
  assert.ok(csv.includes(`"'=HYPERLINK(""unsafe"")"`));
  assert.ok(csv.includes('"Books, ""A"""'));
  assert.ok(csv.includes('"2.5"'));
});

test("empty shipment export still has a CSV header", () => {
  assert.match(shipmentsToCsv([]), /^"Reference number","Tracking number"/);
  assert.equal(shipmentsToCsv([]).split("\r\n").length, 1);
});
