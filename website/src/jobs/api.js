// Keep editing available after the network drops on an open profile.
import { demoRequest } from "./demo.js";

// The public key identifies the project. PostgreSQL authenticates the caller
// and enforces ownership on every request, including direct RPC calls.
const base = import.meta.env.VITE_JOBS_SUPABASE_URL?.replace(/\/+$/, "");
const key = import.meta.env.VITE_JOBS_PUBLISHABLE_KEY;
export const configured = Boolean(base && key?.startsWith("sb_publishable_"));
const sessionKey = "justhireme.jobs.session";

export function readSession() {
  try {
    const stored = JSON.parse(sessionStorage.getItem(sessionKey));
    if (stored?.expires > Date.now()) return stored;
  } catch {
    // A blocked storage API still permits in-memory sign-in.
  }
  return null;
}

export function storeSession(session) {
  try {
    if (session) sessionStorage.setItem(sessionKey, JSON.stringify(session));
    else sessionStorage.removeItem(sessionKey);
  } catch {
    // The current tab can continue without persistence.
  }
}

async function request(path, data, token, signal) {
  // The browser-only page must never fall through to the account-backed API,
  // even if the wrong session is passed to rpc() or signOut().
  if (document.documentElement.hasAttribute("data-demo")) throw new Error("Account requests are disabled on this board.");
  const headers = { apikey: key, "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  const response = await fetch(base + path, {
    method: "POST", headers, body: JSON.stringify(data), signal,
  });
  const result = await response.json().catch(() => null);
  if (response.ok) return result;
  if (response.status === 429) throw new Error("Too many attempts. Wait a minute and try again.");
  if (path.endsWith("/verify")) throw new Error("That code didn’t work. Check it or request a new one.");
  if (response.status === 401) throw new Error("Your session expired. Sign in again.");
  if (result?.code === "23505") throw new Error("You’ve already applied for this role.");
  if (result?.code === "23514") throw new Error("Check the length of each field and try again.");
  if (result?.code === "P0001") throw new Error("This action is no longer available. Refresh the page.");
  throw new Error("We couldn’t complete that request. Please try again.");
}

export function sendCode(email) {
  return request("/auth/v1/otp", { email, create_user: true });
}

export async function verifyCode(email, token) {
  const data = await request("/auth/v1/verify", { email, token, type: "email" });
  return { token: data.access_token, email: data.user.email, expires: Date.now() + data.expires_in * 1000 };
}

export function signOut(session) {
  storeSession(null);
  return request("/auth/v1/logout?scope=local", {}, session.token);
}

export async function rpc(session, name, data, signal) {
  if (session?.demo) {
    signal?.throwIfAborted();
    return demoRequest(session, name, data, signal);
  }
  return request("/rest/v1/rpc/notebook_" + name, data, session?.token, signal);
}
