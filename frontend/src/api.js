export const API = import.meta.env.VITE_API_URL || "http://localhost:8000";

async function call(path, { token, ...opts } = {}) {
  const res = await fetch(API + path, {
    ...opts,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(opts.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.detail || `Request failed (${res.status})`);
  return body;
}
const json = (b) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });

export const health = () => call("/api/health");
export const register = (u, p, e) => call("/api/auth/register", json({ username: u, password: p, email: e }));
export const login = (u, p) => call("/api/auth/login", json({ username: u, password: p }));
export const generate = (file, token) => {
  const fd = new FormData();
  fd.append("file", file);
  return call("/api/caption/generate", { method: "POST", body: fd, token });
};
export const history = (token) => call("/api/caption/history", { token });
export const remove = (id, token) => call(`/api/caption/${id}`, { method: "DELETE", token });
export const profile = (token) => call("/api/user/profile", { token });
export const imageUrl = (id, token) => `${API}/api/caption/${id}/image?token=${token}`;
