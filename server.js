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

app.all("/api/ussd/callback", (req, res) => {
  console.log(
    "method:", req.method,
    "content-type:", req.headers["content-type"],
    "query:", req.query,
    "body:", req.body
  );
  const { sessionId, serviceCode, phoneNumber, text = "" } = parseBody(req);
  const steps = text === "" ? [] : text.split("*");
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

  res.set("Content-Type", "text/plain");
  res.send(response);
});

app.get("/", (_, res) => res.send("USSD service up"));
app.listen(process.env.PORT || 3000);