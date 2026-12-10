/**
 * Armenian Greens — безопасный API для отправки заказов в Telegram.
 *
 * Токен бота НИКОГДА не хранится в этом файле и тем более в index.html.
 * Он задаётся только как секрет Cloudflare:
 *   wrangler secret put TELEGRAM_BOT_TOKEN
 *   wrangler secret put TELEGRAM_CHAT_ID
 *
 * ЗАЧЕМ НУЖЕН СЕРВЕР:
 * Цены и состав заказа проверяются здесь, а не в браузере. Поэтому нельзя
 * подделать цену, количество или прислать отрицательное число товаров.
 * Клиентский текст заказа полностью игнорируется — сообщение собирается
 * на сервере из проверенных данных.
 */

const PRODUCTS = Object.freeze({
  shashlik_140: { name: 'Приправа для шашлыка (140 г)', price: 635 },
  luk_100: { name: 'Лук жареный хрустящий (100 г)', price: 813 },
  zira_160: { name: 'Зира цельная (160 г)', price: 818 },
  chicken_180: { name: 'Приправа для курицы (180 г)', price: 657 },
  utsho_150: { name: 'Уцхо-сунели молотый (150 г)', price: 1500 },
  citron_pack_300: { name: 'Цитрон горный чабер (300 г)', price: 3300 },
  citron_jar_50: { name: 'Цитрон Розмарин (50 г)', price: 1450 },
  basil_jar_50: { name: 'Базилик банка (50 г)', price: 1600 },
  turmeric_180: { name: 'Куркума молотая (180 г)', price: 490 },
  chili_ground_150: { name: 'Чили красный молотый (150 г)', price: 1173 },
  coriander_120: { name: 'Кориандр дробленый (120 г)', price: 520 },
  kinza_30: { name: 'Кинза сушёная (30 г)', price: 1056 },
  parsley_40: { name: 'Петрушка сушёная (40 г)', price: 205 },
  svan_salt_170: { name: 'Сванская соль (170 г)', price: 422 },
  adjika_160: { name: 'Аджика грузинская (160 г)', price: 735 },
  chili_flakes_120: { name: 'Чили хлопья (120 г)', price: 1260 },
  garlic_180: { name: 'Чеснок сушёный (180 г)', price: 480 },
  black_pepper_corn_180: { name: 'Перец чёрный горошек (180 г)', price: 480 },
  hmeli_140: { name: 'Хмели-сунели (140 г)', price: 716 },
  thyme_60: { name: 'Чабрец горный (60 г)', price: 1373 },
  paprika_150: { name: 'Перец красный сладкий (150 г)', price: 1100 },
  basil_pack_250: { name: 'Базилик листовой (250 г)', price: 2963 },
  mint_50: { name: 'Мята горная (50 г)', price: 799 },
  black_pepper_ground_200: { name: 'Перец чёрный молотый (200 г)', price: 400 },
});

const MIN_ORDER_UNITS = 12;
const MAX_TOTAL_UNITS = 500;
const MAX_ITEM_QTY = 99;
const MAX_BODY_BYTES = 20_000;
const MAX_CART_LINES = 50;

const DEFAULT_ALLOWED_ORIGINS = [
  'https://armeniangreens.com',
  'https://www.armeniangreens.com',
];

const ALLOWED_MESSENGERS = new Set([
  'WhatsApp',
  'Telegram',
  'Звонок',
  'Другое',
]);

const RATE_LIMITS = {
  order: { limit: 5, windowSec: 10 * 60 },
  visit: { limit: 3, windowSec: 30 * 60 },
};

// Резервный лимитер, если KV-хранилище не подключено. Он живёт внутри
// одного изолята Cloudflare и не является идеальным, но отсекает простой спам.
const memoryRateLimit = new Map();

class ValidationError extends Error {}

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  });
}

function getAllowedOrigins(env) {
  const configured = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  return configured.length ? configured : DEFAULT_ALLOWED_ORIGINS;
}

function setCors(headers, origin) {
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    headers['Access-Control-Max-Age'] = '86400';
    headers['Vary'] = 'Origin';
  }
  return headers;
}

function getRequestOrigin(request, env) {
  const origin = request.headers.get('Origin') || '';
  return getAllowedOrigins(env).includes(origin) ? origin : null;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function cleanText(value, field, minLength, maxLength) {
  if (typeof value !== 'string') {
    throw new ValidationError(`Поле «${field}» заполнено неверно.`);
  }
  const clean = value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (clean.length < minLength || clean.length > maxLength) {
    throw new ValidationError(`Поле «${field}» должно быть от ${minLength} до ${maxLength} символов.`);
  }
  return clean;
}

function cleanPhone(value) {
  if (typeof value !== 'string') {
    throw new ValidationError('Укажите номер телефона.');
  }
  const phone = value.replace(/[^\d+()\-\s]/g, '').trim();
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) {
    throw new ValidationError('Укажите корректный номер телефона (10–15 цифр).');
  }
  return phone.slice(0, 25);
}

