const { Telegraf, Markup } = require('telegraf');
const axios = require('axios');
const http = require('http');
const fs = require('fs');
const path = require('path');

// ==========================================
// 1. CONFIGURATION & ENVIRONMENT
// ==========================================
const BOT_TOKEN = String(process.env.BOT_TOKEN || '').trim();
const ADMIN_IDS = String(process.env.ADMIN_IDS || '')
  .split(',')
  .map((id) => Number(id.trim()))
  .filter(Boolean);

const FIREBASE_DB_URL = String(process.env.FIREBASE_DB_URL || '').trim().replace(/\/+$/, '');
const FIREBASE_DB_SECRET = String(process.env.FIREBASE_DB_SECRET || '').trim();
const PORT = Number(process.env.PORT || 10000);
const SELF_URL = String(process.env.SELF_URL || process.env.RENDER_EXTERNAL_URL || '').trim();

const DEFAULT_PANEL1_CONFIG = {
  apiUrl: String(process.env.PANEL1_API_URL || process.env.IMS_API_URL || 'https://imssms.org').replace(/\/+$/, ''),
  apiKey: String(process.env.PANEL1_API_KEY || process.env.IMS_API_KEY || '').trim(),
  enabled: true,
  type: 'ims'
};

const DEFAULT_PANEL2_CONFIG = {
  apiUrl: String(process.env.PANEL2_API_URL || 'https://nxv-sms.vercel.app').replace(/\/+$/, ''),
  apiKey: String(process.env.PANEL2_API_KEY || 'nxv_live_mwr98oy3_ypnnxbi7zjowac7m').trim(),
  enabled: true,
  type: 'nxv'
};

if (!BOT_TOKEN) {
  console.error('FATAL: BOT_TOKEN is missing in environment variables.');
  process.exit(1);
}

const bot = new Telegraf(BOT_TOKEN);

// ==========================================
// 2. IN-MEMORY STATE & DUAL FAST BUFFERS
// ==========================================
const state = {
  rangeEnabled: true,
  panels: {
    panel1: { ...DEFAULT_PANEL1_CONFIG },
    panel2: { ...DEFAULT_PANEL2_CONFIG }
  },
  customNumbers: [],
  numberHistory: [],
  users: new Map(),
  userSession: new Map(),
  adminWizard: new Map(),
  syncCache: new Map(),
  cachedRanges: null,
  combinedFastBuffer: new Map(),
  panel2RangesCache: { data: [], updatedAt: 0 }
};

function normalizePanelId(pid) {
  return String(pid || '').toLowerCase() === 'panel2' ? 'panel2' : 'panel1';
}

function ensurePanelDefaults() {
  if (!state.panels) state.panels = {};
  if (!state.panels.panel1 || !state.panels.panel1.apiUrl) {
    state.panels.panel1 = { ...DEFAULT_PANEL1_CONFIG };
  }
  if (!state.panels.panel2 || !state.panels.panel2.apiUrl) {
    state.panels.panel2 = { ...DEFAULT_PANEL2_CONFIG };
  }
  if (typeof state.panels.panel1.enabled !== 'boolean') state.panels.panel1.enabled = true;
  if (typeof state.panels.panel2.enabled !== 'boolean') state.panels.panel2.enabled = true;
  state.panels.panel1.type = 'ims';
  state.panels.panel2.type = 'nxv';
}

function isPanelConfigured(panelId) {
  ensurePanelDefaults();
  const pid = normalizePanelId(panelId);
  const cfg = state.panels[pid];
  return Boolean(cfg && cfg.enabled && cfg.apiUrl && cfg.apiKey);
}

// ==========================================
// 3. DATABASE PERSISTENCE (FIREBASE + LOCAL FALLBACK)
// ==========================================
const LOCAL_DB_FILE = path.join(__dirname, 'bot_state_backup.json');

async function dbGet(dbPath) {
  if (FIREBASE_DB_URL) {
    try {
      const auth = FIREBASE_DB_SECRET ? `?auth=${encodeURIComponent(FIREBASE_DB_SECRET)}` : '';
      const res = await axios.get(`${FIREBASE_DB_URL}/${dbPath}.json${auth}`, { timeout: 6000 });
      return res.data;
    } catch (_) {}
  }
  try {
    if (fs.existsSync(LOCAL_DB_FILE)) {
      const raw = JSON.parse(fs.readFileSync(LOCAL_DB_FILE, 'utf8'));
      return dbPath.split('/').reduce((acc, k) => (acc && acc[k] !== undefined ? acc[k] : null), raw);
    }
  } catch (_) {}
  return null;
}

async function dbPut(dbPath, value) {
  try {
    let raw = {};
    if (fs.existsSync(LOCAL_DB_FILE)) {
      raw = JSON.parse(fs.readFileSync(LOCAL_DB_FILE, 'utf8'));
    }
    const keys = dbPath.split('/');
    let cur = raw;
    for (let i = 0; i < keys.length - 1; i++) {
      if (!cur[keys[i]] || typeof cur[keys[i]] !== 'object') cur[keys[i]] = {};
      cur = cur[keys[i]];
    }
    cur[keys[keys.length - 1]] = value;
    fs.writeFileSync(LOCAL_DB_FILE, JSON.stringify(raw, null, 2));
  } catch (_) {}

  if (FIREBASE_DB_URL) {
    try {
      const auth = FIREBASE_DB_SECRET ? `?auth=${encodeURIComponent(FIREBASE_DB_SECRET)}` : '';
      await axios.put(`${FIREBASE_DB_URL}/${dbPath}.json${auth}`, value, { timeout: 6000 });
    } catch (_) {}
  }
}

async function loadInitialStateFromDb() {
  ensurePanelDefaults();
  const [savedConfig, savedNumbers, savedHistory, savedUsers] = await Promise.all([
    dbGet('botConfig'),
    dbGet('customNumbers/list'),
    dbGet('numberHistory/list'),
    dbGet('users/map')
  ]);

  if (savedConfig && typeof savedConfig === 'object') {
    if (typeof savedConfig.rangeEnabled === 'boolean') state.rangeEnabled = savedConfig.rangeEnabled;
    if (savedConfig.panels?.panel1?.apiUrl) {
      state.panels.panel1 = { ...state.panels.panel1, ...savedConfig.panels.panel1, enabled: true, type: 'ims' };
    }
    if (savedConfig.panels?.panel2?.apiUrl) {
      state.panels.panel2 = { ...state.panels.panel2, ...savedConfig.panels.panel2, enabled: true, type: 'nxv' };
    }
  }

  if (Array.isArray(savedNumbers)) state.customNumbers = savedNumbers.filter(Boolean);
  if (Array.isArray(savedHistory)) state.numberHistory = savedHistory.filter(Boolean).slice(0, 500);
  if (savedUsers && typeof savedUsers === 'object') {
    for (const [k, v] of Object.entries(savedUsers)) {
      if (v) state.users.set(Number(k), v);
    }
  }
}

async function saveBotConfig() {
  await dbPut('botConfig', {
    rangeEnabled: state.rangeEnabled,
    panels: state.panels
  });
}

