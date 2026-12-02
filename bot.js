const { Telegraf } = require('telegraf');
const axios = require('axios');
const http = require('http');

const BOT_TOKEN = String(process.env.BOT_TOKEN || '').trim();
const RAW_FIREBASE_URL = String(process.env.FIREBASE_DB_URL || '').trim().replace(/\/+$/, '');
const FIREBASE_DB_URL = /^https?:\/\/.+/i.test(RAW_FIREBASE_URL) ? RAW_FIREBASE_URL : '';
const PORT = Number(process.env.PORT || 10000);
const SELF_URL = String(process.env.RENDER_EXTERNAL_URL || '').trim();

const MAIN_ADMIN_ID = Number(process.env.MAIN_ADMIN_ID || 8771921458);
const DEFAULT_OWNER_TAG = String(process.env.OWNER_CONTACT || '@Owener07621').trim();

const IMS_DEFAULT_URL = String(process.env.IMS_BASE_URL || 'https://imssms.org/api/v1').trim().replace(/\/+$/, '');
const IMS_DEFAULT_KEY = String(process.env.IMS_API_TOKEN || process.env.IMS_API_KEY || '').trim();
const LAMIX_DEFAULT_URL = String(process.env.LAMIX_BASE_URL || '').trim().replace(/\/+$/, '');
const LAMIX_DEFAULT_KEY = String(process.env.LAMIX_API_TOKEN || process.env.LAMIX_API_KEY || '').trim();

const OTP_POLL_INTERVAL_MS = 4000;

if (!BOT_TOKEN) {
  console.error('BOT_TOKEN missing in environment variables');
  process.exit(1);
}

const bot = new Telegraf(BOT_TOKEN);
const apiClient = axios.create({
  timeout: 8000,
  maxContentLength: 20 * 1024 * 1024,
  maxBodyLength: 20 * 1024 * 1024
});

const regionNamesEn =
  typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
    ? new Intl.DisplayNames(['en'], { type: 'region' })
    : null;

const DIAL_TO_ISO = [
  ['880', 'BD'], ['91', 'IN'], ['92', 'PK'], ['249', 'SD'], ['20', 'EG'],
  ['234', 'NG'], ['254', 'KE'], ['62', 'ID'], ['84', 'VN'], ['66', 'TH'],
  ['60', 'MY'], ['63', 'PH'], ['44', 'GB'], ['49', 'DE'], ['33', 'FR'],
  ['7', 'RU'], ['1', 'US']
];

const ADMIN_REPLY_BUTTONS = new Set([
  '⚙️ ADMIN PANEL',
  '🟦 IMS PANEL',
  '🟩 LAMIX PANEL',
  '🟢 API: ON',
  '🔴 API: OFF',
  '🔢 RANGE: ON',
  '🔢 RANGE: OFF',
  '💰 REWARD: ON',
  '⚪ REWARD: OFF',
  '🔔 ALERT: ON',
  '🔕 ALERT: OFF',
  '👥 USERS',
  '📣 BROADCAST',
  '📢 MAIN GROUP',
  '📩 OTP GROUP',
  '🧪 TEST OTP',
  '📈 STATS',
  '⬅️ MAIN MENU'
]);

const state = {
  activePanel: 'ims',
  apiEnabled: true,
  rangeEnabled: true,
  rewardEnabled: true,
  newNumberNotify: true,
  joinCheckEnabled: false,
  ims: {
    baseUrl: IMS_DEFAULT_URL,
    apiKey: IMS_DEFAULT_KEY
  },
  lamix: {
    baseUrl: LAMIX_DEFAULT_URL,
    apiKey: LAMIX_DEFAULT_KEY
  },
  mainGroupLink: process.env.MAIN_GROUP_LINK || 'https://t.me/nhbdofficial',
  mainGroupId: process.env.MAIN_GROUP_ID || '',
  otpGroupLink: process.env.OTP_GROUP_LINK || 'https://t.me/nhbdofficial',
  otpGroupId: process.env.OTP_GROUP_ID || '',
  ownerContact: DEFAULT_OWNER_TAG,
  extraAdmins: [],
  verifiedUsers: {},
  otpReward: 0.55,
  minWithdraw: 50,
  users: [],
  blockedUsers: [],
  balances: {},
  numberPool: [],
  numberHistory: [],
  otpStats: { total: 0, byCountry: {} },
  sessions: new Map(),
  wizard: new Map(),
  waitingRange: new Map(),
  waitingSupport: new Set(),
  pendingSync: new Map(),
  lastBoardMsg: new Map(),
  cache: {
    ims: { items: null, ts: 0 },
    lamix: { items: null, ts: 0 }
  }
};

const deliveredOtpKeys = new Set();
let lastApiCallTs = 0;
let pollingLock = false;

function normalizePanel(panel) {
  return String(panel || '').toLowerCase() === 'lamix' ? 'lamix' : 'ims';
}

function getPanelLabel(panel) {
  return normalizePanel(panel) === 'lamix' ? 'Lamix Panel' : 'IMS Panel';
}

function cleanUrl(raw) {
  const s = String(raw || '').trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(s) ? s : '';
}

function maskKey(k) {
  const s = String(k || '').trim();
  if (!s) return 'Not Set';
  if (s.length <= 8) return `${s.slice(0, 2)}****${s.slice(-2)}`;
  return `${s.slice(0, 6)}••••••••${s.slice(-4)}`;
}

function getPanelConfig(panel) {
  const p = normalizePanel(panel);
  const cfg = state[p];
  const baseUrl = cleanUrl(cfg?.baseUrl);
  const apiKey = String(cfg?.apiKey || '').trim();
  return {
    panel: p,
    label: getPanelLabel(p),
    baseUrl,
    apiKey,
    configured: Boolean(state.apiEnabled && baseUrl && apiKey)
  };
}

