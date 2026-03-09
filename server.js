// ═══════════════════════════════════════════════
//  tonED — Admin Backend (Railway + Node.js)
//  Secret URL: /admin?secret=toned-admin-2026
//  Reads/writes Firestore (same DB as client app)
// ═══════════════════════════════════════════════

const express  = require('express');
const cors     = require('cors');
const admin    = require('firebase-admin');

const app  = express();
const PORT = process.env.PORT || 3000;

// ── SECRET ───────────────────────────────────
const ADMIN_SECRET = process.env.ADMIN_SECRET || 'toned-admin-2026';

// ── FIREBASE ADMIN SDK ────────────────────────
// Uses FIREBASE_SERVICE_ACCOUNT env var (set in Railway dashboard)
const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

// ── CLIENTS CONFIG ────────────────────────────
const CLIENTS = {
  jemimah:  { name:'Jemimah Keziah Isipin', short:'Jemimah',  gender:'female', pin:'1111', h:157.48, w:50,  age:22, color:'#16a34a' },
  anjelina: { name:'Anjelina Gozo',          short:'Anjelina', gender:'female', pin:'2222', h:152,    w:64,  age:23, color:'#1d4ed8' },
  bryan:    { name:'Bryan Dave Semania',     short:'Bryan',    gender:'male',   pin:'3333', h:167.64, w:75,  age:24, color:'#c2410c' },
  imie:     { name:'Imie Catalan Batuyong',  short:'Imie',     gender:'female', pin:'4444', h:175,    w:101, age:25, color:'#7c3aed' },
};
const CLIENT_IDS = Object.keys(CLIENTS);

// ── MIDDLEWARE ────────────────────────────────
app.use(cors());
app.use(express.json());

// ── AUTH MIDDLEWARE ───────────────────────────
function requireSecret(req, res, next) {
  const secret = req.query.secret;
  if (secret !== ADMIN_SECRET) {
    return res.status(403).send(`
      <html><body style="background:#0a0a0a;color:#fff;font-family:monospace;display:flex;align-items:center;justify-content:center;height:100vh;margin:0">
        <div style="text-align:center">
          <div style="font-size:3rem;margin-bottom:16px">🔒</div>
          <div style="color:#ff453a;font-size:1.1rem;letter-spacing:2px">ACCESS DENIED</div>
          <div style="color:rgba(255,255,255,.3);font-size:.8rem;margin-top:8px">Invalid or missing secret key.</div>
        </div>
      </body></html>
    `);
  }
  next();
}

// ── HELPERS ───────────────────────────────────
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function fmtDate(d) {
  return new Date(d).toLocaleDateString('en-PH', { weekday:'short', month:'short', day:'numeric' });
}

async function getClientData(id) {
  const d = today();
  const [profileSnap, dailySnap, progressSnap] = await Promise.all([
    db.collection('users').doc(id).get(),
    db.collection('users').doc(id).collection('daily').doc(d).get(),
    db.collection('users').doc(id).collection('progress').doc('main').get(),
  ]);
  return {
    profile:  profileSnap.exists  ? profileSnap.data()  : {},
    daily:    dailySnap.exists    ? dailySnap.data()    : {},
    progress: progressSnap.exists ? progressSnap.data() : {},
  };
}

async function getAllClientsData() {
  return Promise.all(CLIENT_IDS.map(async id => ({
    id,
    ...CLIENTS[id],
    data: await getClientData(id),
  })));
}

// ── API ROUTES ────────────────────────────────

