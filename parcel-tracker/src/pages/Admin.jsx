import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Bell,
  Box,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CirclePlus,
  Clock3,
  Copy,
  Download,
  Eye,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  PackageCheck,
  Pencil,
  Printer,
  Search,
  ShieldCheck,
  Trash2,
  Truck,
  X
} from "lucide-react";
import { ApiError, api, jsonRequest } from "../api.js";
import { shipmentsToCsv } from "../shipment-export.js";
import "./admin-dashboard.css";

const statusOptions = [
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

const statusTone = {
  "Shipment Registered": "pending",
  "Parcel Received": "pending",
  Processing: "processing",
  "In Transit": "transit",
  "Arrived at Facility": "transit",
  "Customs Clearance": "processing",
  "Out for Delivery": "outbound",
  Delivered: "delivered",
  "Delivery Attempt Failed": "delayed",
  "On Hold": "delayed",
  Cancelled: "cancelled"
};

const formatDate = (value) => {
  if (!value) return "—";
  const date = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};

const formatDateTime = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
};

const formatLocation = (city, country) => [city, country].filter(Boolean).join(", ") || "—";

function localDateTime() {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function localDateTimeFields() {
  const value = localDateTime();
  return { eventDate: value.slice(0, 10), eventTime: value.slice(11) };
}

function emptyShipmentForm() {
  return {
    referenceNumber: "",
    shipmentType: "Parcel",
    shippingMethod: "Road",
    priority: false,
    senderName: "",
    senderEmail: "",
    senderPhone: "",
    senderAddress: "",
    senderCity: "",
    senderCountry: "",
    recipientName: "",
    recipientEmail: "",
    recipientPhone: "",
    recipientAddress: "",
    recipientCity: "",
    recipientCountry: "",
    parcelDescription: "",
    parcelWeight: "",
    parcels: [{ description: "", weight: "", lengthCm: "", widthCm: "", heightCm: "" }],
    service: "Standard delivery",
    originCity: "",
    originCountry: "",
    destinationCity: "",
    destinationCountry: "",
    estimatedDelivery: "",
    currentLocation: "",
    status: "Shipment Registered",
    internalNotes: "",
    eventDescription: "",
    ...localDateTimeFields()
  };
}

function formFromShipment(shipment) {
  const parcels = shipment.parcels?.length ? shipment.parcels : [{
    description: shipment.parcelDescription || "",
    weight: shipment.parcelWeight ?? ""
  }];
  return {
    ...emptyShipmentForm(),
    ...shipment,
    parcels: parcels.map((parcel) => ({
      description: parcel.description || "",
      weight: parcel.weight === null || parcel.weight === undefined ? "" : String(parcel.weight),
      lengthCm: parcel.lengthCm === null || parcel.lengthCm === undefined ? "" : String(parcel.lengthCm),
      widthCm: parcel.widthCm === null || parcel.widthCm === undefined ? "" : String(parcel.widthCm),
      heightCm: parcel.heightCm === null || parcel.heightCm === undefined ? "" : String(parcel.heightCm)
    }))
  };
}

function StatusPill({ status }) {
  return <span className={`ops-status ops-status--${statusTone[status] || "default"}`}><i />{status}</span>;
}

function TextField({ label, name, value, onChange, type = "text", required = false, ...props }) {
  return <label className="ops-field"><span>{label}{required && <b>*</b>}</span><input type={type} name={name} value={value ?? ""} onChange={onChange} required={required} {...props} /></label>;
}

function SelectField({ label, name, value, onChange, options, required = false }) {
  return <label className="ops-field"><span>{label}{required && <b>*</b>}</span><span className="ops-select-wrap"><select name={name} value={value} onChange={onChange} required={required}>{options.map((option) => <option key={option.value ?? option} value={option.value ?? option}>{option.label ?? option}</option>)}</select><ChevronDown size={15} /></span></label>;
}

function TextAreaField({ label, name, value, onChange, required = false, maxLength }) {
  return <label className="ops-field ops-field--wide"><span>{label}{required && <b>*</b>}</span><textarea name={name} value={value ?? ""} onChange={onChange} required={required} maxLength={maxLength} rows="3" /></label>;
}

function ShipmentModal({ shipment, onClose, onSaved }) {
  const [form, setForm] = useState(() => shipment ? formFromShipment(shipment) : emptyShipmentForm());
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const requiredWhenCreating = (key) => !shipment || Boolean(shipment[key]);
  const hasEvent = Boolean(shipment) && (
    form.status !== shipment.status
    || form.currentLocation !== shipment.currentLocation
    || Boolean(form.eventDescription.trim())
  );

  function change(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  function changeParcel(index, field, value) {
    setForm((current) => ({
      ...current,
      parcels: current.parcels.map((parcel, parcelIndex) => parcelIndex === index ? { ...parcel, [field]: value } : parcel)
    }));
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const parcels = form.parcels.map((parcel) => ({
        description: parcel.description,
        weight: parcel.weight === "" ? 0 : Number(parcel.weight),
        ...(parcel.lengthCm !== "" ? { lengthCm: Number(parcel.lengthCm) } : {}),
        ...(parcel.widthCm !== "" ? { widthCm: Number(parcel.widthCm) } : {}),
        ...(parcel.heightCm !== "" ? { heightCm: Number(parcel.heightCm) } : {})
      }));
      const firstParcel = parcels[0];
      const payload = {
        ...form,
        priority: Boolean(form.priority),
        parcels,
        parcelDescription: firstParcel?.description || "",
        parcelWeight: firstParcel?.weight ?? 0
      };
      delete payload.eventDate;
      delete payload.eventTime;
      if (shipment) {
        if (hasEvent) {
          payload.eventDescription = form.eventDescription.trim();
          payload.eventOccurredAt = new Date(`${form.eventDate}T${form.eventTime}`).toISOString();
        } else {
          delete payload.eventDescription;
          delete payload.eventOccurredAt;
        }
      } else {
        delete payload.eventDescription;
        delete payload.eventOccurredAt;
      }
      const result = await api(
        shipment ? `/admin/shipments/${shipment.id}` : "/admin/shipments",
        jsonRequest(shipment ? "PUT" : "POST", payload)
      );
      onSaved(result.shipment, !shipment);
    } catch (requestError) {
      setError(requestError.message || "Unable to save this shipment.");
    } finally {
      setSaving(false);
    }
  }

  return <div className="ops-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="ops-modal ops-shipment-modal" role="dialog" aria-modal="true" aria-labelledby="shipment-modal-title">
      <div className="ops-modal-head">
        <div><span className="ops-overline">{shipment ? "SHIPMENT RECORD" : "NEW SHIPMENT"}</span><h2 id="shipment-modal-title">{shipment ? "Edit shipment" : "Register a shipment"}</h2><p>{shipment ? `Update shipment ${shipment.trackingNumber}.` : "Add complete parcel and contact details to create a trackable shipment."}</p></div>
        <button className="ops-icon-button" type="button" aria-label="Close dialog" onClick={onClose}><X size={19} /></button>
      </div>
      <form className="ops-form" onSubmit={submit}>
        <div className="ops-form-section"><span>Sender Information</span><i /></div>
        <TextField label="Full name" name="senderName" value={form.senderName} onChange={change} required />
        <TextField label="Email address" name="senderEmail" value={form.senderEmail} onChange={change} type="email" />
        <TextField label="Phone number" name="senderPhone" value={form.senderPhone} onChange={change} type="tel" required={requiredWhenCreating("senderPhone")} maxLength={25} />
        <TextField label="Street address" name="senderAddress" value={form.senderAddress} onChange={change} required={requiredWhenCreating("senderAddress")} maxLength={300} />
        <TextField label="City" name="senderCity" value={form.senderCity} onChange={change} required={requiredWhenCreating("senderCity")} maxLength={120} />
        <TextField label="Country" name="senderCountry" value={form.senderCountry} onChange={change} required={requiredWhenCreating("senderCountry")} maxLength={120} />

        <div className="ops-form-section"><span>Recipient Information</span><i /></div>
        <TextField label="Full name" name="recipientName" value={form.recipientName} onChange={change} required />
        <TextField label="Email address" name="recipientEmail" value={form.recipientEmail} onChange={change} type="email" />
        <TextField label="Phone number" name="recipientPhone" value={form.recipientPhone} onChange={change} type="tel" required={requiredWhenCreating("recipientPhone")} maxLength={25} />
        <TextField label="Street address" name="recipientAddress" value={form.recipientAddress} onChange={change} required={requiredWhenCreating("recipientAddress")} maxLength={300} />
        <TextField label="City" name="recipientCity" value={form.recipientCity} onChange={change} required={requiredWhenCreating("recipientCity")} maxLength={120} />
        <TextField label="Country" name="recipientCountry" value={form.recipientCountry} onChange={change} required={requiredWhenCreating("recipientCountry")} maxLength={120} />

        <div className="ops-form-section"><span>Shipment Information</span><i /></div>
        <TextField label="Reference number" name="referenceNumber" value={form.referenceNumber} onChange={change} placeholder={shipment ? "" : "Generated after saving"} readOnly />
        <SelectField label="Shipment type" name="shipmentType" value={form.shipmentType} onChange={change} required options={["Document", "Parcel", "Freight"]} />
        <SelectField label="Shipping method" name="shippingMethod" value={form.shippingMethod} onChange={change} required options={["Road", "Air", "Sea", "Rail"]} />
        <SelectField label="Shipping service" name="service" value={form.service} onChange={change} required options={["Standard delivery", "Express delivery", "Business shipping"]} />
        <TextField label="Origin city" name="originCity" value={form.originCity} onChange={change} required />
        <TextField label="Origin country" name="originCountry" value={form.originCountry} onChange={change} required={requiredWhenCreating("originCountry")} maxLength={120} />
        <TextField label="Destination city" name="destinationCity" value={form.destinationCity} onChange={change} required />
        <TextField label="Destination country" name="destinationCountry" value={form.destinationCountry} onChange={change} required={requiredWhenCreating("destinationCountry")} maxLength={120} />
        <label className="ops-priority-toggle"><input type="checkbox" checked={Boolean(form.priority)} onChange={(event) => setForm((current) => ({ ...current, priority: event.target.checked }))} /><span><strong>Priority shipment</strong><small>Flag this shipment for prioritized handling.</small></span></label>

        <div className="ops-form-section"><span>Parcel Details</span><i /><button type="button" className="ops-form-add" onClick={() => setForm((current) => ({ ...current, parcels: [...current.parcels, { description: "", weight: "", lengthCm: "", widthCm: "", heightCm: "" }] }))} disabled={form.parcels.length >= 50}><CirclePlus size={14} /> Add parcel</button></div>
        {form.parcels.map((parcel, index) => <div className="ops-parcel-card" key={parcel.id || index}>
          <div className="ops-parcel-card-heading"><strong>Parcel {index + 1}</strong>{form.parcels.length > 1 && <button type="button" aria-label={`Remove parcel ${index + 1}`} onClick={() => setForm((current) => ({ ...current, parcels: current.parcels.filter((_, parcelIndex) => parcelIndex !== index) }))}><Trash2 size={14} /> Remove</button>}</div>
          <div className="ops-parcel-fields">
            <TextField label="Description" name={`parcel-description-${index}`} value={parcel.description} onChange={(event) => changeParcel(index, "description", event.target.value)} required={!shipment} maxLength={500} />
            <TextField label="Weight (kg)" name={`parcel-weight-${index}`} value={parcel.weight} onChange={(event) => changeParcel(index, "weight", event.target.value)} type="number" min={shipment ? "0" : "0.01"} max="1000" step="0.01" required={!shipment} />
            <TextField label="Length (cm)" name={`parcel-length-${index}`} value={parcel.lengthCm} onChange={(event) => changeParcel(index, "lengthCm", event.target.value)} type="number" min="0.1" max="1000" step="0.1" />
            <TextField label="Width (cm)" name={`parcel-width-${index}`} value={parcel.widthCm} onChange={(event) => changeParcel(index, "widthCm", event.target.value)} type="number" min="0.1" max="1000" step="0.1" />
            <TextField label="Height (cm)" name={`parcel-height-${index}`} value={parcel.heightCm} onChange={(event) => changeParcel(index, "heightCm", event.target.value)} type="number" min="0.1" max="1000" step="0.1" />
          </div>
        </div>)}

        <div className="ops-form-section"><span>Delivery Information</span><i /></div>
        <TextField label="Estimated delivery" name="estimatedDelivery" value={form.estimatedDelivery} onChange={change} type="date" required={requiredWhenCreating("estimatedDelivery")} />
        <TextField label="Current shipment location" name="currentLocation" value={form.currentLocation} onChange={change} required />
        <SelectField label="Shipment status" name="status" value={form.status} onChange={change} required options={statusOptions} />
        {shipment && <>
          <TextAreaField label="Tracking event description" name="eventDescription" value={form.eventDescription} onChange={change} required={hasEvent} maxLength={500} />
          <TextField label="Event date" name="eventDate" value={form.eventDate} onChange={change} type="date" required={hasEvent} />
          <TextField label="Event time" name="eventTime" value={form.eventTime} onChange={change} type="time" required={hasEvent} />
        </>}

        <div className="ops-form-section"><span>Additional Notes</span><i /></div>
        <TextAreaField label="Private operational notes" name="internalNotes" value={form.internalNotes} onChange={change} maxLength={2000} />
        {error && <p className="ops-form-error" role="alert">{error}</p>}
        <div className="ops-modal-actions">
          <button type="button" className="ops-button ops-button--quiet" onClick={onClose}>Cancel</button>
          <button className="ops-button ops-button--primary" disabled={saving}>{saving ? <><span className="ops-spinner" /> Saving…</> : <>{shipment ? "Save shipment" : "Create shipment"} <ArrowRight size={16} /></>}</button>
        </div>
      </form>
    </section>
  </div>;
}

function EventModal({ shipment, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({
    status: shipment.status,
    description: "",
    location: shipment.currentLocation || "",
    ...localDateTimeFields()
  }));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await api(`/admin/shipments/${shipment.id}/events`, jsonRequest("POST", {
        status: form.status,
        description: form.description,
        location: form.location,
        occurredAt: new Date(`${form.eventDate}T${form.eventTime}`).toISOString()
      }));
      onSaved();
    } catch (requestError) {
      setError(requestError.message || "Unable to add this tracking update.");
    } finally {
      setSaving(false);
    }
  }

  return <div className="ops-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="ops-modal ops-event-modal" role="dialog" aria-modal="true" aria-labelledby="event-modal-title">
      <div className="ops-modal-head"><div><span className="ops-overline">{shipment.trackingNumber}</span><h2 id="event-modal-title">Add tracking event</h2><p>This update will appear in the customer tracking timeline.</p></div><button className="ops-icon-button" type="button" aria-label="Close dialog" onClick={onClose}><X size={19} /></button></div>
      <form className="ops-form ops-form--single" onSubmit={submit}>
        <SelectField label="Shipment status" name="status" value={form.status} onChange={(event) => setForm((current) => ({ ...current, status: event.target.value }))} options={statusOptions} required />
        <TextAreaField label="Event description" name="description" value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} required maxLength={500} />
        <TextField label="Current location" name="location" value={form.location} onChange={(event) => setForm((current) => ({ ...current, location: event.target.value }))} required maxLength={120} />
        <TextField label="Event date" name="eventDate" value={form.eventDate} onChange={(event) => setForm((current) => ({ ...current, eventDate: event.target.value }))} type="date" required />
        <TextField label="Event time" name="eventTime" value={form.eventTime} onChange={(event) => setForm((current) => ({ ...current, eventTime: event.target.value }))} type="time" required />
        {error && <p className="ops-form-error" role="alert">{error}</p>}
        <div className="ops-modal-actions"><button type="button" className="ops-button ops-button--quiet" onClick={onClose}>Cancel</button><button className="ops-button ops-button--primary" disabled={saving}>{saving ? "Saving…" : <>Publish update <ArrowRight size={16} /></>}</button></div>
      </form>
    </section>
  </div>;
}