// ==========================================
// 4. WORLDWIDE COUNTRY & PHONE UTILITIES
// ==========================================
const COUNTRY_MAP = [
  { key: 'bd', name: 'Bangladesh', iso: 'BD', dial: '880', flag: '🇧🇩' },
  { key: 'in', name: 'India', iso: 'IN', dial: '91', flag: '🇮🇳' },
  { key: 'pk', name: 'Pakistan', iso: 'PK', dial: '92', flag: '🇵🇰' },
  { key: 'ph', name: 'Philippines', iso: 'PH', dial: '63', flag: '🇵🇭' },
  { key: 'kw', name: 'Kuwait', iso: 'KW', dial: '965', flag: '🇰🇼' },
  { key: 'sa', name: 'Saudi Arabia', iso: 'SA', dial: '966', flag: '🇸🇦' },
  { key: 'ae', name: 'UAE', iso: 'AE', dial: '971', flag: '🇦🇪' },
  { key: 'qa', name: 'Qatar', iso: 'QA', dial: '974', flag: '🇶🇦' },
  { key: 'om', name: 'Oman', iso: 'OM', dial: '968', flag: '🇴🇲' },
  { key: 'bh', name: 'Bahrain', iso: 'BH', dial: '973', flag: '🇧🇭' },
  { key: 'my', name: 'Malaysia', iso: 'MY', dial: '60', flag: '🇲🇾' },
  { key: 'id', name: 'Indonesia', iso: 'ID', dial: '62', flag: '🇮🇩' },
  { key: 'vn', name: 'Vietnam', iso: 'VN', dial: '84', flag: '🇻🇳' },
  { key: 'th', name: 'Thailand', iso: 'TH', dial: '66', flag: '🇹🇭' },
  { key: 'kh', name: 'Cambodia', iso: 'KH', dial: '855', flag: '🇰🇭' },
  { key: 'la', name: 'Laos', iso: 'LA', dial: '856', flag: '🇱🇦' },
  { key: 'mm', name: 'Myanmar', iso: 'MM', dial: '95', flag: '🇲🇲' },
  { key: 'np', name: 'Nepal', iso: 'NP', dial: '977', flag: '🇳🇵' },
  { key: 'lk', name: 'Sri Lanka', iso: 'LK', dial: '94', flag: '🇱🇰' },
  { key: 'us', name: 'USA', iso: 'US', dial: '1', flag: '🇺🇸' },
  { key: 'gb', name: 'UK', iso: 'GB', dial: '44', flag: '🇬🇧' },
  { key: 'ru', name: 'Russia', iso: 'RU', dial: '7', flag: '🇷🇺' },
  { key: 'ua', name: 'Ukraine', iso: 'UA', dial: '380', flag: '🇺🇦' },
  { key: 'uz', name: 'Uzbekistan', iso: 'UZ', dial: '998', flag: '🇺🇿' },
  { key: 'kz', name: 'Kazakhstan', iso: 'KZ', dial: '77', flag: '🇰🇿' },
  { key: 'kg', name: 'Kyrgyzstan', iso: 'KG', dial: '996', flag: '🇰🇬' },
  { key: 'tj', name: 'Tajikistan', iso: 'TJ', dial: '992', flag: '🇹🇯' },
  { key: 'tr', name: 'Turkey', iso: 'TR', dial: '90', flag: '🇹🇷' },
  { key: 'eg', name: 'Egypt', iso: 'EG', dial: '20', flag: '🇪🇬' },
  { key: 'ng', name: 'Nigeria', iso: 'NG', dial: '234', flag: '🇳🇬' },
  { key: 'ke', name: 'Kenya', iso: 'KE', dial: '254', flag: '🇰🇪' },
  { key: 'za', name: 'South Africa', iso: 'ZA', dial: '27', flag: '🇿🇦' },
  { key: 'ma', name: 'Morocco', iso: 'MA', dial: '212', flag: '🇲🇦' },
  { key: 'dz', name: 'Algeria', iso: 'DZ', dial: '213', flag: '🇩🇿' },
  { key: 'tn', name: 'Tunisia', iso: 'TN', dial: '216', flag: '🇹🇳' },
  { key: 'et', name: 'Ethiopia', iso: 'ET', dial: '251', flag: '🇪🇹' },
  { key: 'gh', name: 'Ghana', iso: 'GH', dial: '233', flag: '🇬🇭' },
  { key: 'ci', name: 'Ivory Coast', iso: 'CI', dial: '225', flag: '🇨🇮' },
  { key: 'sn', name: 'Senegal', iso: 'SN', dial: '221', flag: '🇸🇳' },
  { key: 'cm', name: 'Cameroon', iso: 'CM', dial: '237', flag: '🇨🇲' },
  { key: 'br', name: 'Brazil', iso: 'BR', dial: '55', flag: '🇧🇷' },
  { key: 'ar', name: 'Argentina', iso: 'AR', dial: '54', flag: '🇦🇷' },
  { key: 'co', name: 'Colombia', iso: 'CO', dial: '57', flag: '🇨🇴' },
  { key: 'mx', name: 'Mexico', iso: 'MX', dial: '52', flag: '🇲🇽' },
  { key: 'pe', name: 'Peru', iso: 'PE', dial: '51', flag: '🇵🇪' },
  { key: 'cl', name: 'Chile', iso: 'CL', dial: '56', flag: '🇨🇱' },
  { key: 've', name: 'Venezuela', iso: 'VE', dial: '58', flag: '🇻🇪' },
  { key: 'de', name: 'Germany', iso: 'DE', dial: '49', flag: '🇩🇪' },
  { key: 'fr', name: 'France', iso: 'FR', dial: '33', flag: '🇫🇷' },
  { key: 'it', name: 'Italy', iso: 'IT', dial: '39', flag: '🇮🇹' },
  { key: 'es', name: 'Spain', iso: 'ES', dial: '34', flag: '🇪🇸' },
  { key: 'nl', name: 'Netherlands', iso: 'NL', dial: '31', flag: '🇳🇱' },
  { key: 'pl', name: 'Poland', iso: 'PL', dial: '48', flag: '🇵🇱' },
  { key: 'ro', name: 'Romania', iso: 'RO', dial: '40', flag: '🇷🇴' },
  { key: 'jo', name: 'Jordan', iso: 'JO', dial: '962', flag: '🇯🇴' },
  { key: 'lb', name: 'Lebanon', iso: 'LB', dial: '961', flag: '🇱🇧' },
  { key: 'iq', name: 'Iraq', iso: 'IQ', dial: '964', flag: '🇮🇶' },
  { key: 'ye', name: 'Yemen', iso: 'YE', dial: '967', flag: '🇾🇪' },
  { key: 'ly', name: 'Libya', iso: 'LY', dial: '218', flag: '🇱🇾' },
  { key: 'sd', name: 'Sudan', iso: 'SD', dial: '249', flag: '🇸🇩' },
  { key: 'tz', name: 'Tanzania', iso: 'TZ', dial: '255', flag: '🇹🇿' },
  { key: 'ug', name: 'Uganda', iso: 'UG', dial: '256', flag: '🇺🇬' },
  { key: 'rw', name: 'Rwanda', iso: 'RW', dial: '250', flag: '🇷🇼' },
  { key: 'zm', name: 'Zambia', iso: 'ZM', dial: '260', flag: '🇿🇲' },
  { key: 'zw', name: 'Zimbabwe', iso: 'ZW', dial: '263', flag: '🇿🇼' },
  { key: 'mz', name: 'Mozambique', iso: 'MZ', dial: '258', flag: '🇲🇿' },
  { key: 'ao', name: 'Angola', iso: 'AO', dial: '244', flag: '🇦🇴' },
  { key: 'ca', name: 'Canada', iso: 'CA', dial: '1', flag: '🇨🇦' },
  { key: 'au', name: 'Australia', iso: 'AU', dial: '61', flag: '🇦🇺' },
  { key: 'nz', name: 'New Zealand', iso: 'NZ', dial: '64', flag: '🇳🇿' },
  { key: 'jp', name: 'Japan', iso: 'JP', dial: '81', flag: '🇯🇵' },
  { key: 'kr', name: 'South Korea', iso: 'KR', dial: '82', flag: '🇰🇷' },
  { key: 'cn', name: 'China', iso: 'CN', dial: '86', flag: '🇨🇳' },
  { key: 'hk', name: 'Hong Kong', iso: 'HK', dial: '852', flag: '🇭🇰' },
  { key: 'tw', name: 'Taiwan', iso: 'TW', dial: '886', flag: '🇹🇼' },
  { key: 'sg', name: 'Singapore', iso: 'SG', dial: '65', flag: '🇸🇬' },
  { key: 'il', name: 'Israel', iso: 'IL', dial: '972', flag: '🇮🇱' },
  { key: 'ir', name: 'Iran', iso: 'IR', dial: '98', flag: '🇮🇷' },
  { key: 'af', name: 'Afghanistan', iso: 'AF', dial: '93', flag: '🇦🇫' },
  { key: 'az', name: 'Azerbaijan', iso: 'AZ', dial: '994', flag: '🇦🇿' },
  { key: 'ge', name: 'Georgia', iso: 'GE', dial: '995', flag: '🇬🇪' },
  { key: 'am', name: 'Armenia', iso: 'AM', dial: '374', flag: '🇦🇲' },
  { key: 'by', name: 'Belarus', iso: 'BY', dial: '375', flag: '🇧🇾' },
  { key: 'md', name: 'Moldova', iso: 'MD', dial: '373', flag: '🇲🇩' },
  { key: 'al', name: 'Albania', iso: 'AL', dial: '355', flag: '🇦🇱' },
  { key: 'bg', name: 'Bulgaria', iso: 'BG', dial: '359', flag: '🇧🇬' },
  { key: 'hr', name: 'Croatia', iso: 'HR', dial: '385', flag: '🇭🇷' },
  { key: 'cz', name: 'Czechia', iso: 'CZ', dial: '420', flag: '🇨🇿' },
  { key: 'dk', name: 'Denmark', iso: 'DK', dial: '45', flag: '🇩🇰' },
  { key: 'ee', name: 'Estonia', iso: 'EE', dial: '372', flag: '🇪🇪' },
  { key: 'fi', name: 'Finland', iso: 'FI', dial: '358', flag: '🇫🇮' },
  { key: 'gr', name: 'Greece', iso: 'GR', dial: '30', flag: '🇬🇷' },
  { key: 'hu', name: 'Hungary', iso: 'HU', dial: '36', flag: '🇭🇺' },
  { key: 'ie', name: 'Ireland', iso: 'IE', dial: '353', flag: '🇮🇪' },
  { key: 'lv', name: 'Latvia', iso: 'LV', dial: '371', flag: '🇱🇻' },
  { key: 'lt', name: 'Lithuania', iso: 'LT', dial: '370', flag: '🇱🇹' },
  { key: 'no', name: 'Norway', iso: 'NO', dial: '47', flag: '🇳🇴' },
  { key: 'pt', name: 'Portugal', iso: 'PT', dial: '351', flag: '🇵🇹' },
  { key: 'rs', name: 'Serbia', iso: 'RS', dial: '381', flag: '🇷🇸' },
  { key: 'sk', name: 'Slovakia', iso: 'SK', dial: '421', flag: '🇸🇰' },
  { key: 'si', name: 'Slovenia', iso: 'SI', dial: '386', flag: '🇸🇮' },
  { key: 'se', name: 'Sweden', iso: 'SE', dial: '46', flag: '🇸🇪' },
  { key: 'ch', name: 'Switzerland', iso: 'CH', dial: '41', flag: '🇨🇭' }
];

const SORTED_COUNTRY_BY_DIAL = [...COUNTRY_MAP].sort((a, b) => b.dial.length - a.dial.length);

function isoToFlag(isoCode = '') {
  const clean = String(isoCode || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(clean)) return '🌍';
  const A = 0x1f1e6;
  return String.fromCodePoint(clean.charCodeAt(0) - 65 + A, clean.charCodeAt(1) - 65 + A);
}

function normalizePhone(raw) {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (digits.length < 7 || digits.length > 16) return '';
  return `+${digits}`;
}

function resolveCountryInfo(hint = '', phoneOrPrefix = '') {
  const cleanHint = String(hint || '').trim().toLowerCase();
  const digits = String(phoneOrPrefix || hint || '').replace(/[^\d]/g, '');

  if (cleanHint) {
    const byName = COUNTRY_MAP.find(
      (c) =>
        cleanHint === c.name.toLowerCase() ||
        cleanHint.includes(c.name.toLowerCase()) ||
        cleanHint === c.iso.toLowerCase() ||
        cleanHint === c.key
    );
    if (byName) {
      return {
        ...byName,
        label: `${byName.flag} ${byName.name}`
      };
    }
  }

  if (digits) {
    const byDial = SORTED_COUNTRY_BY_DIAL.find((c) => digits.startsWith(c.dial));
    if (byDial) {
      return {
        ...byDial,
        label: `${byDial.flag} ${byDial.name}`
      };
    }
  }

  const rawTitle = cleanHint && !/^\d+$/.test(cleanHint)
    ? hint.trim().replace(/\b\w/g, (l) => l.toUpperCase())
    : 'Global';

  const guessedIso = rawTitle.slice(0, 2).toUpperCase();
  const flag = rawTitle === 'Global' ? '🌍' : isoToFlag(guessedIso);

  return {
    key: rawTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'global',
    name: rawTitle,
    iso: guessedIso.length === 2 ? guessedIso : 'GL',
    dial: '',
    flag,
    label: `${flag} ${rawTitle}`
  };
}

function applyCountryDialIfMissing(rawPhone, countryHint) {
  const digits = String(rawPhone || '').replace(/[^\d]/g, '');
  if (digits.length < 6 || digits.length > 16) return '';
  const cInfo = resolveCountryInfo(countryHint, digits);
  if (cInfo.dial && !digits.startsWith(cInfo.dial) && digits.length <= 11) {
    return `+${cInfo.dial}${digits.replace(/^0+/, '')}`;
  }
  return `+${digits}`;
}

function extractPhoneListFromText(text) {
  const matches = String(text || '').match(/\+?\d[\d\s\-()]{6,18}\d/g) || [];
  const out = [];
  const seen = new Set();
  for (const m of matches) {
    const digits = m.replace(/[^\d]/g, '');
    if (digits.length >= 7 && digits.length <= 15 && !seen.has(digits)) {
      seen.add(digits);
      out.push(`+${digits}`);
    }
  }
  return out;
}

function stripCountryCodeFromPhone(phone, dial) {
  const digits = String(phone || '').replace(/[^\d]/g, '');
  if (dial && digits.startsWith(dial)) {
    return digits.slice(dial.length);
  }
  const cInfo = resolveCountryInfo('', digits);
  if (cInfo.dial && digits.startsWith(cInfo.dial)) {
    return digits.slice(cInfo.dial.length);
  }
  return digits;
}

