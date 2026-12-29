
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function safeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) return false;

  let result = 0;

  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }

  return result === 0;
}

async function validateTelegramData(
  initData: string,
  botToken: string,
) {
  const params = new URLSearchParams(initData);
  const entries = Array.from(params.entries());

  if (new Set(entries.map(([key]) => key)).size !== entries.length) {
    throw new Error("Duplicate parameters");
  }

  const receivedHash = params.get("hash");

  if (!receivedHash || !/^[a-f0-9]{64}$/i.test(receivedHash)) {
    throw new Error("Invalid hash");
  }

  const dataCheckString = entries
    .filter(([key]) => key !== "hash")
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const encoder = new TextEncoder();

  // Правильный порядок по документации Telegram:
  // HMAC key = bot token
  // message = "WebAppData"
  const secretKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(botToken),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

  const secret = await crypto.subtle.sign(
    "HMAC",
    secretKey,
    encoder.encode("WebAppData"),
  );

  const validationKey = await crypto.subtle.importKey(
    "raw",
    secret,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

  const calculatedHash = toHex(
    await crypto.subtle.sign(
      "HMAC",
      validationKey,
      encoder.encode(dataCheckString),
    ),
  );

  if (!safeCompare(calculatedHash, receivedHash.toLowerCase())) {
    throw new Error("Invalid Telegram signature");
  }

  const authDate = Number(params.get("auth_date"));
  const now = Math.floor(Date.now() / 1000);

  if (
    !Number.isSafeInteger(authDate) ||
    authDate > now + 60 ||
    now - authDate > 3600
  ) {
    throw new Error("Expired Telegram data");
  }

  const userRaw = params.get("user");

  if (!userRaw || userRaw.length > 4096) {
    throw new Error("Invalid user data");
  }

  const user = JSON.parse(userRaw);

  if (
    !user ||
    typeof user !== "object" ||
    !Number.isSafeInteger(user.id) ||
    user.id <= 0 ||
    typeof user.first_name !== "string"
  ) {
    throw new Error("Invalid Telegram user");
  }

  if (
    user.username !== undefined &&
    typeof user.username !== "string"
  ) {
    throw new Error("Invalid username");
  }

  return {
    id: user.id,
    first_name: user.first_name,
    username: user.username ?? null,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return response({ error: "Method not allowed" }, 405);
  }

  try {
    const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN");

    if (!botToken) {
      return response({ error: "Server configuration error" }, 500);
    }

    const contentLength = Number(req.headers.get("content-length") ?? 0);

    if (contentLength > 16384) {
      return response({ error: "Request too large" }, 413);
    }

    const rawBody = await req.text();

    if (rawBody.length > 16384) {
      return response({ error: "Request too large" }, 413);
    }

    const body = JSON.parse(rawBody);
    const initData = body?.initData;

    if (typeof initData !== "string" || !initData) {
      return response({ error: "Telegram data is required" }, 400);
    }

    const user = await validateTelegramData(initData, botToken);

    return response({
      success: true,
      user,
    });
  } catch (error) {
    console.error("Telegram authentication failed:", error);

    return response({
      error: "Telegram authentication failed",
    }, 401);
  }
});