function isoToFlag(iso2) {
  const code = String(iso2 || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '🌍';
  const base = 0x1f1e6;
  return String.fromCodePoint(base + code.charCodeAt(0) - 65, base + code.charCodeAt(1) - 65);
}

function isoToName(iso2) {
  const code = String(iso2 || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return 'Global';
  try {
    return regionNamesEn?.of(code) || code;
  } catch (_) {
    return code;
  }
}

function resolveCountry(hint = '', phoneOrDigits = '') {
  const rawHint = String(hint || '').trim();
  const digits = String(phoneOrDigits || rawHint).replace(/[^\d]/g, '');

  if (/^[a-z]{2}$/i.test(rawHint)) {
    const iso = rawHint.toUpperCase();
    return { key: iso.toLowerCase(), iso, name: isoToName(iso), flag: isoToFlag(iso), label: `${isoToFlag(iso)} ${isoToName(iso)}` };
  }

  if (rawHint) {
    const lower = rawHint.toLowerCase();
    const specialMap = {
      uk: 'GB',
      usa: 'US',
      'united states': 'US',
      'united kingdom': 'GB',
      uae: 'AE',
      bangladesh: 'BD',
      india: 'IN',
      pakistan: 'PK',
      sudan: 'SD'
    };
    if (specialMap[lower]) {
      const iso = specialMap[lower];
      return { key: iso.toLowerCase(), iso, name: isoToName(iso), flag: isoToFlag(iso), label: `${isoToFlag(iso)} ${isoToName(iso)}` };
    }
  }

  for (const [dial, iso] of DIAL_TO_ISO) {
    if (digits.startsWith(dial)) {
      return { key: iso.toLowerCase(), iso, name: isoToName(iso), flag: isoToFlag(iso), label: `${isoToFlag(iso)} ${isoToName(iso)}` };
    }
  }

  return { key: 'global', iso: 'GL', name: 'Global', flag: '🌍', label: '🌍 Global' };
}

function normalizePhone(raw) {
  const s = String(raw || '').trim();
  if (!s || /[xX*]{2,}/.test(s)) return null;
  let digits = s.replace(/[^\d]/g, '');
  if (digits.startsWith('00') && digits.length > 8) digits = digits.slice(2);
  if (digits.length < 7 || digits.length > 15) return null;
  return `+${digits}`;
}

function parsePhonesFromText(text) {
  const list = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const matches = trimmed.match(/\+?\d[\d\s\-()]{6,18}\d/g) || [];
    for (const m of matches) {
      const p = normalizePhone(m);
      if (p && !list.includes(p)) list.push(p);
    }
  }
  return list;
}

function formatDashedOtp(otpRaw) {
  const clean = String(otpRaw || '').replace(/\D/g, '');
  if (clean.length === 6) return `${clean.slice(0, 3)}-${clean.slice(3)}`;
  if (clean.length === 4 || clean.length === 5) return `${clean.slice(0, 2)}-${clean.slice(2)}`;
  return String(otpRaw || '').trim();
}

function extractOtpCode(input) {
  const raw = String(input || '').trim();
  if (!raw) return null;
  if (/^\d{4,8}$/.test(raw)) return raw;
  const keywordMatch = raw.match(/(?:otp|code|pin|verification|verify|telegram|whatsapp|facebook)[^\d]{0,16}(\d{4,8})\b/i);
  if (keywordMatch) return keywordMatch[1];
  const dashedMatch = raw.match(/\b(\d{2,4})[-–](\d{2,4})\b/);
  if (dashedMatch) {
    const joined = `${dashedMatch[1]}${dashedMatch[2]}`;
    if (/^\d{4,8}$/.test(joined)) return joined;
  }
  const codeMatch = raw.match(/\b\d{4,8}\b/);
  return codeMatch ? codeMatch[0] : null;
}

function maskPhone(rawPhone) {
  const d = String(rawPhone || '').replace(/[^\d]/g, '');
  if (!d) return '***';
  if (d.length > 6) return `${d.slice(0, d.length - 5)}***${d.slice(-2)}`;
  return `${d.slice(0, 2)}***`;
}

function encodeDbPath(dbPath) {
  return String(dbPath || '')
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
}

async function dbGet(dbPath) {
  if (!FIREBASE_DB_URL) return null;
  try {
    const res = await apiClient.get(`${FIREBASE_DB_URL}/${encodeDbPath(dbPath)}.json`, { timeout: 6000 });
    return res.data;
  } catch (err) {
    console.error(`[DB GET ERR] ${dbPath}:`, err.response?.status || err.message);
    return null;
  }
}

async function dbPut(dbPath, data) {
  if (!FIREBASE_DB_URL) return false;
  try {
    await apiClient.put(`${FIREBASE_DB_URL}/${encodeDbPath(dbPath)}.json`, data === undefined ? null : data, {
      timeout: 7000,
      headers: { 'Content-Type': 'application/json' }
    });
    return true;
  } catch (err) {
    console.error(`[DB PUT ERR] ${dbPath}:`, err.response?.status || err.message);
    return false;
  }
}

function getAdminIds() {
  const extra = Array.isArray(state.extraAdmins)
    ? state.extraAdmins.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0 && n !== MAIN_ADMIN_ID)
    : [];
  return [...new Set([MAIN_ADMIN_ID, ...extra])];
}

function isAdmin(userId) {
  return getAdminIds().includes(Number(userId));
}

function isBlocked(userId) {
  return (state.blockedUsers || []).includes(String(userId || '').trim());
}

async function ensureUser(userId) {
  if (!userId) return;
  const idStr = String(userId);
  let changed = false;
  if (!state.users.includes(idStr)) {
    state.users.push(idStr);
    changed = true;
  }
  if (state.balances[idStr] === undefined) {
    state.balances[idStr] = 0;
    await dbPut(`balances/${idStr}`, 0);
  }
  if (changed) {
    await dbPut('users/list', state.users);
  }
}

async function safeAnswer(ctx, text = '', alert = false) {
  if (!ctx?.callbackQuery) return;
  try {
    await ctx.answerCbQuery(text, alert ? { show_alert: true } : undefined);
  } catch (_) {}
}

async function safeSend(chatId, text, markup = null) {
  const payload = { chat_id: chatId, text, parse_mode: 'Markdown' };
  if (markup) payload.reply_markup = markup;
  try {
    return await bot.telegram.callApi('sendMessage', payload);
  } catch (err) {
    if (err?.response?.error_code === 403) {
      const idStr = String(chatId);
      if (!state.blockedUsers.includes(idStr)) {
        state.blockedUsers.push(idStr);
        await dbPut('users/blocked', state.blockedUsers);
      }
    }
    throw err;
  }
}

async function safeDelete(chatId, msgId) {
  if (!chatId || !msgId) return;
  try {
    await bot.telegram.callApi('deleteMessage', { chat_id: chatId, message_id: Number(msgId) });
  } catch (_) {}
}

function getUserKeyboard(adminFlag) {
  const rows = [
    [{ text: '🟢 GET NUMBER' }],
    [{ text: '💰 WALLET' }, { text: '📊 TRAFFIC' }],
    [{ text: '📞 MY NUMBERS' }, { text: '💬 SUPPORT' }]
  ];
  if (adminFlag) rows.push([{ text: '⚙️ ADMIN PANEL' }]);
  return { keyboard: rows, resize_keyboard: true, is_persistent: true };
}

function getAdminKeyboard() {
  return {
    keyboard: [
      [{ text: '🟦 IMS PANEL' }, { text: '🟩 LAMIX PANEL' }],
      [{ text: state.apiEnabled ? '🟢 API: ON' : '🔴 API: OFF' }, { text: state.rangeEnabled ? '🔢 RANGE: ON' : '🔢 RANGE: OFF' }],
      [{ text: state.rewardEnabled ? '💰 REWARD: ON' : '⚪ REWARD: OFF' }, { text: state.newNumberNotify ? '🔔 ALERT: ON' : '🔕 ALERT: OFF' }],
      [{ text: '👥 USERS' }, { text: '📣 BROADCAST' }],
      [{ text: '📢 MAIN GROUP' }, { text: '📩 OTP GROUP' }],
      [{ text: '🧪 TEST OTP' }, { text: '📈 STATS' }],
      [{ text: '⬅️ MAIN MENU' }]
    ],
    resize_keyboard: true,
    is_persistent: true
  };
}

async function renderBoard(ctx, text, markup = null, preferEdit = false) {
  const chatId = ctx.chat?.id;
  const userId = ctx.from?.id;
  if (!chatId || !userId) return null;

  if (ctx.message?.message_id) {
    safeDelete(chatId, ctx.message.message_id).catch(() => {});
  }

  const prevMsgId = state.lastBoardMsg.get(userId);
  const cbMsgId = ctx.callbackQuery?.message?.message_id || null;

  if (preferEdit && cbMsgId) {
    try {
      const edited = await bot.telegram.callApi('editMessageText', {
        chat_id: chatId,
        message_id: cbMsgId,
        text,
        parse_mode: 'Markdown',
        ...(markup ? { reply_markup: markup } : {})
      });
      state.lastBoardMsg.set(userId, edited.message_id);
      return edited;
    } catch (_) {}
  }

  if (prevMsgId) {
    await safeDelete(chatId, prevMsgId);
  }

  const kb = markup || getUserKeyboard(isAdmin(userId));
  const sent = await safeSend(chatId, text, kb);
  if (sent?.message_id) {
    state.lastBoardMsg.set(userId, sent.message_id);
  }
  return sent;
}