// Get all client data (for JS to fetch)
app.get('/api/clients', requireSecret, async (req, res) => {
  try {
    const clients = await getAllClientsData();
    res.json(clients);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Get announcement
app.get('/api/announcement', requireSecret, async (req, res) => {
  try {
    const snap = await db.collection('global').doc('announcement').get();
    res.json(snap.exists ? snap.data() : {});
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Send announcement
app.post('/api/announcement', requireSecret, async (req, res) => {
  try {
    const { text } = req.body;
    if (!text) return res.status(400).json({ error: 'No text provided' });
    const ts = new Date().toLocaleString('en-PH', {
      weekday:'short', month:'short', day:'numeric',
      hour:'2-digit', minute:'2-digit'
    });
    await db.collection('global').doc('announcement').set({ text, timestamp: ts });
    res.json({ ok: true, timestamp: ts });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Clear announcement
app.delete('/api/announcement', requireSecret, async (req, res) => {
  try {
    await db.collection('global').doc('announcement').set({ text: '', timestamp: '' });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Set client goal
app.post('/api/client/:id/goal', requireSecret, async (req, res) => {
  try {
    const { id } = req.params;
    const { goal } = req.body;
    if (!CLIENT_IDS.includes(id)) return res.status(404).json({ error: 'Client not found' });
    await db.collection('users').doc(id).set({ goal }, { merge: true });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Reset client Google link
app.post('/api/client/:id/reset-google', requireSecret, async (req, res) => {
  try {
    const { id } = req.params;
    if (!CLIENT_IDS.includes(id)) return res.status(404).json({ error: 'Client not found' });
    await db.collection('users').doc(id).set({
      googleUid: null, email: null, displayName: null, linkedAt: null
    }, { merge: true });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── ADMIN DASHBOARD HTML ──────────────────────
app.get('/admin', requireSecret, async (req, res) => {
  const secret = req.query.secret;
  res.send(adminHTML(secret));
});

// ── ROOT REDIRECT ─────────────────────────────
app.get('/', (req, res) => {
  res.send(`
    <html><body style="background:#0a0a0a;color:#fff;font-family:monospace;display:flex;align-items:center;justify-content:center;height:100vh;margin:0">
      <div style="text-align:center">
        <div style="font-size:2rem;font-weight:bold;letter-spacing:4px;margin-bottom:8px">ton<span style="color:#c8f400">ED</span></div>
        <div style="color:rgba(255,255,255,.3);font-size:.8rem">Backend running ✓</div>
      </div>
    </body></html>
  `);
});

// ── ADMIN HTML ────────────────────────────────
function adminHTML(secret) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>tonED · Admin</title>
<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  :root {
    --lime: #c8f400;
    --lime-dim: rgba(200,244,0,.08);
    --lime-bdr: rgba(200,244,0,.25);
    --bg: #0a0a0a;
    --surface1: #111;
    --surface2: #181818;
    --surface3: #1f1f1f;
    --border: rgba(255,255,255,.07);
    --fo: 'Barlow Condensed', sans-serif;
    --fd: 'Bebas Neue', sans-serif;
  }
  @import url('https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Barlow+Condensed:wght@300;400;500;600;700&display=swap');
  body { background: var(--bg); color: #fff; font-family: var(--fo); min-height: 100vh; }

  /* TOPBAR */
  .topbar {
    position: sticky; top: 0; z-index: 100;
    background: rgba(10,10,10,.92); backdrop-filter: blur(12px);
    border-bottom: 1px solid var(--border);
    display: flex; align-items: center; justify-content: space-between;
    padding: 14px 24px;
  }
  .tb-logo { font-family: var(--fd); font-size: 1.6rem; letter-spacing: 2px; }
  .tb-logo span { color: var(--lime); }
  .tb-badge { font-family: var(--fo); font-size: .65rem; letter-spacing: 3px; color: var(--lime);
    background: var(--lime-dim); border: 1px solid var(--lime-bdr); padding: 4px 12px; border-radius: 20px; }
  .tb-time { font-family: var(--fo); font-size: .75rem; color: rgba(255,255,255,.35); letter-spacing: 1px; }

  /* LAYOUT */
  .page { max-width: 900px; margin: 0 auto; padding: 24px 16px 60px; }

  /* SECTION LABEL */
  .section-label {
    font-family: var(--fo); font-size: .6rem; letter-spacing: 4px;
    color: rgba(255,255,255,.3); text-transform: uppercase;
    margin: 28px 0 10px; padding: 0 2px;
  }

  /* CARDS */
  .glass-card {
    background: var(--surface1); border: 1px solid var(--border);
    border-radius: 14px; overflow: hidden;
  }

  /* OVERVIEW GRID */
  .ov-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
  @media(min-width:500px) { .ov-grid { grid-template-columns: repeat(4, 1fr); } }
  .ov-card {
    background: var(--surface1); border: 1px solid var(--border);
    border-radius: 12px; padding: 16px 12px; text-align: center;
  }
  .ov-num { font-family: var(--fd); font-size: 2rem; color: #fff; line-height: 1; }
  .ov-lbl { font-family: var(--fo); font-size: .65rem; letter-spacing: 1.5px; color: rgba(255,255,255,.35); margin-top: 4px; }

  /* ANNOUNCEMENT */
  .ann-wrap { padding: 16px; }
  .ann-textarea {
    width: 100%; background: var(--surface2); border: 1px solid var(--border);
    border-radius: 10px; color: #fff; font-family: var(--fo); font-size: .9rem;
    letter-spacing: .5px; padding: 12px 14px; resize: vertical; min-height: 80px;
    outline: none; transition: border .2s;
  }
  .ann-textarea:focus { border-color: var(--lime-bdr); }
  .ann-current {
    margin-top: 12px; padding: 14px; background: rgba(200,244,0,.05);
    border: 1px solid var(--lime-bdr); border-radius: 10px;
  }
  .ann-current-lbl { font-family: var(--fo); font-size: .6rem; letter-spacing: 3px; color: var(--lime); margin-bottom: 6px; }
  .ann-current-text { font-family: var(--fo); font-size: .9rem; color: rgba(255,255,255,.8); line-height: 1.5; }
  .ann-current-ts { font-family: var(--fo); font-size: .62rem; color: rgba(255,255,255,.25); margin-top: 6px; }

  /* BUTTONS */
  .btn {
    font-family: var(--fo); font-size: .8rem; letter-spacing: 2px; text-transform: uppercase;
    padding: 12px 20px; border-radius: 10px; cursor: pointer; border: none;
    transition: all .2s; display: inline-flex; align-items: center; gap: 6px;
  }
  .btn-lime { background: var(--lime); color: #000; font-weight: 700; }
  .btn-lime:hover { background: #d4ff00; transform: translateY(-1px); }
  .btn-ghost { background: transparent; border: 1px solid var(--border); color: rgba(255,255,255,.5); }
  .btn-ghost:hover { border-color: rgba(255,255,255,.2); color: rgba(255,255,255,.7); }
  .btn-danger { background: transparent; border: 1px solid rgba(255,69,58,.3); color: rgba(255,69,58,.7); }
  .btn-danger:hover { background: rgba(255,69,58,.08); }
  .btn-row { display: flex; gap: 8px; margin-top: 12px; flex-wrap: wrap; }

  /* CLIENT CARDS */
  .client-card {
    background: var(--surface1); border: 1px solid var(--border);
    border-radius: 14px; margin-bottom: 12px; overflow: hidden;
  }
  .cc-head { display: flex; align-items: center; gap: 14px; padding: 16px; }
  .cc-avi {
    width: 48px; height: 48px; border-radius: 50%; flex-shrink: 0;
    display: flex; align-items: center; justify-content: center;
    font-family: var(--fd); font-size: 1.3rem; color: #fff; overflow: hidden;
  }
  .cc-avi img { width: 100%; height: 100%; object-fit: cover; border-radius: 50%; }
  .cc-info { flex: 1; min-width: 0; }
  .cc-name { font-family: var(--fd); font-size: 1.1rem; letter-spacing: 1px; color: #fff; }
  .cc-meta { font-family: var(--fo); font-size: .7rem; color: rgba(255,255,255,.4); letter-spacing: .5px; margin-top: 2px; }
  .cc-google { font-family: var(--fo); font-size: .68rem; color: rgba(255,255,255,.35); margin-top: 4px; }
  .cc-pill {
    font-family: var(--fo); font-size: .65rem; letter-spacing: 1.5px; padding: 5px 12px;
    border-radius: 20px; flex-shrink: 0;
  }
  .cc-pill.in { background: rgba(48,209,88,.12); border: 1px solid rgba(48,209,88,.3); color: #30D158; }
  .cc-pill.out { background: rgba(255,255,255,.05); border: 1px solid var(--border); color: rgba(255,255,255,.3); }

  .cc-body { padding: 0 16px 16px; border-top: 1px solid var(--border); }
  .cc-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 14px; }
  .cc-stat { text-align: center; }
  .cc-sv { font-family: var(--fd); font-size: 1.2rem; color: #fff; }
  .cc-sl { font-family: var(--fo); font-size: .6rem; letter-spacing: 1px; color: rgba(255,255,255,.3); margin-top: 2px; }

  .w7 { display: flex; gap: 4px; margin-top: 14px; justify-content: center; }
  .w7d {
    width: 30px; height: 30px; border-radius: 6px; display: flex; align-items: center;
    justify-content: center; font-family: var(--fo); font-size: .65rem; letter-spacing: .5px;
    background: var(--surface2); border: 1px solid var(--border); color: rgba(255,255,255,.3);
  }
  .w7d.p { background: var(--lime-dim); border-color: var(--lime-bdr); color: var(--lime); }

  .cc-mood { font-family: var(--fo); font-size: .78rem; color: rgba(255,255,255,.5); margin-top: 10px; }
  .cc-pin { font-family: var(--fo); font-size: .65rem; color: rgba(255,255,255,.25); letter-spacing: 1px; margin-top: 6px; }
  .cc-pin span { font-family: var(--fd); font-size: 1rem; color: var(--lime); letter-spacing: 3px; }

  /* GOAL BUTTONS */
  .goal-row { display: flex; gap: 6px; margin-top: 10px; }
  .goal-btn {
    font-family: var(--fo); font-size: .7rem; letter-spacing: 1.5px; padding: 6px 14px;
    border-radius: 8px; cursor: pointer; border: 1px solid var(--border);
    background: transparent; color: rgba(255,255,255,.4); transition: all .2s;
  }
  .goal-btn.active-cut { background: rgba(255,149,0,.12); border-color: rgba(255,149,0,.3); color: #FF9500; }
  .goal-btn.active-maintain { background: rgba(48,209,88,.1); border-color: rgba(48,209,88,.3); color: #30D158; }
  .goal-btn.active-bulk { background: rgba(10,132,255,.12); border-color: rgba(10,132,255,.3); color: #0A84FF; }
  .goal-btn:hover:not([class*="active"]) { border-color: rgba(255,255,255,.2); color: rgba(255,255,255,.6); }

  /* PHOTOS */
  .photos-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0; }
  .photo-col { position: relative; }
  .photo-col img { width: 100%; aspect-ratio: 3/4; object-fit: cover; display: block; }
  .photo-lbl {
    position: absolute; bottom: 8px; left: 8px;
    font-family: var(--fo); font-size: .6rem; letter-spacing: 2px;
    background: rgba(0,0,0,.7); color: rgba(255,255,255,.7);
    padding: 3px 8px; border-radius: 4px;
  }
  .photo-empty {
    aspect-ratio: 3/4; background: var(--surface2);
    display: flex; align-items: center; justify-content: center;
    flex-direction: column; gap: 8px;
    font-family: var(--fo); font-size: .7rem; color: rgba(255,255,255,.2); letter-spacing: 1px;
  }
  .photo-empty-ico { font-size: 1.8rem; }
  .photo-client-name {
    font-family: var(--fo); font-size: .65rem; letter-spacing: 2px;
    color: rgba(255,255,255,.3); padding: 10px 14px;
    border-bottom: 1px solid var(--border);
  }

  /* GYM PRESENCE */
  .presence-row { display: flex; flex-wrap: wrap; gap: 8px; padding: 14px 16px; }
  .presence-chip {
    display: flex; align-items: center; gap: 7px;
    padding: 6px 12px 6px 7px; border-radius: 24px;
    border: 1.5px solid; transition: all .3s;
  }
  .presence-chip-avi {
    width: 28px; height: 28px; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    font-family: var(--fd); font-size: .8rem; color: #fff; overflow: hidden; flex-shrink: 0;
  }
  .presence-chip-avi img { width: 100%; height: 100%; object-fit: cover; border-radius: 50%; }
  .presence-chip-name { font-family: var(--fo); font-size: .75rem; color: rgba(255,255,255,.8); letter-spacing: .5px; }
  .presence-chip-time { font-family: var(--fo); font-size: .62rem; margin-top: 1px; }
  .pulse { width: 7px; height: 7px; border-radius: 50%; background: var(--lime);
    box-shadow: 0 0 6px var(--lime); animation: pulse 1.5s ease-in-out infinite; flex-shrink: 0; }
  @keyframes pulse { 0%,100%{opacity:1;transform:scale(1)} 50%{opacity:.5;transform:scale(.85)} }

  /* LOADING */
  .loading {
    text-align: center; padding: 60px 20px;
    font-family: var(--fo); font-size: .85rem; letter-spacing: 2px; color: rgba(255,255,255,.3);
  }
  .spinner {
    width: 36px; height: 36px; margin: 0 auto 16px;
    border: 2px solid rgba(200,244,0,.2); border-top-color: var(--lime);
    border-radius: 50%; animation: spin .7s linear infinite;
  }
  @keyframes spin { to { transform: rotate(360deg); } }

  /* TOAST */
  .toast {
    position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%);
    background: var(--surface2); border: 1px solid var(--lime-bdr); color: var(--lime);
    font-family: var(--fo); font-size: .8rem; letter-spacing: 1.5px;
    padding: 12px 24px; border-radius: 24px; z-index: 999;
    opacity: 0; transition: opacity .3s; pointer-events: none;
  }
  .toast.show { opacity: 1; }

  /* REFRESH */
  .refresh-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; }
  .last-updated { font-family: var(--fo); font-size: .65rem; color: rgba(255,255,255,.2); letter-spacing: 1px; }
</style>
</head>
<body>

<div class="topbar">
  <div class="tb-logo">ton<span>ED</span></div>
  <div style="display:flex;align-items:center;gap:12px">
    <div class="tb-time" id="liveTime"></div>
    <div class="tb-badge">👑 COACH</div>
  </div>
</div>

<div class="page">

  <!-- OVERVIEW -->
  <div class="refresh-row">
    <div class="section-label" style="margin:28px 0 10px">OVERVIEW</div>
    <button class="btn btn-ghost" style="font-size:.65rem;padding:6px 14px" onclick="loadAll()">↻ REFRESH</button>
  </div>
  <div class="last-updated" id="lastUpdated"></div>
  <div class="ov-grid" id="ovGrid">
    <div class="ov-card"><div class="spinner"></div></div>
  </div>

  <!-- GYM PRESENCE -->
  <div class="section-label">🏋️ AT THE GYM TODAY</div>
  <div class="glass-card">
    <div class="presence-row" id="presenceRow">
      <div class="loading" style="padding:20px;width:100%">Loading...</div>
    </div>
  </div>

  <!-- ANNOUNCEMENT -->
  <div class="section-label">ANNOUNCEMENT</div>
  <div class="glass-card ann-wrap">
    <textarea class="ann-textarea" id="annInput" placeholder="Type a message to all clients..."></textarea>
    <div class="btn-row">
      <button class="btn btn-lime" onclick="sendAnn()">📢 SEND TO ALL CLIENTS</button>
      <button class="btn btn-danger" onclick="clearAnn()">✕ CLEAR</button>
    </div>
    <div id="annCurrent" style="display:none" class="ann-current">
      <div class="ann-current-lbl">CURRENT ANNOUNCEMENT</div>
      <div class="ann-current-text" id="annCurrentText"></div>
      <div class="ann-current-ts" id="annCurrentTs"></div>
    </div>
  </div>

  <!-- PROGRESS PHOTOS -->
  <div class="section-label">CLIENT PROGRESS PHOTOS</div>
  <div id="photosSection">
    <div class="loading"><div class="spinner"></div>Loading photos...</div>
  </div>

  <!-- CLIENT CARDS -->
  <div class="section-label">CLIENTS</div>
  <div id="clientCards">
    <div class="loading"><div class="spinner"></div>Loading client data...</div>
  </div>

</div>

<!-- TOAST -->
<div class="toast" id="toast"></div>

<script>
const SECRET = '${secret}';
const API    = window.location.origin;

// ── CLIENT COLORS / THEMES ──────────────────
const THEMES = {
  jemimah:  { grad:'135deg, #14532d, #166534', ring:'#16a34a', glow:'rgba(22,163,74,.4)' },
  anjelina: { grad:'135deg, #1e3a5f, #1d4ed8', ring:'#2563eb', glow:'rgba(37,99,235,.4)' },
  bryan:    { grad:'135deg, #7c2d12, #c2410c', ring:'#ea580c', glow:'rgba(234,88,12,.4)'  },
  imie:     { grad:'135deg, #4c1d95, #7c3aed', ring:'#7c3aed', glow:'rgba(124,58,237,.4)' },
};
const MOOD_LABELS = {
  great:'😤 Crushing it', good:'😊 Feeling good',
  okay:'😐 Okay', tired:'😴 Tired', rough:'😓 Rough day'
};
const fmtD = d => d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const today = () => fmtD(new Date());

let _clients = [];

// ── LIVE CLOCK ──────────────────────────────
function updateClock() {
  document.getElementById('liveTime').textContent =
    new Date().toLocaleTimeString('en-PH', { hour:'2-digit', minute:'2-digit', second:'2-digit' });
}
setInterval(updateClock, 1000); updateClock();

// ── LOAD ALL ────────────────────────────────
async function loadAll() {
  try {
    const [clientsRes, annRes] = await Promise.all([
      fetch(API + '/api/clients?secret=' + SECRET),
      fetch(API + '/api/announcement?secret=' + SECRET),
    ]);
    _clients = await clientsRes.json();
    const ann = await annRes.json();

    renderOverview(_clients);
    renderPresence(_clients);
    renderPhotos(_clients);
    renderClientCards(_clients);
    renderAnnouncement(ann);

    const now = new Date().toLocaleTimeString('en-PH', { hour:'2-digit', minute:'2-digit' });
    document.getElementById('lastUpdated').textContent = 'Last updated: ' + now;
  } catch(e) {
    showToast('Error loading data: ' + e.message);
  }
}

// ── OVERVIEW ────────────────────────────────
function renderOverview(clients) {
  const d = today();
  const checkedIn   = clients.filter(c => c.data.daily.timein).length;
  const loggedFood  = clients.filter(c => c.data.daily.intake && c.data.daily.intake.cal > 0).length;
  const loggedWater = clients.filter(c => (c.data.daily.water || 0) >= 8).length;
  const totalSessions = clients.reduce((sum, c) => sum + (c.data.progress.attend || []).length, 0);
  document.getElementById('ovGrid').innerHTML = \`
    <div class="ov-card">
      <div class="ov-num" style="color:#30D158">\${checkedIn}/\${clients.length}</div>
      <div class="ov-lbl">Checked In Today</div>
    </div>
    <div class="ov-card">
      <div class="ov-num">\${loggedFood}/\${clients.length}</div>
      <div class="ov-lbl">Logged Food</div>
    </div>
    <div class="ov-card">
      <div class="ov-num" style="color:#0A84FF">\${loggedWater}/\${clients.length}</div>
      <div class="ov-lbl">8+ Glasses Water</div>
    </div>
    <div class="ov-card">
      <div class="ov-num" style="color:var(--lime)">\${totalSessions}</div>
      <div class="ov-lbl">Total Sessions</div>
    </div>
  \`;
}

// ── GYM PRESENCE ────────────────────────────
function renderPresence(clients) {
  const atGym = clients.filter(c => c.data.daily.timein);
  const el = document.getElementById('presenceRow');
  if (!atGym.length) {
    el.innerHTML = '<div style="font-family:var(--fo);font-size:.78rem;color:rgba(255,255,255,.2);padding:4px;letter-spacing:.5px">No one has timed in yet today.</div>';
    return;
  }
  el.innerHTML = clients.map(c => {
    const t = THEMES[c.id];
    const tin = c.data.daily.timein;
    const tout = c.data.daily.timeout;
    const present = !!tin;
    const isCurrent = present && !tout;
    const pic = c.data.profile.avifoto;
    return \`<div class="presence-chip" style="
      background:\${present ? t.ring+'18' : 'rgba(255,255,255,.04)'};
      border-color:\${present ? (isCurrent ? t.ring : t.ring+'60') : 'rgba(255,255,255,.08)'};
      opacity:\${present ? '1' : '0.35'}">
      <div class="presence-chip-avi" style="background:linear-gradient(\${t.grad});border:1.5px solid \${present ? t.ring : 'transparent'}">
        \${pic ? \`<img src="\${pic}"/>\` : c.short[0]}
      </div>
      <div>
        <div class="presence-chip-name">\${c.short}</div>
        \${present
          ? \`<div class="presence-chip-time" style="color:\${isCurrent ? 'var(--lime)' : '#FF9500'}">\${isCurrent ? 'IN · '+tin : tin+' → '+tout}</div>\`
          : \`<div class="presence-chip-time" style="color:rgba(255,255,255,.2)">not in yet</div>\`}
      </div>
      \${isCurrent ? '<div class="pulse"></div>' : ''}
    </div>\`;
  }).join('');
}

// ── ANNOUNCEMENT ────────────────────────────
function renderAnnouncement(ann) {
  const cur = document.getElementById('annCurrent');
  if (ann && ann.text) {
    cur.style.display = 'block';
    document.getElementById('annCurrentText').textContent = ann.text;
    document.getElementById('annCurrentTs').textContent = ann.timestamp || '';
  } else {
    cur.style.display = 'none';
  }
}

async function sendAnn() {
  const text = document.getElementById('annInput').value.trim();
  if (!text) return;
  try {
    const res = await fetch(API + '/api/announcement?secret=' + SECRET, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text })
    });
    const data = await res.json();
    if (data.ok) {
      document.getElementById('annInput').value = '';
      renderAnnouncement({ text, timestamp: data.timestamp });
      showToast('✓ Announcement sent to all clients!');
    }
  } catch(e) { showToast('Error: ' + e.message); }
}

async function clearAnn() {
  if (!confirm('Clear the current announcement?')) return;
  try {
    await fetch(API + '/api/announcement?secret=' + SECRET, { method: 'DELETE' });
    renderAnnouncement({});
    showToast('Announcement cleared.');
  } catch(e) { showToast('Error: ' + e.message); }
}

// ── PROGRESS PHOTOS ──────────────────────────
function renderPhotos(clients) {
  document.getElementById('photosSection').innerHTML = clients.map(c => {
    const photos = c.data.progress.photos || {};
    const t = THEMES[c.id];
    return \`<div class="glass-card" style="margin-bottom:12px;border-color:\${t.ring}30">
      <div class="photo-client-name" style="color:\${t.ring}">\${c.name}</div>
      <div class="photos-grid">
        \${['before','after'].map(type => \`
          <div class="photo-col">
            \${photos[type]
              ? \`<img src="\${photos[type]}" alt="\${type}"/><div class="photo-lbl">\${type.toUpperCase()}</div>\`
              : \`<div class="photo-empty"><div class="photo-empty-ico">📷</div>\${type.toUpperCase()}</div>\`}
          </div>
        \`).join('')}
      </div>
    </div>\`;
  }).join('');
}

// ── CLIENT CARDS ─────────────────────────────
function renderClientCards(clients) {
  document.getElementById('clientCards').innerHTML = clients.map(c => {
    const t = THEMES[c.id];
    const d = c.data.daily;
    const p = c.data.profile;
    const pr = c.data.progress;
    const tin = d.timein, tout = d.timeout;
    const checkedIn = !!tin;
    const intake = d.intake || { cal:0, protein:0 };
    const water = d.water || 0;
    const mood = d.mood;
    const attend = pr.attend || [];
    const streak = calcStreak(attend);
    const pic = p.avifoto;
    const goal = p.goal || 'cut';

    // last 7 days
    const w7 = Array.from({length:7}, (_,i) => {
      const dd = new Date(); dd.setDate(dd.getDate() - (6-i));
      const ds = fmtD(dd);
      return { label: ['S','M','T','W','T','F','S'][dd.getDay()], present: attend.includes(ds) };
    });

    return \`<div class="client-card">
      <div class="cc-head">
        <div class="cc-avi" style="background:linear-gradient(\${t.grad});border:2px solid \${t.ring};box-shadow:0 0 12px \${t.glow}">
          \${pic ? \`<img src="\${pic}"/>\` : c.short[0]}
        </div>
        <div class="cc-info">
          <div class="cc-name">\${c.name}</div>
          <div class="cc-meta">\${c.gender} · \${c.w}kg · \${Math.round(c.h)}cm · \${mood ? (MOOD_LABELS[mood] || mood) : 'No mood logged'}</div>
          <div class="cc-google">
            \${p.email
              ? \`🔗 \${p.email} <button onclick="resetGoogle('\${c.id}')" style="margin-left:6px;background:none;border:1px solid rgba(255,69,58,.3);color:rgba(255,69,58,.6);font-family:var(--fo);font-size:.55rem;letter-spacing:1px;padding:2px 7px;border-radius:4px;cursor:pointer">RESET</button>\`
              : '⚪ No Google account linked yet'}
          </div>
          <div class="cc-pin">🔑 PIN: <span>\${p.pin || c.pin}</span></div>
        </div>
        <span class="cc-pill \${checkedIn ? 'in' : 'out'}">\${checkedIn ? '● IN' : '○ OUT'}</span>
      </div>
      <div class="cc-body">
        <div class="cc-stats">
          <div class="cc-stat"><div class="cc-sv">\${tin||'—'}</div><div class="cc-sl">Time In</div></div>
          <div class="cc-stat"><div class="cc-sv">\${tout||'—'}</div><div class="cc-sl">Time Out</div></div>
          <div class="cc-stat"><div class="cc-sv">\${streak}🔥</div><div class="cc-sl">Streak</div></div>
        </div>
        <div class="cc-stats" style="margin-top:8px">
          <div class="cc-stat"><div class="cc-sv">\${intake.cal}</div><div class="cc-sl">Calories</div></div>
          <div class="cc-stat"><div class="cc-sv">\${intake.protein}g</div><div class="cc-sl">Protein</div></div>
          <div class="cc-stat"><div class="cc-sv">\${water}/10💧</div><div class="cc-sl">Water</div></div>
        </div>
        <div class="w7">\${w7.map(x => \`<div class="w7d \${x.present?'p':''}">\${x.label}</div>\`).join('')}</div>
        <div style="margin-top:12px">
          <div style="font-family:var(--fo);font-size:.6rem;letter-spacing:2px;color:rgba(255,255,255,.25);margin-bottom:6px">SET GOAL</div>
          <div class="goal-row">
            \${['cut','maintain','bulk'].map(opt => \`
              <button class="goal-btn \${goal===opt?'active-'+opt:''}" onclick="setGoal('\${c.id}','\${opt}')">\${opt.toUpperCase()}</button>
            \`).join('')}
          </div>
        </div>
      </div>
    </div>\`;
  }).join('');
}

// ── STREAK CALC ──────────────────────────────
function calcStreak(attend) {
  if (!attend.length) return 0;
  const sorted = [...new Set(attend)].sort().reverse();
  let streak = 0, cur = new Date();
  for (const ds of sorted) {
    const diff = Math.round((cur - new Date(ds)) / 86400000);
    if (diff <= 1) { streak++; cur = new Date(ds); }
    else break;
  }
  return streak;
}

// ── SET GOAL ────────────────────────────────
async function setGoal(id, goal) {
  try {
    await fetch(API + '/api/client/' + id + '/goal?secret=' + SECRET, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ goal })
    });
    showToast('✓ Goal updated for ' + id);
    // Update local state
    const c = _clients.find(x => x.id === id);
    if (c) c.data.profile.goal = goal;
    renderClientCards(_clients);
  } catch(e) { showToast('Error: ' + e.message); }
}

// ── RESET GOOGLE ─────────────────────────────
async function resetGoogle(id) {
  if (!confirm('Reset Google link for ' + id + '? They will need to re-link on next login.')) return;
  try {
    await fetch(API + '/api/client/' + id + '/reset-google?secret=' + SECRET, { method: 'POST' });
    showToast('✓ Google link reset for ' + id);
    loadAll();
  } catch(e) { showToast('Error: ' + e.message); }
}

// ── TOAST ────────────────────────────────────
function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 3000);
}

// ── AUTO REFRESH every 60 seconds ───────────
loadAll();
setInterval(loadAll, 60000);
</script>
</body>
</html>`;
}

app.listen(PORT, () => console.log(\`tonED admin running on port \${PORT}\`));
