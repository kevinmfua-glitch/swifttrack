import { useCallback, useEffect, useRef, useState } from "react";
import { Link, NavLink, Route, Routes, useLocation, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  ArrowDownRight,
  ArrowUpRight,
  Box,
  Building2,
  CalendarDays,
  Check,
  ClipboardCheck,
  CircleCheck,
  Clock3,
  Eye,
  Globe2,
  Headset,
  MapPin,
  Menu,
  PackageCheck,
  Plane,
  Printer,
  Route as RouteIcon,
  Search,
  ScanLine,
  ShieldCheck,
  Truck,
  X
} from "lucide-react";
import { ApiError, api } from "./api.js";
import Admin from "./pages/Admin.jsx";
import Login from "./pages/Login.jsx";
import "./pages/admin.css";

const steps = ["Shipment Registered", "Processing", "In Transit", "Out for Delivery", "Delivered"];
const progressStage = {
  "Shipment Registered": 0,
  "Parcel Received": 1,
  Processing: 1,
  "In Transit": 2,
  "Arrived at Facility": 2,
  "Customs Clearance": 2,
  "Out for Delivery": 3,
  Delivered: 4,
  "Delivery Attempt Failed": 3,
  "On Hold": 2,
  Cancelled: 0
};

const statusTone = {
  "Shipment Registered": "registered",
  "Parcel Received": "processing",
  Processing: "processing",
  "In Transit": "in-transit",
  "Arrived at Facility": "in-transit",
  "Customs Clearance": "customs",
  "Out for Delivery": "out-for-delivery",
  Delivered: "delivered",
  "Delivery Attempt Failed": "failed",
  "On Hold": "on-hold",
  Cancelled: "cancelled"
};

function formatShipmentDate(value, options = { year: "numeric", month: "short", day: "numeric" }) {
  if (!value) return "Not available";
  const date = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  return Number.isNaN(date.getTime()) ? "Not available" : date.toLocaleDateString(undefined, options);
}

function StatusBadge({ status }) {
  return <span className={`status-badge status-${statusTone[status] || "default"}`}>{status}</span>;
}

function Header() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();
  const isAdmin = location.pathname.startsWith("/admin");
  const overHero = ["/", "/services", "/about", "/contact"].includes(location.pathname);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 24);
    update();
    const frame = window.requestAnimationFrame(update);
    window.addEventListener("scroll", update, { passive: true });
    return () => { window.cancelAnimationFrame(frame); window.removeEventListener("scroll", update); };
  }, [location.pathname]);
  return <header className={`site-header ${overHero && !scrolled ? "site-header-over-hero" : ""} ${scrolled ? "site-header-scrolled" : ""}`}>
    <div className={`nav-shell ${scrolled ? "nav-scrolled" : ""} ${overHero && !scrolled ? "nav-over-hero" : ""}`}>
      <Link to="/" className="brand" onClick={() => setOpen(false)}><span className="brand-mark"><Box size={20} strokeWidth={2.2} /></span><span>swift<span>track</span></span></Link>
      <button className="mobile-menu" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button>
      <nav className={`main-nav ${open ? "nav-open" : ""}`}>
        {!isAdmin && <>
          <NavLink to="/" end onClick={() => setOpen(false)}>Home</NavLink>
          <NavLink to="/track" onClick={() => setOpen(false)}>Track a parcel</NavLink>
          <NavLink to="/services" onClick={() => setOpen(false)}>Services</NavLink>
          <NavLink to="/about" onClick={() => setOpen(false)}>About us</NavLink>
          <NavLink to="/contact" onClick={() => setOpen(false)}>Contact</NavLink>
        </>}
        {!isAdmin && <Link to="/admin/login" className="admin-nav-link" onClick={() => setOpen(false)}>Admin login</Link>}
        <Link to={isAdmin ? "/" : "/track"} className="nav-cta" onClick={() => setOpen(false)}>{isAdmin ? "Customer site" : "Track a parcel"}<ArrowRight size={15} /></Link>
      </nav>
    </div>
  </header>;
}

function Footer() {
  return <footer className="site-footer">
    <div className="footer-inner">
      <div className="footer-main">
        <div className="footer-brand-block">
          <Link to="/" className="brand footer-brand"><span className="brand-mark"><Box size={19} /></span><span>swift<span>track</span></span></Link>
          <p>Every delivery deserves a clear journey. Track your shipment with confidence, from dispatch to destination.</p>
        </div>
        <div className="footer-column"><strong>Explore</strong><Link to="/services">Our services</Link><Link to="/about">About SwiftTrack</Link><Link to="/contact">Contact</Link><Link to="/contact#faq">Frequently asked questions</Link></div>
        <div className="footer-column"><strong>Shipping</strong><Link to="/services#international">International shipping</Link><Link to="/services#domestic">Domestic delivery</Link><Link to="/services#business">Business shipping</Link><Link to="/track">Track a parcel</Link></div>
        <div className="footer-column footer-support"><strong>Administrator</strong><p>Shipment management and recorded tracking updates.</p><Link to="/admin/login">Admin portal <ArrowUpRight size={14} /></Link></div>
      </div>
      <div className="footer-bottom"><small>© {new Date().getFullYear()} SwiftTrack Logistics. Tracking updates reflect carrier records.</small><span><ShieldCheck size={14} /> Your shipment details stay private.</span></div>
    </div>
  </footer>;
}

