// server.js
const express = require("express");
const app = express();

// Accept whatever the gateway sends: form data, JSON, or raw text
app.use(express.urlencoded({ extended: false }));
app.use(express.json({ type: ["application/json", "*/json", "*/*+json"] }));
app.use(express.text({ type: () => true })); // anything else -> raw string

function parseBody(req) {
  let body = req.body;
  if (typeof body === "string") {
    const raw = body.trim();
    try {
      body = JSON.parse(raw);
    } catch {
      body = Object.fromEntries(new URLSearchParams(raw));
    }
  }
  const merged = { ...(req.query || {}), ...(body && typeof body === "object" ? body : {}) };

  // Normalise field names: different gateways (Africa's Talking, Celcom, ...) use different keys
  const lower = {};
  for (const [k, v] of Object.entries(merged)) lower[k.toLowerCase().replace(/[_-]/g, "")] = v;
  const pick = (...keys) => keys.map((k) => lower[k]).find((v) => v !== undefined);

  return {
    sessionId: pick("sessionid", "session", "sid"),
    serviceCode: pick("servicecode", "ussdcode", "shortcode", "code"),
    phoneNumber: pick("phonenumber", "msisdn", "mobile", "phone"),
    text: String(pick("text", "input", "ussdstring", "userdata", "message", "response") ?? ""),
  };
}

// Session tracking. Gateways differ:
//  - Africa's Talking: first text is "", then cumulative ("2", "2*50")
//  - Celcom: first INPUT is the dialed extension (e.g. "39" for *265*39#), and later
//    inputs may be cumulative ("39*2*50") or only the latest entry ("2", then "50")
const sessions = new Map(); // sessionId -> { prefix, history, updated }
const SESSION_TTL_MS = 5 * 60 * 1000;

function getSteps(sessionId, text) {
  const now = Date.now();
  for (const [id, s] of sessions) if (now - s.updated > SESSION_TTL_MS) sessions.delete(id);

  const parts = (t) => (t === "" ? [] : t.split("*"));
  const key = sessionId || "no-session";
  let s = sessions.get(key);

  if (!s) {
    // First request of the session: whatever came in is the dial prefix
    s = { prefix: text, history: [], updated: now };
    sessions.set(key, s);
  } else if (text === s.prefix) {
    s.history = []; // gateway resent the opening request (e.g. retry after a slow reply)
  } else if (s.prefix === "") {
    s.history = parts(text); // cumulative, no prefix (Africa's Talking)
  } else if (text.startsWith(s.prefix + "*")) {
    s.history = parts(text.slice(s.prefix.length + 1)); // cumulative with prefix
  } else {
    s.history.push(...parts(text)); // latest input only
  }
  s.updated = now;
  return [...s.history];
}

app.all("/api/ussd/callback", (req, res) => {
  console.log(
    "method:", req.method,
    "content-type:", req.headers["content-type"],
    "query:", req.query,
    "body:", req.body
  );
  const { sessionId, serviceCode, phoneNumber, text = "" } = parseBody(req);
  const steps = getSteps(sessionId, text);
  let response;

  if (steps.length === 0) {
    response = `CON Welcome
1. Check balance
2. Buy airtime
3. My account
0. Exit`;
  } else if (steps[0] === "1") {
    response = `END Your balance is KES 0.00`; // replace with real lookup
  } else if (steps[0] === "2") {
    if (steps.length === 1) {
      response = `CON Enter amount (KES):`;
    } else {
      const amount = parseInt(steps[1], 10);
      if (!amount || amount < 10) {
        response = `END Invalid amount.`;
      } else {
        // trigger STK push / airtime API here
        response = `END Request received. Please confirm on your phone.`;
      }
    }
  } else if (steps[0] === "3") {
    response = `END Account: ${phoneNumber}`;
  } else if (steps[0] === "0") {
    response = `END Goodbye.`;
  } else {
    response = `END Invalid option.`;
  }

  if (response.startsWith("END")) sessions.delete(sessionId || "no-session");
  console.log("steps:", steps, "->", response.split("\n")[0]);

  res.set("Content-Type", "text/plain");
  res.send(response);
});

app.get("/", (_, res) => res.send("USSD service up"));
app.listen(process.env.PORT || 3000);