function validateOrder(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new ValidationError('Некорректные данные заказа.');
  }

  const rawItems = payload.items;
  if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > MAX_CART_LINES) {
    throw new ValidationError('Корзина пуста или содержит слишком много позиций.');
  }

  const seen = new Set();
  const items = [];
  let totalUnits = 0;
  let totalPrice = 0;

  for (const rawItem of rawItems) {
    const id = rawItem && typeof rawItem.id === 'string' ? rawItem.id : '';
    const product = Object.prototype.hasOwnProperty.call(PRODUCTS, id) ? PRODUCTS[id] : null;

    if (!product || seen.has(id)) {
      throw new ValidationError('В корзине есть неизвестный товар. Обновите страницу и попробуйте снова.');
    }

    const qty = rawItem.qty;
    if (typeof qty !== 'number' || !Number.isInteger(qty) || qty < 1 || qty > MAX_ITEM_QTY) {
      throw new ValidationError('Количество каждого товара должно быть целым числом от 1 до 99.');
    }

    seen.add(id);
    totalUnits += qty;
    totalPrice += product.price * qty;
    items.push({
      id,
      name: product.name,
      price: product.price,
      qty,
      sum: product.price * qty,
    });
  }

  if (totalUnits < MIN_ORDER_UNITS) {
    throw new ValidationError(`Минимальный заказ — ${MIN_ORDER_UNITS} шт. Сейчас выбрано ${totalUnits}.`);
  }
  if (totalUnits > MAX_TOTAL_UNITS) {
    throw new ValidationError(`Слишком большой заказ. Максимум — ${MAX_TOTAL_UNITS} шт. Напишите нам для оптовой заявки.`);
  }

  const customer = payload.customer;
  if (!customer || typeof customer !== 'object' || Array.isArray(customer)) {
    throw new ValidationError('Заполните контактные данные.');
  }

  const name = cleanText(customer.name, 'Имя', 2, 60);
  const phone = cleanPhone(customer.phone);
  const address = cleanText(customer.address, 'Адрес доставки', 5, 250);
  const messenger = ALLOWED_MESSENGERS.has(customer.messenger) ? customer.messenger : 'Другое';

  return {
    items,
    totalUnits,
    totalPrice,
    customer: { name, phone, address, messenger },
  };
}

function makeOrderNumber() {
  const now = new Date();
  const date = now.toISOString().slice(0, 10).replace(/-/g, '');
  const random = crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
  return `AG-${date}-${random}`;
}

function buildOrderMessage(order, orderNumber) {
  const lines = order.items.map((item) => (
    `• ${escapeHtml(item.name)} — ${item.qty} × ${item.price.toLocaleString('ru-RU')} = ${item.sum.toLocaleString('ru-RU')} ₽`
  ));

  return [
    '<b>📦 НОВЫЙ ЗАКАЗ (ОПТ / МИКС)</b>',
    '',
    `<b>Номер:</b> <code>${escapeHtml(orderNumber)}</code>`,
    `<b>Состав корзины:</b>`,
    ...lines,
    '',
    `<b>Всего банок:</b> ${order.totalUnits} шт.`,
    `<b>Итого к оплате:</b> ${order.totalPrice.toLocaleString('ru-RU')} ₽`,
    '',
    `<b>Покупатель:</b> ${escapeHtml(order.customer.name)}`,
    `<b>Телефон:</b> <code>${escapeHtml(order.customer.phone)}</code>`,
    `<b>Связь через:</b> <b>${escapeHtml(order.customer.messenger)}</b>`,
    `<b>Доставка/СДЭК:</b> ${escapeHtml(order.customer.address)}`,
    '',
    '<i>Проверьте состав и сумму перед подтверждением. 100% предоплата перед отправкой.</i>',
  ].join('\n');
}

function buildVisitMessage(visit) {
  const referrer = cleanText(visit.referrer || 'Прямой заход / закладка', 'Источник', 1, 250);
  const device = visit.device === 'mobile' ? '📱 Мобильный' : '💻 Компьютер';
  const screen = typeof visit.screen === 'string' && /^\d{2,5}x\d{2,5}$/.test(visit.screen)
    ? visit.screen
    : 'неизвестно';

  return [
    '<b>👁 Новый посетитель на сайте</b>',
    '',
    '🌐 <b>Сайт:</b> armeniangreens.com',
    `💻 <b>Устройство:</b> ${device} (${escapeHtml(screen)})`,
    `🔗 <b>Источник:</b> <code>${escapeHtml(referrer)}</code>`,
    `⏱ <b>Время:</b> ${escapeHtml(new Date().toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' }))}`,
  ].join('\n');
}

async function sendTelegram(env, text) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
    console.error('TELEGRAM_BOT_TOKEN или TELEGRAM_CHAT_ID не заданы в секретах Worker.');
    const error = new Error('Server is not configured');
    error.code = 'not_configured';
    throw error;
  }

  const response = await fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: env.TELEGRAM_CHAT_ID,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    },
  );

  if (!response.ok) {
    // Не выводим URL/токен в лог. Только код ответа Telegram.
    console.error('Telegram API error:', response.status);
    const error = new Error('Telegram API error');
    error.code = `telegram_${response.status}`;
    throw error;
  }
}