// ==========================================
// 5. PANEL 1 (IMS) API & SYNC
// ==========================================
function getPanelRouteCandidates(panelId, routeType) {
  ensurePanelDefaults();
  const pid = normalizePanelId(panelId);
  const baseUrl = String(state.panels[pid]?.apiUrl || '').replace(/\/+$/, '');
  if (!baseUrl) return [];

  if (routeType === 'numbers') {
    return [
      `${baseUrl}/api/v1/numbers`,
      `${baseUrl}/api/numbers`,
      `${baseUrl}/api/v1/my-numbers`,
      `${baseUrl}/api/get-numbers`
    ];
  }
  if (routeType === 'ranges') {
    return [
      `${baseUrl}/api/v1/ranges`,
      `${baseUrl}/api/ranges`,
      `${baseUrl}/api/v1/active-ranges`
    ];
  }
  if (routeType === 'messages') {
    return [
      `${baseUrl}/api/v1/messages`,
      `${baseUrl}/api/messages`,
      `${baseUrl}/api/v1/sms`,
      `${baseUrl}/api/sms`
    ];
  }
  return [];
}

function getPanel1AuthConfig(panelId = 'panel1', extraParams = {}) {
  ensurePanelDefaults();
  const pid = normalizePanelId(panelId);
  const key = String(state.panels[pid]?.apiKey || '').trim();
  return {
    headers: {
      Authorization: `Bearer ${key}`,
      'x-api-key': key,
      Accept: 'application/json'
    },
    params: {
      api_key: key,
      token: key,
      ...extraParams
    },
    timeout: 7000
  };
}

function extractArrayFromPayload(payload) {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.data)) return payload.data;
  if (Array.isArray(payload.numbers)) return payload.numbers;
  if (Array.isArray(payload.records)) return payload.records;
  if (Array.isArray(payload.items)) return payload.items;
  if (Array.isArray(payload.ranges)) return payload.ranges;
  if (Array.isArray(payload.messages)) return payload.messages;
  if (payload.data && typeof payload.data === 'object') {
    if (Array.isArray(payload.data.numbers)) return payload.data.numbers;
    if (Array.isArray(payload.data.ranges)) return payload.data.ranges;
    if (Array.isArray(payload.data.active_ranges)) return payload.data.active_ranges;
    if (Array.isArray(payload.data.items)) return payload.data.items;
    if (Array.isArray(payload.data.messages)) return payload.data.messages;
  }
  return [];
}

function extractPhoneFromRecord(row) {
  if (!row) return '';
  if (typeof row === 'string' || typeof row === 'number') return String(row);
  return String(
    row.number ||
      row.phone ||
      row.phone_number ||
      row.phoneNumber ||
      row.msisdn ||
      row.mobile ||
      row.did ||
      ''
  ).trim();
}

function isRecordMarkedUsed(row) {
  if (!row || typeof row !== 'object') return false;
  if (row.used === true || row.is_used === true || row.isUsed === true) return true;
  const st = String(row.status || '').toLowerCase();
  return st === 'used' || st === 'expired' || st === 'cancelled' || st === 'inactive';
}

async function fetchPagedRecordsFromEndpoint(endpoint, queryParams, panelId, allRecords, seenPhones, method = 'get') {
  const cfg = getPanel1AuthConfig(panelId, queryParams);
  const res =
    method === 'post'
      ? await axios.post(endpoint, queryParams, { headers: cfg.headers, timeout: cfg.timeout })
      : await axios.get(endpoint, cfg);

  const list = extractArrayFromPayload(res?.data);
  for (const row of list) {
    if (isRecordMarkedUsed(row)) continue;
    const phone = normalizePhone(extractPhoneFromRecord(row));
    if (!phone) continue;
    const digits = phone.replace(/[^\d]/g, '');
    if (seenPhones.has(digits)) continue;
    seenPhones.add(digits);
    allRecords.push(
      typeof row === 'object' ? { ...row, number: phone, panelId } : { number: phone, panelId }
    );
  }
}

async function fetchActiveRanges(panelId = 'panel1') {
  const pid = normalizePanelId(panelId);
  if (pid === 'panel2') return fetchNxvActiveRanges();

  const endpoints = getPanelRouteCandidates(pid, 'ranges');
  for (const ep of endpoints) {
    try {
      const res = await axios.get(ep, getPanel1AuthConfig(pid));
      const list = extractArrayFromPayload(res?.data);
      if (list.length > 0) return list;
    } catch (_) {}
  }
  return [];
}

async function fetchPanelRawNumberRecords(panelId = 'panel1') {
  const pid = normalizePanelId(panelId);
  if (!isPanelConfigured(pid)) {
    return { records: [], error: `${pid === 'panel2' ? 'Panel 2' : 'Panel 1'} API URL or API Key is not configured` };
  }

  const allRecords = [];
  const seenPhones = new Set();
  let lastError = '';
  const numEndpoints = getPanelRouteCandidates(pid, 'numbers').slice(0, 4);
  let workingNumEndpoint = numEndpoints[0] || '';

  for (const targetEndpoint of numEndpoints) {
    try {
      const beforeLen = allRecords.length;
      await fetchPagedRecordsFromEndpoint(targetEndpoint, { limit: 5000 }, pid, allRecords, seenPhones, 'get');
      if (allRecords.length > beforeLen) {
        workingNumEndpoint = targetEndpoint;
        break;
      }
      await fetchPagedRecordsFromEndpoint(targetEndpoint, {}, pid, allRecords, seenPhones, 'get');
      if (allRecords.length > beforeLen) {
        workingNumEndpoint = targetEndpoint;
        break;
      }
    } catch (err) {
      lastError =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.response?.status ||
        err.message;
    }
  }

  try {
    state.cachedRanges = null;
    const activeRanges = await fetchActiveRanges(pid);
    const rangeJobs = [];

    for (const r of activeRanges) {
      if (!r || typeof r !== 'object') continue;

      const directPhone = normalizePhone(extractPhoneFromRecord(r));
      if (directPhone && !isRecordMarkedUsed(r)) {
        const d = directPhone.replace(/[^\d]/g, '');
        if (!seenPhones.has(d)) {
          seenPhones.add(d);
          allRecords.push({ ...r, number: directPhone, panelId: pid });
        }
      }

      const rangeName = String(r?.range || r?.rangeName || r?.range_name || r?.name || r?.country || '').trim();
      const rangeId = String(r?.id || r?.range_id || r?.rangeId || '').trim();
      const rangePrefix = String(r?.prefix || r?.code || '').trim();

      if (!workingNumEndpoint) continue;

      if (rangeName) {
        rangeJobs.push(
          fetchPagedRecordsFromEndpoint(workingNumEndpoint, { range: rangeName, limit: 2000 }, pid, allRecords, seenPhones, 'get').catch(() => {})
        );
      }
      if (rangeId) {
        rangeJobs.push(
          fetchPagedRecordsFromEndpoint(workingNumEndpoint, { range_id: rangeId, limit: 2000 }, pid, allRecords, seenPhones, 'get').catch(() => {})
        );
      }
      if (rangePrefix) {
        rangeJobs.push(
          fetchPagedRecordsFromEndpoint(workingNumEndpoint, { prefix: rangePrefix, limit: 2000 }, pid, allRecords, seenPhones, 'get').catch(() => {})
        );
      }
    }

    const batchSize = 8;
    for (let i = 0; i < rangeJobs.length; i += batchSize) {
      await Promise.allSettled(rangeJobs.slice(i, i + batchSize));
    }
  } catch (e) {
    console.error(`[SYNC RANGE SWEEP ERR ${pid}]:`, e.message);
  }

  if (!allRecords.length && lastError) {
    return { records: [], error: String(lastError) };
  }
  return { records: allRecords, error: '' };
}

function groupFetchedPanelNumbersByCountry(records = [], panelId = 'panel1') {
  const pid = normalizePanelId(panelId);
  const alreadyInPoolDigits = new Set();
  const alreadyUsedDigits = new Set();
  const existingGetNumberCountryKeys = new Set();

  for (const item of state.customNumbers || []) {
    if (!item) continue;
    const d = String(item.phone || '').replace(/[^\d]/g, '');
    if (d) {
      alreadyInPoolDigits.add(d);
      if (item.used) alreadyUsedDigits.add(d);
    }
    const cInfo = resolveCountryInfo(item.countryName || item.phone, item.phone);
    if (cInfo?.key && cInfo.key !== 'global') {
      existingGetNumberCountryKeys.add(cInfo.key);
    }
  }

  const byCountry = new Map();

  for (const row of records) {
    if (isRecordMarkedUsed(row)) continue;
    const phone = normalizePhone(extractPhoneFromRecord(row));
    if (!phone) continue;
    const digits = phone.replace(/[^\d]/g, '');
    if (alreadyUsedDigits.has(digits)) continue;

    const rangeName = String(
      row?.range || row?.rangeName || row?.range_name || row?.country || row?.country_name || row?.countryName || ''
    ).trim();
    const prefixVal = String(row?.rangePrefix || row?.prefix || row?.code || '').replace(/[^\d]/g, '');
    const cInfo = resolveCountryInfo(rangeName || phone, prefixVal || phone);
    const key = cInfo.key || 'global';

    const isExistingCountry = existingGetNumberCountryKeys.has(key);
    const isBrandNewNumber = !alreadyInPoolDigits.has(digits);

    if (!byCountry.has(key)) {
      byCountry.set(key, {
        countryKey: key,
        countryName: cInfo.name,
        countryIso: cInfo.iso,
        countryLabel: cInfo.label,
        flag: cInfo.flag,
        dial: cInfo.dial,
        panelId: pid,
        rangePrefix: prefixVal || digits.slice(0, 6),
        isExistingCountry,
        newCount: 0,
        phones: []
      });
    }

    const bucket = byCountry.get(key);
    if (!bucket.phones.includes(phone)) {
      bucket.phones.push(phone);
      if (isBrandNewNumber) bucket.newCount += 1;
    }
  }

  return byCountry;
}

// ==========================================
// 6. PANEL 2 (NXV SMS) API HELPERS
// ==========================================
function getPanel2HeadersAndParams(extraParams = {}) {
  ensurePanelDefaults();
  const key = String(state.panels.panel2.apiKey || DEFAULT_PANEL2_CONFIG.apiKey).trim();
  return {
    headers: { 'x-api-key': key },
    params: { api_key: key, ...extraParams }
  };
}

async function fetchNxvSingleNumber(service = 'Telegram', range = '') {
  if (!isPanelConfigured('panel2')) return { error: 'Panel 2 disabled' };
  const baseUrl = String(state.panels.panel2.apiUrl || DEFAULT_PANEL2_CONFIG.apiUrl).replace(/\/+$/, '');
  const queryParams = { service: String(service || 'Telegram').trim() };
  if (range && range !== 'auto') queryParams.range = range;

  const { headers, params } = getPanel2HeadersAndParams(queryParams);
  const res = await axios.get(`${baseUrl}/get-number`, { headers, params, timeout: 6000 });
  const data = res?.data || {};

  if (!data.success) {
    return { error: data.error || data.message || 'No number available on NXV Panel 2' };
  }

  const rawPhone = data.number || data.phone || data.msisdn || data.mobile || '';
  const phone = normalizePhone(rawPhone);
  if (!phone) return { error: 'Invalid phone format from NXV Panel 2' };

  const cInfo = resolveCountryInfo(data.country || data.range || phone, phone);
  return {
    service: queryParams.service,
    phone,
    orderId: String(data.orderId || data.order_id || data.id || ''),
    panelId: 'panel2',
    panelType: 'nxv',
    countryKey: cInfo.key,
    countryName: cInfo.name,
    countryIso: cInfo.iso,
    countryLabel: cInfo.label,
    flag: cInfo.flag,
    dial: cInfo.dial,
    range: String(data.range || phone.replace(/[^\d]/g, '').slice(0, 6))
  };
}

