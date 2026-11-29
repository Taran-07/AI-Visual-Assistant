import { useEffect, useRef, useState } from "react";
import * as api from "./api";

const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };

function speak(text, s) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = s.rate; u.lang = s.lang;
  window.speechSynthesis.speak(u);
}

function Home({ go }) {
  const steps = ["Upload or capture an image", "InceptionV3 extracts visual features", "LSTM + attention writes the sentence", "The caption is read aloud"];
  return (
    <section className="space-y-8">
      <div className="rounded-3xl bg-gradient-to-br from-indigo-600 to-violet-600 p-10 text-white">
        <h1 className="text-4xl font-bold">See the world through words</h1>
        <p className="mt-3 max-w-2xl text-lg text-indigo-100">
          AI Visual Assistant describes any picture in plain English and reads it aloud, built for visually impaired users.
        </p>
        <button onClick={() => go("caption")} className="mt-6 rounded-xl bg-white px-6 py-3 font-semibold text-indigo-700 hover:bg-indigo-50">
          Describe an image
        </button>
      </div>
      <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((s, i) => (
          <li key={s} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <span className="text-3xl font-bold text-indigo-600">{i + 1}</span>
            <p className="mt-2 text-slate-700">{s}</p>
          </li>
        ))}
      </ol>
      <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
        Accessibility note: captions are AI predictions and can be wrong or incomplete on complex scenes. Treat them as assistance, not guaranteed fact.
      </p>
    </section>
  );
}

function Camera({ onShot, onClose }) {
  const v = useRef(), stream = useRef();
  useEffect(() => {
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } })
      .then((s) => { stream.current = s; v.current.srcObject = s; })
      .catch(() => { alert("Camera unavailable"); onClose(); });
    return () => stream.current?.getTracks().forEach((t) => t.stop());
  }, []);
  const snap = () => {
    const c = document.createElement("canvas");
    c.width = v.current.videoWidth; c.height = v.current.videoHeight;
    c.getContext("2d").drawImage(v.current, 0, 0);
    c.toBlob((b) => { onShot(new File([b], "camera.jpg", { type: "image/jpeg" })); onClose(); }, "image/jpeg", 0.9);
  };
  return (
    <div className="space-y-3">
      <video ref={v} autoPlay playsInline className="w-full rounded-xl bg-black" />
      <div className="flex gap-3">
        <button onClick={snap} className="rounded-lg bg-indigo-600 px-4 py-2 text-white">Take photo</button>
        <button onClick={onClose} className="rounded-lg border px-4 py-2">Cancel</button>
      </div>
    </div>
  );
}

function Caption({ token, settings }) {
  const [file, setFile] = useState(null), [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const [cam, setCam] = useState(false), [drag, setDrag] = useState(false);

  const pick = (f) => {
    if (!f) return;
    setFile(f); setResult(null); setErr("");
    setPreview(URL.createObjectURL(f));
  };
  const run = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api.generate(file, token);
      setResult(r);
      if (settings.auto) speak(r.caption, settings);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <section className="grid gap-6 md:grid-cols-2">
      <div className="space-y-4">
        {cam ? <Camera onShot={pick} onClose={() => setCam(false)} /> : (
          <label
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }}
            className={`flex min-h-64 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-4 text-center ${drag ? "border-indigo-500 bg-indigo-50" : "border-slate-300 bg-white"}`}
          >
            {preview ? <img src={preview} alt="Selected upload preview" className="max-h-72 rounded-lg" /> : <span className="text-slate-500">Click or drag an image here (JPG, PNG, WebP, max 5 MB)</span>}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => pick(e.target.files[0])} aria-label="Choose an image to describe" />
          </label>
        )}
        <div className="flex gap-3">
          <button onClick={() => setCam(true)} className="rounded-lg border bg-white px-4 py-2">Use camera</button>
          <button disabled={!file || busy} onClick={run} className="flex-1 rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white disabled:opacity-40">
            {busy ? "Generating…" : "Generate caption"}
          </button>
        </div>
      </div>
      <div className="rounded-2xl border bg-white p-6 shadow-sm" aria-live="polite">
        <h2 className="text-lg font-semibold text-slate-800">Generated description</h2>
        {err && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-red-700">{err}</p>}
        {result ? (
          <>
            <p className="mt-4 text-2xl leading-snug text-slate-900">{result.caption}</p>
            <p className="mt-2 text-sm text-slate-500">Generated in {result.seconds}s{result.id ? " · saved to history" : " · log in to save history"}</p>
            <button onClick={() => speak(result.caption, settings)} className="mt-4 rounded-lg bg-emerald-600 px-4 py-2 text-white">🔊 Listen</button>
          </>
        ) : !err && <p className="mt-4 text-slate-500">Your caption appears here.</p>}
      </div>
    </section>
  );
}