function ShipmentDetailsModal({ shipment, onClose, onEdit }) {
  const [events, setEvents] = useState([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [eventError, setEventError] = useState("");

  useEffect(() => {
    let active = true;
    api(`/admin/shipments/${shipment.id}/events`)
      .then((result) => { if (active) setEvents(result.events); })
      .catch((requestError) => { if (active) setEventError(requestError.message); })
      .finally(() => { if (active) setLoadingEvents(false); });
    return () => { active = false; };
  }, [shipment.id]);

  return <div className="ops-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="ops-modal ops-details-modal" role="dialog" aria-modal="true" aria-labelledby="shipment-details-title">
      <div className="ops-modal-head"><div><span className="ops-overline">SHIPMENT RECORD</span><h2 id="shipment-details-title">{shipment.trackingNumber}</h2><p><StatusPill status={shipment.status} /></p></div><button className="ops-icon-button" type="button" aria-label="Close dialog" onClick={onClose}><X size={19} /></button></div>
      <div className="ops-detail-grid">
        <Detail label="Reference number" value={shipment.referenceNumber} />
        <Detail label="Shipment type" value={shipment.shipmentType} />
        <Detail label="Shipping method" value={shipment.shippingMethod} />
        <Detail label="Priority" value={shipment.priority ? "Priority handling" : "Standard"} />
        <Detail label="Sender" value={shipment.senderName} />
        <Detail label="Sender email" value={shipment.senderEmail} />
        <Detail label="Sender phone" value={shipment.senderPhone} />
        <Detail label="Sender address" value={`${shipment.senderAddress || "—"}, ${formatLocation(shipment.senderCity, shipment.senderCountry)}`} />
        <Detail label="Recipient" value={shipment.recipientName} />
        <Detail label="Recipient email" value={shipment.recipientEmail} />
        <Detail label="Recipient phone" value={shipment.recipientPhone} />
        <Detail label="Recipient address" value={`${shipment.recipientAddress || "—"}, ${formatLocation(shipment.recipientCity, shipment.recipientCountry)}`} />
        <Detail label="Origin" value={formatLocation(shipment.originCity, shipment.originCountry)} />
        <Detail label="Destination" value={formatLocation(shipment.destinationCity, shipment.destinationCountry)} />
        <Detail label="Current location" value={shipment.currentLocation} />
        <Detail label="Service" value={shipment.service} />
        <Detail label="Parcel count" value={(shipment.parcels || []).length} />
        <Detail label="Total weight" value={`${shipment.totalParcelWeight ?? shipment.parcelWeight} kg`} />
        {(shipment.parcels || []).map((parcel, index) => {
          const dimensions = [parcel.lengthCm, parcel.widthCm, parcel.heightCm].every((value) => value !== null && value !== undefined)
            ? ` · ${parcel.lengthCm} × ${parcel.widthCm} × ${parcel.heightCm} cm`
            : "";
          return <Detail key={parcel.id || index} label={`Parcel ${index + 1}`} value={`${parcel.description} · ${parcel.weight} kg${dimensions}`} wide />;
        })}
        <Detail label="Created" value={formatDateTime(shipment.createdAt)} />
        <Detail label="Estimated delivery" value={formatDate(shipment.estimatedDelivery)} />
        <Detail label="Internal notes" value={shipment.internalNotes || "No internal notes"} wide />
      </div>
      <div className="ops-detail-events"><h3>Tracking history</h3>
        {loadingEvents ? <p className="ops-muted">Loading event history…</p> : eventError ? <p className="ops-inline-error" role="alert">{eventError}</p> : events.length ? <ol>{events.map((event) => <li key={`${event.id}-${event.occurredAt}`}><StatusPill status={event.status} /><p>{event.description}</p><small><MapPin size={12} /> {event.location} · {formatDateTime(event.occurredAt)}</small></li>)}</ol> : <p className="ops-muted">No tracking events have been added.</p>}
      </div>
      <div className="ops-modal-actions ops-print-hidden"><button type="button" className="ops-button ops-button--quiet" onClick={onClose}>Close</button><button type="button" className="ops-button ops-button--quiet" onClick={() => window.print()}><Printer size={15} /> Print details</button><button type="button" className="ops-button ops-button--primary" onClick={() => onEdit(shipment)}><Pencil size={15} /> Edit shipment</button></div>
    </section>
  </div>;
}

function Detail({ label, value, wide = false }) {
  return <div className={wide ? "ops-detail ops-detail--wide" : "ops-detail"}><span>{label}</span><strong>{value ?? "—"}</strong></div>;
}

function CreatedShipmentModal({ shipment, onClose, onCopy, copyError, copied }) {
  return <div className="ops-modal-backdrop">
    <section className="ops-modal ops-created-modal" role="dialog" aria-modal="true" aria-labelledby="created-title">
      <span className="ops-created-icon"><Check size={23} /></span>
      <span className="ops-overline">SHIPMENT REGISTERED</span>
      <h2 id="created-title">Your shipment is ready</h2>
      <p>The shipment has been saved. Share this tracking number with the customer.</p>
      <p className="ops-created-reference">Shipment reference: <strong>{shipment.referenceNumber}</strong></p>
      <div className="ops-generated-number"><span>{shipment.trackingNumber}</span><button type="button" onClick={onCopy}><Copy size={15} />{copied ? "Copied" : "Copy"}</button></div>
      {copyError && <p className="ops-inline-error" role="alert">{copyError}</p>}
      <div className="ops-modal-actions">
        <button type="button" className="ops-button ops-button--quiet" onClick={onClose}>Close</button>
        <Link className="ops-button ops-button--primary" to={`/track?trackingNumber=${encodeURIComponent(shipment.trackingNumber)}`} target="_blank" rel="noreferrer"><ExternalLink size={15} /> Open tracking page</Link>
      </div>
    </section>
  </div>;
}

function Skeleton({ className = "" }) {
  return <span aria-hidden="true" className={`ops-skeleton ${className}`} />;
}

function StatCard({ icon: Icon, label, value, tone, loading }) {
  return <article className={`ops-stat-card ops-stat-card--${tone}`}>
    <span className="ops-stat-icon"><Icon size={19} /></span>
    <span className="ops-stat-copy"><span>{label}</span><strong>{loading ? <Skeleton className="ops-skeleton--stat" /> : value}</strong></span>
  </article>;
}

function Overview({ stats, activity, loading, onNew, onManage }) {
  const total = Number(stats.total) || 0;
  const distributions = [
    { label: "Pending", value: stats.pending || 0, tone: "pending" },
    { label: "In transit", value: stats.inTransit || 0, tone: "transit" },
    { label: "Delivered", value: stats.delivered || 0, tone: "delivered" }
  ];

  return <div className="ops-overview">
    <section className="ops-welcome">
      <div><span className="ops-overline">OPERATIONS OVERVIEW</span><h1>Shipment dashboard</h1><p>A live view of shipment activity and delivery performance.</p></div>
      <button className="ops-button ops-button--primary" onClick={onNew}><CirclePlus size={17} /> Create shipment</button>
    </section>
    <section className="ops-stats-grid" aria-label="Shipment statistics">
      <StatCard icon={Box} label="Total shipments" value={stats.total} tone="navy" loading={loading} />
      <StatCard icon={Clock3} label="Pending shipments" value={stats.pending} tone="pending" loading={loading} />
      <StatCard icon={Truck} label="In transit" value={stats.inTransit} tone="transit" loading={loading} />
      <StatCard icon={PackageCheck} label="Delivered" value={stats.delivered} tone="delivered" loading={loading} />
      <StatCard icon={Activity} label="Delayed" value={stats.delayed} tone="delayed" loading={loading} />
    </section>
    <div className="ops-overview-grid">
      <section className="ops-card ops-performance">
        <div className="ops-card-heading"><div><span className="ops-overline">FLEET SNAPSHOT</span><h2>Shipment status</h2></div><span className="ops-total-chip">{total} total</span></div>
        {distributions.map(({ label, value, tone }) => <div className="ops-distribution" key={label}>
          <div><span>{label}</span><strong>{loading ? "—" : value}</strong></div>
          <span className="ops-distribution-track"><i className={`ops-distribution-fill ops-distribution-fill--${tone}`} style={{ width: `${total ? Math.min(100, (value / total) * 100) : 0}%` }} /></span>
        </div>)}
        <div className="ops-delayed-summary"><span className="ops-delayed-dot" /><span>Delayed shipments include overdue, on-hold, or failed delivery records.</span><strong>{loading ? "—" : stats.delayed}</strong></div>
      </section>
      <section className="ops-card ops-recent">
        <div className="ops-card-heading"><div><span className="ops-overline">LATEST ACTIVITY</span><h2>Recent activity</h2></div><button className="ops-text-button" onClick={onManage}>View shipments <ArrowRight size={14} /></button></div>
        {loading ? <div className="ops-recent-skeleton" role="status"><span className="ops-sr-only">Loading recent activity</span>{[0, 1, 2].map((row) => <div className="ops-recent-skeleton-row" key={row}><Skeleton className="ops-skeleton--recent-icon" /><span><Skeleton className="ops-skeleton--line" /><Skeleton className="ops-skeleton--line ops-skeleton--line-short" /></span><Skeleton className="ops-skeleton--status" /><Skeleton className="ops-skeleton--date" /></div>)}</div> : activity.length ? <div className="ops-recent-list">{activity.slice(0, 5).map((item) => <div className="ops-recent-row ops-activity-row" key={item.id}>
          <span className="ops-recent-icon"><Activity size={16} /></span><span className="ops-recent-main"><strong>{item.trackingNumber}</strong><small>{item.description} · {item.location}</small></span><StatusPill status={item.status} /><time className="ops-recent-date">{formatDateTime(item.occurredAt)}</time>
        </div>)}</div> : <div className="ops-empty-state"><Box size={20} /><strong>No shipment activity yet</strong><span>Tracking updates will appear here as they are recorded.</span></div>}
      </section>
    </div>
  </div>;
}

function SortButton({ label, field, sortBy, sortDirection, onSort }) {
  const active = sortBy === field;
  return <button type="button" className={active ? "ops-sort ops-sort--active" : "ops-sort"} onClick={() => onSort(field)} aria-label={`Sort by ${label}`} aria-sort={active ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}>
    {label}{active ? (sortDirection === "asc" ? <ArrowUp size={13} /> : <ArrowDown size={13} />) : <ArrowUpDown size={13} />}
  </button>;
}

function ShipmentsPage({ shipments, loading, query, onQuery, status, onStatus, dateFrom, onDateFrom, dateTo, onDateTo, onExport, onCopy, onNew, onView, onEdit, onEvent, onDelete }) {
  const [sortBy, setSortBy] = useState("createdAt");
  const [sortDirection, setSortDirection] = useState("desc");
  const [page, setPage] = useState(1);
  const pageSize = 8;
  const sortedShipments = useMemo(() => [...shipments].sort((a, b) => {
    const left = String(a[sortBy] ?? "").toLocaleLowerCase();
    const right = String(b[sortBy] ?? "").toLocaleLowerCase();
    const result = left.localeCompare(right, undefined, { numeric: true });
    return sortDirection === "asc" ? result : -result;
  }), [shipments, sortBy, sortDirection]);
  const pageCount = Math.max(1, Math.ceil(sortedShipments.length / pageSize));
  const visibleShipments = sortedShipments.slice((page - 1) * pageSize, page * pageSize);

  function sort(field) {
    if (sortBy === field) setSortDirection((current) => current === "asc" ? "desc" : "asc");
    else { setSortBy(field); setSortDirection("asc"); }
    setPage(1);
  }

  useEffect(() => { setPage(1); }, [query, status, dateFrom, dateTo]);
  useEffect(() => { setPage((current) => Math.min(current, pageCount)); }, [pageCount]);

  return <section className="ops-card ops-shipments-card">
    <div className="ops-list-heading"><div><span className="ops-overline">PARCEL MANAGEMENT</span><h1>Shipments</h1><p>Search and manage registered deliveries.</p></div><div className="ops-list-actions"><span className="ops-list-count">{shipments.length} records</span><button type="button" className="ops-button ops-button--quiet" onClick={onExport} disabled={loading || !shipments.length}><Download size={15} /> Export CSV</button><button type="button" className="ops-button ops-button--primary" onClick={onNew}><CirclePlus size={16} /> Create shipment</button></div></div>
    <div className="ops-filters">
      <label className="ops-search-field"><Search size={17} /><input value={query} onChange={(event) => onQuery(event.target.value)} placeholder="Search tracking number, reference, recipient…" aria-label="Search tracking number, reference, or recipient" />{query && <button type="button" aria-label="Clear search" onClick={() => onQuery("")}><X size={14} /></button>}</label>
      <label className="ops-status-filter"><Activity size={15} /><select value={status} onChange={(event) => onStatus(event.target.value)} aria-label="Filter by shipment status"><option value="">All statuses</option>{statusOptions.map((option) => <option key={option}>{option}</option>)}</select><ChevronDown size={14} /></label>
      <label className="ops-date-filter"><span>From</span><input type="date" value={dateFrom} onChange={(event) => onDateFrom(event.target.value)} aria-label="Filter shipments created from date" /></label>
      <label className="ops-date-filter"><span>To</span><input type="date" value={dateTo} onChange={(event) => onDateTo(event.target.value)} aria-label="Filter shipments created through date" /></label>
    </div>
    <div className="ops-table-wrap" role="region" aria-label="Shipments table" aria-busy={loading} tabIndex={0}>
      {loading && <span className="ops-sr-only" role="status">Loading shipment records</span>}
      <table className="ops-table">
        <thead><tr>
          <th><SortButton label="Tracking number" field="trackingNumber" sortBy={sortBy} sortDirection={sortDirection} onSort={sort} /></th>
          <th><SortButton label="Sender" field="senderName" sortBy={sortBy} sortDirection={sortDirection} onSort={sort} /></th>
          <th><SortButton label="Recipient" field="recipientName" sortBy={sortBy} sortDirection={sortDirection} onSort={sort} /></th>
          <th><SortButton label="Origin" field="originCity" sortBy={sortBy} sortDirection={sortDirection} onSort={sort} /></th>
          <th><SortButton label="Destination" field="destinationCity" sortBy={sortBy} sortDirection={sortDirection} onSort={sort} /></th>
          <th><SortButton label="Status" field="status" sortBy={sortBy} sortDirection={sortDirection} onSort={sort} /></th>
          <th><SortButton label="Created" field="createdAt" sortBy={sortBy} sortDirection={sortDirection} onSort={sort} /></th>
          <th><SortButton label="Est. delivery" field="estimatedDelivery" sortBy={sortBy} sortDirection={sortDirection} onSort={sort} /></th>
          <th><span className="ops-sr-only">Actions</span></th>
        </tr></thead>
        <tbody>
          {loading ? Array.from({ length: 4 }, (_, row) => <tr key={`loading-${row}`} aria-hidden="true">{Array.from({ length: 9 }, (_, cell) => <td key={`loading-${row}-${cell}`}><Skeleton className={`ops-table-skeleton${cell === 0 ? " ops-table-skeleton--tracking" : cell === 5 ? " ops-table-skeleton--status" : ""}`} /></td>)}</tr>) : visibleShipments.length ? visibleShipments.map((shipment) => <tr key={shipment.id}>
            <td><button className="ops-tracking-link" onClick={() => onView(shipment)}>{shipment.trackingNumber}</button><small>{shipment.referenceNumber}</small><small>{shipment.shipmentType} · {shipment.shippingMethod}{shipment.priority ? " · Priority" : ""}</small><small>{shipment.service}{shipment.totalParcelWeight ? ` · ${shipment.totalParcelWeight} kg` : ""}</small></td>
            <td>{shipment.senderName}<small>{shipment.senderCity || "Sender details"}</small></td>
            <td>{shipment.recipientName}<small>{shipment.recipientCity || "Recipient details"}</small></td>
            <td><span className="ops-location-cell"><MapPin size={13} />{formatLocation(shipment.originCity, shipment.originCountry)}</span></td>
            <td><span className="ops-location-cell"><MapPin size={13} />{formatLocation(shipment.destinationCity, shipment.destinationCountry)}</span></td>
            <td><StatusPill status={shipment.status} /></td>
            <td>{formatDate(shipment.createdAt)}</td>
            <td>{formatDate(shipment.estimatedDelivery)}</td>
            <td><div className="ops-row-actions">
              <button type="button" aria-label={`View ${shipment.trackingNumber}`} title="View shipment" onClick={() => onView(shipment)}><Eye size={15} /></button>
              <button type="button" aria-label={`Copy ${shipment.trackingNumber}`} title="Copy tracking number" onClick={() => onCopy(shipment.trackingNumber)}><Copy size={14} /></button>
              <button type="button" aria-label={`Add update to ${shipment.trackingNumber}`} title="Add tracking event" onClick={() => onEvent(shipment)}><Activity size={15} /></button>
              <button type="button" aria-label={`Edit ${shipment.trackingNumber}`} title="Edit shipment" onClick={() => onEdit(shipment)}><Pencil size={14} /></button>
              <button type="button" className="ops-danger-action" aria-label={`Delete ${shipment.trackingNumber}`} title="Delete shipment" onClick={() => onDelete(shipment)}><Trash2 size={14} /></button>
            </div></td>
          </tr>) : <tr><td colSpan="9" className="ops-table-state"><Box size={22} /><strong>No shipments found</strong><span>{query || status || dateFrom || dateTo ? "Try changing your search or filters." : "Create a shipment to get started."}</span></td></tr>}
        </tbody>
      </table>
    </div>
    <div className="ops-table-footer"><span>{sortedShipments.length ? `Showing ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, sortedShipments.length)} of ${sortedShipments.length}` : "No results"}</span><div className="ops-pagination"><button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}><ChevronLeft size={16} /></button><span>Page {page} of {pageCount}</span><button type="button" aria-label="Next page" disabled={page >= pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))}><ChevronRight size={16} /></button></div></div>
  </section>;
}

