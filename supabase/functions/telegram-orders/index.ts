
import { createClient } from "npm:@supabase/supabase-js@2";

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
    const rawBody = await req.text();

    if (rawBody.length > 16384) {
      return response({ error: "Request too large" }, 413);
    }

    const body = JSON.parse(rawBody);

    const initData = body?.initData;
    const action = body?.action;

    if (typeof initData !== "string" || !initData) {
      return response({ error: "Telegram data is required" }, 400);
    }

    if (action !== "create" && action !== "list") {
      return response({ error: "Invalid action" }, 400);
    }

    const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!botToken || !supabaseUrl || !serviceRoleKey) {
      console.error("Missing server environment variables");
      return response({ error: "Server configuration error" }, 500);
    }

    // Получаем Telegram ID только после проверки подписи
    const user = await validateTelegramData(initData, botToken);

    // Сервисный ключ используется только внутри Edge Function
    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    if (action === "create") {
      const {
        customerName,
        contact,
        deliveryMethod,
        deliveryAddress,
        comment,
        items,
      } = body;

      if (
        typeof customerName !== "string" ||
        typeof contact !== "string" ||
        !customerName.trim() ||
        !contact.trim()
      ) {
        return response({ error: "Укажите имя и контакт" }, 400);
      }

      if (
        !Array.isArray(items) ||
        items.length === 0 ||
        items.length > 50
      ) {
        return response({ error: "Корзина пуста или слишком большая" }, 400);
      }

      const safeItems = items.map((item: any) => ({
        product_id: item?.product_id,
        quantity: item?.quantity,
      }));

      for (const item of safeItems) {
        if (
          typeof item.product_id !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.product_id) ||
          !Number.isInteger(item.quantity) ||
          item.quantity < 1 ||
          item.quantity > 10
        ) {
          return response({ error: "Некорректный товар в корзине" }, 400);
        }
      }

      const { data, error } = await supabase.rpc("create_order", {
        p_customer_name: customerName.trim(),
        p_contact: contact.trim(),
        p_delivery_method:
          typeof deliveryMethod === "string" ? deliveryMethod : "Самовывоз",
        p_delivery_address:
          typeof deliveryAddress === "string" ? deliveryAddress.trim() : "",
        p_comment:
          typeof comment === "string" ? comment.trim() : "",
        p_items: safeItems,
        p_telegram_user_id: user.id,
        p_telegram_username: user.username,
      });

      if (error) {
        console.error("Order creation error:", error);
        return response({ error: "Не удалось оформить заказ" }, 400);
      }

      return response({
        success: true,
        orderId: data,
      });
    }

    // Получаем только заказы подтверждённого Telegram-пользователя
    const { data: orders, error: ordersError } = await supabase
      .from("orders")
      .select("*")
      .eq("telegram_user_id", user.id)
      .order("created_at", { ascending: false });

    if (ordersError) {
      console.error("Orders loading error:", ordersError);
      return response({ error: "Не удалось загрузить заказы" }, 500);
    }

    const orderIds = (orders || []).map((order) => order.id);

    let items: any[] = [];

    if (orderIds.length > 0) {
      const { data: orderItems, error: itemsError } = await supabase
        .from("order_items")
        .select("*")
        .in("order_id", orderIds);

      if (itemsError) {
        console.error("Order items loading error:", itemsError);
        return response({ error: "Не удалось загрузить состав заказов" }, 500);
      }

      items = orderItems || [];
    }

    const result = (orders || []).map((order) => ({
      ...order,
      items: items.filter((item) => item.order_id === order.id),
    }));

    return response({
      success: true,
      orders: result,
    });
  } catch (error) {
    console.error("Telegram orders error:", error);
    return response({
      error: "Не удалось обработать запрос",
    }, 401);
  }
});
