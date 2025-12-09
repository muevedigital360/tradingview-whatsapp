import express from "express";
import bodyParser from "body-parser";
import fetch from "node-fetch";

const app = express();
app.use(bodyParser.json());

// 🔧 CONFIGURACIÓN (usa variables de entorno en Railway)
const WHATSAPP_PHONE_ID = process.env.WHATSAPP_PHONE_ID || "";
const WHATSAPP_TOKEN    = process.env.WHATSAPP_TOKEN || "";
const DESTINATION_PHONE = process.env.DESTINATION_PHONE || ""; // ej: 573001234567

// Memoria simple para acumular señales recientes
const signals = []; // { indicator, side, symbol, tf, price, time, timeMs }

async function sendWhatsApp(text) {
  if (!WHATSAPP_PHONE_ID || !WHATSAPP_TOKEN || !DESTINATION_PHONE) {
    console.log("⚠️ No hay credenciales de WhatsApp configuradas, mensaje sería:");
    console.log(text);
    return;
  }

  const url = `https://graph.facebook.com/v17.0/${WHATSAPP_PHONE_ID}/messages`;

  const body = {
    messaging_product: "whatsapp",
    to: DESTINATION_PHONE,
    type: "text",
    text: { body: text }
  };

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${WHATSAPP_TOKEN}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });

  const data = await res.json();
  console.log("Respuesta WhatsApp:", data);
}

app.get("/", (req, res) => {
  res.send("Servidor TradingView → WhatsApp activo ✅");
});

app.post("/tradingview", async (req, res) => {
  try {
    // TradingView puede mandar string o JSON
    const payload = typeof req.body === "string" ? JSON.parse(req.body) : req.body;

    console.log("📩 Alerta recibida:", payload);

    const { indicator, side, symbol, tf, price, time } = payload;

    if (!indicator || !side || !symbol) {
      console.log("⚠️ Payload incompleto, se ignora.");
      return res.status(400).send("Payload incompleto");
    }

    const now = Date.now();

    // Guardar señal
    signals.push({
      indicator,
      side,
      symbol,
      tf,
      price,
      time,
      timeMs: now
    });

    // Limpiar señales viejas (> 60 segundos)
    const windowMs = 60 * 1000;
    const cutoff = now - windowMs;
    while (signals.length && signals[0].timeMs < cutoff) {
      signals.shift();
    }

    // Filtrar señales mismas: símbolo + lado (BUY/SELL)
    const relevant = signals.filter(
      (s) => s.symbol === symbol && s.side === side
    );

    // Ver cuántos indicadores distintos hay
    const uniqueIndicators = new Set(relevant.map((s) => s.indicator));
    const count = uniqueIndicators.size;

    console.log(
      `Nueva señal: ${indicator} ${side} en ${symbol} (${tf}) → ${count} indicadores coinciden`
    );

    if (count >= 2) {
      const msg =
        `🚨 Señal ${side === "BUY" ? "COMPRA" : "VENTA"} 2 de 3\n\n` +
        `Símbolo: ${symbol}\n` +
        `Timeframe: ${tf}\n` +
        `Precio: ${price}\n` +
        `Hora: ${time}\n` +
        `Indicadores: ${Array.from(uniqueIndicators).join(", ")}`;
      await sendWhatsApp(msg);
    }

    res.status(200).send("OK");
  } catch (err) {
    console.error("❌ Error procesando alerta:", err);
    res.status(500).send("ERROR");
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log("Servidor escuchando en puerto", PORT);
});
