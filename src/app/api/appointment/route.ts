import { NextRequest, NextResponse } from "next/server";

// Релей на Cloudflare пересылает заявку в Telegram
// (хостинг сайта не может обращаться к api.telegram.org напрямую).
const RELAY_URL = process.env.RELAY_URL;
const RELAY_SECRET = process.env.RELAY_SECRET;

function escapeHtml(str: string) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// Номер WhatsApp → ссылка wa.me (8XXX… и 9XX… приводим к 7XXX…)
function whatsappLink(value: string) {
  let digits = value.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("8")) digits = "7" + digits.slice(1);
  if (digits.length === 10 && digits.startsWith("9")) digits = "7" + digits;
  return digits.length >= 10 ? `https://wa.me/${digits}` : null;
}

// @ник, ссылка t.me/… или номер телефона → ссылка t.me
function telegramLink(value: string) {
  const v = value.replace(/^(https?:\/\/)?(www\.)?(t\.me|telegram\.me)\//i, "").replace(/^@/, "").trim();
  if (/^[a-zA-Z][a-zA-Z0-9_]{3,31}$/.test(v)) return `https://t.me/${v}`;
  const link = whatsappLink(v);
  return link ? link.replace("https://wa.me/", "https://t.me/+") : null;
}

export async function POST(request: NextRequest) {
  if (!RELAY_URL || !RELAY_SECRET) {
    console.error("Relay env vars are not configured");
    return NextResponse.json(
      { error: "Сервис записи временно недоступен. Позвоните нам, пожалуйста." },
      { status: 503 }
    );
  }

  let data: { name?: string; phone?: string; whatsapp?: string; telegram?: string; time?: string; service?: string };
  try {
    data = await request.json();
  } catch {
    return NextResponse.json({ error: "Некорректный запрос" }, { status: 400 });
  }

  const name = (data.name ?? "").trim();
  const phone = (data.phone ?? "").trim();
  const whatsapp = (data.whatsapp ?? "").trim();
  const telegram = (data.telegram ?? "").trim();
  const time = (data.time ?? "").trim();
  const service = (data.service ?? "").trim();

  if (!name) {
    return NextResponse.json(
      { error: "Укажите имя" },
      { status: 400 }
    );
  }

  if (!whatsapp && !telegram) {
    return NextResponse.json(
      { error: "Укажите WhatsApp или Telegram, чтобы мы могли вам написать" },
      { status: 400 }
    );
  }

  if (
    name.length > 100 ||
    phone.length > 30 ||
    whatsapp.length > 30 ||
    telegram.length > 100 ||
    time.length > 100 ||
    service.length > 100
  ) {
    return NextResponse.json({ error: "Слишком длинные данные" }, { status: 400 });
  }

  const lines = [
    "🔔 <b>Новая заявка с сайта</b>",
    "",
    `👤 <b>Имя:</b> ${escapeHtml(name)}`,
  ];
  if (whatsapp) {
    const link = whatsappLink(whatsapp);
    lines.push(`🟢 <b>WhatsApp:</b> ${escapeHtml(whatsapp)}${link ? ` — <a href="${link}">написать</a>` : ""}`);
  }
  if (telegram) {
    const link = telegramLink(telegram);
    lines.push(`✈️ <b>Telegram:</b> ${escapeHtml(telegram)}${link ? ` — <a href="${link}">написать</a>` : ""}`);
  }
  if (phone) lines.push(`📞 <b>Телефон для звонка:</b> ${escapeHtml(phone)}`);
  if (service) lines.push(`💉 <b>Услуга:</b> ${escapeHtml(service)}`);
  if (time) lines.push(`🕒 <b>Удобное время:</b> ${escapeHtml(time)}`);

  const text = lines.join("\n");

  try {
    const relayRes = await fetch(RELAY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-relay-secret": RELAY_SECRET,
      },
      body: JSON.stringify({ text }),
    });

    if (!relayRes.ok) {
      const errText = await relayRes.text();
      console.error("Relay error:", relayRes.status, errText);
      return NextResponse.json(
        { error: "Не удалось отправить заявку. Позвоните нам, пожалуйста." },
        { status: 502 }
      );
    }
  } catch (err) {
    console.error("Relay request failed:", err);
    return NextResponse.json(
      { error: "Не удалось отправить заявку. Позвоните нам, пожалуйста." },
      { status: 502 }
    );
  }

  return NextResponse.json({ ok: true });
}
