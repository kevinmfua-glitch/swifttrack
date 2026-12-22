import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, LockKeyhole } from "lucide-react";
import { api, jsonRequest } from "../api.js";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  async function submit(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      await api("/auth/login", jsonRequest("POST", { email, password }));
      navigate("/admin", { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }
  return <main className="login-page"><Link to="/" className="back-link"><ArrowLeft size={16} /> Back to SwiftTrack</Link><section className="login-card"><div className="login-symbol"><LockKeyhole size={23} /></div><span className="eyebrow">SECURE ADMINISTRATION</span><h1>Welcome back.</h1><p>Sign in to manage shipments and delivery updates.</p><form onSubmit={submit}><label htmlFor="admin-email">Email address</label><input id="admin-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /><label htmlFor="admin-password">Password</label><input id="admin-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />{error && <p className="form-message form-error" role="alert">{error}</p>}<button className="button button-orange login-submit" disabled={loading}>{loading ? "Signing in…" : <>Sign in securely <ArrowRight size={16} /></>}</button></form><small className="login-security"><LockKeyhole size={13} /> Protected administrator access</small></section></main>;
}