async function checkNxvOrderOtp(orderId) {
  if (!orderId || !isPanelConfigured('panel2')) return null;
  const baseUrl = String(state.panels.panel2.apiUrl || DEFAULT_PANEL2_CONFIG.apiUrl).replace(/\/+$/, '');
  const { headers, params } = getPanel2HeadersAndParams({ order_id: orderId });
  try {
    const res = await axios.get(`${baseUrl}/get-otp`, { headers, params, timeout: 5000 });
    const data = res?.data || {};
    if (data.status === 'RECEIVED' && data.otp) {
      return { status: 'RECEIVED', otp: String(data.otp).trim(), raw: data };
    }
    if (data.status === 'EXPIRED' || data.status === 'CANCELLED') {
      return { status: data.status };
    }
  } catch (_) {}
  return null;
}

async function fetchNxvActiveRanges() {
  ensurePanelDefaults();
  const baseUrl = String(state.panels.panel2.apiUrl || DEFAULT_PANEL2_CONFIG.apiUrl).replace(/\/+$/, '');
  const { headers, params } = getPanel2HeadersAndParams();
  const res = await axios.get(`${baseUrl}/active-rangre`, { headers, params, timeout: 6000 });
  const list = res?.data?.data?.active_ranges || res?.data?.active_ranges || [];
  state.panel2RangesCache = { data: list, updatedAt: Date.now() };
  return list;
}

async function fetchNxvBalance() {
  ensurePanelDefaults();
  const baseUrl = String(state.panels.panel2.apiUrl || DEFAULT_PANEL2_CONFIG.apiUrl).replace(/\/+$/, '');
  const { headers, params } = getPanel2HeadersAndParams();
  const res = await axios.get(`${baseUrl}/balance`, { headers, params, timeout: 6000 });
  return res?.data || {};
}

// ==========================================
// 7. COMBINED DUAL-PANEL POOL & 0.01s FAST BUFFER
// ==========================================
function buildBufferKey(service = 'Telegram', countryHint = '') {
  const srv = String(service || 'Telegram').trim().toLowerCase() || 'telegram';
  const cnt = String(countryHint || 'auto').trim().toLowerCase() || 'auto';
  return `${srv}__${cnt}`;
}

function pickMultipleCombinedNumbersFromPool(service, range = 'auto', countryHint = '', count = 3) {
  const cleanSrv = String(service || '').trim().toLowerCase();
  const cleanRng = String(range || 'auto').trim();
  const cleanCnt = String(countryHint || '').trim().toLowerCase();
  const targetCountry = cleanCnt && cleanCnt !== 'auto' ? resolveCountryInfo(cleanCnt) : null;

  const picked = [];
  for (const item of state.customNumbers || []) {
    if (!item || item.used) continue;
    const itemPid = normalizePanelId(item.panelId || 'panel1');
    if (state.panels[itemPid]?.enabled === false) continue;

    if (cleanSrv && String(item.service || '').toLowerCase() !== cleanSrv) continue;

    if (targetCountry && targetCountry.key !== 'global') {
      const itemCountry = resolveCountryInfo(item.countryName || item.phone, item.phone);
      if (itemCountry.key !== targetCountry.key) continue;
    }

    if (cleanRng && cleanRng !== 'auto') {
      const digits = String(item.phone || '').replace(/[^\d]/g, '');
      if (!digits.startsWith(cleanRng) && String(item.range || '') !== cleanRng) continue;
    }

    item.used = true;
    item.usedAt = new Date().toISOString();
    picked.push(item);
    if (picked.length >= count) break;
  }

  return picked;
}

function buildSessionPayloadFromEntries(entries = [], service = 'Telegram') {
  const items = entries.map((e) => {
    const cInfo = resolveCountryInfo(e.countryName || e.phone, e.phone);
    const pid = normalizePanelId(e.panelId || 'panel1');
    return {
      service: e.service || service,
      phone: e.phone,
      orderId: e.orderId || '',
      panelId: pid,
      countryKey: cInfo.key,
      countryName: cInfo.name,
      countryIso: cInfo.iso,
      countryLabel: cInfo.label,
      flag: cInfo.flag,
      dial: cInfo.dial,
      range: e.range || String(e.phone || '').replace(/[^\d]/g, '').slice(0, 6)
    };
  });
  return {
    ...(items[0] || {}),
    items
  };
}

async function refillCombinedBuffer(service = 'Telegram', countryHint = '', targetCount = 6) {
  const key = buildBufferKey(service, countryHint);
  const current = state.combinedFastBuffer.get(key) || [];
  if (current.length >= targetCount) return;

  const needed = targetCount - current.length;
  const existingDigits = new Set(current.map((x) => String(x.phone || '').replace(/[^\d]/g, '')));

  const poolHits = pickMultipleCombinedNumbersFromPool(service, 'auto', countryHint, needed);
  if (poolHits.length > 0) {
    dbPut('customNumbers/list', state.customNumbers).catch(() => {});
    const built = buildSessionPayloadFromEntries(poolHits, service).items || [];
    for (const item of built) {
      const d = String(item.phone || '').replace(/[^\d]/g, '');
      if (d && !existingDigits.has(d)) {
        existingDigits.add(d);
        current.push(item);
      }
    }
  }

  const stillNeeded = targetCount - current.length;
  if (stillNeeded > 0 && (!countryHint || countryHint.toLowerCase() === 'auto') && isPanelConfigured('panel2')) {
    const jobs = Array.from({ length: stillNeeded }, () =>
      fetchNxvSingleNumber(service).catch(() => null)
    );
    const results = await Promise.all(jobs);
    for (const item of results) {
      if (item && item.phone && !item.error) {
        const d = String(item.phone || '').replace(/[^\d]/g, '');
        if (d && !existingDigits.has(d)) {
          existingDigits.add(d);
          current.push({ ...item, panelId: 'panel2' });
        }
      }
    }
  }

  state.combinedFastBuffer.set(key, current);
}

async function getFastCombinedNumbers(service = 'Telegram', countryHint = '', count = 3) {
  const key = buildBufferKey(service, countryHint);
  const autoKey = buildBufferKey(service, 'auto');

  let buf = state.combinedFastBuffer.get(key) || [];
  if (buf.length < count && key !== autoKey && (!countryHint || countryHint.toLowerCase() === 'auto')) {
    const autoBuf = state.combinedFastBuffer.get(autoKey) || [];
    if (autoBuf.length > 0) {
      buf = [...buf, ...autoBuf];
      state.combinedFastBuffer.set(autoKey, []);
    }
  }

  if (buf.length >= count) {
    const picked = buf.splice(0, count);
    state.combinedFastBuffer.set(key, buf);
    refillCombinedBuffer(service, countryHint, 6).catch(() => {});
    return picked;
  }

  const needed = count - buf.length;
  const poolHits = pickMultipleCombinedNumbersFromPool(service, 'auto', countryHint, needed);
  if (poolHits.length > 0) {
    dbPut('customNumbers/list', state.customNumbers).catch(() => {});
    const built = buildSessionPayloadFromEntries(poolHits, service).items || [];
    buf.push(...built);
  }

  if (buf.length < count && (!countryHint || countryHint.toLowerCase() === 'auto') && isPanelConfigured('panel2')) {
    const rem = count - buf.length;
    const jobs = Array.from({ length: rem }, () => fetchNxvSingleNumber(service).catch(() => null));
    const fetched = (await Promise.all(jobs)).filter((r) => r && r.phone && !r.error);
    buf.push(...fetched.map((x) => ({ ...x, panelId: 'panel2' })));
  }

  const finalPicked = buf.slice(0, count);
  state.combinedFastBuffer.set(key, buf.slice(count));
  refillCombinedBuffer(service, countryHint, 6).catch(() => {});
  return finalPicked;
}

async function requestCombinedNumbersWithRange(service, range = 'auto', countryHint = '') {
  const hits = pickMultipleCombinedNumbersFromPool(service, range, countryHint, 3);
  if (hits.length > 0) {
    dbPut('customNumbers/list', state.customNumbers).catch(() => {});
    return buildSessionPayloadFromEntries(hits, service);
  }

  if (isPanelConfigured('panel1')) {
    const { records } = await fetchPanelRawNumberRecords('panel1');
    const targetCountry =
      countryHint && countryHint.toLowerCase() !== 'auto' ? resolveCountryInfo(countryHint) : null;
    const matched = [];
    for (const r of records) {
      const phone = normalizePhone(extractPhoneFromRecord(r));
      if (!phone) continue;
      const digits = phone.replace(/[^\d]/g, '');
      const cInfo = resolveCountryInfo(r.range || r.country || phone, phone);
      if (targetCountry && targetCountry.key !== 'global' && cInfo.key !== targetCountry.key) continue;
      if (range && range !== 'auto' && !digits.startsWith(range)) continue;

      matched.push({
        service,
        phone,
        panelId: 'panel1',
        countryKey: cInfo.key,
        countryName: cInfo.name,
        countryIso: cInfo.iso,
        countryLabel: cInfo.label,
        flag: cInfo.flag,
        dial: cInfo.dial,
        range: digits.slice(0, 6)
      });
      if (matched.length >= 3) break;
    }
    if (matched.length > 0) {
      return buildSessionPayloadFromEntries(matched, service);
    }
  }

  return { error: 'No unused numbers found for selected country/range' };
}

