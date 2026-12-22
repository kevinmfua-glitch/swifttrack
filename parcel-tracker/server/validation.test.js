import test from "node:test";
import assert from "node:assert/strict";
import { eventSchema, shipmentSchema, shipmentUpdateSchema, trackingNumberSchema } from "./validation.js";

const shipment = {
  senderName: "Morgan Lee",
  senderEmail: "morgan@example.com",
  senderPhone: "+237 690 000 111",
  senderAddress: "12 Rue des Fleurs",
  senderCity: "Douala",
  senderCountry: "Cameroon",
  recipientName: "Jordan Kim",
  recipientEmail: "",
  recipientPhone: "+237 690 000 222",
  recipientAddress: "4 Avenue de la Paix",
  recipientCity: "Yaounde",
  recipientCountry: "Cameroon",
  originCity: "Douala",
  originCountry: "Cameroon",
  destinationCity: "Yaounde",
  destinationCountry: "Cameroon",
  parcelDescription: "Books",
  parcelWeight: 1.5,
  service: "Express",
  estimatedDelivery: "2026-12-01",
  currentLocation: "Douala sorting centre",
  status: "In Transit",
  internalNotes: ""
};

test("shipment validation requires complete shipment, contact, and parcel details", () => {
  assert.equal(shipmentSchema.safeParse(shipment).success, true);
  assert.equal(shipmentSchema.safeParse({ ...shipment, status: "Teleporting" }).success, false);
  assert.equal(shipmentSchema.safeParse({ ...shipment, recipientName: "" }).success, false);
  assert.equal(shipmentSchema.safeParse({ ...shipment, senderEmail: "not-an-email" }).success, false);
  assert.equal(shipmentSchema.safeParse({ ...shipment, estimatedDelivery: "2026-02-31" }).success, false);
  assert.equal(shipmentSchema.safeParse({ ...shipment, senderPhone: "call me" }).success, false);
  assert.equal(shipmentSchema.safeParse({ ...shipment, recipientPhone: "123" }).success, false);
  assert.equal(shipmentSchema.safeParse({ ...shipment, parcelWeight: 0 }).success, false);
  assert.equal(shipmentSchema.safeParse({ ...shipment, parcelWeight: 1001 }).success, false);
  assert.equal(shipmentSchema.safeParse({ ...shipment, estimatedDelivery: "" }).success, false);
  assert.equal(shipmentSchema.safeParse({ ...shipment, senderAddress: "" }).success, false);
});

test("shipment data validates optional type, transport, priority, dimensions, and multiple parcels", () => {
  const withParcels = {
    ...shipment,
    shipmentType: "Freight",
    shippingMethod: "Air",
    priority: true,
    parcels: [
      { description: "Books", weight: 2, lengthCm: 30, widthCm: 20, heightCm: 10 },
      { description: "Documents", weight: 0.5 }
    ]
  };
  assert.equal(shipmentSchema.safeParse(withParcels).success, true);
  assert.equal(shipmentSchema.safeParse({ ...withParcels, shipmentType: "Unknown" }).success, false);
  assert.equal(shipmentSchema.safeParse({ ...withParcels, shippingMethod: "Teleport" }).success, false);
  assert.equal(shipmentSchema.safeParse({ ...withParcels, priority: "yes" }).success, false);
  assert.equal(shipmentSchema.safeParse({ ...withParcels, parcels: [{ description: "Books", weight: 1, lengthCm: 0 }] }).success, false);
  assert.equal(shipmentSchema.safeParse({ ...withParcels, parcels: [] }).success, false);
});

test("shipment edits preserve legacy records that predate extended contact fields", () => {
  const legacyRecord = {
    ...shipment,
    senderPhone: "",
    senderAddress: "",
    senderCity: "",
    senderCountry: "",
    recipientPhone: "",
    recipientAddress: "",
    recipientCity: "",
    recipientCountry: "",
    originCountry: "",
    destinationCountry: "",
    parcelDescription: "",
    parcelWeight: 0,
    estimatedDelivery: ""
  };
  assert.equal(shipmentUpdateSchema.safeParse(legacyRecord).success, true);
});

test("tracking number validation accepts generated format and rejects malformed input", () => {
  assert.equal(trackingNumberSchema("SW-A1B2C3-FA98"), true);
  assert.equal(trackingNumberSchema("ST-2026-8F42K9"), true);
  assert.equal(trackingNumberSchema("1' OR 1=1 --"), false);
});

test("tracking event requires an offset-aware timestamp", () => {
  const event = { status: "In Transit", description: "On the road", location: "Douala", occurredAt: "2026-11-27T09:00:00.000Z" };
  assert.equal(eventSchema.safeParse(event).success, true);
  assert.equal(eventSchema.safeParse({ ...event, occurredAt: "yesterday" }).success, false);
});
