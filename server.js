// server.js
const express = require("express");
const app = express();

app.use(express.urlencoded({ extended: false })); // AT sends form data, not JSON

app.post("/api/ussd/callback", (req, res) => {
  console.log("query:", req.query, "body:", req.body);
  const { sessionId, serviceCode, phoneNumber, text = "" } = req.body || {};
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