// ==========================================
// 8. NUMBER CARD BUILDER & SESSION DISPLAY
// ==========================================
function buildNumberCard(sess) {
  const items = Array.isArray(sess.items) && sess.items.length ? sess.items.slice(0, 3) : [sess.item];
  const primary = items[0] || {};
  const serviceName = primary.service || 'Telegram';
  const countryLabel = primary.countryLabel || sess.countryName || '🌍 Global';

  const numberLines = items
    .map((it, idx) => {
      const displayNum = sess.stripCC
        ? stripCountryCodeFromPhone(it.phone, it.dial)
        : it.phone;
      const pTag = it.panelId === 'panel2' ? 'P2' : 'P1';
      return `*${idx + 1}.* \`${displayNum}\` _[${pTag}]_`;
    })
    .join('\n');

  const otpSection =
    sess.otpDelivered && sess.otpValue
      ? `\n✅ *OTP RECEIVED:* \`${sess.otpValue}\` (${sess.otpFromPanel || ''})\n`
      : `\n⏳ *Status:* ${sess.autoChecker ? 'Auto-Checking OTP (Own Panel)...' : 'Auto-Check Paused'}\n`;

  const text =
    `📲 *ACTIVE NUMBER CARD (${items.length})*\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `🔹 *Service:* *${serviceName}*\n` +
    `🌍 *Country:* *${countryLabel}*\n` +
    `🖥 *Server:* \`DUAL ACTIVE (P1 + P2)\`\n\n` +
    `📞 *Assigned Numbers (Tap to Copy):*\n` +
    `${numberLines}\n` +
    `${otpSection}` +
    `━━━━━━━━━━━━━━━━━━━━`;

  const cbService = encodeURIComponent(serviceName);
  const cbCountry = encodeURIComponent(primary.countryName || 'auto');

  const keyboard = [
    [
      { text: '🔄 Change Number (0.01s)', callback_data: `get_num_${cbService}__auto__${cbCountry}`, style: 'success' }
    ],
    [
      { text: '🔍 Check OTP Now', callback_data: 'chk_otp_now', style: 'primary' },
      {
        text: sess.stripCC ? '➕ Show +Code' : '✂️ Hide +Code',
        callback_data: 'toggle_cc',
        style: 'primary'
      }
    ],
    [
      { text: '🔢 Set Range', callback_data: `ask_rng_${cbService}`, style: 'primary' },
      { text: '🌐 Change Country', callback_data: `pick_srv_${cbService}`, style: 'primary' }
    ],
    [
      { text: '⬅️ Services', callback_data: 'back_services', style: 'danger' }
    ]
  ];

  return {
    text,
    reply_markup: { inline_keyboard: keyboard }
  };
}

async function sendCleanBoard(ctx, text, replyMarkup, preferEdit = true) {
  const extra = {
    parse_mode: 'Markdown',
    reply_markup: replyMarkup,
    disable_web_page_preview: true
  };

  if (preferEdit && ctx.callbackQuery?.message) {
    try {
      return await ctx.editMessageText(text, extra);
    } catch (e) {
      if (String(e.message || '').includes('message is not modified')) {
        return ctx.callbackQuery.message;
      }
    }
  }
  return ctx.reply(text, extra);
}

async function saveNumberToHistory(userId, payload) {
  const items = Array.isArray(payload.items) ? payload.items : [payload];
  const entry = {
    userId,
    service: payload.service || 'Telegram',
    countryName: payload.countryName || 'Global',
    phones: items.map((x) => `${x.phone} (${x.panelId || 'panel1'})`),
    assignedAt: new Date().toISOString()
  };
  state.numberHistory.unshift(entry);
  if (state.numberHistory.length > 500) state.numberHistory.length = 500;
  await dbPut('numberHistory/list', state.numberHistory);
}