async function checkRateLimit(request, env, kind) {
  const config = RATE_LIMITS[kind];
  if (!config) return true;

  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const now = Math.floor(Date.now() / 1000);

  if (env.RATE_LIMIT && typeof env.RATE_LIMIT.get === 'function') {
    const key = `rate:${kind}:${ip}`;
    const saved = await env.RATE_LIMIT.get(key, 'json');
    if (saved && saved.reset > now && saved.count >= config.limit) return false;

    const next = saved && saved.reset > now
      ? { count: saved.count + 1, reset: saved.reset }
      : { count: 1, reset: now + config.windowSec };

    await env.RATE_LIMIT.put(key, JSON.stringify(next), {
      expirationTtl: config.windowSec + 60,
    });
    return true;
  }

  const key = `rate:${kind}:${ip}`;
  const saved = memoryRateLimit.get(key);
  if (saved && saved.reset > now) {
    if (saved.count >= config.limit) return false;
    saved.count += 1;
  } else {
    memoryRateLimit.set(key, { count: 1, reset: now + config.windowSec });
  }

  // Не даём карте расти бесконечно внутри изолята.
  if (memoryRateLimit.size > 1000) {
    for (const [entryKey, entry] of memoryRateLimit) {
      if (entry.reset <= now) memoryRateLimit.delete(entryKey);
    }
  }
  return true;
}

async function readJsonBody(request) {
  const contentLength = Number(request.headers.get('Content-Length') || 0);
  if (contentLength > MAX_BODY_BYTES) {
    throw new ValidationError('Слишком большой запрос.');
  }

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) {
    throw new ValidationError('Слишком большой запрос.');
  }

  try {
    return JSON.parse(raw);
  } catch {
    throw new ValidationError('Некорректный формат данных.');
  }
}

export default {
  async fetch(request, env) {
    const origin = getRequestOrigin(request, env);
    const cors = setCors({}, origin);

    if (request.method === 'OPTIONS') {
      if (!origin) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: cors });
    }

    if (request.method === 'GET') {
      // Диагностика: показывает только "настроено / не настроено",
      // сами значения секретов никогда не возвращаются.
      const pathname = new URL(request.url).pathname;
      if (pathname === '/api/health' || pathname === '/health') {
        return json({
          ok: true,
          service: 'armeniangreens-api',
          token: Boolean(env.TELEGRAM_BOT_TOKEN),
          chat: Boolean(env.TELEGRAM_CHAT_ID),
        }, 200, cors);
      }

      return json({ ok: true, service: 'armeniangreens-api' }, 200, cors);
    }

    if (request.method !== 'POST') {
      return json({ ok: false, error: 'Method not allowed' }, 405, { ...cors, Allow: 'POST, OPTIONS' });
    }

    // Запросы не с сайта (curl, боты, чужие домены) не принимаем.
    if (!origin) {
      return json({ ok: false, error: 'Forbidden' }, 403);
    }

    let payload;
    try {
      payload = await readJsonBody(request);
    } catch (error) {
      const status = error instanceof ValidationError ? 400 : 413;
      return json({ ok: false, error: error.message || 'Bad request' }, status, cors);
    }

    const type = payload && payload.type;

    try {
      if (type === 'order') {
        if (!(await checkRateLimit(request, env, 'order'))) {
          return json({ ok: false, error: 'Слишком много заказов. Попробуйте через несколько минут.' }, 429, cors);
        }

        // Настоящий заказ собирается только из order. Любой присланный
        // клиентом text/parse_mode игнорируется — это закрывает подделку цены.
        const order = validateOrder(payload.order);
        const orderNumber = makeOrderNumber();
        await sendTelegram(env, buildOrderMessage(order, orderNumber));

        return json({
          ok: true,
          orderId: orderNumber,
          totalUnits: order.totalUnits,
          totalPrice: order.totalPrice,
        }, 200, cors);
      }

      if (type === 'visit') {
        if (!(await checkRateLimit(request, env, 'visit'))) {
          return json({ ok: true }, 200, cors);
        }

        const visit = payload.visit && typeof payload.visit === 'object' ? payload.visit : {};
        await sendTelegram(env, buildVisitMessage(visit));
        return json({ ok: true }, 200, cors);
      }

      return json({ ok: false, error: 'Unknown request type' }, 400, cors);
    } catch (error) {
      if (error instanceof ValidationError) {
        return json({ ok: false, error: error.message }, 400, cors);
      }
      console.error('Request failed:', error instanceof Error ? error.message : 'unknown error');
      return json({
        ok: false,
        error: 'Не удалось отправить заказ. Попробуйте ещё раз или напишите нам в WhatsApp.',
        // Код для диагностики (не раскрывает секреты): not_configured, telegram_401 и т.п.
        code: error && error.code ? error.code : 'internal',
      }, 500, cors);
    }
  },
};