function TrackingForm({ compact = false }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTrackingNumber = searchParams.get("trackingNumber") || "";
  const [trackingNumber, setTrackingNumber] = useState(initialTrackingNumber);
  const [shipment, setShipment] = useState(null);
  const [error, setError] = useState("");
  const [errorType, setErrorType] = useState("");
  const [loading, setLoading] = useState(false);
  const inputRef = useRef(null);
  function clearError() {
    setError("");
    setErrorType("");
  }
  function searchAgain() {
    setShipment(null);
    setTrackingNumber("");
    clearError();
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("trackingNumber");
    setSearchParams(nextParams, { replace: true });
    inputRef.current?.focus();
    inputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  const lookup = useCallback(async (trackingValue) => {
    const value = trackingValue.trim();
    if (!/^[A-Z0-9-]{5,32}$/i.test(value)) {
      setShipment(null);
      setErrorType("validation");
      setError("Enter 5–32 letters, numbers, or hyphens.");
      return;
    }
    setLoading(true);
    setError("");
    setErrorType("");
    setShipment(null);
    try {
      const data = await api(`/track/${encodeURIComponent(value)}`);
      setShipment(data);
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 404) {
        setErrorType("not-found");
        setError("We couldn't find a shipment with that tracking number. Check it and try again.");
      } else if (!(requestError instanceof ApiError) || requestError.status >= 500) {
        setErrorType("server");
        setError("We're having trouble reaching the tracking service. Please try again in a moment.");
      } else {
        setErrorType("validation");
        setError(requestError.message);
      }
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    if (!compact && initialTrackingNumber) {
      setTrackingNumber(initialTrackingNumber);
      void lookup(initialTrackingNumber);
    }
  }, [compact, initialTrackingNumber, lookup]);
  function submit(event) {
    event.preventDefault();
    void lookup(trackingNumber);
  }
  return <div className={`tracking-widget ${compact ? "tracking-compact" : ""}`}>
    <form className="tracking-form" onSubmit={submit} aria-busy={loading}>
      <label htmlFor={compact ? "track-home" : "track-page"}>Tracking number</label>
      <div className="tracking-input-row">
        <div className="tracking-input-wrap">
          <Search size={18} aria-hidden="true" />
          <input ref={inputRef} id={compact ? "track-home" : "track-page"} value={trackingNumber} onChange={(e) => { setTrackingNumber(e.target.value); clearError(); }} placeholder="Enter your tracking number" required maxLength={32} autoComplete="off" aria-invalid={Boolean(error)} aria-describedby={error ? `${compact ? "track-home" : "track-page"}-error` : undefined} />
        </div>
        <button className="button button-orange" disabled={loading}>{loading ? <><span className="spinner" /> Searching</> : <>Track parcel <ArrowRight size={17} /></>}</button>
      </div>
      {error && <p id={`${compact ? "track-home" : "track-page"}-error`} className={`form-message form-error error-${errorType}`} role="alert">{error}</p>}
      <p className="tracking-note">Tracking updates are based on recorded shipment information. Format example: ST-YYYY-XXXXXX.</p>
    </form>
    {shipment && <TrackingResult shipment={shipment} onTrackAnother={searchAgain} />}
  </div>;
}

function ScrollReveal({ children, className = "", delay = 0 }) {
  const elementRef = useRef(null);
  useEffect(() => {
    const element = elementRef.current;
    if (!element) return undefined;
    if (!("IntersectionObserver" in window)) {
      element.classList.add("is-visible");
      return undefined;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        element.classList.add("is-visible");
        observer.unobserve(element);
      }
    }, { threshold: 0.12, rootMargin: "0px 0px -30px 0px" });
    element.classList.add("reveal-ready");
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return <div ref={elementRef} className={`scroll-reveal ${className}`} style={{ "--reveal-delay": `${delay}ms` }}>{children}</div>;
}

const faqItems = [
  ["How do I track my parcel?", "Enter your tracking number in the SwiftTrack form and select Track a parcel. The results show shipment details and events recorded by the team."],
  ["Where can I find my tracking number?", "The sender should provide the tracking number after registering the shipment. SwiftTrack numbers generally use letters, numbers, and hyphens."],
  ["What does In Transit mean?", "It means that status has been recorded for your shipment while it is progressing through its journey. It does not indicate live GPS position."],
  ["What does Delivered mean?", "A delivery event has been recorded in the shipment history. If you have a concern about that update, contact the sender with your tracking number."],
  ["How often are tracking records updated?", "Updates appear when a new event is entered by the SwiftTrack team. The app does not automatically poll carriers or provide real-time tracking."],
  ["What if my tracking number is not recognised?", "Check the number for typing errors and try again. If it still cannot be found, contact the sender to confirm the shipment has been registered."],
  ["How can I contact SwiftTrack?", "Use the inquiry form on the Contact page. Message delivery is not connected in this version, so the form will clearly tell you that a message was not sent." ]
];

function FAQSection({ compact = false }) {
  const items = compact ? faqItems.slice(0, 5) : faqItems;
  return <section className={`faq-section ${compact ? "faq-compact" : ""}`} id="faq">
    <div className="faq-inner">
      <ScrollReveal className="faq-intro"><span className="eyebrow">HELP, WITHOUT THE GUESSWORK</span><h2>Frequently asked questions</h2><p>Clear answers about tracking updates and what to do next.</p></ScrollReveal>
      <div className="faq-list">{items.map(([question, answer], index) => <ScrollReveal key={question} delay={index * 45}><details className="faq-item"><summary>{question}<span aria-hidden="true">+</span></summary><p>{answer}</p></details></ScrollReveal>)}</div>
      {compact && <Link className="faq-more" to="/contact#faq">See all questions <ArrowRight size={16} /></Link>}
    </div>
  </section>;
}

function Photo({ src, alt, className = "", loading = "lazy" }) {
  const [failed, setFailed] = useState(false);
  const fallback = "/images/swifttrack-parcels.jpg";
  return <img className={className} src={failed ? fallback : src} alt={alt} loading={loading} decoding="async" onError={(event) => {
    if (!failed) setFailed(true);
    else event.currentTarget.hidden = true;
  }} />;
}

function TrackingResult({ shipment, onTrackAnother }) {
  const stage = progressStage[shipment.status] ?? 0;
  const progress = shipment.status === "Delivered" ? 100 : shipment.status === "Cancelled" ? 0 : Math.max(8, (Math.max(0, stage) / (steps.length - 1)) * 100);
  const totalWeight = shipment.totalParcelWeight ?? shipment.parcels?.reduce((sum, parcel) => sum + (Number(parcel.weight) || 0), 0);
  const events = [...shipment.events].reverse();
  const terminalStatus = ["Delivered", "Cancelled"].includes(shipment.status);
  const upcomingSteps = terminalStatus ? [] : steps.filter((_, index) => index > stage);
  return <section className="tracking-result" aria-live="polite">
    <div className="tracking-result-header">
      <div><span className="overline">Shipment details</span><h2>{shipment.trackingNumber}</h2></div>
      <div className="result-actions"><StatusBadge status={shipment.status} /><button className="another-search print-action" type="button" onClick={() => window.print()}><Printer size={15} /> Print summary</button><button className="another-search" type="button" onClick={onTrackAnother}>Track another parcel <ArrowRight size={15} /></button></div>
    </div>
    <div className="delivery-banner">
      <div className="delivery-banner-icon"><CalendarDays size={21} /></div>
      <div><span>ESTIMATED DELIVERY</span><strong>{formatShipmentDate(shipment.estimatedDelivery)}</strong></div>
      <div className="delivery-current"><span className="overline">CURRENT STATUS</span><StatusBadge status={shipment.status} /></div>
    </div>
    <p className="tracking-status-description">{shipment.statusDescription || "Shipment status has been updated."}</p>
    <div className="shipment-progress">
      <div className="progress-stops">{steps.map((step, index) => <span className={index <= stage ? "reached" : ""} key={step}>{step}</span>)}</div>
      <div className="progress-track" role="progressbar" aria-label="Shipment progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(progress)}><span style={{ width: `${progress}%` }} /></div>
    </div>
    <div className="shipment-facts shipment-facts-detailed">
      <div><small>Shipment reference</small><strong>{shipment.referenceNumber || "Not available"}</strong></div>
      <div><small>Shipment type</small><strong>{shipment.shipmentType || "Parcel"}</strong></div>
      <div><small>Shipping method</small><strong>{shipment.shippingMethod || "Not available"}</strong></div>
      <div><small>Priority</small><strong>{shipment.priority ? "Priority handling" : "Standard"}</strong></div>
      <div><small>Parcels</small><strong>{shipment.parcels?.length || 1}</strong></div>
      <div><small>Total weight</small><strong>{totalWeight > 0 ? `${totalWeight} kg` : "Not provided"}</strong></div>
      <div><small>Origin</small><strong>{shipment.origin || "Not available"}</strong></div>
      <div><small>Destination</small><strong>{shipment.destination || "Not available"}</strong></div>
      <div><small>Current location</small><strong>{shipment.currentLocation || "Not provided"}</strong></div>
      <div><small>Service</small><strong>{shipment.service || "Not available"}</strong></div>
      <div><small>Shipment created</small><strong>{formatShipmentDate(shipment.createdAt)}</strong></div>
      <div><small>Last updated</small><strong>{formatShipmentDate(shipment.updatedAt, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</strong></div>
    </div>
    {shipment.parcels?.length > 0 && <div className="tracking-parcels">
      <h3>Parcel details</h3>
      <ul>{shipment.parcels.map((parcel, index) => {
        const dimensions = [parcel.lengthCm, parcel.widthCm, parcel.heightCm].every((value) => value !== null && value !== undefined)
          ? `${parcel.lengthCm} × ${parcel.widthCm} × ${parcel.heightCm} cm`
          : "Dimensions not provided";
        return <li key={parcel.id || index}><strong>Parcel {index + 1}: {parcel.description}</strong><span>{parcel.weight} kg · {dimensions}</span></li>;
      })}</ul>
    </div>}
    <div className="privacy-details">
      <div><ShieldCheck size={18} /><span><small>Sender information</small><strong>Protected for privacy</strong></span></div>
      <div><ShieldCheck size={18} /><span><small>Recipient information</small><strong>Protected for privacy</strong></span></div>
      <p>Personal names, contact details, and delivery addresses are not displayed on public tracking.</p>
    </div>
    <div className="history-heading timeline-heading"><div><span className="overline">SHIPMENT PROGRESS</span><h3>Tracking timeline</h3></div><span>Updates reflect carrier records</span></div>
    {events.length ? <ol className="shipment-timeline">
      {events.map((item, index) => {
        const eventDate = new Date(item.occurredAt);
        const current = index === events.length - 1;
        return <li className={`timeline-event ${current ? "timeline-current" : "timeline-complete"}`} key={`${item.occurredAt}-${index}`}>
          <span className="timeline-marker">{current ? <span /> : <Check size={12} />}</span>
          <div className="timeline-event-content">
            <div className="timeline-event-head"><StatusBadge status={item.status} /><time dateTime={item.occurredAt}>{formatShipmentDate(item.occurredAt)} · {Number.isNaN(eventDate.getTime()) ? "Time unavailable" : eventDate.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</time></div>
            <p>{item.description}</p>
            <span className="timeline-location"><MapPin size={13} /> {item.location || "Location not provided"}</span>
          </div>
        </li>;
      })}
      {upcomingSteps.map((step) => <li className="timeline-event timeline-upcoming" key={`upcoming-${step}`}>
        <span className="timeline-marker" />
        <div className="timeline-event-content"><div className="timeline-event-head"><StatusBadge status={step} /><span className="timeline-pending">Upcoming</span></div><p>We’ll show an update here when this milestone is recorded.</p></div>
      </li>)}
    </ol> : <p className="empty-note">No tracking events have been recorded for this shipment yet.</p>}
  </section>;
}

function Home() {
  return <>
    <section className="hero">
      <div className="hero-inner">
        <div className="hero-copy">
          <span className="eyebrow"><span /> LOGISTICS THAT MOVE YOU FORWARD</span>
          <h1>Delivering more.<br /><em>Wondering less.</em></h1>
          <p>From the first mile to the final delivery, get a clear view of your shipment and the confidence to plan what comes next.</p>
          <div className="hero-actions">
            <a className="button button-orange" href="#track">Track a shipment <ArrowRight size={17} /></a>
            <Link className="hero-secondary-link" to="/services">Explore our services <ArrowRight size={15} /></Link>
          </div>
          <div className="hero-proof"><span className="proof-icon"><Check size={14} /></span><span>Reliable updates at every step of the journey</span></div>
        </div>
        <div className="hero-visual" aria-label="Illustration of a shipment moving from Origin to destination">
          <div className="visual-glow" />
          <svg className="route-illustration" viewBox="0 0 620 440" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id="routeGradient" x1="120" y1="314" x2="480" y2="116" gradientUnits="userSpaceOnUse">
                <stop stopColor="#F27845" />
                <stop offset="1" stopColor="#FFB18A" />
              </linearGradient>
              <filter id="parcelShadow" x="195" y="125" width="231" height="183" filterUnits="userSpaceOnUse">
                <feDropShadow dx="0" dy="12" stdDeviation="12" floodColor="#08172A" floodOpacity=".35" />
              </filter>
            </defs>
            <circle cx="310" cy="218" r="177" stroke="#fff" strokeOpacity=".07" />
            <circle cx="310" cy="218" r="135" stroke="#fff" strokeOpacity=".06" />
            <path d="M92 271c72-127 170-178 286-153 53 11 89 6 148-35" stroke="#fff" strokeOpacity=".08" strokeWidth="1.5" strokeDasharray="4 9" />
            <path d="M133 306c78-6 129-67 188-102 44-27 90-29 157-93" stroke="url(#routeGradient)" strokeWidth="2.5" strokeDasharray="6 8" />
            <path d="M129 306c4-3 9-3 13 0 4 4 4 10 0 14-4 4-10 4-14 0-3-4-3-10 1-14Z" fill="#F27845" stroke="#FFD0BA" strokeWidth="3" />
            <path d="M472 102c4-3 9-3 13 0 4 4 4 10 0 14-4 4-10 4-14 0-3-4-3-10 1-14Z" fill="#F27845" stroke="#FFD0BA" strokeWidth="3" />
            <path d="m329 187 42-19-9 20 24 11-2 5-28-6-12 17-5-2 5-20-17-2 2-4Z" fill="#FFC5A8" />
            <g filter="url(#parcelShadow)">
              <rect x="220" y="144" width="181" height="133" rx="18" fill="#fff" />
              <path d="m220 186 90 45 91-45" stroke="#D7DFE9" strokeWidth="2" />
              <path d="M310 231v46" stroke="#D7DFE9" strokeWidth="2" />
              <path d="m258 164 51 25 52-25" stroke="#E8EDF3" strokeWidth="2" />
              <rect x="288" y="200" width="44" height="22" rx="5" fill="#FFF0E8" />
              <path d="M300 207h20M300 213h14" stroke="#F27845" strokeWidth="2" strokeLinecap="round" />
            </g>
            <g>
              <rect x="66" y="326" width="132" height="39" rx="8" fill="#203653" stroke="#ffffff" strokeOpacity=".1" />
              <circle cx="82" cy="345.5" r="4" fill="#F27845" />
              <text x="94" y="343" fill="#AEBBCC" fontFamily="Arial, sans-serif" fontSize="8" letterSpacing="1.1">ORIGIN</text>
              <text x="94" y="356" fill="#fff" fontFamily="Arial, sans-serif" fontSize="11" fontWeight="700">Origin</text>
            </g>
            <g>
              <rect x="422" y="56" width="132" height="39" rx="8" fill="#203653" stroke="#ffffff" strokeOpacity=".1" />
              <circle cx="438" cy="75.5" r="4" fill="#F27845" />
              <text x="450" y="73" fill="#AEBBCC" fontFamily="Arial, sans-serif" fontSize="8" letterSpacing="1.1">DESTINATION</text>
              <text x="450" y="86" fill="#fff" fontFamily="Arial, sans-serif" fontSize="11" fontWeight="700">Destination</text>
            </g>
          </svg>
          <div className="parcel-card"><div className="parcel-icon"><PackageCheck size={23} /></div><div><small>SHIPMENT STATUS</small><strong>On its way</strong><span>Moving through the network</span></div><span className="parcel-arrow"><ArrowRight size={18} /></span></div>
          <div className="visual-tag"><span className="network-marker" /> TRACKING MILESTONES</div>
        </div>
      </div>
    </section>
    <section className="track-section" id="track"><div className="section-heading"><span className="eyebrow">TRACK A DELIVERY</span><h2>One number. The full picture.</h2><p>Enter your tracking number for the latest shipment status and history.</p></div><TrackingForm compact /></section>
    <section className="services-section">
      <div className="section-heading"><span className="eyebrow">SHIPPING SOLUTIONS</span><h2>Built around the way you ship.</h2><p>Thoughtful delivery options for your parcels, your business, and your peace of mind.</p></div>
      <div className="service-grid">
        {[{ Icon: Globe2, title: "International shipping", text: "Explore cross-border parcel options and the shipment updates available for your route.", tag: "PROPOSED SERVICE" }, { Icon: Truck, title: "Domestic delivery", text: "Parcel delivery options for journeys within your country, with recorded progress updates.", tag: "PROPOSED SERVICE" }, { Icon: Plane, title: "Express shipping", text: "Ask about time-sensitive delivery options and the routes currently supported.", tag: "PROPOSED SERVICE" }, { Icon: Building2, title: "Business shipping", text: "Discuss recurring parcel needs and practical shipping workflows for your team.", tag: "PROPOSED SERVICE" }].map(({ Icon, title, text, tag }) => <article className="service-card" key={title}><span className="service-icon"><Icon size={21} /></span><span className="service-tag">{tag}</span><h3>{title}</h3><p>{text}</p><Link to="/services" aria-label={`Learn about ${title}`}>Learn more <ArrowRight size={15} /></Link></article>)}
      </div>
    </section>
    <section className="feature-section">
      <div className="section-heading"><span className="eyebrow">THE SWIFTTRACK DIFFERENCE</span><h2>Confidence, built into every delivery.</h2><p>Good logistics is more than moving a parcel. It is knowing what is happening next.</p></div>
      <div className="feature-grid">
        {[{ Icon: Truck, title: "Reliable shipping", copy: "Clear shipment records help you follow the journey as updates are added." }, { Icon: Globe2, title: "Transparent tracking", copy: "Review status, location, and recorded milestones in one place." }, { Icon: ShieldCheck, title: "Careful parcel handling", copy: "Shipment information is organized to support responsible handoffs and clear communication." }, { Icon: Headset, title: "Customer support", copy: "Find the right next step with shipment details and a clear path to get in touch." }].map(({ Icon, title, copy }, i) => <article className="feature-card" key={title}><span className="feature-icon"><Icon size={20} /></span><span className="feature-number">0{i + 1}</span><h3>{title}</h3><p>{copy}</p></article>)}
      </div>
    </section>
    <section className="steps-section">
      <div className="steps-inner">
        <div className="steps-intro"><span className="eyebrow">SIMPLE BY DESIGN</span><h2>From dispatch to doorstep, made easy.</h2><p>Follow your delivery in four simple steps, with useful updates as milestones are recorded.</p><Link className="text-link" to="/track">Track a parcel <ArrowRight size={16} /></Link></div>
        <div className="steps-list">
          {[{ Icon: Box, title: "Book your shipment", copy: "Arrange a shipment through an available SwiftTrack service." }, { Icon: PackageCheck, title: "Collection and processing", copy: "Your parcel is collected or handed over and prepared for its journey." }, { Icon: Search, title: "Track your shipment", copy: "Use your tracking number to review recorded updates and milestones." }, { Icon: CircleCheck, title: "Successful delivery", copy: "Check the final delivery update once it has been recorded." }].map(({ Icon, title, copy }, i) => <article className="step-card" key={title}><span className="step-count">0{i + 1}</span><span className="step-icon"><Icon size={19} /></span><div><h3>{title}</h3><p>{copy}</p></div></article>)}
        </div>
      </div>
    </section>
    <section className="global-section">
      <div className="global-inner">
        <div className="global-copy"><span className="eyebrow"><span /> CLEAR UPDATES</span><h2>Every parcel.<br /><em>A clearer journey.</em></h2><p>SwiftTrack brings recorded shipment updates together in one place, so you can follow the journey with more clarity.</p><div className="global-points"><span><Check size={15} /> Shipment visibility</span><span><Check size={15} /> Recorded milestones</span><span><Check size={15} /> Delivery details</span></div><Link className="button button-light" to="/about">Get to know SwiftTrack <ArrowRight size={16} /></Link></div>
        <div className="global-visual" aria-hidden="true"><div className="global-grid" /><div className="global-ring ring-a" /><div className="global-ring ring-b" /><svg viewBox="0 0 500 350" fill="none"><path d="M58 212c40-47 65-48 103-13 25 23 34 20 52-4 21-28 37-29 59-10 17 14 32 6 43-14 15-28 40-30 62-12 20 17 41 13 62-6" stroke="#536783" strokeWidth="21" strokeLinecap="round" /><path d="M58 212c40-47 65-48 103-13 25 23 34 20 52-4 21-28 37-29 59-10 17 14 32 6 43-14 15-28 40-30 62-12 20 17 41 13 62-6" stroke="#F27845" strokeWidth="2" strokeDasharray="5 8" strokeLinecap="round" /><circle cx="58" cy="212" r="7" fill="#F27845" stroke="#FFE0D2" strokeWidth="4" /><circle cx="439" cy="153" r="7" fill="#F27845" stroke="#FFE0D2" strokeWidth="4" /><path d="m237 115 30-13-7 14 17 8-2 4-20-4-9 12-4-2 4-14-12-2 3-3Z" fill="#FFB18A" /></svg><span className="global-label label-cm"><MapPin size={13} /> ORIGIN</span><span className="global-label label-yd"><MapPin size={13} /> DESTINATION</span><div className="global-status"><span className="global-status-icon"><Truck size={18} /></span><div><small>YOUR SHIPMENT</small><strong>Every mile, in view</strong></div><span className="status-check"><Check size={13} /></span></div><div className="global-caption"><span className="network-marker" /> TRACKED MILESTONES, CLEARLY SHARED</div></div>
      </div>
    </section>
    <section className="cta-band"><div><span className="eyebrow">READY WHEN YOU ARE</span><h2>Your next delivery deserves a clearer journey.</h2><p>Track a shipment or talk to our team about a delivery.</p></div><div className="cta-actions"><a className="button button-orange" href="#track">Track a shipment <ArrowRight size={17} /></a><Link className="cta-contact" to="/contact"><Headset size={16} /> Contact our team</Link></div></section>
  </>;
}

const serviceCards = [
  { id: "international", title: "International shipping", description: "Explore cross-border parcel options and the shipment updates available for your route.", image: "/images/swifttrack-airfreight.jpg", alt: "Cargo aircraft beside an airport hangar", Icon: Plane },
  { id: "domestic", title: "Domestic delivery", description: "Review parcel delivery options for journeys within your country and how progress is recorded.", image: "/images/swifttrack-courier.jpg", alt: "Delivery worker handling parcels beside a truck", Icon: Truck },
  { id: "express", title: "Express shipping", description: "Ask about time-sensitive shipment options and confirm which routes currently support them.", image: "/images/swifttrack-loading.jpg", alt: "Packages being loaded into a delivery van", Icon: Clock3 },
  { id: "business", title: "Business shipping", description: "Discuss recurring parcel needs and practical shipment workflows for your team.", image: "/images/swifttrack-warehouse.jpg", alt: "Shelves of parcels in a warehouse", Icon: Building2 },
  { id: "collection", title: "Parcel collection", description: "Ask the team about collection options and the information needed to prepare a shipment.", image: "/images/swifttrack-dock.jpg", alt: "Parcel handling at a warehouse loading dock", Icon: PackageCheck },
  { id: "tracking", title: "Shipment tracking", description: "Look up the latest status and timeline based on shipment events recorded by the team.", image: "/images/swifttrack-parcels.jpg", alt: "Cardboard packages arranged on warehouse shelving", Icon: Search }
];

function PremiumHome() {
  return <main className="premium-home">
    <section className="premium-hero">
      <div className="premium-hero-grid" aria-hidden="true" />
      <div className="premium-hero-inner">
        <ScrollReveal className="premium-hero-copy">
          <span className="eyebrow"><i /> SHIPPING, WITH CLARITY</span>
          <h1>Moving your world.<br /><em>Delivering your trust.</em></h1>
          <p>From collection to delivery, SwiftTrack helps you follow your shipment journey with clear updates and reliable tracking information.</p>
          <div className="hero-actions"><a className="button button-orange" href="#track">Track your shipment <ArrowRight size={17} /></a><Link className="button button-outline-light" to="/services">Explore our services <ArrowUpRight size={16} /></Link></div>
          <div className="hero-assurance"><span><Check size={14} /></span> Shipment information based on recorded updates</div>
        </ScrollReveal>
        <ScrollReveal className="premium-hero-visual" delay={120}>
          <Photo src="/images/swifttrack-hero.jpg" alt="Delivery worker loading parcels into a courier van" className="premium-hero-photo" loading="eager" />
          <div className="hero-photo-shade" />
          <div className="hero-route" aria-hidden="true"><span /><i /><b /></div>
          <div className="hero-photo-caption"><span className="caption-icon"><PackageCheck size={18} /></span><span><small>SHIPMENT VISIBILITY</small><strong>Every update, in one place</strong></span><ArrowUpRight size={17} /></div>
          <div className="hero-image-label"><span className="pulse-dot" /> CLEAR. CONSIDERED. CONNECTED.</div>
        </ScrollReveal>
      </div>
      <ScrollReveal className="hero-track-shell" delay={180}>
        <div className="hero-track-intro"><span className="eyebrow">SHIPMENT LOOKUP</span><h2>Where is your parcel?</h2><p>Enter a tracking number to review its latest recorded progress.</p></div>
        <div className="hero-track-form" id="track"><TrackingForm compact /><span className="track-example">Numbers contain 5–32 letters, digits, or hyphens.</span></div>
      </ScrollReveal>
    </section>

    <section className="highlight-strip" aria-label="SwiftTrack service highlights">
      <div className="highlight-inner">{[{ Icon: Eye, title: "Shipment visibility", copy: "A clear view of recorded progress" }, { Icon: RouteIcon, title: "Journey milestones", copy: "Status and location updates" }, { Icon: ShieldCheck, title: "Privacy considered", copy: "Personal details stay protected" }, { Icon: Headset, title: "Customer assistance", copy: "A path to the right next step" }].map(({ Icon, title, copy }, index) => <ScrollReveal className="highlight-item" key={title} delay={index * 50}><span className="highlight-icon"><Icon size={19} /></span><span><strong>{title}</strong><small>{copy}</small></span></ScrollReveal>)}</div>
    </section>

    <section className="service-showcase section-pad">
      <div className="section-heading section-heading-left"><span className="eyebrow">SHIPPING OPTIONS</span><h2>For the journeys that matter.</h2><p>Delivery service availability depends on your route and should be confirmed with the team. Shipment tracking is available for numbers registered in this app.</p></div>
      <div className="photo-service-grid">{serviceCards.map(({ id, title, description, image, alt, Icon }, index) => <ScrollReveal className="photo-service-wrap" key={id} delay={(index % 3) * 65}><article className="photo-service-card"><Link to={id === "tracking" ? "/track" : `/services#${id}`} className="photo-service-image"><Photo src={image} alt={alt} /><span className="service-image-icon"><Icon size={19} /></span><span className="image-arrow"><ArrowUpRight size={18} /></span></Link><div className="photo-service-copy"><span className="service-proposed">{id === "tracking" ? "AVAILABLE · REGISTERED SHIPMENTS" : "PROPOSED CATEGORY · CONFIRM AVAILABILITY"}</span><h3><Link to={id === "tracking" ? "/track" : `/services#${id}`}>{title}</Link></h3><p>{description}</p><Link className="text-link" to={id === "tracking" ? "/track" : `/services#${id}`}>{id === "tracking" ? "Track a shipment" : "Learn more"} <ArrowRight size={15} /></Link></div></article></ScrollReveal>)}</div>
      <div className="section-end-link"><Link className="button button-navy" to="/services">View all service details <ArrowRight size={16} /></Link></div>
    </section>

    <section className="story-band">
      <div className="story-band-inner">
        <ScrollReveal className="story-mosaic"><Photo src="/images/swifttrack-warehouse.jpg" alt="Packages arranged on tall warehouse shelving" /><Photo src="/images/swifttrack-airfreight.jpg" alt="Freight aircraft at an airport" /><Photo src="/images/swifttrack-packing.jpg" alt="Shipping boxes and packaging materials" /><span className="mosaic-note"><span className="network-marker" /> THE JOURNEY, MADE VISIBLE</span></ScrollReveal>
        <ScrollReveal className="story-band-copy" delay={100}><span className="eyebrow">A MORE THOUGHTFUL JOURNEY</span><h2>Good logistics starts with knowing what happens next.</h2><p>SwiftTrack brings shipment status, recorded locations, and event history into one straightforward view. You can see what has been recorded and understand the next step without guessing at live location data.</p><Link className="text-link text-link-light" to="/about">Get to know SwiftTrack <ArrowRight size={16} /></Link></ScrollReveal>
      </div>
    </section>

    <section className="process-section section-pad">
      <div className="section-heading"><span className="eyebrow">HOW IT WORKS</span><h2>Four steps. A clearer route.</h2><p>Shipment activity moves through these stages as updates are recorded.</p></div>
      <div className="process-track"><div className="process-line" aria-hidden="true" />{[{ Icon: Box, title: "Book your shipment", copy: "Arrange a shipment through an available SwiftTrack service." }, { Icon: PackageCheck, title: "Collection & processing", copy: "Your parcel is handed over and prepared for its journey." }, { Icon: Search, title: "Track your shipment", copy: "Use your tracking number to review status and event history." }, { Icon: CircleCheck, title: "Successful delivery", copy: "Review the delivery event once it has been recorded." }].map(({ Icon, title, copy }, index) => <ScrollReveal className="process-step" key={title} delay={index * 70}><span className="process-number">0{index + 1}</span><span className="process-icon"><Icon size={21} /></span><h3>{title}</h3><p>{copy}</p></ScrollReveal>)}</div>
    </section>

    <section className="value-section section-pad">
      <div className="value-header"><ScrollReveal><span className="eyebrow">THE SWIFTTRACK APPROACH</span><h2>Useful information.<br /><em>Thoughtfully shared.</em></h2></ScrollReveal><ScrollReveal delay={100}><p>We focus on clarity, convenience, and responsible handling of shipment information. No claims of live GPS or automatic carrier updates—just the progress our team has recorded.</p><Link className="text-link" to="/about">Explore our approach <ArrowRight size={15} /></Link></ScrollReveal></div>
      <div className="value-cards">{[{ Icon: ScanLine, title: "Recorded milestones", copy: "See shipment events with their saved dates, status, and location." }, { Icon: MapPin, title: "Route context", copy: "Review origin, destination, and the most recent recorded location." }, { Icon: ShieldCheck, title: "Privacy by design", copy: "Public tracking omits private contact details, street addresses, and admin notes." }].map(({ Icon, title, copy }, index) => <ScrollReveal className="value-card" key={title} delay={index * 65}><span className="value-icon"><Icon size={21} /></span><span className="value-index">0{index + 1}</span><h3>{title}</h3><p>{copy}</p></ScrollReveal>)}</div>
    </section>

    <FAQSection compact />
    <section className="closing-cta"><div className="closing-orbit" aria-hidden="true" /><ScrollReveal className="closing-cta-inner"><div><span className="eyebrow">YOUR NEXT STEP STARTS HERE</span><h2>Ready to send or follow a shipment?</h2><p>Check a tracking update or ask the team about a service category for your route.</p></div><div className="closing-actions"><Link className="button button-orange" to="/track">Track a parcel <ArrowRight size={17} /></Link><Link className="button button-outline-light" to="/contact">Contact SwiftTrack <ArrowUpRight size={16} /></Link></div></ScrollReveal></section>
  </main>;
}

function TrackPage() {
  return <main className="inner-page"><div className="page-intro"><span className="eyebrow">SHIPMENT LOOKUP</span><h1>Track a parcel.</h1><p>Your delivery journey, from first scan to final handoff.</p></div><TrackingForm /></main>;
}

function ServicesPage() {
  const details = [
    { ...serviceCards[0], overline: "01 / CROSS-BORDER", audience: "People and businesses sending parcels across borders.", how: "Confirm route availability and shipment requirements with the SwiftTrack team. Once registered, use the tracking number to review recorded events.", benefits: ["Review shipment milestones", "See route details when available", "Keep key shipment information together"], note: "Route coverage, customs requirements, timing, and pricing must be confirmed before booking." },
    { ...serviceCards[1], overline: "02 / WITHIN YOUR COUNTRY", audience: "Senders arranging parcel delivery within a supported domestic route.", how: "Confirm the destination and service availability, register the shipment, and share its tracking number with the recipient.", benefits: ["Simple shipment lookup", "Recorded status history", "Route context in one view"], note: "Domestic availability and collection arrangements vary by route and require confirmation." },
    { ...serviceCards[2], overline: "03 / TIME-SENSITIVE", audience: "Senders with a shipment that may need a priority option.", how: "Discuss the parcel, destination, and timing needs with the team before selecting an available service.", benefits: ["Check route-specific options", "Follow recorded shipment progress", "Review the estimated date when supplied"], note: "No delivery speed or guarantee is implied. Timing depends on the confirmed route and service." },
    { ...serviceCards[3], overline: "04 / FOR ORGANISATIONS", audience: "Teams exploring recurring parcel and order fulfilment workflows.", how: "Share your shipment pattern and route needs with the team to discuss what can be supported.", benefits: ["Discuss recurring shipment needs", "Keep shipment records organized", "Give recipients a public lookup path"], note: "Business capacity, integrations, collection schedules, and pricing must be confirmed." },
    { ...serviceCards[4], overline: "05 / HANDOFF OPTIONS", audience: "Senders who want to understand how to hand over a parcel.", how: "Ask the team whether collection or another handoff method is available for the shipment route.", benefits: ["Confirm suitable handoff details", "Prepare parcel information before booking", "Follow events after registration"], note: "Pickup areas, times, and availability have not been configured in this application." },
    { ...serviceCards[5], overline: "06 / SHIPMENT VISIBILITY", audience: "Anyone with a SwiftTrack tracking number.", how: "Enter a valid tracking number to view status, route details, the latest recorded location, and event history.", benefits: ["Review shipment status", "See the recorded event timeline", "Public results omit private contact data"], note: "Updates are entered by the SwiftTrack team. Tracking is not GPS or an automatic carrier feed." }
  ];
  return <main className="service-page">
    <section className="interior-hero service-page-hero"><Photo src="/images/swifttrack-airfreight.jpg" alt="Cargo aircraft parked near an airport hangar" className="interior-hero-photo" loading="eager" /><div className="interior-hero-overlay" /><div className="interior-hero-content"><ScrollReveal><span className="eyebrow"><i /> SWIFTTRACK SERVICE CATEGORIES</span><h1>Shipping options,<br /><em>explained clearly.</em></h1><p>Explore the services SwiftTrack is shaping. We’ll confirm route coverage, booking details, timing, and pricing before you make a decision.</p><Link className="button button-orange" to="/contact">Ask about a service <ArrowRight size={17} /></Link></ScrollReveal><div className="interior-hero-side-note"><span className="pulse-dot" /> ROUTE AVAILABILITY IS CONFIRMED WITH THE TEAM</div></div></section>
    <section className="service-page-intro"><ScrollReveal><span className="eyebrow">START WITH YOUR ROUTE</span><h2>One clear conversation before every shipment.</h2><p>Delivery services below are proposed categories. Tracking is available for shipments registered in this app. Details such as coverage, timing, collection, and cost are confirmed individually.</p></ScrollReveal><div className="service-index-grid">{details.map(({ id, title, Icon }, index) => <a key={id} href={`#${id}`}><span>0{index + 1}</span><Icon size={18} /><strong>{title}</strong><ArrowDownRight size={15} /></a>)}</div></section>
    <section className="service-details-list">{details.map(({ id, title, description, image, alt, Icon, overline, audience, how, benefits, note }, index) => <article className={`service-detail ${index % 2 ? "service-detail-reverse" : ""}`} id={id} key={id}><ScrollReveal className="service-detail-photo"><Photo src={image} alt={alt} /><span className="service-detail-number">0{index + 1}</span></ScrollReveal><ScrollReveal className="service-detail-copy" delay={80}><span className="eyebrow"><Icon size={14} /> {overline}</span><h2>{title}</h2><p className="service-detail-lead">{description}</p><div className="service-detail-block"><h3>How it works</h3><p>{how}</p></div><div className="service-detail-block"><h3>What you can expect</h3><ul>{benefits.map((benefit) => <li key={benefit}><Check size={15} /> {benefit}</li>)}</ul></div><div className="service-audience"><strong>May suit</strong><p>{audience}</p></div><p className="service-disclaimer">{note}</p><Link className="text-link" to={id === "tracking" ? "/track" : "/contact"}>{id === "tracking" ? "Track a shipment" : "Ask about availability"} <ArrowRight size={15} /></Link></ScrollReveal></article>)}</section>
    <section className="service-page-cta"><ScrollReveal><span className="eyebrow">NEED HELP CHOOSING?</span><h2>Start with the route and what you need to send.</h2><p>SwiftTrack can confirm which options are available before you book.</p><Link className="button button-orange" to="/contact">Get in touch <ArrowRight size={16} /></Link></ScrollReveal><Photo src="/images/swifttrack-packing.jpg" alt="Parcel boxes and packaging materials in a warehouse" /></section>
  </main>;
}

function AboutPage() {
  const values = [{ Icon: Eye, title: "Clarity", copy: "Make shipment status and recorded updates straightforward to understand." }, { Icon: ShieldCheck, title: "Privacy", copy: "Protect personal customer details in public tracking results." }, { Icon: ClipboardCheck, title: "Care", copy: "Keep shipment information organized and updates useful." }, { Icon: Headset, title: "Responsiveness", copy: "Help customers understand where to look and what to do next." }];
  return <main className="about-page">
    <section className="interior-hero about-page-hero"><Photo src="/images/swifttrack-dock.jpg" alt="Parcel handling at a warehouse loading dock" className="interior-hero-photo" loading="eager" /><div className="interior-hero-overlay" /><div className="interior-hero-content"><ScrollReveal><span className="eyebrow"><i /> ABOUT SWIFTTRACK</span><h1>Delivery feels better<br /><em>when it’s clear.</em></h1><p>SwiftTrack is a parcel tracking experience built to make shipment progress easier to follow and shipment details easier to find.</p><Link className="button button-orange" to="/track">Follow a shipment <ArrowRight size={17} /></Link></ScrollReveal><div className="interior-hero-side-note"><span className="pulse-dot" /> BUILT AROUND RECORDED SHIPMENT UPDATES</div></div></section>
    <section className="about-intro section-pad"><ScrollReveal className="about-intro-copy"><span className="eyebrow">OUR STORY</span><h2>Less uncertainty between dispatch and delivery.</h2><p>SwiftTrack’s story is the customer experience it is built to create: a straightforward way to follow shipment progress and understand what has happened so far. The product brings status, route, recorded location, and event history into one public tracking experience.</p><p>We do not publish an invented company timeline or operational footprint. Our focus is to make shipment information easier to understand, keep private customer details private, and communicate what the system can actually show.</p></ScrollReveal><ScrollReveal className="about-intro-image" delay={100}><Photo src="/images/swifttrack-warehouse.jpg" alt="Warehouse shelves holding shipping parcels" /><div><span className="highlight-icon"><ScanLine size={19} /></span><strong>A transparent shipment record</strong><small>Status · event history · route details</small></div></ScrollReveal></section>
    <section className="mission-section"><div className="mission-inner">{[{ overline: "OUR MISSION", title: "Make shipment progress easier to follow.", copy: "We aim to give senders and recipients a clear place to review recorded shipment details and understand what has happened so far." }, { overline: "OUR VISION", title: "A more considered tracking experience.", copy: "We want shipment communication to feel useful, honest, and convenient at every stage—without implying visibility or integrations the system does not provide." }].map((item, index) => <ScrollReveal className={`mission-card ${index ? "mission-card-orange" : ""}`} key={item.overline} delay={index * 90}><span className="eyebrow">{item.overline}</span><h2>{item.title}</h2><p>{item.copy}</p></ScrollReveal>)}</div></section>
    <section className="values-section section-pad"><div className="section-heading section-heading-left"><span className="eyebrow">WHY SWIFTTRACK</span><h2>A tracking experience built for clarity.</h2><p>These are the principles we use to shape the product and how it communicates.</p></div><div className="value-cards value-cards-four">{values.map(({ Icon, title, copy }, index) => <ScrollReveal className="value-card" key={title} delay={index * 55}><span className="value-icon"><Icon size={21} /></span><span className="value-index">0{index + 1}</span><h3>{title}</h3><p>{copy}</p></ScrollReveal>)}</div></section>
    <section className="about-visibility"><div className="about-visibility-inner"><ScrollReveal><span className="eyebrow">OUR APPROACH TO VISIBILITY</span><h2>Recorded clearly.<br /><em>Never overstated.</em></h2><p>Shipment events are entered by the SwiftTrack team. Public tracking can show the current status, an estimated delivery date when available, route details, and event history. It does not show live GPS, automatic carrier scans, street addresses, personal contact details, or administrator notes.</p><Link className="button button-outline-light" to="/track">See shipment tracking <ArrowRight size={16} /></Link></ScrollReveal><ScrollReveal className="visibility-photo" delay={120}><Photo src="/images/swifttrack-loading.jpg" alt="Parcels being loaded into a delivery vehicle" /><div className="visibility-caption"><ShieldCheck size={18} /><span><strong>Useful updates, carefully shared</strong><small>Shipment progress without private details</small></span></div></ScrollReveal></div></section>
    <section className="about-process section-pad"><ScrollReveal className="about-process-title"><span className="eyebrow">OUR TRACKING PROCESS</span><h2>One number connects the journey.</h2><p>From shipment registration through the last recorded milestone.</p></ScrollReveal><div className="about-process-steps">{["Shipment registered", "Events recorded", "Status reviewed", "Delivery recorded"].map((label, index) => <ScrollReveal className="about-process-step" key={label} delay={index * 60}><span>0{index + 1}</span><strong>{label}</strong></ScrollReveal>)}</div></section>
    <section className="service-page-cta about-cta"><ScrollReveal><span className="eyebrow">A CLEARER VIEW STARTS HERE</span><h2>See what’s happening with your shipment.</h2><p>Have a tracking number? Open your shipment timeline. Want to ask about an available route? Contact SwiftTrack.</p><div className="hero-actions"><Link className="button button-orange" to="/track">Track a parcel <ArrowRight size={16} /></Link><Link className="text-link" to="/contact">Contact the team <ArrowUpRight size={16} /></Link></div></ScrollReveal><Photo src="/images/swifttrack-parcels.jpg" alt="Shipping boxes organized on metal warehouse shelves" /></section>
  </main>;
}

const pageCopy = {
  about: { kicker: "ABOUT SWIFTTRACK", title: "Moving with care. Communicating with clarity.", intro: "SwiftTrack is built around a simple idea: getting a parcel should feel straightforward, not uncertain.", sections: [["A more thoughtful journey", "From the first handoff to the final mile, we make recorded shipment milestones easier to follow with clear status updates, useful locations and a timeline."], ["Convenience at every step", "Look up shipment progress in one place and review the latest recorded event when you need it."], ["No guesswork, no false promises", "Tracking reflects shipment information entered by our team. We don't claim continuous GPS visibility or automatic carrier integrations."]] },
  services: { kicker: "OUR SERVICES", title: "Shipping options for every kind of journey.", intro: "Explore the service categories SwiftTrack is shaping. Availability depends on your route and should be confirmed with the team.", sections: [["International shipping", "Ask about cross-border parcel options and shipment updates for your route."], ["Domestic parcel delivery", "Explore delivery options for parcels moving within your country."], ["Express and business shipping", "Discuss time-sensitive deliveries or recurring parcel needs with the SwiftTrack team."]] },
  contact: { kicker: "GET IN TOUCH", title: "We're here to help things along.", intro: "Have a question about a shipment or a delivery need? Share the details in the inquiry form below.", sections: [["Shipment support", "Keep your tracking number handy. Public tracking shows the latest recorded event."], ["Business enquiries", "Tell us what you ship and where you need to deliver."], ["Message delivery", "The inquiry form is a design preview. Message delivery needs a backend connection before it can be used."]] }
};

function ContactForm() {
  const [notice, setNotice] = useState("");
  function submit(event) {
    event.preventDefault();
    setNotice("This form is not connected yet, so your message has not been sent. Please contact the site administrator to configure message delivery.");
  }
  return <>
    <form className="contact-form" onSubmit={submit} onChange={() => setNotice("")}>
      <div className="contact-form-heading"><span className="eyebrow">SEND AN INQUIRY</span><h2>How can we help?</h2><p>All fields are required. This preview does not send or store your information.</p></div>
      <div className="contact-fields">
        <label>Name<input name="name" autoComplete="name" required maxLength={100} /></label>
        <label>Email<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
        <label className="contact-field-wide">Subject<input name="subject" required maxLength={140} /></label>
        <label className="contact-field-wide">Message<textarea name="message" required rows="5" maxLength={3000} /></label>
      </div>
      <button className="button button-orange" type="submit">Check inquiry <ArrowRight size={17} /></button>
      {notice && <p className="contact-form-notice" role="status">{notice}</p>}
    </form>
    <section className="contact-faq"><span className="eyebrow">QUICK ANSWERS</span><h2>Frequently asked questions</h2>
      <details><summary>Where can I find my tracking number?</summary><p>Your sender should share it when the shipment is registered.</p></details>
      <details><summary>Why has my shipment not updated?</summary><p>Tracking changes when a new event is recorded. Contact the sender if you need help confirming the shipment details.</p></details>
      <details><summary>Does tracking show live GPS?</summary><p>No. Public tracking displays recorded shipment events and does not provide continuous GPS location.</p></details>
    </section>
  </>;
}

function ContactPage() {
  return <main className="contact-page">
    <section className="interior-hero contact-page-hero"><Photo src="/images/swifttrack-packing.jpg" alt="Shipping boxes and packing materials ready for dispatch" className="interior-hero-photo" loading="eager" /><div className="interior-hero-overlay" /><div className="interior-hero-content"><ScrollReveal><span className="eyebrow"><i /> CONTACT SWIFTTRACK</span><h1>Let’s find the<br /><em>right next step.</em></h1><p>For a shipment question, have your tracking number ready. For service enquiries, include the route and parcel details you’d like to discuss.</p><a className="button button-orange" href="#inquiry">Write an inquiry <ArrowDownRight size={17} /></a></ScrollReveal><div className="interior-hero-side-note"><span className="pulse-dot" /> MESSAGE DELIVERY REQUIRES A BACKEND CONNECTION</div></div></section>
    <section className="contact-content section-pad" id="inquiry"><ScrollReveal className="contact-intro"><span className="eyebrow">HOW WE CAN HELP</span><h2>Send the details that will help us understand your question.</h2><p>The inquiry form is a frontend preview. It validates required fields but does not send or store information until a message service is configured.</p><div className="contact-info-note"><ShieldCheck size={18} /><span><strong>No placeholder contacts</strong><small>There is no verified public email, phone number, or office address configured for this site.</small></span></div></ScrollReveal><ScrollReveal className="contact-form-wrap" delay={100}><ContactForm /></ScrollReveal></section>
    <FAQSection />
  </main>;
}

function InfoPage({ type }) {
  const copy = pageCopy[type];
  return <main className="inner-page info-page"><div className="page-intro"><span className="eyebrow">{copy.kicker}</span><h1>{copy.title}</h1><p>{copy.intro}</p></div><div className="info-columns">{copy.sections.map(([title, body], i) => <article key={title}><span className="info-index">0{i + 1}</span><h2>{title}</h2><p>{body}</p></article>)}</div>{type === "contact" && <div className="contact-layout"><ContactForm /></div>}</main>;
}

function NotFound() {
  return <main className="inner-page"><div className="page-intro"><span className="eyebrow">PAGE NOT FOUND</span><h1>We lost that route.</h1><p>Let's get you back on the right track.</p><Link className="button button-orange" to="/">Back to home <ArrowRight size={17} /></Link></div></main>;
}

export default function App() {
  const location = useLocation();
  const adminDashboard = location.pathname.startsWith("/admin") && location.pathname !== "/admin/login";
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView({ behavior: "smooth", block: "start" });
      else window.scrollTo(0, 0);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [location.pathname, location.hash]);
  useEffect(() => {
    const page = location.pathname;
    const metadata = page.startsWith("/track")
      ? ["Track a parcel | SwiftTrack", "Look up your SwiftTrack shipment to review its latest recorded status, route, and tracking events."]
      : page === "/services"
        ? ["Shipping services | SwiftTrack", "Explore SwiftTrack shipping categories and confirm route availability with the team."]
        : page === "/about"
          ? ["About SwiftTrack | Clear shipment updates", "Learn how SwiftTrack makes shipment progress easier to follow with clear recorded updates."]
          : page === "/contact"
            ? ["Contact SwiftTrack | Shipment support", "Review shipment support information and the SwiftTrack inquiry form."]
            : page.startsWith("/admin")
              ? ["Administrator | SwiftTrack", "SwiftTrack shipment administration."]
              : ["SwiftTrack | Parcel tracking, made clear", "Track shipment progress with clear, recorded updates from SwiftTrack. Follow your parcel's journey in one place."];
    document.title = metadata[0];
    const description = document.querySelector('meta[name="description"]');
    if (description) description.setAttribute("content", metadata[1]);
    const socialTitle = document.querySelector('meta[property="og:title"]');
    if (socialTitle) socialTitle.setAttribute("content", metadata[0]);
    const socialDescription = document.querySelector('meta[property="og:description"]');
    if (socialDescription) socialDescription.setAttribute("content", metadata[1]);
  }, [location.pathname]);
  return <>{!adminDashboard && <Header />}<Routes><Route path="/" element={<PremiumHome />} /><Route path="/track" element={<TrackPage />} /><Route path="/about" element={<AboutPage />} /><Route path="/services" element={<ServicesPage />} /><Route path="/contact" element={<ContactPage />} /><Route path="/admin" element={<Admin />} /><Route path="/admin/login" element={<Login />} /><Route path="*" element={<NotFound />} /></Routes>{!adminDashboard && <Footer />}</>;
}