async function assignAndShowNumber(ctx, service, range, countryHint = '', preferEdit = true) {
  const cleanService = String(service || 'Telegram').trim() || 'Telegram';
  const cleanRange = state.rangeEnabled ? String(range || 'auto').trim() || 'auto' : 'auto';
  const cleanCountry = String(countryHint || '').trim();

  try {
    let threeItems = [];
    let resMeta = null;

    if (cleanRange === 'auto') {
      threeItems = await getFastCombinedNumbers(cleanService, cleanCountry, 3);
      if (threeItems.length > 0) {
        resMeta = threeItems[0];
      }
    }

    if (!threeItems.length) {
      const res = await requestCombinedNumbersWithRange(cleanService, cleanRange, cleanCountry);
      if (!res || res.error) {
        return sendCleanBoard(
          ctx,
          `🟧 *NO NUMBER BOARD*\n🟦 *No unused numbers available for ${cleanService}* ${cleanCountry && cleanCountry !== 'auto' ? `(${cleanCountry}) ` : ''}${cleanRange !== 'auto' ? `(Range: \`${cleanRange}\`)` : ''}\n${res?.error ? `🟨 *Reason:* \`${res.error}\`` : ''}`,
          {
            inline_keyboard: [
              [{ text: '🔢 Set Range', callback_data: `ask_rng_${encodeURIComponent(cleanService)}`, style: 'primary' }],
              [{ text: '🌐 Change Country', callback_data: `pick_srv_${encodeURIComponent(cleanService)}`, style: 'primary' }],
              [{ text: '⬅️ Services', callback_data: 'back_services', style: 'danger' }]
            ]
          },
          preferEdit
        );
      }
      threeItems = Array.isArray(res.items) && res.items.length ? res.items.slice(0, 3) : [res];
      resMeta = res;
    }

    const sess = {
      item: threeItems[0],
      items: threeItems,
      countryKey: resMeta.countryKey || 'global',
      countryName: resMeta.countryName || 'Global',
      stripCC: false,
      autoChecker: true,
      otpDelivered: false,
      otpValue: null,
      otpFromPanel: '',
      chatId: ctx.chat?.id,
      cardMsgId: null
    };
    state.userSession.set(ctx.from.id, sess);

    const card = buildNumberCard(sess);
    const sent = await sendCleanBoard(ctx, card.text, card.reply_markup, preferEdit);
    if (sent?.message_id) {
      sess.cardMsgId = sent.message_id;
      sess.chatId = ctx.chat?.id;
      state.userSession.set(ctx.from.id, sess);
    }

    saveNumberToHistory(ctx.from.id, { ...resMeta, items: threeItems }).catch(() => {});
    pollActiveSessionsForOtp().catch(() => {});
  } catch (err) {
    console.error('[GET-NUMBER ERR]:', err.response?.data || err.message);
    await sendCleanBoard(
      ctx,
      `🟧 *PANEL ERROR BOARD*\n🟦 *Failed to assign numbers*`,
      {
        inline_keyboard: [
          [{ text: '⬅️ Services', callback_data: 'back_services', style: 'primary' }]
        ]
      },
      preferEdit
    );
  }
}

// ==========================================
// 9. AUTO OTP POLLING (EACH NUMBER CHECKED ON ITS OWN PANEL)
// ==========================================
function extractOtpCodeFromMessage(text) {
  const str = String(text || '');
  const m = str.match(/\b(\d{4,8}|\d{3}-\d{3})\b/);
  return m ? m[1].replace('-', '') : '';
}

async function fetchPanel1LatestMessages() {
  if (!isPanelConfigured('panel1')) return [];
  const endpoints = getPanelRouteCandidates('panel1', 'messages');
  for (const ep of endpoints) {
    try {
      const res = await axios.get(ep, getPanel1AuthConfig('panel1', { limit: 60 }));
      const list = extractArrayFromPayload(res?.data);
      if (list.length > 0) return list;
    } catch (_) {}
  }
  return [];
}

async function fetchPanel2LatestMessagesFallback() {
  if (!isPanelConfigured('panel2')) return [];
  const baseUrl = String(state.panels.panel2.apiUrl || DEFAULT_PANEL2_CONFIG.apiUrl).replace(/\/+$/, '');
  const { headers, params } = getPanel2HeadersAndParams({ limit: 50 });
  const candidates = [`${baseUrl}/messages`, `${baseUrl}/sms`, `${baseUrl}/api/messages`];
  for (const ep of candidates) {
    try {
      const res = await axios.get(ep, { headers, params, timeout: 4500 });
      const list = extractArrayFromPayload(res?.data);
      if (list.length > 0) return list;
    } catch (_) {}
  }
  return [];
}

async function deliverOtpToSession(userId, sess, matchedItem, otpCode, rawText = '') {
  const sourcePanelLabel = matchedItem.panelId === 'panel2' ? 'Panel 2 (NXV)' : 'Panel 1 (IMS)';
  sess.otpDelivered = true;
  sess.otpValue = otpCode;
  sess.otpFromPanel = sourcePanelLabel;
  state.userSession.set(userId, sess);

  const card = buildNumberCard(sess);
  if (sess.chatId && sess.cardMsgId) {
    await bot.telegram
      .editMessageText(sess.chatId, sess.cardMsgId, undefined, card.text, {
        parse_mode: 'Markdown',
        reply_markup: card.reply_markup
      })
      .catch(() => {});
  }

  const alertMsg =
    `🎉 *NEW OTP RECEIVED!*\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `📞 *Number:* \`${matchedItem.phone}\`\n` +
    `🔹 *Service:* *${matchedItem.service || 'Telegram'}*\n` +
    `🖥 *Received From:* \`${sourcePanelLabel}\`\n` +
    `🔑 *OTP Code:* \`${otpCode}\`\n` +
    (rawText ? `💬 *SMS:* \`${String(rawText).slice(0, 140)}\`\n` : '') +
    `━━━━━━━━━━━━━━━━━━━━`;

  await bot.telegram
    .sendMessage(userId, alertMsg, { parse_mode: 'Markdown' })
    .catch(() => {});
}

let isPollingOtp = false;
async function pollActiveSessionsForOtp() {
  if (isPollingOtp) return;
  isPollingOtp = true;
  try {
    const activeEntries = [...state.userSession.entries()].filter(
      ([, s]) => s && s.autoChecker && !s.otpDelivered && Array.isArray(s.items)
    );
    if (!activeEntries.length) return;

    const hasPanel1Items = activeEntries.some(([, s]) =>
      s.items.some((it) => normalizePanelId(it.panelId) === 'panel1')
    );
    const hasPanel2ManualItems = activeEntries.some(([, s]) =>
      s.items.some((it) => normalizePanelId(it.panelId) === 'panel2' && !it.orderId)
    );

    const [panel1Messages, panel2FallbackMessages] = await Promise.all([
      hasPanel1Items ? fetchPanel1LatestMessages() : Promise.resolve([]),
      hasPanel2ManualItems ? fetchPanel2LatestMessagesFallback() : Promise.resolve([])
    ]);

    for (const [userId, sess] of activeEntries) {
      for (const item of sess.items) {
        if (sess.otpDelivered) break;
        const itemPid = normalizePanelId(item.panelId || 'panel1');

        if (itemPid === 'panel2') {
          if (item.orderId) {
            const nxvRes = await checkNxvOrderOtp(item.orderId);
            if (nxvRes?.status === 'RECEIVED' && nxvRes.otp) {
              await deliverOtpToSession(userId, sess, item, nxvRes.otp, nxvRes.raw?.sms || '');
              break;
            }
          } else if (panel2FallbackMessages.length > 0) {
            const targetDigits = String(item.phone || '').replace(/[^\d]/g, '');
            for (const msg of panel2FallbackMessages) {
              const msgPhone = String(msg.number || msg.phone || msg.recipient || msg.to || '').replace(/[^\d]/g, '');
              const body = String(msg.message || msg.sms || msg.text || msg.body || msg.otp || '');
              if (msgPhone && targetDigits && (msgPhone.endsWith(targetDigits.slice(-9)) || targetDigits.endsWith(msgPhone.slice(-9)))) {
                const code = String(msg.otp || extractOtpCodeFromMessage(body)).trim();
                if (code) {
                  await deliverOtpToSession(userId, sess, item, code, body);
                  break;
                }
              }
            }
          }
        }

        if (itemPid === 'panel1' && panel1Messages.length > 0) {
          const targetDigits = String(item.phone || '').replace(/[^\d]/g, '');
          for (const msg of panel1Messages) {
            const msgPhone = String(
              msg.number || msg.phone || msg.recipient || msg.to || msg.msisdn || ''
            ).replace(/[^\d]/g, '');
            const body = String(msg.message || msg.sms || msg.text || msg.body || msg.otp || '');
            if (msgPhone && targetDigits && (msgPhone.endsWith(targetDigits.slice(-9)) || targetDigits.endsWith(msgPhone.slice(-9)))) {
              const code = String(msg.otp || extractOtpCodeFromMessage(body)).trim();
              if (code) {
                await deliverOtpToSession(userId, sess, item, code, body);
                break;
              }
            }
          }
        }
      }
    }
  } finally {
    isPollingOtp = false;
  }
}

setInterval(() => {
  pollActiveSessionsForOtp().catch(() => {});
}, 3500);

// ==========================================
// 10. USER MENUS & ALL COUNTRIES WITH FLAGS
// ==========================================
function isAdmin(userId) {
  return ADMIN_IDS.includes(Number(userId));
}

function getMainReplyKeyboard(userId) {
  const rows = [
    ['📞 GET NUMBER'],
    ['💳 WALLET', '📡 TRAFFIC'],
    ['💬 WA CHECKER'],
    ['🌐 LANGUAGE', '🆘 SUPPORT'],
    ['📄 NUMBER FILE']
  ];
  if (isAdmin(userId)) {
    rows.push(['💠 ADMIN PANEL']);
  }
  return Markup.keyboard(rows).resize();
}

async function openServiceMenu(ctx, preferEdit = false) {
  const defaultServices = ['WhatsApp', 'Telegram', 'Facebook', 'Google', 'Instagram', 'TikTok'];
  const dynamicServices = new Set(defaultServices);
  for (const item of state.customNumbers || []) {
    if (item && !item.used && item.service) {
      dynamicServices.add(String(item.service).trim());
    }
  }

  const list = [...dynamicServices];
  const rows = [];
  for (let i = 0; i < list.length; i += 2) {
    const s1 = list[i];
    const row = [{ text: `🔹 ${s1}`, callback_data: `pick_srv_${encodeURIComponent(s1)}` }];
    if (list[i + 1]) {
      const s2 = list[i + 1];
      row.push({ text: `🔹 ${s2}`, callback_data: `pick_srv_${encodeURIComponent(s2)}` });
    }
    rows.push(row);
  }

  return sendCleanBoard(
    ctx,
    `📲 *SELECT SERVICE*\n🟢 *Active Servers:* \`Panel 1 (IMS) + Panel 2 (NXV)\`\n👇 নিচের যেকোনো সার্ভিস সিলেক্ট করুন:`,
    { inline_keyboard: rows },
    preferEdit
  );
}

async function openCountryMenu(ctx, service, preferEdit = true) {
  const cleanService = String(service || 'Telegram').trim() || 'Telegram';
  const seenCountries = new Map();

  // প্রথমে পুলে থাকা সব দেশের নম্বর (সব দেশের পতাকা ও নামসহ) লিস্টে যুক্ত করা
  for (const c of state.customNumbers || []) {
    if (!c || c.used || String(c.service || '').toLowerCase() !== cleanService.toLowerCase()) continue;
    const cInfo = resolveCountryInfo(c.countryName || c.phone, c.phone);
    if (!seenCountries.has(cInfo.key)) {
      seenCountries.set(cInfo.key, {
        label: cInfo.label,
        iso: cInfo.iso,
        countryName: cInfo.name
      });
    }
  }

  // সব দেশের পতাকা ও নাম দেখাতে COUNTRY_MAP-এর দেশগুলোও যুক্ত করা
  for (const c of COUNTRY_MAP) {
    if (!seenCountries.has(c.key)) {
      seenCountries.set(c.key, {
        label: `${c.flag} ${c.name}`,
        iso: c.iso,
        countryName: c.name
      });
    }
  }

  const countryList = [...seenCountries.values()];
  const rows = [
    [
      {
        text: '🌐 All / Auto Country (3 Numbers)',
        callback_data: `get_num_${encodeURIComponent(cleanService)}__auto__auto`,
        style: 'success'
      }
    ]
  ];

  for (let i = 0; i < countryList.length; i += 2) {
    const c1 = countryList[i];
    const row = [
      {
        text: `${c1.label} (${c1.iso})`,
        callback_data: `get_num_${encodeURIComponent(cleanService)}__auto__${encodeURIComponent(c1.countryName)}`,
        style: 'primary'
      }
    ];
    if (countryList[i + 1]) {
      const c2 = countryList[i + 1];
      row.push({
        text: `${c2.label} (${c2.iso})`,
        callback_data: `get_num_${encodeURIComponent(cleanService)}__auto__${encodeURIComponent(c2.countryName)}`,
        style: 'primary'
      });
    }
    rows.push(row);
  }

  rows.push([{ text: '⬅️ Back to Services', callback_data: 'back_services', style: 'danger' }]);

  const boardText = `🌍 *${cleanService} — Select Country (All Countries & Flags)*`;
  return sendCleanBoard(ctx, boardText, { inline_keyboard: rows }, preferEdit);
}

async function sendNewNumberNotificationToUsers({ service, countryLabel, countryName, flag, range, count }) {
  const cbService = encodeURIComponent(service || 'Telegram');
  const cbCountry = encodeURIComponent(countryName || 'auto');
  const text =
    `⚡ *New Stock Added!*\n` +
    `• ${flag || '🌍'} *${countryName || countryLabel}* 🟢 *${service}*\n` +
    `📦 *Added:* \`${count}\` numbers\n` +
    `🚀 _Grab now before stock runs out!_`;

  const markup = {
    inline_keyboard: [
      [{ text: `${countryLabel} — ${service} ↗️`, callback_data: `get_num_${cbService}__${range || 'auto'}__${cbCountry}` }]
    ]
  };

  for (const [uid, u] of state.users.entries()) {
    if (!u || u.banned) continue;
    await bot.telegram
      .sendMessage(uid, text, { parse_mode: 'Markdown', reply_markup: markup })
      .catch(() => {});
  }
}

// ==========================================
// 11. FULL ADMIN PANEL (PANEL 1 + PANEL 2 + ALL TOOLS)
// ==========================================
async function showAdminBoardInReplyMenu(ctx, noticeText = '', preferEdit = false) {
  ensurePanelDefaults();
  const p1Unused = (state.customNumbers || []).filter((x) => x && !x.used && normalizePanelId(x.panelId) === 'panel1').length;
  const p2Unused = (state.customNumbers || []).filter((x) => x && !x.used && normalizePanelId(x.panelId) === 'panel2').length;
  const bufTotal = [...state.combinedFastBuffer.values()].reduce((a, b) => a + b.length, 0);

  const text =
    (noticeText ? `✅ *${noticeText}*\n\n` : '') +
    `💠 *ADMIN CONTROL PANEL (ALL FEATURES)*\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `1️⃣ *Panel 1 (IMS):* 🟢 ACTIVE | Pool: \`${p1Unused}\`\n` +
    `2️⃣ *Panel 2 (NXV):* 🟢 ACTIVE | Pool: \`${p2Unused}\`\n` +
    `📦 *Combined Total Pool:* \`${p1Unused + p2Unused}\` numbers\n` +
    `⚡ *0.01s Combined Fast Buffer:* \`${bufTotal}\` ready\n` +
    `🔢 *Range Filter:* \`${state.rangeEnabled ? 'ENABLED' : 'DISABLED'}\`\n` +
    `👥 *Total Users:* \`${state.users.size}\`\n` +
    `━━━━━━━━━━━━━━━━━━━━`;

  const keyboard = [
    [
      { text: '1️⃣ Panel 1 (IMS)', callback_data: 'adm_open_panel1' },
      { text: '2️⃣ Panel 2 (NXV)', callback_data: 'adm_open_panel2' }
    ],
    [
      { text: '➕ Add Number (P1)', callback_data: 'adm_add_num_panel1' },
      { text: '➕ Add Number (P2)', callback_data: 'adm_add_num_panel2' }
    ],
    [
      { text: '🔄 Sync Panel 1', callback_data: 'adm_sync_panel_panel1' },
      { text: '⚡ Pre-Load 0.01s Buffer', callback_data: 'adm_preload_all_buffers' }
    ],
    [
      { text: `🔢 Range: ${state.rangeEnabled ? 'ON' : 'OFF'}`, callback_data: 'adm_toggle_range' },
      { text: '📊 Pool Stats', callback_data: 'adm_pool_stats' }
    ],
    [
      { text: '🗑 Clear Used Pool', callback_data: 'adm_clear_used' },
      { text: '📢 Broadcast Users', callback_data: 'adm_broadcast_start' }
    ]
  ];

  return sendCleanBoard(ctx, text, { inline_keyboard: keyboard }, preferEdit);
}

async function openAdminPanel1Menu(ctx, preferEdit = true) {
  ensurePanelDefaults();
  const cfg = state.panels.panel1;
  const p1Count = (state.customNumbers || []).filter((x) => x && !x.used && normalizePanelId(x.panelId) === 'panel1').length;
  const text =
    `1️⃣ *ADMIN PANEL 1 — IMS (ACTIVE)*\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `🔗 *API URL:* \`${cfg.apiUrl || 'Not Set'}\`\n` +
    `🔑 *API Key:* \`${cfg.apiKey ? cfg.apiKey.slice(0, 8) + '...' : 'Not Set'}\`\n` +
    `📦 *Panel 1 Pool:* \`${p1Count}\` numbers\n` +
    `📩 *OTP Source:* Own Panel 1 API\n` +
    `━━━━━━━━━━━━━━━━━━━━`;

  return sendCleanBoard(
    ctx,
    text,
    {
      inline_keyboard: [
        [
          { text: '🔄 Sync Panel 1 Numbers', callback_data: 'adm_sync_panel_panel1' },
          { text: '➕ Add Number (P1)', callback_data: 'adm_add_num_panel1' }
        ],
        [
          { text: '🌐 Set P1 API URL', callback_data: 'adm_cfg_p1_url' },
          { text: '🔑 Set P1 API Key', callback_data: 'adm_cfg_p1_key' }
        ],
        [{ text: '⬅️ Back to Admin', callback_data: 'adm_back_main' }]
      ]
    },
    preferEdit
  );
}

async function openAdminPanel2Menu(ctx, preferEdit = true) {
  ensurePanelDefaults();
  const cfg = state.panels.panel2;
  const p2Count = (state.customNumbers || []).filter((x) => x && !x.used && normalizePanelId(x.panelId) === 'panel2').length;

  const text =
    `2️⃣ *ADMIN PANEL 2 — NXV SMS (ACTIVE)*\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `🔗 *API URL:* \`${cfg.apiUrl}\`\n` +
    `🔑 *API Key:* \`${cfg.apiKey ? cfg.apiKey.slice(0, 10) + '...' : 'Not Set'}\`\n` +
    `📦 *Panel 2 Pool:* \`${p2Count}\` manual + Live API\n` +
    `📩 *OTP Source:* Own Panel 2 API\n` +
    `━━━━━━━━━━━━━━━━━━━━`;

  return sendCleanBoard(
    ctx,
    text,
    {
      inline_keyboard: [
        [
          { text: '📊 NXV Balance & Ranges', callback_data: 'adm_nxv_status' },
          { text: '➕ Add Number (P2)', callback_data: 'adm_add_num_panel2' }
        ],
        [
          { text: '⚡ Pre-Load P2 Buffer', callback_data: 'adm_preload_all_buffers' },
          { text: '🔄 Sync Panel 2', callback_data: 'adm_sync_panel_panel2' }
        ],
        [
          { text: '🌐 Set P2 API URL', callback_data: 'adm_cfg_p2_url' },
          { text: '🔑 Set P2 API Key', callback_data: 'adm_cfg_p2_key' }
        ],
        [{ text: '⬅️ Back to Admin', callback_data: 'adm_back_main' }]
      ]
    },
    preferEdit
  );
}

async function commitAddedNumbers(ctx, wiz) {
  const srv = String(wiz.service || 'Telegram').trim() || 'Telegram';
  const rawCountry = String(wiz.country || '').trim();
  const phones = Array.isArray(wiz.phones) ? wiz.phones : [];
  const pid = normalizePanelId(wiz.panelId || 'panel1');

  const existingPhones = new Set(
    (state.customNumbers || [])
      .map((x) => String(x?.phone || '').replace(/[^\d]/g, ''))
      .filter(Boolean)
  );

  const addedEntries = [];
  for (const rawPhone of phones) {
    const finalPhone = applyCountryDialIfMissing(rawPhone, rawCountry);
    if (!finalPhone) continue;
    const digits = finalPhone.replace(/[^\d]/g, '');
    if (existingPhones.has(digits)) continue;
    existingPhones.add(digits);

    const cInfo = resolveCountryInfo(rawCountry || finalPhone, finalPhone);

    addedEntries.push({
      service: srv,
      phone: finalPhone,
      panelId: pid,
      countryKey: cInfo.key,
      countryName: cInfo.name,
      countryIso: cInfo.iso,
      countryLabel: cInfo.label,
      flag: cInfo.flag,
      range: digits.slice(0, 6),
      used: false,
      addedAt: new Date().toISOString()
    });
  }

  if (!addedEntries.length) {
    return showAdminBoardInReplyMenu(ctx, 'No new valid phone numbers found to add (or all already exist).');
  }

  state.customNumbers = [...addedEntries, ...(state.customNumbers || [])];
  await dbPut('customNumbers/list', state.customNumbers);

  const firstEntry = addedEntries[0];
  refillCombinedBuffer(srv, firstEntry?.countryName || '', 6).catch(() => {});

  await sendNewNumberNotificationToUsers({
    service: srv,
    countryLabel: firstEntry?.countryLabel || resolveCountryInfo(rawCountry).label,
    countryName: firstEntry?.countryName || resolveCountryInfo(rawCountry).name,
    flag: firstEntry?.flag || resolveCountryInfo(rawCountry).flag,
    range: 'auto',
    count: addedEntries.length
  });

  return showAdminBoardInReplyMenu(
    ctx,
    `Added ${addedEntries.length} numbers (${firstEntry?.countryLabel || ''} • ${srv} • ${pid.toUpperCase()})`
  );
}

// ==========================================
// 12. BOT COMMANDS & CALLBACK HANDLERS
// ==========================================
bot.use(async (ctx, next) => {
  if (ctx.from?.id) {
    const uid = Number(ctx.from.id);
    if (!state.users.has(uid)) {
      state.users.set(uid, {
        id: uid,
        username: ctx.from.username || '',
        firstName: ctx.from.first_name || '',
        joinedAt: new Date().toISOString(),
        banned: false
      });
      dbPut(`users/map/${uid}`, state.users.get(uid)).catch(() => {});
    }
  }
  return next();
});

bot.start(async (ctx) => {
  const name = ctx.from?.first_name || 'User';
  await ctx.reply(
    `👋 *স্বাগতম ${name}!*\n\n⚡ সুপার-ফাস্ট Dual-Panel OTP বটে আপনাকে স্বাগতম। নিচের **📞 GET NUMBER** বাটনে চাপ দিয়ে যেকোনো দেশের নম্বর নিন।`,
    {
      parse_mode: 'Markdown',
      ...getMainReplyKeyboard(ctx.from.id)
    }
  );
});

bot.hears(['📞 GET NUMBER', '📲 GET NUMBER'], async (ctx) => {
  await openServiceMenu(ctx, false);
});

bot.hears(['💳 WALLET', '📊 MY STATUS'], async (ctx) => {
  const uid = Number(ctx.from.id);
  const myHistory = (state.numberHistory || []).filter((h) => Number(h.userId) === uid);
  await ctx.reply(
    `💳 *WALLET & ACCOUNT STATUS*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `🆔 *User ID:* \`${uid}\`\n` +
      `📞 *Total Numbers Taken:* \`${myHistory.length}\`\n` +
      `⚡ *Server Mode:* \`Dual Active (P1 + P2) 0.01s\``,
    { parse_mode: 'Markdown' }
  );
});

bot.hears('📡 TRAFFIC', async (ctx) => {
  const unusedTotal = (state.customNumbers || []).filter((x) => x && !x.used).length;
  const bufTotal = [...state.combinedFastBuffer.values()].reduce((a, b) => a + b.length, 0);
  await ctx.reply(
    `📡 *LIVE TRAFFIC & STOCK*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `🟢 *Panel 1 (IMS):* Active\n` +
      `🟢 *Panel 2 (NXV):* Active\n` +
      `📦 *Available Numbers:* \`${unusedTotal}\`\n` +
      `⚡ *Fast Buffer Ready:* \`${bufTotal}\``,
    { parse_mode: 'Markdown' }
  );
});

bot.hears('💬 WA CHECKER', async (ctx) => {
  await ctx.reply(
    `💬 *WA CHECKER*\n` +
      `নম্বর পাওয়ার পর যেকোনো নম্বরে ট্যাপ করে কপি করুন এবং WhatsApp-এ চেক করুন। নতুন OTP আসলে অটোমেটিক নোটিফিকেশন পাবেন।`,
    { parse_mode: 'Markdown' }
  );
});

bot.hears('🌐 LANGUAGE', async (ctx) => {
  await ctx.reply(
    `🌐 *LANGUAGE*\n` +
      `বর্তমান ভাষা: *বাংলা / English*`,
    { parse_mode: 'Markdown' }
  );
});

bot.hears(['🆘 SUPPORT', '🆘 SUPPORT / HELP'], async (ctx) => {
  await ctx.reply(
    `🆘 *SUPPORT & HELP*\n` +
      `1. **📞 GET NUMBER** চাপুন এবং সার্ভিস সিলেক্ট করুন।\n` +
      `2. দেশ সিলেক্ট করলে একসাথে **৩টি নম্বর** পাবেন।\n` +
      `3. যেকোনো নম্বরে ট্যাপ করলে কপি হয়ে যাবে এবং প্রতিটি নম্বরের নিজস্ব প্যানেল থেকে অটোমেটিক OTP আসবে।`,
    { parse_mode: 'Markdown' }
  );
});

bot.hears('📄 NUMBER FILE', async (ctx) => {
  const uid = Number(ctx.from.id);
  const recent = (state.numberHistory || [])
    .filter((h) => Number(h.userId) === uid)
    .slice(0, 10);

  if (!recent.length) {
    return ctx.reply('📄 আপনার সাম্প্রতিক কোনো নম্বর ফাইল/হিস্ট্রি পাওয়া যায়নি।', { parse_mode: 'Markdown' });
  }

  const lines = recent
    .map((r, i) => `${i + 1}. *${r.service}* (${r.countryName}) — \`${(r.phones || []).join(', ')}\``)
    .join('\n');

  await ctx.reply(
    `📄 *RECENT NUMBER FILE (LAST 10)*\n━━━━━━━━━━━━━━━━━━━━\n${lines}`,
    { parse_mode: 'Markdown' }
  );
});

bot.hears('💠 ADMIN PANEL', async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  await showAdminBoardInReplyMenu(ctx, '', false);
});

bot.action('back_services', async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  await openServiceMenu(ctx, true);
});

bot.action(/^pick_srv_(.+)$/, async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  const srv = decodeURIComponent(ctx.match[1]);
  await openCountryMenu(ctx, srv, true);
});

bot.action(/^ask_rng_(.+)$/, async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  const srv = decodeURIComponent(ctx.match[1]);
  state.adminWizard.set(ctx.from.id, { step: 'user_range', service: srv });
  await ctx.reply(
    `🔢 *${srv} — SET RANGE / PREFIX*\n\nনম্বরের শুরুর ডিজিট বা রেঞ্জ কোড লিখুন (যেমন: \`88017\`, \`965\`, অথবা \`auto\`):`,
    { parse_mode: 'Markdown' }
  );
});

