import { z } from "zod";

export const STATUSES = [
  "Shipment Registered",
  "Parcel Received",
  "Processing",
  "In Transit",
  "Arrived at Facility",
  "Customs Clearance",
  "Out for Delivery",
  "Delivered",
  "Delivery Attempt Failed",
  "On Hold",
  "Cancelled"
];

export const STATUS_DESCRIPTIONS = {
  "Shipment Registered": "Shipment details have been recorded and are being prepared for dispatch.",
  "Parcel Received": "The parcel has been received at the origin facility.",
  Processing: "The parcel is being processed at a SwiftTrack facility.",
  "In Transit": "The parcel is moving between facilities toward its destination.",
  "Arrived at Facility": "The parcel has arrived at a sorting or destination facility.",
  "Customs Clearance": "The parcel is being reviewed by customs.",
  "Out for Delivery": "The parcel is with the local delivery team.",
  Delivered: "The parcel has been marked as delivered.",
  "Delivery Attempt Failed": "A delivery attempt could not be completed. Contact the sender for next steps.",
  "On Hold": "Movement is temporarily paused while the shipment is reviewed.",
  Cancelled: "This shipment has been cancelled."
};

const shortText = z.string().trim().min(1).max(120);
const address = z.string().trim().min(1).max(300);
const email = z.string().trim().email().max(254).or(z.literal(""));
const phone = z.string().trim().min(7).max(25).regex(/^[+0-9().\-\s]+$/, "Enter a valid phone number.");
const notes = z.string().trim().max(2000).default("");
const dimension = z.number().finite().positive().max(1000);
const parcel = z.object({
  description: z.string().trim().min(1).max(500),
  weight: z.number().finite().positive().max(1000),
  lengthCm: dimension.optional(),
  widthCm: dimension.optional(),
  heightCm: dimension.optional()
});
const parcelUpdate = parcel.extend({
  weight: z.number().finite().min(0).max(1000),
  lengthCm: z.number().finite().min(0).max(1000).optional(),
  widthCm: z.number().finite().min(0).max(1000).optional(),
  heightCm: z.number().finite().min(0).max(1000).optional()
});
const deliveryDate = z.string().trim().refine((value) => {
  if (value === "") return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}, "Enter a valid delivery date.");
const date = deliveryDate.refine((value) => value !== "", "Estimated delivery date is required.");

export const shipmentSchema = z.object({
  senderName: shortText,
  senderEmail: email,
  senderPhone: phone,
  senderAddress: address,
  senderCity: shortText,
  senderCountry: shortText,
  recipientName: shortText,
  recipientEmail: email,
  recipientPhone: phone,
  recipientAddress: address,
  recipientCity: shortText,
  recipientCountry: shortText,
  originCity: shortText,
  originCountry: shortText,
  destinationCity: shortText,
  destinationCountry: shortText,
  parcelDescription: z.string().trim().min(1).max(500),
  parcelWeight: z.number().finite().positive().max(1000),
  parcels: z.array(parcel).min(1).max(50).optional(),
  referenceNumber: z.string().trim().max(40).optional(),
  shipmentType: z.enum(["Document", "Parcel", "Freight"]).default("Parcel"),
  shippingMethod: z.enum(["Road", "Air", "Sea", "Rail"]).default("Road"),
  priority: z.boolean().default(false),
  service: shortText,
  estimatedDelivery: date,
  currentLocation: shortText,
  status: z.enum(STATUSES),
  internalNotes: notes
});

export const shipmentUpdateSchema = shipmentSchema.extend({
  senderPhone: z.union([phone, z.literal("")]).default(""),
  senderAddress: z.string().trim().max(300).default(""),
  senderCity: z.string().trim().max(120).default(""),
  senderCountry: z.string().trim().max(120).default(""),
  recipientPhone: z.union([phone, z.literal("")]).default(""),
  recipientAddress: z.string().trim().max(300).default(""),
  recipientCity: z.string().trim().max(120).default(""),
  recipientCountry: z.string().trim().max(120).default(""),
  originCountry: z.string().trim().max(120).default(""),
  destinationCountry: z.string().trim().max(120).default(""),
  parcelDescription: z.string().trim().max(500).default(""),
  parcelWeight: z.number().finite().min(0).max(1000).default(0),
  parcels: z.array(parcelUpdate).min(1).max(50).optional(),
  estimatedDelivery: deliveryDate,
  internalNotes: notes,
  eventDescription: z.string().trim().max(500).optional(),
  eventOccurredAt: z.string().datetime({ offset: true }).optional()
});

export const eventSchema = z.object({
  status: z.enum(STATUSES),
  description: z.string().trim().min(1).max(500),
  location: shortText,
  occurredAt: z.string().datetime({ offset: true })
});

export function trackingNumberSchema(value) {
  return typeof value === "string" && /^[A-Z0-9-]{5,32}$/i.test(value.trim());
}