function History({ token, settings }) {
  const [rows, setRows] = useState(null), [stats, setStats] = useState(null), [err, setErr] = useState("");
  const refresh = () => Promise.all([api.history(token), api.profile(token)]).then(([h, p]) => { setRows(h); setStats(p); }).catch((e) => setErr(e.message));
  useEffect(() => { if (token) refresh(); }, [token]);
  if (!token) return <p className="text-slate-600">Log in to see your caption history.</p>;
  if (err) return <p role="alert" className="text-red-700">{err}</p>;
  if (!rows) return <p>Loading…</p>;
  return (
    <section className="space-y-4">
      <p className="text-slate-700">Total captions generated: <b>{stats?.total_captions}</b></p>
      {!rows.length && <p className="text-slate-500">Nothing saved yet.</p>}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((r) => (
          <li key={r.id} className="overflow-hidden rounded-2xl border bg-white shadow-sm">
            <img src={api.imageUrl(r.id, token)} alt={r.caption} className="h-44 w-full object-cover" />
            <div className="space-y-2 p-4">
              <p className="text-slate-900">{r.caption}</p>
              <p className="text-xs text-slate-500">{new Date(r.created * 1000).toLocaleString()}</p>
              <div className="flex gap-2">
                <button onClick={() => speak(r.caption, settings)} className="rounded border px-3 py-1 text-sm">🔊 Listen</button>
                <button onClick={() => api.remove(r.id, token).then(refresh)} className="rounded border px-3 py-1 text-sm text-red-700">Delete</button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Settings({ settings, set }) {
  return (
    <section className="max-w-md space-y-5 rounded-2xl border bg-white p-6 shadow-sm">
      <label className="block">Text size
        <select value={settings.size} onChange={(e) => set({ ...settings, size: +e.target.value })} className="mt-1 block w-full rounded border p-2">
          <option value={16}>Normal</option><option value={20}>Large</option><option value={24}>Extra large</option>
        </select>
      </label>
      <label className="block">Speech speed: {settings.rate}x
        <input type="range" min="0.5" max="1.5" step="0.1" value={settings.rate} onChange={(e) => set({ ...settings, rate: +e.target.value })} className="mt-1 block w-full" />
      </label>
      <label className="block">Speech language
        <select value={settings.lang} onChange={(e) => set({ ...settings, lang: e.target.value })} className="mt-1 block w-full rounded border p-2">
          <option value="en-US">English (US)</option><option value="en-IN">English (India)</option><option value="en-GB">English (UK)</option>
        </select>
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={settings.auto} onChange={(e) => set({ ...settings, auto: e.target.checked })} /> Read caption aloud automatically
      </label>
    </section>
  );
}

function AuthBox({ onAuth, close }) {
  const [mode, setMode] = useState("login"), [u, setU] = useState(""), [p, setP] = useState(""), [e, setE] = useState(""), [err, setErr] = useState("");
  const submit = async (ev) => {
    ev.preventDefault();
    try { onAuth(await (mode === "login" ? api.login(u, p) : api.register(u, p, e))); close(); }
    catch (x) { setErr(x.message); }
  };
  return (
    <form onSubmit={submit} className="mx-auto max-w-sm space-y-3 rounded-2xl border bg-white p-6 shadow">
      <h2 className="text-xl font-semibold">{mode === "login" ? "Log in" : "Create account"}</h2>
      <input value={u} onChange={(x) => setU(x.target.value)} placeholder="Username" aria-label="Username" className="w-full rounded border p-2" required />
      {mode === "register" && <input value={e} onChange={(x) => setE(x.target.value)} placeholder="Email (optional)" aria-label="Email" className="w-full rounded border p-2" />}
      <input type="password" value={p} onChange={(x) => setP(x.target.value)} placeholder="Password (6+ chars)" aria-label="Password" className="w-full rounded border p-2" required />
      {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
      <button className="w-full rounded bg-indigo-600 py-2 font-semibold text-white">{mode === "login" ? "Log in" : "Register"}</button>
      <button type="button" onClick={() => setMode(mode === "login" ? "register" : "login")} className="w-full text-sm text-indigo-700 underline">
        {mode === "login" ? "New here? Create an account" : "Have an account? Log in"}
      </button>
    </form>
  );
}

export default function App() {
  const [tab, setTab] = useState("home");
  const [auth, setAuth] = useState(() => load("auth", null));
  const [settings, setSettings] = useState(() => load("settings", { size: 16, rate: 1, lang: "en-US", auto: false }));
  const [ready, setReady] = useState(null);

  useEffect(() => { localStorage.setItem("settings", JSON.stringify(settings)); document.documentElement.style.setProperty("--base", settings.size + "px"); }, [settings]);
  useEffect(() => { auth ? localStorage.setItem("auth", JSON.stringify(auth)) : localStorage.removeItem("auth"); }, [auth]);
  useEffect(() => { api.health().then(setReady).catch(() => setReady({ model_ready: false, detail: "Backend unreachable" })); }, []);

  const token = auth?.token;
  const tabs = [["home", "Home"], ["caption", "Caption"], ["history", "History"], ["settings", "Settings"]];
  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      <a href="#main" className="sr-only focus:not-sr-only">Skip to content</a>
      <header className="border-b bg-white">
        <nav className="mx-auto flex max-w-5xl flex-wrap items-center gap-2 p-4" aria-label="Main">
          <span className="mr-4 text-lg font-bold text-indigo-700">AI Visual Assistant</span>
          {tabs.map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} aria-current={tab === k ? "page" : undefined}
              className={`rounded-lg px-3 py-1.5 ${tab === k ? "bg-indigo-600 text-white" : "hover:bg-slate-100"}`}>{l}</button>
          ))}
          <span className="ml-auto" />
          {auth ? (
            <><span className="text-sm">Hi, {auth.username}</span><button onClick={() => setAuth(null)} className="rounded border px-3 py-1 text-sm">Log out</button></>
          ) : <button onClick={() => setTab("auth")} className="rounded border px-3 py-1 text-sm">Log in</button>}
        </nav>
      </header>
      {ready && !ready.model_ready && (
        <p role="alert" className="bg-amber-100 p-3 text-center text-sm text-amber-900">Model not ready: {ready.detail}</p>
      )}
      <main id="main" className="mx-auto max-w-5xl p-4 py-8">
        {tab === "home" && <Home go={setTab} />}
        {tab === "caption" && <Caption token={token} settings={settings} />}
        {tab === "history" && <History token={token} settings={settings} />}
        {tab === "settings" && <Settings settings={settings} set={setSettings} />}
        {tab === "auth" && <AuthBox onAuth={setAuth} close={() => setTab("caption")} />}
      </main>
    </div>
  );
}