bot.action(/^get_num_(.+?)__(.+?)__(.+)$/, async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  const srv = decodeURIComponent(ctx.match[1]);
  const rng = decodeURIComponent(ctx.match[2]);
  const cnt = decodeURIComponent(ctx.match[3]);
  await assignAndShowNumber(ctx, srv, rng, cnt, true);
});

bot.action('chk_otp_now', async (ctx) => {
  await ctx.answerCbQuery('Checking OTP on respective panels...').catch(() => {});
  await pollActiveSessionsForOtp();
  const sess = state.userSession.get(ctx.from.id);
  if (sess && !sess.otpDelivered) {
    await ctx.answerCbQuery('⏳ No OTP yet, auto-checker is running...', { show_alert: false }).catch(() => {});
  }
});

bot.action('toggle_cc', async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  const sess = state.userSession.get(ctx.from.id);
  if (!sess) return;
  sess.stripCC = !sess.stripCC;
  state.userSession.set(ctx.from.id, sess);
  const card = buildNumberCard(sess);
  await sendCleanBoard(ctx, card.text, card.reply_markup, true);
});

bot.action('adm_back_main', async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  await ctx.answerCbQuery().catch(() => {});
  state.adminWizard.delete(ctx.from.id);
  await showAdminBoardInReplyMenu(ctx, '', true);
});

bot.action('adm_open_panel1', async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  await ctx.answerCbQuery().catch(() => {});
  await openAdminPanel1Menu(ctx, true);
});

bot.action('adm_open_panel2', async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  await ctx.answerCbQuery().catch(() => {});
  await openAdminPanel2Menu(ctx, true);
});

bot.action('adm_toggle_range', async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  state.rangeEnabled = !state.rangeEnabled;
  await saveBotConfig();
  await ctx.answerCbQuery(`Range Filter: ${state.rangeEnabled ? 'ON' : 'OFF'}`).catch(() => {});
  await showAdminBoardInReplyMenu(ctx, `Range filter turned ${state.rangeEnabled ? 'ON' : 'OFF'}.`, true);
});