function getCandidateUrls(panel, type) {
  const cfg = getPanelConfig(panel);
  if (!cfg.baseUrl) return [];
  const root = cfg.baseUrl;
  const noV1 = root.replace(/\/api\/v1$/i, '');
  const noApi = noV1.replace(/\/api$/i, '');

  if (type === 'numbers') {
    return [
      `${root}/numbers`,
      `${root}/getnumbers`,
      `${root}/get-number`,
      `${noV1}/numbers`,
      `${noApi}/api/numbers`
    ].filter((u, i, arr) => u && arr.indexOf(u) === i);
  }

  return [
    `${root}/messages`,
    `${root}/sms`,
    `${root}/cdrs`,
    `${root}/get-otp`,
    `${noV1}/messages`,
    `${noApi}/api/messages`
  ].filter((u, i, arr) => u && arr.indexOf(u) === i);
}

async function callPanelApi(panel, endpointUrl, params = {}) {
  const now = Date.now();
  const wait = Math.max(0, 70 - (now - lastApiCallTs));
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastApiCallTs = Date.now();

  const cfg = getPanelConfig(panel);
  const urlObj = new URL(endpointUrl);
  const merged = { ...params };
  if (cfg.apiKey) {
    merged.api_key = cfg.apiKey;
    merged.token = cfg.apiKey;
    merged.key = cfg.apiKey;
  }
  Object.entries(merged).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      urlObj.searchParams.set(k, String(v).trim());
    }
  });

  const headers = { Accept: 'application/json, text/plain, */*' };
  if (cfg.apiKey) {
    headers['x-api-key'] = cfg.apiKey;
    headers.Authorization = `Bearer ${cfg.apiKey}`;
  }

  const res = await apiClient.get(urlObj.toString(), { timeout: 6500, headers });
  return res.data;
}

function extractListFromResponse(payload, depth = 0) {
  if (!payload || depth > 4) return [];
  if (Array.isArray(payload)) return payload;
  if (typeof payload === 'string') {
    return parsePhonesFromText(payload).map((phone) => ({ phone }));
  }
  for (const key of ['data', 'records', 'numbers', 'messages', 'sms', 'result', 'items', 'list', 'rows']) {
    if (payload[key] !== undefined && payload[key] !== null) {
      const found = extractListFromResponse(payload[key], depth + 1);
      if (found.length > 0) return found;
    }
  }
  return [];
}

function extractPhoneFromObj(obj) {
  if (!obj) return '';
  if (typeof obj === 'string' || typeof obj === 'number') return String(obj);
  return String(
    obj.number || obj.phone || obj.phone_number || obj.phoneNumber ||
    obj.msisdn || obj.mobile || obj.to || obj.destination || obj.did || ''
  ).trim();
}

function extractOtpFromObj(obj) {
  if (!obj || typeof obj !== 'object') return null;
  const direct = [obj.otp, obj.code, obj.pin, obj.verification_code, obj.data?.otp, obj.data?.code];
  for (const val of direct) {
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      const code = extractOtpCode(String(val));
      if (code) return code;
    }
  }
  const texts = [obj.message, obj.sms, obj.text, obj.content, obj.body, obj.data?.message, obj.data?.sms];
  for (const t of texts) {
    if (!t) continue;
    const code = extractOtpCode(String(t));
    if (code) return code;
  }
  return null;
}

async function fetchPanelNumbers(panel, forceRefresh = false) {
  const p = normalizePanel(panel);
  const cfg = getPanelConfig(p);
  if (!cfg.configured) return { items: [], error: `${cfg.label} URL or API Key not configured` };

  if (!forceRefresh && state.cache[p]?.items && Date.now() - state.cache[p].ts < 15000) {
    return { items: state.cache[p].items, error: '' };
  }

  const collected = [];
  const seen = new Set();

  for (const ep of getCandidateUrls(p, 'numbers')) {
    try {
      const data = await callPanelApi(p, ep, { limit: 500 });
      const singlePhone = normalizePhone(extractPhoneFromObj(data) || extractPhoneFromObj(data?.data));
      if (singlePhone && !seen.has(singlePhone)) {
        seen.add(singlePhone);
        collected.push({
          phone: singlePhone,
          country: data?.country || data?.country_name || data?.data?.country || '',
          range: data?.range || data?.prefix || ''
        });
      }

      const rows = extractListFromResponse(data);
      for (const row of rows) {
        const phone = normalizePhone(extractPhoneFromObj(row));
        if (!phone || seen.has(phone)) continue;
        seen.add(phone);
        collected.push({
          phone,
          country: typeof row === 'object' ? (row.country || row.country_name || row.range || '') : '',
          range: typeof row === 'object' ? (row.range || row.prefix || '') : ''
        });
      }
      if (collected.length > 0) break;
    } catch (_) {}
  }

  state.cache[p] = { items: collected, ts: Date.now() };
  return { items: collected, error: collected.length ? '' : `No numbers returned from ${cfg.label}` };
}

async function fetchOtpForPhone(panel, phone) {
  const p = normalizePanel(panel);
  const cfg = getPanelConfig(p);
  if (!cfg.configured || !phone) return null;

  const digits = String(phone).replace(/[^\d]/g, '');
  if (!digits) return null;

  for (const ep of getCandidateUrls(p, 'messages').slice(0, 3)) {
    for (const query of [{ number: digits, limit: 50 }, { phone: digits, limit: 50 }, { limit: 50 }]) {
      try {
        const data = await callPanelApi(p, ep, query);
        const rows = extractListFromResponse(data);
        for (const row of rows) {
          if (row && typeof row === 'object') {
            const rowDigits = extractPhoneFromObj(row).replace(/[^\d]/g, '');
            if (rowDigits && rowDigits !== digits && !rowDigits.endsWith(digits) && !digits.endsWith(rowDigits)) {
              continue;
            }
          }
          const code = extractOtpFromObj(row);
          if (code) return code;
        }
        const topCode = extractOtpFromObj(data);
        if (topCode) return topCode;
      } catch (_) {}
    }
  }
  return null;
}

function pickAvailableNumber(service, range = '', countryKey = '') {
  const srvLower = String(service || 'Telegram').trim().toLowerCase();
  const rngLower = String(range || '').trim().toLowerCase();
  const cKey = String(countryKey || '').trim().toLowerCase();

  for (const item of state.numberPool) {
    if (!item || item.used) continue;
    if (String(item.service || '').toLowerCase() !== srvLower) continue;
    if (cKey && cKey !== 'auto' && cKey !== 'global' && String(item.countryKey || '').toLowerCase() !== cKey) continue;
    if (rngLower && rngLower !== 'auto') {
      const cleanRng = rngLower.replace(/[^\d]/g, '');
      const phoneDigits = String(item.phone || '').replace(/[^\d]/g, '');
      if (String(item.range || '').toLowerCase() !== rngLower && !(cleanRng && phoneDigits.startsWith(cleanRng))) {
        continue;
      }
    }
    item.used = true;
    return item;
  }
  return null;
}