function Sidebar({ section, setSection, collapsed, setCollapsed, mobileOpen, setMobileOpen, email }) {
  const items = [{ id: "overview", label: "Overview", Icon: LayoutDashboard }, { id: "shipments", label: "Shipments", Icon: Box }];
  return <>
    {mobileOpen && <button type="button" className="ops-mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
    <aside className={`ops-sidebar${collapsed ? " ops-sidebar--collapsed" : ""}${mobileOpen ? " ops-sidebar--open" : ""}`}>
      <Link to="/" className="ops-brand"><span className="ops-brand-mark"><Box size={19} /></span><span>swift<span>track</span><small>OPERATIONS</small></span></Link>
      <div className="ops-nav-label">WORKSPACE</div>
      <nav className="ops-sidebar-nav" aria-label="Admin navigation">
        {items.map(({ id, label, Icon }) => <button type="button" key={id} className={section === id ? "ops-nav-item ops-nav-item--active" : "ops-nav-item"} title={collapsed ? label : undefined} onClick={() => { setSection(id); setMobileOpen(false); }}>
          <Icon size={18} /><span>{label}</span>{id === "shipments" && <span className="ops-nav-arrow"><ArrowRight size={13} /></span>}
        </button>)}
      </nav>
      <div className="ops-sidebar-bottom">
        <div className="ops-sidebar-note"><ShieldCheck size={17} /><span><strong>Private by design</strong><small>Customer details stay secure.</small></span></div>
        <div className="ops-sidebar-profile"><span className="ops-avatar">{email.slice(0, 1).toUpperCase() || "A"}</span><span><strong>Administrator</strong><small>{email}</small></span></div>
        <button type="button" className="ops-collapse-button" title={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={() => setCollapsed((value) => !value)}><ChevronDown size={15} /></button>
      </div>
    </aside>
  </>;
}

function Notifications({ recent, open, onToggle, onView }) {
  return <div className="ops-notifications">
    <button className={open ? "ops-notification-button ops-notification-button--active" : "ops-notification-button"} type="button" aria-label={`Recent shipment activity, ${recent.length} items`} aria-expanded={open} onClick={onToggle}><Bell size={18} />{recent.length > 0 && <span>{Math.min(recent.length, 9)}</span>}</button>
    {open && <div className="ops-notification-popover">
      <div className="ops-notification-heading"><span><strong>Recent activity</strong><small>Latest recorded shipments</small></span><button type="button" aria-label="Close notifications" onClick={onToggle}><X size={15} /></button></div>
      {recent.length ? recent.slice(0, 5).map((shipment) => <button className="ops-notification-item" key={shipment.id} onClick={() => onView(shipment)}>
        <span className="ops-notification-dot" /><span><strong>{shipment.trackingNumber}</strong><small>{shipment.status} · {formatDate(shipment.updatedAt)}</small></span><ArrowRight size={14} />
      </button>) : <p className="ops-notification-empty">No shipment activity to show yet.</p>}
    </div>}
  </div>;
}

export default function Admin() {
  const [adminEmail, setAdminEmail] = useState("");
  const [admin, setAdmin] = useState(undefined);
  const [stats, setStats] = useState({ total: 0, delivered: 0, inTransit: 0, pending: 0, delayed: 0 });
  const [recent, setRecent] = useState([]);
  const [activity, setActivity] = useState([]);
  const [shipments, setShipments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [status, setStatus] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [section, setSection] = useState("overview");
  const [modal, setModal] = useState(null);
  const [details, setDetails] = useState(null);
  const [successShipment, setSuccessShipment] = useState(null);
  const [toast, setToast] = useState("");
  const [copyError, setCopyError] = useState("");
  const [copied, setCopied] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notificationOpen, setNotificationOpen] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setAppliedQuery(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const profile = await api("/auth/me");
      setAdminEmail(profile.admin.email);
      setAdmin(true);
      const [dashboard, list] = await Promise.all([
        api("/admin/dashboard"),
        api(`/admin/shipments?q=${encodeURIComponent(appliedQuery)}&status=${encodeURIComponent(status)}&from=${encodeURIComponent(dateFrom)}&to=${encodeURIComponent(dateTo)}`)
      ]);
      setStats(dashboard.stats);
      setRecent(dashboard.recent);
      setActivity(dashboard.activity || []);
      setShipments(list.shipments);
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        setAdmin(false);
      } else {
        setError(requestError.message || "Unable to load the administrator dashboard.");
      }
    } finally {
      setLoading(false);
    }
  }, [appliedQuery, status, dateFrom, dateTo]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(""), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  async function logout() {
    try {
      await api("/auth/logout", { method: "POST" });
      setAdmin(false);
    } catch (requestError) {
      setError(requestError.message || "Unable to sign out.");
    }
  }

  async function remove(shipment) {
    if (!window.confirm(`Permanently delete shipment ${shipment.trackingNumber} and all of its tracking history?`)) return;
    try {
      await api(`/admin/shipments/${shipment.id}`, { method: "DELETE" });
      setToast(`Shipment ${shipment.trackingNumber} deleted.`);
      await load();
    } catch (requestError) {
      setError(requestError.message || "Unable to delete this shipment.");
    }
  }

  function onShipmentSaved(shipment, created) {
    setModal(null);
    setDetails(null);
    if (created) {
      setSuccessShipment(shipment);
      setCopied(false);
      setCopyError("");
    } else {
      setToast("Shipment changes saved.");
    }
    load();
  }

  function onEventSaved() {
    setModal(null);
    setToast("Tracking event published.");
    load();
  }

  async function copyTrackingNumber() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard access is unavailable in this browser.");
      await navigator.clipboard.writeText(successShipment.trackingNumber);
      setCopied(true);
      setCopyError("");
    } catch (copyFailure) {
      setCopyError(`${copyFailure.message} Select the tracking number to copy it manually.`);
    }
  }

  async function copyRowTrackingNumber(trackingNumber) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard access is unavailable in this browser.");
      await navigator.clipboard.writeText(trackingNumber);
      setToast(`Copied ${trackingNumber}.`);
    } catch (copyFailure) {
      setError(`${copyFailure.message} Select the tracking number to copy it manually.`);
    }
  }

  function exportShipments() {
    const blob = new Blob(["\ufeff", shipmentsToCsv(shipments)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `swifttrack-shipments-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setToast(`Exported ${shipments.length} filtered shipment${shipments.length === 1 ? "" : "s"}.`);
  }

  if (admin === false) return <Navigate to="/admin/login" replace />;
  if (admin !== true && loading) return <main className="ops-loading"><span className="ops-spinner ops-spinner--dark" /><p>Opening secure operations dashboard…</p></main>;
  if (admin !== true) return <main className="ops-loading"><ShieldCheck size={24} /><h1>Dashboard unavailable</h1><p>{error || "Unable to verify your administrator session."}</p><button className="ops-button ops-button--primary" onClick={load}>Try again</button></main>;

  const title = section === "overview" ? "Dashboard overview" : "Shipment management";
  return <main className={`ops-layout${collapsed ? " ops-layout--collapsed" : ""}`}>
    <Sidebar section={section} setSection={setSection} collapsed={collapsed} setCollapsed={setCollapsed} mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} email={adminEmail} />
    <div className="ops-main">
      <header className="ops-topbar">
        <div className="ops-topbar-left"><button className="ops-mobile-menu" type="button" aria-label="Open admin navigation" onClick={() => setMobileOpen(true)}><Menu size={20} /></button><div><span className="ops-breadcrumb">SwiftTrack / Operations</span><h2>{title}</h2></div></div>
        <div className="ops-topbar-tools">
          <label className="ops-global-search"><Search size={17} /><input value={query} onChange={(event) => { setQuery(event.target.value); setSection("shipments"); }} placeholder="Search shipments…" aria-label="Search shipments" />{query && <button type="button" aria-label="Clear search" onClick={() => setQuery("")}><X size={14} /></button>}</label>
          <Notifications recent={recent} open={notificationOpen} onToggle={() => setNotificationOpen((value) => !value)} onView={(shipment) => { setDetails(shipment); setNotificationOpen(false); }} />
          <div className="ops-top-profile"><span className="ops-avatar">{adminEmail.slice(0, 1).toUpperCase() || "A"}</span><span><strong>Administrator</strong><small>{adminEmail}</small></span></div>
          <button className="ops-signout" type="button" onClick={logout} title="Sign out" aria-label="Sign out"><LogOut size={17} /></button>
        </div>
      </header>
      <div className="ops-content">
        {error && <div className="ops-alert" role="alert"><span>{error}</span><button type="button" aria-label="Dismiss error" onClick={() => setError("")}><X size={16} /></button></div>}
        {section === "overview" ? <Overview
          stats={stats}
          activity={activity}
          loading={loading}
          onNew={() => setModal({ type: "shipment" })}
          onManage={() => setSection("shipments")}
        /> : <ShipmentsPage
          shipments={shipments}
          loading={loading}
          query={query}
          onQuery={setQuery}
          status={status}
          onStatus={setStatus}
          dateFrom={dateFrom}
          onDateFrom={setDateFrom}
          dateTo={dateTo}
          onDateTo={setDateTo}
          onExport={exportShipments}
          onCopy={copyRowTrackingNumber}
          onNew={() => setModal({ type: "shipment" })}
          onView={setDetails}
          onEdit={(shipment) => setModal({ type: "shipment", shipment })}
          onEvent={(shipment) => setModal({ type: "event", shipment })}
          onDelete={remove}
        />}
        <footer className="ops-footer"><span><ShieldCheck size={15} /> Admin access is protected. Customer tracking never displays private contact details.</span><Link to="/">View customer site <ArrowRight size={14} /></Link></footer>
      </div>
    </div>
    {modal?.type === "shipment" && <ShipmentModal shipment={modal.shipment} onClose={() => setModal(null)} onSaved={onShipmentSaved} />}
    {modal?.type === "event" && <EventModal shipment={modal.shipment} onClose={() => setModal(null)} onSaved={onEventSaved} />}
    {details && <ShipmentDetailsModal shipment={details} onClose={() => setDetails(null)} onEdit={(shipment) => { setDetails(null); setModal({ type: "shipment", shipment }); }} />}
    {successShipment && <CreatedShipmentModal shipment={successShipment} onClose={() => setSuccessShipment(null)} onCopy={copyTrackingNumber} copyError={copyError} copied={copied} />}
    {toast && <div className="ops-toast" role="status"><Check size={16} />{toast}</div>}
  </main>;
}