bot.action('adm_pool_stats', async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  await ctx.answerCbQuery().catch(() => {});
  const unused = (state.customNumbers || []).filter((x) => x && !x.used);
  const usedCount = (state.customNumbers || []).filter((x) => x && x.used).length;
  const p1Count = unused.filter((x) => normalizePanelId(x.panelId) === 'panel1').length;
  const p2Count = unused.filter((x) => normalizePanelId(x.panelId) === 'panel2').length;

  return sendCleanBoard(
    ctx,
    `📊 *POOL & SYSTEM STATS*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `🟢 *Unused Total:* \`${unused.length}\` (P1: \`${p1Count}\` | P2: \`${p2Count}\`)\n` +
      `🔴 *Used Total:* \`${usedCount}\`\n` +
      `👥 *Registered Users:* \`${state.users.size}\`\n` +
      `📜 *History Logs:* \`${state.numberHistory.length}\``,
    { inline_keyboard: [[{ text: '⬅️ Back to Admin', callback_data: 'adm_back_main' }]] },
    true
  );
});

bot.action('adm_preload_all_buffers', async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  await ctx.answerCbQuery('Pre-loading combined 0.01s buffers...').catch(() => {});
  await Promise.all([
    refillCombinedBuffer('WhatsApp', '', 6),
    refillCombinedBuffer('Telegram', '', 6),
    refillCombinedBuffer('Facebook', '', 6)
  ]);
  await showAdminBoardInReplyMenu(ctx, 'Combined Fast Buffers (P1 + P2) Loaded!', true);
});

bot.action('adm_nxv_status', async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  await ctx.answerCbQuery().catch(() => {});
  const [bal, ranges] = await Promise.all([
    fetchNxvBalance().catch(() => ({})),
    fetchNxvActiveRanges().catch(() => [])
  ]);

  const topRanges =
    ranges
      .slice(0, 10)
      .map((r) => `• \`${r.range}\` — *${r.service}* (Hits: ${r.hits})`)
      .join('\n') || 'No active ranges found';

  const text =
    `⚡ *PANEL 2 — NXV SMS LIVE STATUS*\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `💰 *Balance:* \`${bal.balance ?? 0} ${bal.currency || 'BDT'}\`\n` +
    `📩 *Per OTP Rate:* \`${bal.perOtpRate ?? 0.55} BDT\`\n` +
    `📊 *Total OTPs:* \`${bal.totalOtps ?? 0}\`\n\n` +
    `📡 *Top Active Ranges (${ranges.length}):*\n${topRanges}`;

  return sendCleanBoard(
    ctx,
    text,
    {
      inline_keyboard: [
        [{ text: '⬅️ Back to Panel 2', callback_data: 'adm_open_panel2' }]
      ]
    },
    true
  );
});

bot.action(/^adm_sync_panel_(panel1|panel2)$/, async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  const pid = normalizePanelId(ctx.match[1]);
  await ctx.answerCbQuery('Syncing numbers...').catch(() => {});

  const { records, error } = await fetchPanelRawNumberRecords(pid);
  if (error && !records.length) {
    return sendCleanBoard(
      ctx,
      `❌ *SYNC FAILED (${pid.toUpperCase()})*\nReason: \`${error}\``,
      { inline_keyboard: [[{ text: '⬅️ Back', callback_data: `adm_open_${pid}` }]] },
      true
    );
  }

  const byCountry = groupFetchedPanelNumbersByCountry(records, pid);
  state.syncCache.set(pid, byCountry);

  if (!byCountry.size) {
    return sendCleanBoard(
      ctx,
      `🔄 *SYNC NEW NUMBERS (${pid.toUpperCase()})*\n🟩 No new unadded numbers found on this panel.`,
      { inline_keyboard: [[{ text: '⬅️ Back', callback_data: `adm_open_${pid}` }]] },
      true
    );
  }

  const rows = [];
  for (const [cKey, bucket] of byCountry.entries()) {
    const newBadge = bucket.newCount > 0 ? ` [+${bucket.newCount} New]` : '';
    rows.push([
      {
        text: `${bucket.countryLabel} (${bucket.phones.length})${newBadge}`,
        callback_data: `adm_sync_add_${pid}__${cKey}`
      }
    ]);
  }
  rows.push([{ text: '⬅️ Back', callback_data: `adm_open_${pid}` }]);

  return sendCleanBoard(
    ctx,
    `🔄 *SYNC RESULTS (${pid.toUpperCase()})*\n👇 নিচের দেশ সিলেক্ট করে কম্বাইন্ড পুলে যুক্ত করুন:`,
    { inline_keyboard: rows },
    true
  );
});

bot.action(/^adm_sync_add_(panel1|panel2)__(.+)$/, async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  const pid = normalizePanelId(ctx.match[1]);
  const cKey = ctx.match[2];
  const byCountry = state.syncCache.get(pid);
  const bucket = byCountry?.get(cKey);
  if (!bucket || !bucket.phones.length) {
    return ctx.answerCbQuery('No numbers in cache, please sync again.').catch(() => {});
  }

  await ctx.answerCbQuery('Adding synced numbers...').catch(() => {});
  await commitAddedNumbers(ctx, {
    service: 'WhatsApp',
    country: bucket.countryName,
    phones: bucket.phones,
    panelId: pid
  });
});

bot.action(/^adm_add_num_(panel1|panel2)$/, async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  await ctx.answerCbQuery().catch(() => {});
  const targetPid = normalizePanelId(ctx.match[1]);
  state.adminWizard.set(ctx.from.id, {
    step: 'service',
    panelId: targetPid
  });
  await ctx.reply(
    `➕ *ADD NUMBERS (${targetPid.toUpperCase()}) — STEP 1/3*\n\n🔹 সার্ভিসের নাম লিখুন (যেমন: \`WhatsApp\`, \`Telegram\`, \`Facebook\`):`,
    { parse_mode: 'Markdown' }
  );
});

bot.action('adm_clear_used', async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  const before = state.customNumbers.length;
  state.customNumbers = state.customNumbers.filter((x) => x && !x.used);
  const removed = before - state.customNumbers.length;
  await dbPut('customNumbers/list', state.customNumbers);
  await ctx.answerCbQuery(`Removed ${removed} used numbers`).catch(() => {});
  await showAdminBoardInReplyMenu(ctx, `Cleared ${removed} used numbers from combined pool.`, true);
});

bot.action('adm_broadcast_start', async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  await ctx.answerCbQuery().catch(() => {});
  state.adminWizard.set(ctx.from.id, { step: 'broadcast' });
  await ctx.reply('📢 সব ইউজারকে পাঠানোর জন্য মেসেজটি লিখুন:');
});

bot.action(/^adm_cfg_(p1|p2)_(url|key)$/, async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  await ctx.answerCbQuery().catch(() => {});
  const pid = ctx.match[1] === 'p2' ? 'panel2' : 'panel1';
  const field = ctx.match[2] === 'url' ? 'apiUrl' : 'apiKey';
  state.adminWizard.set(ctx.from.id, { step: 'panel_cfg', pid, field });
  await ctx.reply(`✏️ *${pid.toUpperCase()}*-এর নতুন *${field === 'apiUrl' ? 'API URL' : 'API Key'}* সেন্ড করুন:`, {
    parse_mode: 'Markdown'
  });
});

bot.on('text', async (ctx, next) => {
  const uid = Number(ctx.from.id);
  if (!state.adminWizard.has(uid)) return next();

  const wiz = state.adminWizard.get(uid);
  const txt = String(ctx.message.text || '').trim();

  if (wiz.step === 'user_range') {
    state.adminWizard.delete(uid);
    return assignAndShowNumber(ctx, wiz.service || 'Telegram', txt || 'auto', 'auto', false);
  }

  if (!isAdmin(uid)) return next();

  if (txt === '/cancel') {
    state.adminWizard.delete(uid);
    return showAdminBoardInReplyMenu(ctx, 'Action Cancelled.');
  }

  if (wiz.step === 'panel_cfg') {
    state.panels[wiz.pid][wiz.field] = wiz.field === 'apiUrl' ? txt.replace(/\/+$/, '') : txt;
    state.adminWizard.delete(uid);
    await saveBotConfig();
    return showAdminBoardInReplyMenu(ctx, `${wiz.pid.toUpperCase()} ${wiz.field} updated!`);
  }

  if (wiz.step === 'broadcast') {
    state.adminWizard.delete(uid);
    let sentCount = 0;
    for (const [targetId, u] of state.users.entries()) {
      if (!u || u.banned) continue;
      try {
        await bot.telegram.sendMessage(targetId, `📢 *ANNOUNCEMENT*\n\n${txt}`, { parse_mode: 'Markdown' });
        sentCount++;
      } catch (_) {}
    }
    return showAdminBoardInReplyMenu(ctx, `Broadcast sent to ${sentCount} users.`);
  }

  if (wiz.step === 'service') {
    wiz.service = txt;
    wiz.step = 'country';
    state.adminWizard.set(uid, wiz);
    return ctx.reply(
      `➕ *ADD NUMBERS (${wiz.panelId.toUpperCase()}) — STEP 2/3*\n\n🌍 দেশের নাম বা কান্ট্রি কোড লিখুন (যেমন: \`Kuwait\`, \`Philippines\`, \`Bangladesh\`):`,
      { parse_mode: 'Markdown' }
    );
  }

  if (wiz.step === 'country') {
    wiz.country = txt;
    wiz.step = 'phones';
    state.adminWizard.set(uid, wiz);
    return ctx.reply(
      `➕ *ADD NUMBERS (${wiz.panelId.toUpperCase()}) — STEP 3/3*\n\n📞 এখন নম্বরগুলো পেস্ট করে সেন্ড করুন (একসাথে ১০–৫০০টি নম্বর দিতে পারবেন):`,
      { parse_mode: 'Markdown' }
    );
  }

  if (wiz.step === 'phones') {
    const phones = extractPhoneListFromText(txt);
    state.adminWizard.delete(uid);
    wiz.phones = phones;
    return commitAddedNumbers(ctx, wiz);
  }

  return next();
});

// ==========================================
// 13. HTTP KEEP-ALIVE SERVER & LAUNCH
// ==========================================
http
  .createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          panel1Active: state.panels.panel1.enabled,
          panel2Active: state.panels.panel2.enabled,
          combinedBuffer: [...state.combinedFastBuffer.values()].reduce((a, b) => a + b.length, 0)
        })
      );
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('OTP Bot Running (Dual Panel Active + 0.01s Fast Mode)');
  })
  .listen(PORT, () => {
    console.log(`HTTP server listening on port ${PORT}`);
  });

if (SELF_URL) {
  setInterval(() => {
    axios.get(SELF_URL).catch(() => {});
  }, 4 * 60 * 1000);
}

(async () => {
  await loadInitialStateFromDb();
  ensurePanelDefaults();

  Promise.all([
    refillCombinedBuffer('WhatsApp', '', 6),
    refillCombinedBuffer('Telegram', '', 6),
    refillCombinedBuffer('Facebook', '', 6)
  ]).catch(() => {});

  await bot.launch();
  console.log('Dual-Active OTP Bot started! Both Panel 1 & Panel 2 active with per-panel OTP routing.');
})();

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