async function assignNumberToUser(ctx, service, range = 'auto', countryKey = 'auto', preferEdit = true) {
  const uid = ctx.from.id;
  await ensureUser(uid);

  const cleanService = String(service || 'Telegram').trim() || 'Telegram';
  const cleanRange = state.rangeEnabled ? (String(range || 'auto').trim() || 'auto') : 'auto';
  const cleanCountry = String(countryKey || 'auto').trim() || 'auto';

  let picked = pickAvailableNumber(cleanService, cleanRange, cleanCountry);

  if (!picked) {
    for (const p of ['ims', 'lamix']) {
      const liveRes = await fetchPanelNumbers(p, true);
      for (const liveItem of liveRes.items) {
        const cInfo = resolveCountry(liveItem.country, liveItem.phone);
        if (cleanCountry !== 'auto' && cleanCountry !== 'global' && cInfo.key !== cleanCountry.toLowerCase()) continue;
        const alreadyUsed = state.numberPool.some((x) => x.phone === liveItem.phone);
        if (alreadyUsed) continue;
        picked = {
          id: `${p}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          panel: p,
          service: cleanService,
          countryKey: cInfo.key,
          countryName: cInfo.name,
          countryIso: cInfo.iso,
          countryLabel: cInfo.label,
          flag: cInfo.flag,
          phone: liveItem.phone,
          range: liveItem.range || liveItem.phone.replace(/^\+/, '').slice(0, 6),
          used: true
        };
        state.numberPool.unshift(picked);
        break;
      }
      if (picked) break;
    }
  }

  if (!picked) {
    return renderBoard(
      ctx,
      `🟧 *NO NUMBER AVAILABLE*\n🟦 *Service:* *${cleanService}*\n🟩 *No active numbers available right now.*`,
      {
        inline_keyboard: [
          [{ text: '🔢 Set Range', callback_data: `set_rng_${encodeURIComponent(cleanService)}`.slice(0, 64) }],
          [{ text: '⬅️ Back to Services', callback_data: 'back_srv' }]
        ]
      },
      preferEdit
    );
  }

  await dbPut('pool/numbers', state.numberPool);

  const histEntry = {
    uid: String(uid),
    panel: picked.panel,
    service: picked.service,
    countryKey: picked.countryKey,
    countryLabel: picked.countryLabel,
    phone: picked.phone,
    range: picked.range || 'auto',
    time: new Date().toISOString()
  };
  state.numberHistory = [histEntry, ...state.numberHistory.filter((h) => h.phone !== picked.phone)].slice(0, 1000);
  await dbPut('history/numbers', state.numberHistory);

  const sessionObj = {
    uid: String(uid),
    panel: picked.panel,
    service: picked.service,
    countryKey: picked.countryKey,
    countryName: picked.countryName,
    countryIso: picked.countryIso,
    countryLabel: picked.countryLabel,
    flag: picked.flag,
    phone: picked.phone,
    range: picked.range || 'auto',
    autoCheck: true,
    otpReceived: false,
    otpCode: null,
    chatId: ctx.chat.id,
    msgId: null,
    updatedAt: Date.now()
  };

  state.sessions.set(uid, sessionObj);
  await dbPut(`sessions/${uid}`, sessionObj);

  const card = buildSessionCard(sessionObj);
  const sent = await renderBoard(ctx, card.text, card.reply_markup, preferEdit);
  if (sent?.message_id) {
    sessionObj.msgId = sent.message_id;
    state.sessions.set(uid, sessionObj);
    await dbPut(`sessions/${uid}`, sessionObj);
  }
}

function buildSessionCard(sess) {
  const statusLine = sess.otpCode
    ? `✅ *OTP Received:* \`${formatDashedOtp(sess.otpCode)}\``
    : '⏳ *Waiting for OTP...*';

  const text =
    `${sess.flag} *${sess.service} (${sess.countryIso})*\n` +
    `📞 *Number:* \`${sess.phone}\`\n` +
    `🧩 *Panel:* *${getPanelLabel(sess.panel)}*\n` +
    `${statusLine}`;

  const rows = [
    [{ text: `📋 ${sess.phone}`, type: 'copy_text', copy_text: { text: sess.phone } }],
    [
      {
        text: sess.autoCheck ? '🟢 Auto Check: ON' : '⏸️ Auto Check: OFF',
        callback_data: 'toggle_autocheck'
      },
      {
        text: '🔄 Change Number',
        callback_data: `chg_num_${encodeURIComponent(sess.service)}__${encodeURIComponent(sess.countryKey || 'auto')}`.slice(0, 64)
      }
    ],
    [{ text: '🔢 Set Range', callback_data: `set_rng_${encodeURIComponent(sess.service)}`.slice(0, 64) }]
  ];

  if (state.otpGroupLink && /^https?:\/\//i.test(state.otpGroupLink)) {
    rows.push([{ text: '📩 OTP Group', url: state.otpGroupLink }]);
  }

  return { text, reply_markup: { inline_keyboard: rows } };
}

async function deliverOtp(uid, sess, rawOtp) {
  const formatted = formatDashedOtp(rawOtp);
  const dedupeKey = `${String(sess.phone).replace(/[^\d]/g, '')}__${String(rawOtp).trim()}`;

  if (!deliveredOtpKeys.has(dedupeKey)) {
    deliveredOtpKeys.add(dedupeKey);

    const cKey = sess.countryKey || 'global';
    const cur = state.otpStats.byCountry[cKey] || { label: sess.countryLabel || '🌍 Global', count: 0 };
    cur.count = Number(cur.count || 0) + 1;
    state.otpStats.byCountry[cKey] = cur;
    state.otpStats.total = Number(state.otpStats.total || 0) + 1;
    await dbPut('stats/otps', state.otpStats);

    if (state.rewardEnabled && Number(state.otpReward) > 0) {
      const nextBal = Number((Number(state.balances[String(uid)] || 0) + Number(state.otpReward)).toFixed(2));
      state.balances[String(uid)] = nextBal;
      await dbPut(`balances/${uid}`, nextBal);
    }
  }

  try {
    await safeSend(
      uid,
      `${sess.flag} *${sess.service} OTP*\n📞 \`${sess.phone}\`\n🔐 \`${formatted}\``,
      {
        inline_keyboard: [[{ text: `📋 ${formatted}`, type: 'copy_text', copy_text: { text: formatted } }]]
      }
    );
  } catch (_) {}

  const otpTarget = String(state.otpGroupId || '').trim();
  if (otpTarget) {
    try {
      await safeSend(
        otpTarget,
        `🟩 *LIVE OTP*\n${sess.flag} *${sess.countryName}* | *${sess.service}*\n📞 \`${maskPhone(sess.phone)}\`\n🔐 *OTP:* \`${formatted}\``,
        {
          inline_keyboard: [[{ text: `📋 ${formatted}`, type: 'copy_text', copy_text: { text: formatted } }]]
        }
      );
    } catch (_) {}
  }
}

async function pollOtpLoop() {
  if (pollingLock || !state.sessions.size) return;
  pollingLock = true;
  try {
    for (const [uid, sess] of [...state.sessions.entries()]) {
      if (!sess || sess.autoCheck === false || sess.otpReceived || !sess.phone) continue;

      const panelsOrder = [normalizePanel(sess.panel), normalizePanel(sess.panel) === 'ims' ? 'lamix' : 'ims'];
      let foundCode = null;
      for (const p of panelsOrder) {
        foundCode = await fetchOtpForPhone(p, sess.phone);
        if (foundCode) break;
      }

      if (foundCode) {
        sess.otpCode = foundCode;
        sess.otpReceived = true;
        sess.updatedAt = Date.now();
        state.sessions.set(uid, sess);
        await dbPut(`sessions/${uid}`, sess);
        await deliverOtp(uid, sess, foundCode);

        if (sess.chatId && sess.msgId) {
          const card = buildSessionCard(sess);
          try {
            await bot.telegram.callApi('editMessageText', {
              chat_id: sess.chatId,
              message_id: sess.msgId,
              text: card.text,
              parse_mode: 'Markdown',
              reply_markup: card.reply_markup
            });
          } catch (_) {}
        }
      }
    }
  } catch (err) {
    console.error('[OTP POLL ERR]:', err.message);
  } finally {
    pollingLock = false;
  }
}

setInterval(pollOtpLoop, OTP_POLL_INTERVAL_MS);

async function openServiceSelection(ctx, preferEdit = false) {
  const services = [...new Set((state.numberPool || []).filter((x) => x && !x.used && x.service).map((x) => String(x.service).trim()))];
  if (!services.length) {
    return renderBoard(ctx, `📲 *Select a Service*\n🟧 *No unused numbers available in pool right now.*`, null, preferEdit);
  }
  const rows = [];
  for (let i = 0; i < services.length; i += 2) {
    const r = [{ text: `🟢 ${services[i]}`, callback_data: `srv_${encodeURIComponent(services[i])}`.slice(0, 64) }];
    if (services[i + 1]) r.push({ text: `🟢 ${services[i + 1]}`, callback_data: `srv_${encodeURIComponent(services[i + 1])}`.slice(0, 64) });
    rows.push(r);
  }
  return renderBoard(ctx, `📲 *Select a Service*`, { inline_keyboard: rows }, preferEdit);
}

async function openCountrySelection(ctx, service, preferEdit = true) {
  const srv = String(service || 'Telegram').trim();
  const countryMap = new Map();
  for (const item of state.numberPool || []) {
    if (!item || item.used || String(item.service || '').toLowerCase() !== srv.toLowerCase()) continue;
    const cKey = item.countryKey || 'global';
    if (!countryMap.has(cKey)) {
      countryMap.set(cKey, { key: cKey, label: item.countryLabel || '🌍 Global', count: 0 });
    }
    countryMap.get(cKey).count += 1;
  }

  const rows = [[{ text: '🌐 Auto Country', callback_data: `pick_${encodeURIComponent(srv)}__auto`.slice(0, 64) }]];
  const list = [...countryMap.values()];
  for (let i = 0; i < list.length; i += 2) {
    const c1 = list[i];
    const r = [{ text: `${c1.label} (${c1.count})`, callback_data: `pick_${encodeURIComponent(srv)}__${encodeURIComponent(c1.key)}`.slice(0, 64) }];
    if (list[i + 1]) {
      const c2 = list[i + 1];
      r.push({ text: `${c2.label} (${c2.count})`, callback_data: `pick_${encodeURIComponent(srv)}__${encodeURIComponent(c2.key)}`.slice(0, 64) });
    }
    rows.push(r);
  }
  rows.push([{ text: '⬅️ Back to Services', callback_data: 'back_srv' }]);
  return renderBoard(ctx, `🌍 *${srv} — Select Country*`, { inline_keyboard: rows }, preferEdit);
}

async function openPanelBoard(ctx, panel, preferEdit = false) {
  const p = normalizePanel(panel);
  state.activePanel = p;
  await dbPut('config/activePanel', p);

  const cfg = getPanelConfig(p);
  const poolForPanel = (state.numberPool || []).filter((x) => normalizePanel(x.panel) === p);
  const readyCount = poolForPanel.filter((x) => !x.used).length;
  const usedCount = poolForPanel.filter((x) => Boolean(x.used)).length;

  const text =
    `⚙️ *${cfg.label.toUpperCase()}*\n` +
    `• *URL:* \`${cfg.baseUrl || 'Not Set'}\`\n` +
    `• *API Key:* \`${maskKey(cfg.apiKey)}\`\n` +
    `• *Ready Numbers:* *${readyCount}* | *Used:* *${usedCount}*`;

  return renderBoard(
    ctx,
    text,
    {
      inline_keyboard: [
        [
          { text: '🌐 Set URL', callback_data: `set_url_${p}` },
          { text: '🔑 Set API Key', callback_data: `set_key_${p}` }
        ],
        [
          { text: '➕ Add Numbers', callback_data: `add_num_${p}` },
          { text: '🔄 Sync Numbers', callback_data: `sync_num_${p}` }
        ],
        [
          { text: '🧹 Clear Used', callback_data: `clr_used_${p}` },
          { text: '⬅️ Admin Board', callback_data: 'adm_home' }
        ]
      ]
    },
    preferEdit
  );
}

async function openAdminHome(ctx, note = '') {
  const imsCfg = getPanelConfig('ims');
  const lamixCfg = getPanelConfig('lamix');
  const readyTotal = (state.numberPool || []).filter((x) => !x.used).length;

  const text =
    (note ? `✅ *${note}*\n\n` : '') +
    `🛡️ *ADMIN CONTROL PANEL*\n` +
    `• *Owner:* \`${state.ownerContact || DEFAULT_OWNER_TAG}\`\n` +
    `• *Active Panel:* *${getPanelLabel(state.activePanel)}*\n` +
    `• *IMS:* \`${imsCfg.baseUrl || 'Not Set'}\` (${maskKey(imsCfg.apiKey)})\n` +
    `• *Lamix:* \`${lamixCfg.baseUrl || 'Not Set'}\` (${maskKey(lamixCfg.apiKey)})\n` +
    `• *Ready Pool:* *${readyTotal}* | *Users:* *${state.users.length}* | *OTPs:* *${state.otpStats.total}*`;

  return renderBoard(ctx, text, getAdminKeyboard(), false);
}

bot.start(async (ctx) => {
  if (isBlocked(ctx.from.id) && !isAdmin(ctx.from.id)) return;
  await ensureUser(ctx.from.id);
  await renderBoard(
    ctx,
    `🟩 *WELCOME*\n🟦 *Owner:* \`${state.ownerContact || DEFAULT_OWNER_TAG}\`\n🟦 *Choose an option from the menu below.*`,
    getUserKeyboard(isAdmin(ctx.from.id)),
    false
  );
});

bot.command('getnumber', async (ctx) => {
  if (isBlocked(ctx.from.id) && !isAdmin(ctx.from.id)) return;
  await ensureUser(ctx.from.id);
  await openServiceSelection(ctx, false);
});

bot.hears('🟢 GET NUMBER', async (ctx) => {
  if (isBlocked(ctx.from.id) && !isAdmin(ctx.from.id)) return;
  await ensureUser(ctx.from.id);
  await openServiceSelection(ctx, false);
});

bot.action('back_srv', async (ctx) => {
  await safeAnswer(ctx);
  await openServiceSelection(ctx, true);
});

bot.action(/^srv_(.+)$/, async (ctx) => {
  await safeAnswer(ctx);
  await openCountrySelection(ctx, decodeURIComponent(ctx.match[1] || 'Telegram'), true);
});

bot.action(/^pick_(.+)__(.+)$/, async (ctx) => {
  await safeAnswer(ctx, 'Assigning number...');
  await assignNumberToUser(ctx, decodeURIComponent(ctx.match[1] || 'Telegram'), 'auto', decodeURIComponent(ctx.match[2] || 'auto'), true);
});

bot.action(/^chg_num_(.+)__(.+)$/, async (ctx) => {
  await safeAnswer(ctx, 'Fetching new number...');
  await assignNumberToUser(ctx, decodeURIComponent(ctx.match[1] || 'Telegram'), 'auto', decodeURIComponent(ctx.match[2] || 'auto'), true);
});

bot.action(/^set_rng_(.+)$/, async (ctx) => {
  if (!state.rangeEnabled) return safeAnswer(ctx, 'Range selection is disabled.', true);
  const srv = decodeURIComponent(ctx.match[1] || 'Telegram');
  state.waitingRange.set(ctx.from.id, srv);
  await safeAnswer(ctx);
  await renderBoard(ctx, `🔢 *CUSTOM RANGE*\n🟦 *Send range prefix for ${srv} (e.g. \`88017\` or \`249\`)*`, null, true);
});

bot.action('toggle_autocheck', async (ctx) => {
  const sess = state.sessions.get(ctx.from.id);
  if (!sess) return safeAnswer(ctx, 'No active session.', true);
  sess.autoCheck = sess.autoCheck === false;
  state.sessions.set(ctx.from.id, sess);
  await dbPut(`sessions/${ctx.from.id}`, sess);
  await safeAnswer(ctx, sess.autoCheck ? 'Auto Check ON' : 'Auto Check OFF');
  const card = buildSessionCard(sess);
  try {
    await bot.telegram.callApi('editMessageText', {
      chat_id: ctx.chat.id,
      message_id: ctx.callbackQuery.message.message_id,
      text: card.text,
      parse_mode: 'Markdown',
      reply_markup: card.reply_markup
    });
  } catch (_) {}
});

bot.hears('💰 WALLET', async (ctx) => {
  await ensureUser(ctx.from.id);
  const bal = state.rewardEnabled ? Number(state.balances[String(ctx.from.id)] || 0).toFixed(2) : '0.00';
  await renderBoard(ctx, `💰 *WALLET*\n• *ID:* \`${ctx.from.id}\`\n• *Balance:* *৳${bal}*\n• *Min Withdraw:* *৳${state.minWithdraw}*`);
});

bot.hears('📊 TRAFFIC', async (ctx) => {
  await ensureUser(ctx.from.id);
  const total = Number(state.otpStats.total || 0);
  const rows = Object.values(state.otpStats.byCountry || {});
  const body = !total || !rows.length
    ? '_No OTP traffic recorded yet._'
    : rows.map((r) => `• ${r.label}: *${r.count}* (${((Number(r.count || 0) / total) * 100).toFixed(1)}%)`).join('\n');
  await renderBoard(ctx, `📊 *OTP TRAFFIC*\n• *Total OTPs:* *${total}*\n${body}`);
});

bot.hears('📞 MY NUMBERS', async (ctx) => {
  await ensureUser(ctx.from.id);
  const mine = (state.numberHistory || []).filter((h) => String(h.uid) === String(ctx.from.id)).slice(0, 10);
  const body = !mine.length
    ? '_No numbers taken yet._'
    : mine.map((m, i) => `${i + 1}. *${m.service}* (${m.countryLabel || '🌍'}) — \`${m.phone}\` [${getPanelLabel(m.panel)}]`).join('\n');
  await renderBoard(ctx, `📞 *RECENT NUMBERS*\n${body}`);
});

bot.hears('💬 SUPPORT', async (ctx) => {
  await ensureUser(ctx.from.id);
  state.waitingSupport.add(ctx.from.id);
  await renderBoard(ctx, `💬 *SUPPORT*\n• *Owner:* \`${state.ownerContact || DEFAULT_OWNER_TAG}\`\n🟩 *Type your message and send it to admin.*`);
});

bot.hears('⚙️ ADMIN PANEL', async (ctx) => { if (isAdmin(ctx.from.id)) await openAdminHome(ctx); });
bot.action('adm_home', async (ctx) => { if (!isAdmin(ctx.from.id)) return; await safeAnswer(ctx); await openAdminHome(ctx); });
bot.hears('⬅️ MAIN MENU', async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  state.wizard.delete(ctx.from.id);
  await renderBoard(ctx, `🟩 *MAIN MENU*`, getUserKeyboard(true));
});

bot.hears('🟦 IMS PANEL', async (ctx) => { if (isAdmin(ctx.from.id)) await openPanelBoard(ctx, 'ims', false); });
bot.hears('🟩 LAMIX PANEL', async (ctx) => { if (isAdmin(ctx.from.id)) await openPanelBoard(ctx, 'lamix', false); });

bot.action(/^set_url_(ims|lamix)$/, async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  const p = normalizePanel(ctx.match[1]);
  state.wizard.set(ctx.from.id, { step: 'set_url', panel: p });
  await safeAnswer(ctx);
  await renderBoard(ctx, `🌐 *SET ${getPanelLabel(p).toUpperCase()} URL*\n🟦 *Send full Base URL (e.g. \`https://example.com/api/v1\`)*`, null, true);
});

bot.action(/^set_key_(ims|lamix)$/, async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  const p = normalizePanel(ctx.match[1]);
  state.wizard.set(ctx.from.id, { step: 'set_key', panel: p });
  await safeAnswer(ctx);
  await renderBoard(ctx, `🔑 *SET ${getPanelLabel(p).toUpperCase()} API KEY*\n🟦 *Send API Key / Token*`, null, true);
});

bot.action(/^add_num_(ims|lamix)$/, async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  const p = normalizePanel(ctx.match[1]);
  state.wizard.set(ctx.from.id, { step: 'add_service', panel: p });
  await safeAnswer(ctx);
  await renderBoard(ctx, `➕ *ADD NUMBERS (${getPanelLabel(p).toUpperCase()})*\n🟩 *Step 1/3: Enter Service name (e.g. \`Telegram\` or \`WhatsApp\`)*`, null, true);
});

