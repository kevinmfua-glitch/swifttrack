function csvCell(value) {
  const text = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function shipmentsToCsv(shipments) {
  const rows = [
    ["Reference number", "Tracking number", "Shipment type", "Priority", "Recipient", "Origin", "Destination", "Status", "Shipping method", "Parcels", "Total weight (kg)", "Created", "Estimated delivery"],
    ...shipments.map((shipment) => [
      shipment.referenceNumber,
      shipment.trackingNumber,
      shipment.shipmentType,
      shipment.priority ? "Priority" : "Standard",
      shipment.recipientName,
      [shipment.originCity, shipment.originCountry].filter(Boolean).join(", "),
      [shipment.destinationCity, shipment.destinationCountry].filter(Boolean).join(", "),
      shipment.status,
      shipment.shippingMethod,
      (shipment.parcels || []).map((parcel) => parcel.description).join("; "),
      shipment.totalParcelWeight ?? shipment.parcelWeight,
      shipment.createdAt,
      shipment.estimatedDelivery
    ])
  ];
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}