bot.action(/^sync_num_(ims|lamix)$/, async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  const p = normalizePanel(ctx.match[1]);
  await safeAnswer(ctx, `Syncing ${getPanelLabel(p)}...`);
  const res = await fetchPanelNumbers(p, true);
  if (!res.items.length) {
    return openAdminHome(ctx, `${getPanelLabel(p)} sync empty: ${res.error}`);
  }

  const byCountry = new Map();
  for (const row of res.items) {
    const cInfo = resolveCountry(row.country, row.phone);
    if (!byCountry.has(cInfo.key)) {
      byCountry.set(cInfo.key, {
        panel: p,
        countryKey: cInfo.key,
        countryName: cInfo.name,
        countryIso: cInfo.iso,
        countryLabel: cInfo.label,
        flag: cInfo.flag,
        phones: []
      });
    }
    const bucket = byCountry.get(cInfo.key);
    if (!bucket.phones.includes(row.phone)) bucket.phones.push(row.phone);
  }

  state.pendingSync = byCountry;
  const rows = [[{ text: `⚡ Import All (${res.items.length})`, callback_data: `do_sync_${p}__ALL` }]];
  const arr = [...byCountry.values()];
  for (let i = 0; i < arr.length; i += 2) {
    const b1 = arr[i];
    const r = [{ text: `${b1.label} (${b1.phones.length})`, callback_data: `do_sync_${p}__${b1.countryKey}`.slice(0, 64) }];
    if (arr[i + 1]) {
      const b2 = arr[i + 1];
      r.push({ text: `${b2.label} (${b2.phones.length})`, callback_data: `do_sync_${p}__${b2.countryKey}`.slice(0, 64) });
    }
    rows.push(r);
  }
  rows.push([{ text: '⬅️ Back', callback_data: `back_panel_${p}` }]);
  return renderBoard(ctx, `🔄 *SYNC FROM ${getPanelLabel(p).toUpperCase()}*\n🟩 *Select a country to import as Telegram numbers:*`, { inline_keyboard: rows }, true);
});

bot.action(/^back_panel_(ims|lamix)$/, async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  await safeAnswer(ctx);
  await openPanelBoard(ctx, normalizePanel(ctx.match[1]), true);
});

bot.action(/^do_sync_(ims|lamix)__(.+)$/, async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  const p = normalizePanel(ctx.match[1]);
  const cKey = ctx.match[2];
  await safeAnswer(ctx, 'Importing...');

  const targets = cKey === 'ALL' ? [...state.pendingSync.values()] : state.pendingSync.has(cKey) ? [state.pendingSync.get(cKey)] : [];
  const existingPhones = new Set((state.numberPool || []).map((x) => x.phone));
  let added = 0;

  for (const bucket of targets) {
    for (const phone of bucket.phones || []) {
      if (existingPhones.has(phone)) continue;
      existingPhones.add(phone);
      state.numberPool.unshift({
        id: `${p}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        panel: p,
        service: 'Telegram',
        countryKey: bucket.countryKey,
        countryName: bucket.countryName,
        countryIso: bucket.countryIso,
        countryLabel: bucket.countryLabel,
        flag: bucket.flag,
        phone,
        range: phone.replace(/^\+/, '').slice(0, 6),
        used: false
      });
      added += 1;
    }
  }

  state.pendingSync.clear();
  await dbPut('pool/numbers', state.numberPool);
  await openAdminHome(ctx, `Imported ${added} numbers from ${getPanelLabel(p)}.`);
});

bot.action(/^clr_used_(ims|lamix)$/, async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  const p = normalizePanel(ctx.match[1]);
  const before = state.numberPool.length;
  state.numberPool = state.numberPool.filter((x) => !(normalizePanel(x.panel) === p && Boolean(x.used)));
  await dbPut('pool/numbers', state.numberPool);
  await safeAnswer(ctx, 'Cleared used numbers');
  await openAdminHome(ctx, `Removed ${before - state.numberPool.length} used numbers from ${getPanelLabel(p)}.`);
});

bot.hears(/^🟢 API: ON|🔴 API: OFF$/, async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  state.apiEnabled = !state.apiEnabled;
  await dbPut('config/apiEnabled', state.apiEnabled);
  await openAdminHome(ctx, `API status: ${state.apiEnabled ? 'ON' : 'OFF'}`);
});

bot.hears(/^🔢 RANGE: ON|🔢 RANGE: OFF$/, async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  state.rangeEnabled = !state.rangeEnabled;
  await dbPut('config/rangeEnabled', state.rangeEnabled);
  await openAdminHome(ctx, `Range mode: ${state.rangeEnabled ? 'ON' : 'OFF'}`);
});

bot.hears(/^💰 REWARD: ON|⚪ REWARD: OFF$/, async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  state.rewardEnabled = !state.rewardEnabled;
  await dbPut('config/rewardEnabled', state.rewardEnabled);
  await openAdminHome(ctx, `Reward mode: ${state.rewardEnabled ? 'ON' : 'OFF'}`);
});

bot.hears(/^🔔 ALERT: ON|🔕 ALERT: OFF$/, async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  state.newNumberNotify = !state.newNumberNotify;
  await dbPut('config/newNumberNotify', state.newNumberNotify);
  await openAdminHome(ctx, `Alerts: ${state.newNumberNotify ? 'ON' : 'OFF'}`);
});

bot.hears('👥 USERS', async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  await renderBoard(
    ctx,
    `👥 *USERS SUMMARY*\n• *Total Users:* *${state.users.length}*\n• *Blocked Users:* *${state.blockedUsers.length}*`,
    null,
    false
  );
});

bot.hears('📣 BROADCAST', async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  state.wizard.set(ctx.from.id, { step: 'broadcast' });
  await renderBoard(ctx, `📣 *BROADCAST*\n🟨 *Type the announcement message to send to all users.*`, null, false);
});

bot.hears('📢 MAIN GROUP', async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  state.wizard.set(ctx.from.id, { step: 'main_group' });
  await renderBoard(ctx, `📢 *MAIN GROUP*\n🟦 *Send Main Group Link (and optional Chat ID separated by space).*`, null, false);
});

bot.hears('📩 OTP GROUP', async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  state.wizard.set(ctx.from.id, { step: 'otp_group' });
  await renderBoard(ctx, `📩 *OTP GROUP*\n🟩 *Send OTP Group Link and Chat ID (e.g. \`https://t.me/grp -1001234567890\`).*`, null, false);
});

bot.hears('🧪 TEST OTP', async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  await deliverOtp(
    ctx.from.id,
    {
      service: 'Telegram',
      countryName: 'Bangladesh',
      countryLabel: '🇧🇩 Bangladesh',
      flag: '🇧🇩',
      phone: '+8801700000000'
    },
    '482910'
  );
  await openAdminHome(ctx, 'Test OTP dispatched (482-910).');
});

bot.hears('📈 STATS', async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  await renderBoard(
    ctx,
    `📈 *BOT STATS*\n• *Users:* *${state.users.length}*\n• *Pool Items:* *${state.numberPool.length}*\n• *History:* *${state.numberHistory.length}*\n• *Total OTPs:* *${state.otpStats.total}*`,
    null,
    false
  );
});

bot.on('text', async (ctx, next) => {
  const uid = ctx.from?.id;
  if (isBlocked(uid) && !isAdmin(uid)) return;
  await ensureUser(uid);
  const text = String(ctx.message.text || '').trim();

  if (isAdmin(uid) && ADMIN_REPLY_BUTTONS.has(text) && !state.wizard.has(uid)) {
    return next();
  }

  if (state.waitingRange.has(uid)) {
    const srv = state.waitingRange.get(uid);
    state.waitingRange.delete(uid);
    return assignNumberToUser(ctx, srv, text, 'auto', false);
  }

  if (isAdmin(uid) && state.wizard.has(uid)) {
    const wiz = state.wizard.get(uid);
    const p = normalizePanel(wiz.panel || state.activePanel);

    if (wiz.step === 'set_url') {
      state.wizard.delete(uid);
      const cleaned = cleanUrl(text);
      if (!cleaned) return openAdminHome(ctx, 'Invalid URL. Must start with http:// or https://');
      state[p].baseUrl = cleaned;
      state.cache[p] = { items: null, ts: 0 };
      await dbPut(`config/${p}Url`, cleaned);
      return openAdminHome(ctx, `${getPanelLabel(p)} URL updated.`);
    }

    if (wiz.step === 'set_key') {
      state.wizard.delete(uid);
      state[p].apiKey = text;
      state.cache[p] = { items: null, ts: 0 };
      await dbPut(`config/${p}Key`, text);
      return openAdminHome(ctx, `${getPanelLabel(p)} API Key updated.`);
    }

    if (wiz.step === 'add_service') {
      wiz.service = text || 'Telegram';
      wiz.step = 'add_country';
      state.wizard.set(uid, wiz);
      return renderBoard(ctx, `➕ *ADD NUMBERS*\n🟩 *Step 2/3: Enter Country name or ISO code (e.g. \`BD\`, \`US\`, \`Sudan\`)*`, null, false);
    }

    if (wiz.step === 'add_country') {
      wiz.country = text;
      wiz.step = 'add_phones';
      state.wizard.set(uid, wiz);
      return renderBoard(ctx, `➕ *ADD NUMBERS*\n🟩 *Step 3/3: Paste phone numbers (one per line).*`, null, false);
    }

    if (wiz.step === 'add_phones') {
      state.wizard.delete(uid);
      const phones = parsePhonesFromText(text);
      if (!phones.length) return openAdminHome(ctx, 'No valid phone numbers found.');
      const existing = new Set((state.numberPool || []).map((x) => x.phone));
      let added = 0;

      for (const phone of phones) {
        if (existing.has(phone)) continue;
        existing.add(phone);
        const cInfo = resolveCountry(wiz.country, phone);
        state.numberPool.unshift({
          id: `${p}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          panel: p,
          service: wiz.service || 'Telegram',
          countryKey: cInfo.key,
          countryName: cInfo.name,
          countryIso: cInfo.iso,
          countryLabel: cInfo.label,
          flag: cInfo.flag,
          phone,
          range: phone.replace(/^\+/, '').slice(0, 6),
          used: false
        });
        added += 1;
      }

      await dbPut('pool/numbers', state.numberPool);
      return openAdminHome(ctx, `Added ${added} numbers to ${getPanelLabel(p)}.`);
    }

    if (wiz.step === 'main_group') {
      state.wizard.delete(uid);
      const [link, id] = text.split(/\s+/);
      if (link) {
        state.mainGroupLink = link;
        await dbPut('config/mainGroupLink', link);
      }
      if (id) {
        state.mainGroupId = id;
        await dbPut('config/mainGroupId', id);
      }
      return openAdminHome(ctx, 'Main group updated.');
    }

    if (wiz.step === 'otp_group') {
      state.wizard.delete(uid);
      const [link, id] = text.split(/\s+/);
      if (link) {
        state.otpGroupLink = link;
        await dbPut('config/otpGroupLink', link);
      }
      if (id) {
        state.otpGroupId = id;
        await dbPut('config/otpGroupId', id);
      }
      return openAdminHome(ctx, 'OTP group updated.');
    }

    if (wiz.step === 'broadcast') {
      state.wizard.delete(uid);
      let sentCount = 0;
      await Promise.allSettled(
        state.users.map(async (targetId) => {
          try {
            await safeSend(targetId, `📣 *ANNOUNCEMENT*\n\n${text}`);
            sentCount += 1;
          } catch (_) {}
        })
      );
      return openAdminHome(ctx, `Broadcast sent to ${sentCount} users.`);
    }
  }

  if (state.waitingSupport.has(uid)) {
    state.waitingSupport.delete(uid);
    await safeSend(MAIN_ADMIN_ID, `📩 *SUPPORT MESSAGE*\n• *From:* \`${uid}\`\n• *Message:* ${text}`);
    return renderBoard(ctx, `✅ *Support message sent.*`);
  }

  return next();
});

http
  .createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('OK');
  })
  .listen(PORT, () => console.log(`Health server listening on ${PORT}`));

if (SELF_URL) {
  setInterval(() => {
    apiClient.get(SELF_URL).catch(() => {});
  }, 4 * 60 * 1000);
}

(async () => {
  if (FIREBASE_DB_URL) {
    const [
      activePanelDb,
      imsUrlDb,
      imsKeyDb,
      lamixUrlDb,
      lamixKeyDb,
      apiEnabledDb,
      rangeEnabledDb,
      rewardEnabledDb,
      notifyDb,
      usersDb,
      blockedDb,
      balancesDb,
      poolDb,
      historyDb,
      statsDb,
      otpGroupLinkDb,
      otpGroupIdDb,
      mainGroupLinkDb,
      mainGroupIdDb,
      ownerDb,
      sessionsDb
    ] = await Promise.all([
      dbGet('config/activePanel'),
      dbGet('config/imsUrl'),
      dbGet('config/imsKey'),
      dbGet('config/lamixUrl'),
      dbGet('config/lamixKey'),
      dbGet('config/apiEnabled'),
      dbGet('config/rangeEnabled'),
      dbGet('config/rewardEnabled'),
      dbGet('config/newNumberNotify'),
      dbGet('users/list'),
      dbGet('users/blocked'),
      dbGet('balances'),
      dbGet('pool/numbers'),
      dbGet('history/numbers'),
      dbGet('stats/otps'),
      dbGet('config/otpGroupLink'),
      dbGet('config/otpGroupId'),
      dbGet('config/mainGroupLink'),
      dbGet('config/mainGroupId'),
      dbGet('config/ownerContact'),
      dbGet('sessions')
    ]);

    if (activePanelDb) state.activePanel = normalizePanel(activePanelDb);
    if (imsUrlDb) state.ims.baseUrl = String(imsUrlDb).trim();
    if (imsKeyDb) state.ims.apiKey = String(imsKeyDb).trim();
    if (lamixUrlDb) state.lamix.baseUrl = String(lamixUrlDb).trim();
    if (lamixKeyDb) state.lamix.apiKey = String(lamixKeyDb).trim();
    if (typeof apiEnabledDb === 'boolean') state.apiEnabled = apiEnabledDb;
    if (typeof rangeEnabledDb === 'boolean') state.rangeEnabled = rangeEnabledDb;
    if (typeof rewardEnabledDb === 'boolean') state.rewardEnabled = rewardEnabledDb;
    if (typeof notifyDb === 'boolean') state.newNumberNotify = notifyDb;
    if (Array.isArray(usersDb)) state.users = usersDb.map(String);
    if (Array.isArray(blockedDb)) state.blockedUsers = blockedDb.map(String);
    if (balancesDb && typeof balancesDb === 'object') state.balances = balancesDb;
    if (Array.isArray(poolDb)) state.numberPool = poolDb;
    if (Array.isArray(historyDb)) state.numberHistory = historyDb;
    if (statsDb && typeof statsDb === 'object') {
      state.otpStats = { total: Number(statsDb.total || 0), byCountry: statsDb.byCountry || {} };
    }
    if (otpGroupLinkDb) state.otpGroupLink = String(otpGroupLinkDb);
    if (otpGroupIdDb) state.otpGroupId = String(otpGroupIdDb);
    if (mainGroupLinkDb) state.mainGroupLink = String(mainGroupLinkDb);
    if (mainGroupIdDb) state.mainGroupId = String(mainGroupIdDb);
    if (ownerDb) state.ownerContact = String(ownerDb).trim() || DEFAULT_OWNER_TAG;

    if (sessionsDb && typeof sessionsDb === 'object') {
      const cutoff = Date.now() - 24 * 60 * 60 * 1000;
      for (const [uidKey, sVal] of Object.entries(sessionsDb)) {
        const numUid = Number(uidKey);
        if (!Number.isFinite(numUid) || !sVal || typeof sVal !== 'object') continue;
        if (sVal.updatedAt && Number(sVal.updatedAt) < cutoff) continue;
        if (!sVal.otpReceived && sVal.phone) {
          state.sessions.set(numUid, sVal);
        }
      }
    }
  }

  try {
    await bot.telegram.setMyCommands([
      { command: 'start', description: 'Start bot' },
      { command: 'getnumber', description: 'Get a number' }
    ]);
  } catch (_) {}

  await bot.launch();
  console.log('IMS + Lamix Bot running...');
})();

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
