const { Telegraf } = require('telegraf');
const axios = require('axios');
const http = require('http');

const BOT_TOKEN = process.env.BOT_TOKEN;
const RAW_FIREBASE_URL = String(process.env.FIREBASE_DB_URL || '').trim().replace(/\/+$/, '');
const FIREBASE_DB_URL = /^https?:\/\/.+/i.test(RAW_FIREBASE_URL) ? RAW_FIREBASE_URL : '';
const PORT = process.env.PORT || 10000;
const SELF_URL = process.env.RENDER_EXTERNAL_URL || '';

const MAIN_ADMIN_ID = 8771921458;
const BASE_ADMIN_IDS = [MAIN_ADMIN_ID];
const SUPPORT_TARGET_ID = MAIN_ADMIN_ID;

const IMS_DEFAULT_URL = String(process.env.IMS_BASE_URL || 'https://imssms.org/api/v1')
  .trim()
  .replace(/\/+$/, '');
const IMS_DEFAULT_TOKEN = String(process.env.IMS_API_TOKEN || '').trim();

const PANEL2_DEFAULT_URL = String(process.env.PANEL2_BASE_URL || 'https://nxv-sms.vercel.app')
  .trim()
  .replace(/\/+$/, '');
const PANEL2_DEFAULT_TOKEN = String(
  process.env.PANEL2_API_TOKEN || 'nxv_live_mwr98oy3_ypnnxbi7zjowac7m'
).trim();

const TWENTY_MIN_MS = 20 * 60 * 1000;
const TEN_MIN_MS = 10 * 60 * 1000;
const OTP_POLL_MS = 3000;

if (!BOT_TOKEN) {
  console.error('BOT_TOKEN missing');
  process.exit(1);
}

const bot = new Telegraf(BOT_TOKEN);

const regionNamesEn =
  typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
    ? new Intl.DisplayNames(['en'], { type: 'region' })
    : null;

function isoToFlag(iso2) {
  const code = String(iso2 || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '🌍';
  const A = 0x1f1e6;
  return String.fromCodePoint(A + code.charCodeAt(0) - 65, A + code.charCodeAt(1) - 65);
}

function isoToCountryName(iso2) {
  const code = String(iso2 || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return 'Global';
  try {
    return regionNamesEn?.of(code) || code;
  } catch (_) {
    return code;
  }
}

const CANADA_AREA_CODES = new Set([
  '204', '226', '236', '249', '250', '263', '289', '306', '343', '354',
  '365', '367', '368', '403', '416', '418', '428', '431', '437', '438',
  '450', '468', '474', '506', '514', '519', '548', '579', '581', '587',
  '604', '613', '639', '647', '672', '683', '705', '709', '742', '753',
  '778', '780', '782', '807', '819', '825', '867', '873', '902', '905',
  '942', '947'
]);

const DIAL_TO_ISO_ENTRIES = [
  ['1242', 'BS'], ['1246', 'BB'], ['1264', 'AI'], ['1268', 'AG'], ['1284', 'VG'],
  ['1340', 'VI'], ['1345', 'KY'], ['1441', 'BM'], ['1473', 'GD'], ['1649', 'TC'],
  ['1664', 'MS'], ['1670', 'MP'], ['1671', 'GU'], ['1684', 'AS'], ['1721', 'SX'],
  ['1758', 'LC'], ['1767', 'DM'], ['1784', 'VC'], ['1787', 'PR'], ['1809', 'DO'],
  ['1829', 'DO'], ['1849', 'DO'], ['1868', 'TT'], ['1869', 'KN'], ['1876', 'JM'],
  ['1939', 'PR'],
  ['211', 'SS'], ['212', 'MA'], ['213', 'DZ'], ['216', 'TN'], ['218', 'LY'],
  ['220', 'GM'], ['221', 'SN'], ['222', 'MR'], ['223', 'ML'], ['224', 'GN'],
  ['225', 'CI'], ['226', 'BF'], ['227', 'NE'], ['228', 'TG'], ['229', 'BJ'],
  ['230', 'MU'], ['231', 'LR'], ['232', 'SL'], ['233', 'GH'], ['234', 'NG'],
  ['235', 'TD'], ['236', 'CF'], ['237', 'CM'], ['238', 'CV'], ['239', 'ST'],
  ['240', 'GQ'], ['241', 'GA'], ['242', 'CG'], ['243', 'CD'], ['244', 'AO'],
  ['245', 'GW'], ['246', 'IO'], ['247', 'AC'], ['248', 'SC'], ['249', 'SD'],
  ['250', 'RW'], ['251', 'ET'], ['252', 'SO'], ['253', 'DJ'], ['254', 'KE'],
  ['255', 'TZ'], ['256', 'UG'], ['257', 'BI'], ['258', 'MZ'], ['260', 'ZM'],
  ['261', 'MG'], ['262', 'RE'], ['263', 'ZW'], ['264', 'NA'], ['265', 'MW'],
  ['266', 'LS'], ['267', 'BW'], ['268', 'SZ'], ['269', 'KM'], ['290', 'SH'],
  ['291', 'ER'], ['297', 'AW'], ['298', 'FO'], ['299', 'GL'],
  ['350', 'GI'], ['351', 'PT'], ['352', 'LU'], ['353', 'IE'], ['354', 'IS'],
  ['355', 'AL'], ['356', 'MT'], ['357', 'CY'], ['358', 'FI'], ['359', 'BG'],
  ['370', 'LT'], ['371', 'LV'], ['372', 'EE'], ['373', 'MD'], ['374', 'AM'],
  ['375', 'BY'], ['376', 'AD'], ['377', 'MC'], ['378', 'SM'], ['380', 'UA'],
  ['381', 'RS'], ['382', 'ME'], ['383', 'XK'], ['385', 'HR'], ['386', 'SI'],
  ['387', 'BA'], ['389', 'MK'],
  ['420', 'CZ'], ['421', 'SK'], ['423', 'LI'],
  ['500', 'FK'], ['501', 'BZ'], ['502', 'GT'], ['503', 'SV'], ['504', 'HN'],
  ['505', 'NI'], ['506', 'CR'], ['507', 'PA'], ['508', 'PM'], ['509', 'HT'],
  ['590', 'GP'], ['591', 'BO'], ['592', 'GY'], ['593', 'EC'], ['594', 'GF'],
  ['595', 'PY'], ['596', 'SR'], ['597', 'SR'], ['598', 'UY'], ['599', 'CW'],
  ['670', 'TL'], ['672', 'NF'], ['673', 'BN'], ['674', 'NR'], ['675', 'PG'],
  ['676', 'TO'], ['677', 'SB'], ['678', 'VU'], ['679', 'FJ'], ['680', 'PW'],
  ['681', 'WF'], ['682', 'CK'], ['683', 'NU'], ['685', 'WS'], ['686', 'KI'],
  ['687', 'NC'], ['688', 'TV'], ['689', 'PF'], ['690', 'TK'], ['691', 'FM'],
  ['692', 'MH'],
  ['850', 'KP'], ['852', 'HK'], ['853', 'MO'], ['855', 'KH'], ['856', 'LA'],
  ['880', 'BD'], ['886', 'TW'],
  ['960', 'MV'], ['961', 'LB'], ['962', 'JO'], ['963', 'SY'], ['964', 'IQ'],
  ['965', 'KW'], ['966', 'SA'], ['967', 'YE'], ['968', 'OM'], ['970', 'PS'],
  ['971', 'AE'], ['972', 'IL'], ['973', 'BH'], ['974', 'QA'], ['975', 'BT'],
  ['976', 'MN'], ['977', 'NP'], ['992', 'TJ'], ['993', 'TM'], ['994', 'AZ'],
  ['995', 'GE'], ['996', 'KG'], ['998', 'UZ'],
  ['20', 'EG'], ['27', 'ZA'], ['30', 'GR'], ['31', 'NL'], ['32', 'BE'],
  ['33', 'FR'], ['34', 'ES'], ['36', 'HU'], ['39', 'IT'], ['40', 'RO'],
  ['41', 'CH'], ['43', 'AT'], ['44', 'GB'], ['45', 'DK'], ['46', 'SE'],
  ['47', 'NO'], ['48', 'PL'], ['49', 'DE'], ['51', 'PE'], ['52', 'MX'],
  ['53', 'CU'], ['54', 'AR'], ['55', 'BR'], ['56', 'CL'], ['57', 'CO'],
  ['58', 'VE'], ['60', 'MY'], ['61', 'AU'], ['62', 'ID'], ['63', 'PH'],
  ['64', 'NZ'], ['65', 'SG'], ['66', 'TH'], ['81', 'JP'], ['82', 'KR'],
  ['84', 'VN'], ['86', 'CN'], ['90', 'TR'], ['91', 'IN'], ['92', 'PK'],
  ['93', 'AF'], ['94', 'LK'], ['95', 'MM'], ['98', 'IR'],
  ['7', 'RU'], ['1', 'US']
];

const ALL_ISO_CODES = [
  'AF','AX','AL','DZ','AS','AD','AO','AI','AQ','AG','AR','AM','AW','AU','AT','AZ',
  'BS','BH','BD','BB','BY','BE','BZ','BJ','BM','BT','BO','BQ','BA','BW','BV','BR',
  'IO','BN','BG','BF','BI','CV','KH','CM','CA','KY','CF','TD','CL','CN','CX','CC',
  'CO','KM','CG','CD','CK','CR','CI','HR','CU','CW','CY','CZ','DK','DJ','DM','DO',
  'EC','EG','SV','GQ','ER','EE','SZ','ET','FK','FO','FJ','FI','FR','GF','PF','TF',
  'GA','GM','GE','DE','GH','GI','GR','GL','GD','GP','GU','GT','GG','GN','GW','GY',
  'HT','HM','VA','HN','HK','HU','IS','IN','ID','IR','IQ','IE','IM','IL','IT','JM',
  'JP','JE','JO','KZ','KE','KI','KP','KR','KW','KG','LA','LV','LB','LS','LR','LY',
  'LI','LT','LU','MO','MG','MW','MY','MV','ML','MT','MH','MQ','MR','MU','YT','MX',
  'FM','MD','MC','MN','ME','MS','MA','MZ','MM','NA','NR','NP','NL','NC','NZ','NI',
  'NE','NG','NU','NF','MK','MP','NO','OM','PK','PW','PS','PA','PG','PY','PE','PH',
  'PN','PL','PT','PR','QA','RE','RO','RU','RW','BL','SH','KN','LC','MF','PM','VC',
  'WS','SM','ST','SA','SN','RS','SC','SL','SG','SX','SK','SI','SB','SO','ZA','GS',
  'SS','ES','LK','SD','SR','SJ','SE','CH','SY','TW','TJ','TZ','TH','TL','TG','TK',
  'TO','TT','TN','TR','TM','TC','TV','UG','UA','AE','GB','US','UM','UY','UZ','VU',
  'VE','VN','VG','VI','WF','EH','YE','ZM','ZW'
];

const COUNTRY_NAME_TO_ISO = new Map(
  ALL_ISO_CODES.map((iso) => [isoToCountryName(iso).toLowerCase(), iso])
);
COUNTRY_NAME_TO_ISO.set('uk', 'GB');
COUNTRY_NAME_TO_ISO.set('united kingdom', 'GB');
COUNTRY_NAME_TO_ISO.set('great britain', 'GB');
COUNTRY_NAME_TO_ISO.set('usa', 'US');
COUNTRY_NAME_TO_ISO.set('united states', 'US');
COUNTRY_NAME_TO_ISO.set('united states of america', 'US');
COUNTRY_NAME_TO_ISO.set('uae', 'AE');
COUNTRY_NAME_TO_ISO.set('ivory coast', 'CI');
COUNTRY_NAME_TO_ISO.set("cote d'ivoire", 'CI');
COUNTRY_NAME_TO_ISO.set("côte d'ivoire", 'CI');
COUNTRY_NAME_TO_ISO.set('russia', 'RU');
COUNTRY_NAME_TO_ISO.set('russian federation', 'RU');
COUNTRY_NAME_TO_ISO.set('vietnam', 'VN');
COUNTRY_NAME_TO_ISO.set('south korea', 'KR');
COUNTRY_NAME_TO_ISO.set('north korea', 'KP');
COUNTRY_NAME_TO_ISO.set('laos', 'LA');
COUNTRY_NAME_TO_ISO.set('moldova', 'MD');
COUNTRY_NAME_TO_ISO.set('bolivia', 'BO');
COUNTRY_NAME_TO_ISO.set('venezuela', 'VE');
COUNTRY_NAME_TO_ISO.set('tanzania', 'TZ');
COUNTRY_NAME_TO_ISO.set('syria', 'SY');
COUNTRY_NAME_TO_ISO.set('iran', 'IR');
COUNTRY_NAME_TO_ISO.set('sudan', 'SD');
COUNTRY_NAME_TO_ISO.set('south sudan', 'SS');

const state = {
  apiEnabled: true,
  rangeEnabled: true,
  rewardEnabled: true,
  shortMsgMode: false,
  newNumberNotify: true,
  activeSyncPanel: 'panel1',
  baseUrl: IMS_DEFAULT_URL,
  apiKey: IMS_DEFAULT_TOKEN,
  panel2Url: PANEL2_DEFAULT_URL,
  panel2Key: PANEL2_DEFAULT_TOKEN,
  panel2SyncedRanges: [],
  customNumbers: [],
  joinCheckEnabled: true,
  mainGroupLink: process.env.MAIN_GROUP_LINK || 'https://t.me/nhbdofficial',
  mainGroupId: process.env.MAIN_GROUP_ID || '',
  otpGroupLink: process.env.OTP_GROUP_LINK || 'https://t.me/nhbdofficial',
  otpGroupId: process.env.OTP_GROUP_ID || '',
  rangeGroupLink: process.env.RANGE_GROUP_LINK || 'https://t.me/nhbdofficial',
  rangeGroupId: process.env.RANGE_GROUP_ID || '',
  ownerContact: '@noobxvau',
  extraAdmins: [],
  verifiedUsers: {},
  otpReward: 0.55,
  minWithdraw: 50,
  users: [],
  blockedUsers: [],
  balances: {},
  numberHistory: [],
  otpStats: { total: 0, byCountry: {} },
  userSession: new Map(),
  lastBotBoardMsg: new Map(),
  userBoardHistory: new Map(),
  waitingSupportFrom: new Set(),
  waitingRangeFrom: new Map(),
  adminWizard: new Map(),
  pendingPanelSyncByCountry: new Map(),
  cachedRanges: null,
  cachedNumbers: null
};

const hitSnapshotsByKey = new Map();
const deliveredOtpKeys = new Set();
let lastImsCallTs = 0;
let isOtpPollingRunning = false;

function getAllAdminIds() {
  const extra = Array.isArray(state.extraAdmins)
    ? state.extraAdmins.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0 && n !== MAIN_ADMIN_ID)
    : [];
  return [...new Set([...BASE_ADMIN_IDS, ...extra])];
}

function isAnyAdmin(userId) {
  return getAllAdminIds().includes(Number(userId));
}

function isMainOwner(userId) {
  return Number(userId) === MAIN_ADMIN_ID;
}

function normalizePanelId(panelId) {
  return String(panelId || '').toLowerCase() === 'panel2' ? 'panel2' : 'panel1';
}

function getActiveSyncPanelId() {
  return normalizePanelId(state.activeSyncPanel);
}

function cleanBaseRootUrl(rawUrl) {
  let cleaned = String(rawUrl || '').trim().replace(/\/+$/, '');
  cleaned = cleaned
    .replace(/\/(messages|numbers|ranges|cdrs|sms|otp|getnumber|getnum|getnumbers|get_numbers|get-number|get-otp|active-rangre|active-range|cancel-number|balance)$/i, '')
    .replace(/\/+$/, '');
  return /^https?:\/\//i.test(cleaned) ? cleaned : '';
}

function getPanelBaseUrl(panelId = 'panel1') {
  const pid = normalizePanelId(panelId);
  if (pid === 'panel2') {
    return cleanBaseRootUrl(state.panel2Url || PANEL2_DEFAULT_URL || '');
  }
  return cleanBaseRootUrl(state.baseUrl || IMS_DEFAULT_URL || '');
}

function getPanelApiToken(panelId = 'panel1') {
  const pid = normalizePanelId(panelId);
  if (pid === 'panel2') {
    return String(state.panel2Key || PANEL2_DEFAULT_TOKEN || '').trim();
  }
  return String(state.apiKey || IMS_DEFAULT_TOKEN || '').trim();
}

function maskImsToken(token) {
  const t = String(token || '').trim();
  if (!t) return 'Not Set';
  if (t.length <= 10) return `${t.slice(0, 3)}****`;
  return `${t.slice(0, 8)}••••••••••••${t.slice(-4)}`;
}

function isPanelConfigured(panelId = getActiveSyncPanelId()) {
  const pid = normalizePanelId(panelId);
  const hasUrl = Boolean(getPanelBaseUrl(pid));
  const hasKey = Boolean(getPanelApiToken(pid));
  if (pid === 'panel2') return Boolean(hasUrl && hasKey);
  return Boolean(state.apiEnabled && hasUrl && hasKey);
}

function isImsReady() {
  return isPanelConfigured(getActiveSyncPanelId()) || isPanelConfigured('panel2');
}

function getPanelEndpoints(panelId = getActiveSyncPanelId()) {
  const pid = normalizePanelId(panelId);
  const root = getPanelBaseUrl(pid);
  if (!root) {
    return {
      base: '',
      ranges: '',
      numbers: '',
      cdrs: '',
      messages: '',
      getOtp: '',
      balance: ''
    };
  }
  if (pid === 'panel2') {
    return {
      base: root,
      ranges: `${root}/active-rangre`,
      numbers: `${root}/get-number`,
      cdrs: `${root}/get-otp`,
      messages: `${root}/get-otp`,
      getOtp: `${root}/get-otp`,
      balance: `${root}/balance`
    };
  }
  return {
    base: root,
    ranges: `${root}/ranges`,
    numbers: `${root}/numbers`,
    cdrs: `${root}/cdrs`,
    messages: `${root}/messages`,
    getOtp: `${root}/messages`,
    balance: `${root}/messages`
  };
}

function buildPanelUrl(endpointUrl, extraParams = {}, panelId = 'panel1') {
  const rawEndpoint = String(endpointUrl || '').trim();
  const base = getPanelBaseUrl(panelId);
  const validEndpoint = /^https?:\/\//i.test(rawEndpoint)
    ? rawEndpoint
    : `${base}/${rawEndpoint.replace(/^\/+/, '')}`;

  const token = getPanelApiToken(panelId);
  const merged = {};
  if (token) {
    merged.api_key = token;
    if (normalizePanelId(panelId) !== 'panel2') {
      merged.token = token;
      merged.key = token;
      merged.apikey = token;
    }
  }
  Object.assign(merged, extraParams);

  const url = new URL(validEndpoint);
  Object.entries(merged).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      url.searchParams.set(k, String(v).trim());
    }
  });
  return url.toString();
}

async function paceImsRateLimit(minGapMs = 150) {
  const now = Date.now();
  const waitMs = Math.max(0, minGapMs - (now - lastImsCallTs));
  if (waitMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  lastImsCallTs = Date.now();
}

async function callPanelRequest(endpointUrl, extraParams = {}, timeout = 8000, panelId = 'panel1', method = 'get') {
  await paceImsRateLimit(panelId === 'panel2' ? 120 : 150);
  const token = getPanelApiToken(panelId);
  const fullUrl = buildPanelUrl(endpointUrl, extraParams, panelId);
  const headers = {
    Accept: 'application/json, text/plain, */*',
    'Content-Type': 'application/json'
  };
  if (token) {
    headers['x-api-key'] = token;
    headers['X-API-Key'] = token;
    if (normalizePanelId(panelId) !== 'panel2') {
      headers.Authorization = `Bearer ${token}`;
      headers['api-key'] = token;
      headers.apikey = token;
    }
  }
  if (String(method).toLowerCase() === 'post') {
    const postBody = { ...extraParams };
    if (token) {
      postBody.api_key = postBody.api_key || token;
    }
    return axios.post(fullUrl, postBody, { timeout, headers });
  }
  return axios.get(fullUrl, { timeout, headers });
}

function buildCountryResultFromIso(iso, fallbackDial = '') {
  const cleanIso = String(iso || '').toUpperCase();
  const name = isoToCountryName(cleanIso);
  const flag = isoToFlag(cleanIso);
  const dialEntry = DIAL_TO_ISO_ENTRIES.find(([, code]) => code === cleanIso);
  return {
    key: cleanIso.toLowerCase(),
    name,
    iso: cleanIso,
    label: `${flag} ${name}`,
    flag,
    dial: fallbackDial || (dialEntry ? dialEntry[0] : '')
  };
}

function resolveCountryInfo(primaryInput, secondaryInput = '') {
  const candidates = [primaryInput, secondaryInput].filter(
    (v) => v !== undefined && v !== null && String(v).trim() !== ''
  );

  for (const raw of candidates) {
    const str = String(raw).trim();
    const cleanedText = str.replace(/x+$/i, '').trim();
    const lower = cleanedText.toLowerCase();

    if (/^[a-z]{2}$/i.test(lower)) {
      return buildCountryResultFromIso(lower.toUpperCase());
    }
    if (COUNTRY_NAME_TO_ISO.has(lower)) {
      return buildCountryResultFromIso(COUNTRY_NAME_TO_ISO.get(lower));
    }
    for (const [cName, iso] of COUNTRY_NAME_TO_ISO.entries()) {
      if (cName.length >= 4 && lower.includes(cName)) {
        return buildCountryResultFromIso(iso);
      }
    }
  }

  for (const raw of candidates) {
    const str = String(raw).trim();
    if (/[a-zA-Z]/.test(str.replace(/x+$/i, ''))) continue;

    const digits = str.replace(/[^\d]/g, '');
    if (!digits) continue;

    if (digits.startsWith('1') && digits.length >= 4) {
      const area3 = digits.slice(1, 4);
      if (CANADA_AREA_CODES.has(area3)) {
        return buildCountryResultFromIso('CA', `1${area3}`);
      }
    }

    for (const [dial, iso] of DIAL_TO_ISO_ENTRIES) {
      if (digits.startsWith(dial)) {
        return buildCountryResultFromIso(iso, dial);
      }
    }
  }

  return {
    key: 'global',
    name: 'Global',
    iso: 'GL',
    label: '🌍 Global',
    flag: '🌍',
    dial: ''
  };
}

function normalizePhone(raw) {
  let digits = String(raw || '').replace(/[^\d]/g, '');
  if (digits.startsWith('00') && digits.length > 8) {
    digits = digits.slice(2);
  }
  return digits.length >= 7 && digits.length <= 15 ? `+${digits}` : null;
}

function parseNumbersFromInput(rawText) {
  const text = String(rawText || '');
  const phones = [];
  const lines = text.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^range\b/i.test(line) && /\bnumber\b/i.test(line)) continue;

    const tokens = line.split(/[\t,|;]+|\s{2,}|\s+/);
    let picked = null;

    for (const tok of tokens) {
      const cleanTok = tok.trim();
      if (!cleanTok) continue;
      if (/[$@/A-Za-z_.]/.test(cleanTok)) continue;

      const digitsOnly = cleanTok.replace(/[^\d]/g, '');
      if (/^\d{8,15}$/.test(digitsOnly)) {
        const normalized = normalizePhone(digitsOnly);
        if (normalized) {
          picked = normalized;
          break;
        }
      }
    }

    if (!picked) {
      const fallbackMatches = line.match(/\+?\d[\d\s\-()]{7,18}\d/g) || [];
      for (const m of fallbackMatches) {
        const d = m.replace(/[^\d]/g, '');
        if (/^\d{8,15}$/.test(d)) {
          const normalized = normalizePhone(d);
          if (normalized) {
            picked = normalized;
            break;
          }
        }
      }
    }

    if (picked && !phones.includes(picked)) {
      phones.push(picked);
    }
  }

  return phones;
}

function applyCountryDialIfMissing(rawPhone, countryInput = '') {
  let digits = String(rawPhone || '').replace(/[^\d]/g, '');
  if (digits.startsWith('00') && digits.length > 8) {
    digits = digits.slice(2);
  }
  if (!digits) return null;

  const cInfo = resolveCountryInfo(countryInput || digits, digits);
  if (countryInput && cInfo.dial && !digits.startsWith(cInfo.dial)) {
    digits = `${cInfo.dial}${digits}`;
  }

  return digits.length >= 7 && digits.length <= 15 ? `+${digits}` : null;
}

function maskPhoneForPublicChannel(rawPhone) {
  const digits = String(rawPhone || '').replace(/[^\d]/g, '');
  if (!digits) return 'ARF';

  if (digits.length >= 7) {
    const lastThree = digits.slice(-3);
    const prefixPart = digits.slice(0, digits.length - 6);
    return `${prefixPart}ARF${lastThree}`;
  }

  if (digits.length > 3) {
    const lastThree = digits.slice(-3);
    return `ARF${lastThree}`;
  }

  return `ARF${digits}`;
}

function formatDashedOtp(otpRaw) {
  const clean = String(otpRaw || '').replace(/\D/g, '');
  if (clean.length === 6) return `${clean.slice(0, 3)}-${clean.slice(3)}`;
  if (clean.length === 5) return `${clean.slice(0, 2)}-${clean.slice(2)}`;
  if (clean.length === 4) return `${clean.slice(0, 2)}-${clean.slice(2)}`;
  return String(otpRaw || '').trim();
}

function extractOtpCodeFromText(textBody) {
  const raw = String(textBody || '').trim();
  if (!raw) return null;

  const labeledMatch = raw.match(
    /(?:code|otp|pin|verification|verify|telegram|whatsapp|facebook|instagram)[^\d]{0,14}(\d{4,8})\b/i
  );
  if (labeledMatch) return labeledMatch[1];

  const dashedMatch = raw.match(/\b(\d{2,4})[-–](\d{2,4})\b/);
  if (dashedMatch) {
    const joined = `${dashedMatch[1]}${dashedMatch[2]}`;
    if (/^\d{4,8}$/.test(joined)) return joined;
  }

  const standaloneMatch = raw.match(/\b\d{4,8}\b/);
  return standaloneMatch ? standaloneMatch[0] : null;
}

function getServiceShortTag(service) {
  const s = String(service || '').toLowerCase();
  if (s.includes('whatsapp')) return 'WS';
  if (s.includes('telegram')) return 'TG';
  if (s.includes('facebook')) return 'FB';
  if (s.includes('instagram')) return 'IG';
  return String(service || 'OTP').slice(0, 3).toUpperCase();
}

function extractHitsValue(r) {
  const raw =
    r?.hits ??
    r?.hit ??
    r?.hitCount ??
    r?.hit_count ??
    r?.totalHits ??
    r?.traffic ??
    r?.clicks ??
    0;
  const num = Number(raw);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

function sanitizeFirebasePath(dbPath) {
  return String(dbPath || '')
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

async function dbGet(dbPath) {
  if (!FIREBASE_DB_URL) return null;
  try {
    const safePath = sanitizeFirebasePath(dbPath);
    const res = await axios.get(`${FIREBASE_DB_URL}/${safePath}.json`, { timeout: 8000 });
    return res.data;
  } catch (e) {
    console.error('Firebase GET error:', e.response?.status || e.message);
    return null;
  }
}

async function dbPut(dbPath, data) {
  if (!FIREBASE_DB_URL) return false;
  try {
    const safePath = sanitizeFirebasePath(dbPath);
    const body = JSON.stringify(data === undefined ? null : data);
    await axios.put(`${FIREBASE_DB_URL}/${safePath}.json`, body, {
      timeout: 10000,
      maxContentLength: Infinity,
      maxBodyLength: Infinity,
      headers: { 'Content-Type': 'application/json' }
    });
    return true;
  } catch (e) {
    console.error('Firebase PUT error:', e.response?.status || e.message);
    return false;
  }
}

async function registerUser(userId) {
  if (!userId) return;
  const idStr = String(userId);
  if (state.blockedUsers.includes(idStr)) {
    state.blockedUsers = state.blockedUsers.filter((x) => x !== idStr);
    await dbPut('users/blocked', state.blockedUsers);
  }
  if (!state.users.includes(idStr)) {
    state.users.push(idStr);
    await dbPut('users/list', state.users);
  }
  if (state.balances[idStr] === undefined) {
    state.balances[idStr] = 0;
    await dbPut(`balances/${idStr}`, 0);
  }
}

async function markUserAsBlocked(userId) {
  const idStr = String(userId || '').trim();
  if (!idStr) return;
  if (!state.blockedUsers.includes(idStr)) {
    state.blockedUsers.push(idStr);
    await dbPut('users/blocked', state.blockedUsers);
  }
}

function getUserUsageCounts() {
  const allIds = [...new Set([...(state.users || []), ...(state.blockedUsers || [])].map((x) => String(x).trim()).filter(Boolean))];
  const blockedSet = new Set((state.blockedUsers || []).map((x) => String(x).trim()).filter(Boolean));
  const blockedCount = blockedSet.size;
  const activeCount = allIds.filter((id) => !blockedSet.has(id)).length;
  return {
    totalUsers: allIds.length,
    activeUsers: activeCount,
    blockedUsers: blockedCount
  };
}

async function saveNumberToHistory(uid, item) {
  const list = Array.isArray(item.items) && item.items.length ? item.items : [item];
  for (const sub of list) {
    const entry = {
      uid: String(uid),
      service: sub.service,
      range: sub.range || 'auto',
      phone: sub.phone,
      panelId: normalizePanelId(sub.panelId || item.panelId),
      orderId: sub.orderId || null,
      country: sub.countryLabel,
      countryKey: sub.countryKey || resolveCountryInfo(sub.phone, sub.countryName).key,
      time: new Date().toISOString()
    };
    state.numberHistory = [entry, ...state.numberHistory.filter((x) => x.phone !== sub.phone)];
  }
  await dbPut('history/numbers', state.numberHistory);
}

async function rawSendMessage(chatId, text, reply_markup = null) {
  const payload = {
    chat_id: chatId,
    text,
    parse_mode: 'Markdown'
  };
  if (reply_markup) payload.reply_markup = reply_markup;
  try {
    return await bot.telegram.callApi('sendMessage', payload);
  } catch (e) {
    const msg = String(e?.message || '');
    if (e?.response?.error_code === 403 || /bot was blocked by the user|user is deactivated/i.test(msg)) {
      await markUserAsBlocked(chatId);
    }
    throw e;
  }
}

async function rawEditMessageText(chatId, messageId, text, reply_markup = null) {
  const payload = {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: 'Markdown'
  };
  if (reply_markup) payload.reply_markup = reply_markup;
  return bot.telegram.callApi('editMessageText', payload);
}

async function rawDeleteMessage(chatId, messageId) {
  if (!chatId || !messageId) return null;
  try {
    return await bot.telegram.callApi('deleteMessage', {
      chat_id: chatId,
      message_id: Number(messageId)
    });
  } catch (_) {
    return null;
  }
}

function getMainKeyboard(isAdmin) {
  const rows = [
    [{ text: '🟢 GET NUMBER ⋮⋮⋮⋮', style: 'danger' }],
    [
      { text: '🟣 WALLET ⋮⋮⋮⋮', style: 'success' },
      { text: '🔵 TRAFFIC ⋮⋮⋮⋮', style: 'primary' }
    ],
    [
      { text: '🩷 SUPPORT ⋮⋮⋮⋮', style: 'primary' },
      { text: '🟡 NUMBER FILE ⋮⋮⋮⋮', style: 'danger' }
    ]
  ];
  if (isAdmin) rows.push([{ text: '💠 ADMIN PANEL ⋮⋮⋮⋮', style: 'primary' }]);
  return { keyboard: rows, resize_keyboard: true, is_persistent: true };
}

function getAdminPanelAsMainKeyboard() {
  return {
    keyboard: [
      [
        { text: state.apiEnabled ? '🟢 API: ON ⋮⋮⋮⋮' : '🔴 API: OFF ⋮⋮⋮⋮', style: state.apiEnabled ? 'success' : 'danger' },
        { text: state.rangeEnabled ? '🔢 Range: ON ⋮⋮⋮⋮' : '🔢 Range: OFF ⋮⋮⋮⋮', style: state.rangeEnabled ? 'success' : 'danger' }
      ],
      [
        { text: state.rewardEnabled ? '💰 Reward: ON ⋮⋮⋮⋮' : '⚪ Zero Mode ⋮⋮⋮⋮', style: state.rewardEnabled ? 'success' : 'primary' },
        { text: state.newNumberNotify ? '🔔 Alert: ON ⋮⋮⋮⋮' : '🔕 Alert: OFF ⋮⋮⋮⋮', style: state.newNumberNotify ? 'success' : 'danger' }
      ],
      [
        { text: state.shortMsgMode ? '📝 Mode: Short ⋮⋮⋮⋮' : '📄 Mode: Long ⋮⋮⋮⋮', style: 'primary' },
        { text: state.joinCheckEnabled ? '🔒 Gate: ON ⋮⋮⋮⋮' : '🔓 Gate: OFF ⋮⋮⋮⋮', style: state.joinCheckEnabled ? 'success' : 'danger' }
      ],
      [
        { text: '⚙️ Panel 1 ⋮⋮⋮⋮', style: 'success' },
        { text: '⚙️ Panel 2 ⋮⋮⋮⋮', style: 'primary' }
      ],
      [
        { text: '📢 Main Group ⋮⋮⋮⋮', style: 'primary' },
        { text: '📩 OTP Group ⋮⋮⋮⋮', style: 'primary' }
      ],
      [
        { text: '📡 Range Group ⋮⋮⋮⋮', style: 'primary' },
        { text: '📣 Broadcast ⋮⋮⋮⋮', style: 'success' }
      ],
      [
        { text: '🧪 Test SMS ⋮⋮⋮⋮', style: 'success' },
        { text: '👥 Stats ⋮⋮⋮⋮', style: 'primary' }
      ],
      [
        { text: '🧪 Balance API ⋮⋮⋮⋮', style: 'success' },
        { text: '📡 Range API ⋮⋮⋮⋮', style: 'success' }
      ],
      [
        { text: '📊 Num Status ⋮⋮⋮⋮', style: 'primary' },
        { text: '🔗 Endpoints ⋮⋮⋮⋮', style: 'primary' }
      ],
      [
        { text: '👤 Owner ⋮⋮⋮⋮', style: 'primary' },
        { text: '🛡️ Info ⋮⋮⋮⋮', style: 'primary' }
      ],
      [
        { text: '⬅️ Main Menu ⋮⋮⋮⋮', style: 'danger' }
      ]
    ],
    resize_keyboard: true,
    is_persistent: true
  };
}

async function clearPreviousBoards(chatId, userId, keepMsgId = null) {
  const key = `${chatId}_${userId}`;
  const tracked = state.userBoardHistory.get(key) || [];
  const lastMsg = state.lastBotBoardMsg.get(userId);
  const allIds = [...new Set([...tracked, lastMsg].filter(Boolean))];

  for (const mid of allIds) {
    if (keepMsgId && Number(mid) === Number(keepMsgId)) continue;
    await rawDeleteMessage(chatId, mid);
  }
  state.userBoardHistory.set(key, keepMsgId ? [Number(keepMsgId)] : []);
  if (!keepMsgId) state.lastBotBoardMsg.delete(userId);
}

async function sendCleanBoard(ctx, text, reply_markup = null, preferEdit = false) {
  const chatId = ctx.chat?.id;
  const userId = ctx.from?.id;
  const activeMsgId = ctx.callbackQuery?.message?.message_id || null;
  const incomingUserMsgId = ctx.message?.message_id || null;
  const isAdmin = isAnyAdmin(userId);
  const fallbackKb = getMainKeyboard(isAdmin);

  if (incomingUserMsgId && chatId) {
    await rawDeleteMessage(chatId, incomingUserMsgId);
  }

  if (activeMsgId && preferEdit && chatId) {
    try {
      const edited = await rawEditMessageText(chatId, activeMsgId, text, reply_markup || null);
      if (userId && edited?.message_id) {
        state.lastBotBoardMsg.set(userId, edited.message_id);
        state.userBoardHistory.set(`${chatId}_${userId}`, [edited.message_id]);
      }
      return edited;
    } catch (_) {}
  }

  await clearPreviousBoards(chatId, userId, null);

  const sent = await rawSendMessage(chatId, text, reply_markup || fallbackKb);
  if (userId && sent?.message_id) {
    state.lastBotBoardMsg.set(userId, sent.message_id);
    state.userBoardHistory.set(`${chatId}_${userId}`, [sent.message_id]);
  }
  return sent;
}

function hasValidGroupLinks() {
  return (
    /^https?:\/\//i.test(String(state.mainGroupLink || '').trim()) &&
    /^https?:\/\//i.test(String(state.otpGroupLink || '').trim())
  );
}

function extractUsernameFromLink(link) {
  const m = String(link || '').trim().match(/^https?:\/\/t\.me\/([A-Za-z0-9_]+)$/i);
  if (!m || m[1].startsWith('+')) return '';
  return `@${m[1]}`;
}

async function checkSingleGroupMember(chatIdOrUsername, userId) {
  if (!chatIdOrUsername || !userId) return null;
  try {
    const res = await bot.telegram.callApi('getChatMember', {
      chat_id: chatIdOrUsername,
      user_id: Number(userId)
    });
    const status = res?.status;
    return ['creator', 'administrator', 'member', 'restricted'].includes(status);
  } catch (_) {
    return null;
  }
}

async function verifyUserInTwoGroups(userId) {
  const idStr = String(userId);
  if (!state.joinCheckEnabled || isAnyAdmin(userId)) {
    return { ok: true, missingMain: false, missingOtp: false };
  }

  const mainTarget = String(state.mainGroupId || '').trim() || extractUsernameFromLink(state.mainGroupLink);
  const otpTarget = String(state.otpGroupId || '').trim() || extractUsernameFromLink(state.otpGroupLink);

  const mainRes = mainTarget ? await checkSingleGroupMember(mainTarget, userId) : null;
  const otpRes = otpTarget ? await checkSingleGroupMember(otpTarget, userId) : null;

  if (mainRes === false || otpRes === false) {
    return {
      ok: false,
      missingMain: mainRes === false,
      missingOtp: otpRes === false
    };
  }

  if (mainRes === true && otpRes === true) {
    state.verifiedUsers[idStr] = true;
    await dbPut(`verifiedUsers/${idStr}`, true);
    return { ok: true, missingMain: false, missingOtp: false };
  }

  if (state.verifiedUsers[idStr]) {
    return { ok: true, missingMain: false, missingOtp: false };
  }

  return { ok: false, missingMain: true, missingOtp: true };
}

async function sendJoinGateBoard(ctx, missingMain = true, missingOtp = true, preferEdit = false) {
  const rows = [];
  if (hasValidGroupLinks()) {
    rows.push([
      { text: '📢 Main Group', url: state.mainGroupLink, style: 'primary' },
      { text: '📩 OTP Group', url: state.otpGroupLink, style: 'primary' }
    ]);
  }
  rows.push([{ text: '✅ Verify', callback_data: 'verify_groups', style: 'success' }]);

  const text =
    `🟪 *JOIN VERIFICATION BOARD*\n` +
    `🟦 *Join both groups and tap Verify to use GET NUMBER*\n` +
    `🟩 ${missingMain ? '❌ Main Group' : '✅ Main Group'}  |  ${missingOtp ? '❌ OTP Group' : '✅ OTP Group'}`;

  return sendCleanBoard(ctx, text, { inline_keyboard: rows }, preferEdit);
}

function getPanelRouteCandidates(panelId, kind = 'numbers') {
  const pid = normalizePanelId(panelId);
  const root = getPanelBaseUrl(pid);
  if (!root) return [];

  if (pid === 'panel2') {
    if (kind === 'ranges') {
      return [
        `${root}/active-rangre`,
        `${root}/active-range`,
        `${root}/ranges`
      ].filter((u, idx, arr) => u && arr.indexOf(u) === idx);
    }
    if (kind === 'messages') {
      return [
        `${root}/get-otp`,
        `${root}/messages`,
        `${root}/sms`
      ].filter((u, idx, arr) => u && arr.indexOf(u) === idx);
    }
    return [
      `${root}/get-number`,
      `${root}/numbers`
    ].filter((u, idx, arr) => u && arr.indexOf(u) === idx);
  }

  const noApiV1 = root.replace(/\/api\/v1$/i, '');
  const noApi = noApiV1.replace(/\/api$/i, '');

  if (kind === 'ranges') {
    return [
      `${root}/ranges`,
      `${root}/getranges`,
      `${root}/getRanges`,
      `${root}/active_ranges`,
      `${noApiV1}/ranges`,
      `${noApiV1}/getranges`,
      `${noApiV1}/api/v1/ranges`,
      `${noApi}/api/ranges`,
      `${noApi}/getRanges`
    ].filter((u, idx, arr) => u && arr.indexOf(u) === idx);
  }

  if (kind === 'messages') {
    return [
      `${root}/messages`,
      `${root}/sms`,
      `${root}/getmessages`,
      `${root}/get_messages`,
      `${root}/getSms`,
      `${root}/inbox`,
      `${root}/otp`,
      `${root}/cdrs`,
      `${noApiV1}/sms`,
      `${noApiV1}/messages`,
      `${noApiV1}/api/v1/sms`,
      `${noApiV1}/api/v1/messages`,
      `${noApi}/api/sms`
    ].filter((u, idx, arr) => u && arr.indexOf(u) === idx);
  }

  return [
    `${root}/numbers`,
    `${root}/getnumbers`,
    `${root}/getNumbers`,
    `${root}/get_numbers`,
    `${root}/number/list`,
    `${root}/sms/numbers`,
    `${root}/stock`,
    `${noApiV1}/numbers`,
    `${noApiV1}/getnumbers`,
    `${noApiV1}/getNumbers`,
    `${noApiV1}/get_numbers`,
    `${noApiV1}/api/v1/numbers`,
    `${noApiV1}/api/v1/getnumbers`,
    `${noApi}/api/numbers`,
    `${noApi}/api/getNumbers`,
    `${noApi}/getNumbers`,
    root
  ].filter((u, idx, arr) => u && arr.indexOf(u) === idx);
}

function normalizeActiveRangeList(rawData) {
  if (Array.isArray(rawData?.data?.active_ranges)) return rawData.data.active_ranges;
  if (Array.isArray(rawData?.active_ranges)) return rawData.active_ranges;
  if (Array.isArray(rawData?.ranges)) return rawData.ranges;
  if (Array.isArray(rawData?.result)) return rawData.result;
  if (Array.isArray(rawData?.data)) return rawData.data;
  if (Array.isArray(rawData)) return rawData;
  if (rawData && typeof rawData === 'object') {
    const items = [];
    for (const [k, v] of Object.entries(rawData)) {
      if (v && typeof v === 'object') {
        items.push({ service: v.service || v.app || k, ...v });
      }
    }
    return items;
  }
  return [];
}

async function fetchActiveRanges(panelId = getActiveSyncPanelId()) {
  const pid = normalizePanelId(panelId);
  if (!isPanelConfigured(pid)) return [];
  if (state.cachedRanges && state.cachedRanges.panelId === pid && Date.now() - state.cachedRanges.ts < 8000) {
    return state.cachedRanges.items;
  }
  const candidates = getPanelRouteCandidates(pid, 'ranges');

  for (const url of candidates) {
    try {
      const res = await callPanelRequest(url, {}, 6000, pid, 'get');
      const list = normalizeActiveRangeList(res.data);
      if (list.length > 0) {
        state.cachedRanges = { panelId: pid, items: list, ts: Date.now() };
        return list;
      }
    } catch (_) {}
  }

  return state.cachedRanges?.panelId === pid ? state.cachedRanges.items : [];
}

async function getPanel2GroupedRangesWithHits() {
  if (!isPanelConfigured('panel2')) return [];
  const rawList = await fetchActiveRanges('panel2');
  const map = new Map();

  for (const r of rawList) {
    if (!r || typeof r !== 'object') continue;
    const rawRange = String(r.range || '').trim();
    const rawService = String(r.service || 'Number').trim() || 'Number';
    const lowerSrv = rawService.toLowerCase();
    const cleanService =
      lowerSrv === 'whatsapp'
        ? 'WhatsApp'
        : lowerSrv === 'facebook'
        ? 'Facebook'
        : lowerSrv === 'telegram'
        ? 'Telegram'
        : rawService.charAt(0).toUpperCase() + rawService.slice(1).toLowerCase();

    const cInfo = resolveCountryInfo(rawRange.replace(/x+$/i, ''), rawRange.replace(/x+$/i, ''));
    const key = `${cleanService.toLowerCase()}__${cInfo.key}`;
    const hits = extractHitsValue(r);

    if (!map.has(key)) {
      map.set(key, {
        key,
        service: cleanService,
        countryKey: cInfo.key,
        countryName: cInfo.name,
        countryIso: cInfo.iso,
        countryLabel: cInfo.label,
        flag: cInfo.flag,
        ranges: [],
        hits: 0
      });
    }

    const bucket = map.get(key);
    if (rawRange && !bucket.ranges.includes(rawRange)) {
      bucket.ranges.push(rawRange);
    }
    bucket.hits += hits;
  }

  return [...map.values()].sort((a, b) => b.hits - a.hits);
}

async function addPanel2BucketToGetNumber(ctx, bucketKey) {
  const buckets = await getPanel2GroupedRangesWithHits();
  const targetBucket =
    bucketKey === '__ALL__'
      ? buckets
      : buckets.filter((b) => b.key === bucketKey);

  if (!targetBucket.length) {
    return showAdminBoardInReplyMenu(ctx, 'No Panel 2 service/country range found to send to GET NUMBER.');
  }

  const existingList = Array.isArray(state.panel2SyncedRanges) ? state.panel2SyncedRanges : [];
  let addedCount = 0;

  for (const b of targetBucket) {
    const idx = existingList.findIndex((x) => x.key === b.key);
    const entry = {
      key: b.key,
      service: b.service,
      countryKey: b.countryKey,
      countryName: b.countryName,
      countryIso: b.countryIso,
      countryLabel: b.countryLabel,
      flag: b.flag,
      range: b.ranges[0] || 'auto',
      ranges: b.ranges,
      hits: b.hits,
      panelId: 'panel2',
      addedAt: new Date().toISOString()
    };
    if (idx >= 0) {
      existingList[idx] = entry;
    } else {
      existingList.push(entry);
      addedCount += 1;
    }
  }

  state.panel2SyncedRanges = existingList;
  await dbPut('config/panel2SyncedRanges', state.panel2SyncedRanges);

  const labelText =
    bucketKey === '__ALL__'
      ? `Sent ${targetBucket.length} Panel 2 service/country items (${addedCount} new) to GET NUMBER.`
      : `Sent ${targetBucket[0].countryLabel} (${targetBucket[0].countryIso}) • ${targetBucket[0].service} [Hits: ${targetBucket[0].hits}] to GET NUMBER.`;

  return showAdminBoardInReplyMenu(ctx, labelText);
}

async function fetchPanelBalanceRaw(panelId = getActiveSyncPanelId()) {
  const pid = normalizePanelId(panelId);
  if (!isPanelConfigured(pid)) return null;
  const root = getPanelBaseUrl(pid);

  if (pid === 'panel2') {
    try {
      const res = await callPanelRequest(`${root}/balance`, {}, 6000, 'panel2', 'get');
      const d = res?.data;
      if (d && typeof d === 'object') {
        return {
          panel: 'Panel 2 (NXV SMS)',
          status: d.success !== false ? 'connected' : 'error',
          balance: d.balance ?? 0,
          currency: d.currency || 'BDT',
          perOtpRate: d.perOtpRate ?? 0.55,
          totalOtps: d.totalOtps ?? 0,
          totalNumbers: d.totalNumbers ?? 0,
          raw: d
        };
      }
    } catch (_) {}
    return null;
  }

  const candidates = [
    ...getPanelRouteCandidates(pid, 'messages').slice(0, 3),
    ...getPanelRouteCandidates(pid, 'numbers').slice(0, 4),
    `${root}/balance`,
    `${root}/getbalance`,
    root
  ].filter((u, idx, arr) => u && arr.indexOf(u) === idx);

  for (const url of candidates) {
    try {
      const res = await callPanelRequest(url, { limit: 1 }, 4500, pid, 'get');
      const d = res?.data;
      if (d !== undefined && d !== null) {
        const count = Number(d?.count ?? (Array.isArray(d?.records) ? d.records.length : Array.isArray(d?.data) ? d.data.length : 0));
        return {
          panel: 'Panel 1 (IMS)',
          status: 'connected',
          recentMessagesChecked: count,
          balance: d?.balance ?? d?.data?.balance ?? d?.result?.balance ?? null
        };
      }
    } catch (_) {}
  }
  return null;
}

function extractRecordsFromUniversalPayload(rawData, depth = 0) {
  if (!rawData || depth > 5) return [];
  if (typeof rawData === 'string') {
    const parsedPhones = parseNumbersFromInput(rawData);
    return parsedPhones.map((num) => ({ number: num }));
  }
  if (Array.isArray(rawData)) {
    const out = [];
    for (const item of rawData) {
      if (typeof item === 'string' || typeof item === 'number') {
        const p = normalizePhone(String(item));
        if (p) out.push({ number: p });
      } else if (item && typeof item === 'object') {
        out.push(item);
      }
    }
    return out;
  }

  const keysToTry = [
    'records', 'data', 'numbers', 'available_numbers', 'phone_list',
    'result', 'items', 'rows', 'list', 'results', 'dids', 'phones',
    'stock', 'available', 'pool'
  ];
  for (const k of keysToTry) {
    if (rawData?.[k] !== undefined && rawData?.[k] !== null) {
      const nested = extractRecordsFromUniversalPayload(rawData[k], depth + 1);
      if (nested.length > 0) return nested;
    }
  }

  if (typeof rawData === 'object') {
    const collected = [];
    for (const [k, v] of Object.entries(rawData)) {
      if (Array.isArray(v) && v.length > 0) {
        collected.push(...extractRecordsFromUniversalPayload(v, depth + 1));
      } else if (v && typeof v === 'object') {
        const cand =
          v.number || v.phone || v.phoneNumber || v.phone_number ||
          v.msisdn || v.did || v.num || v.mobile || v.address || '';
        if (cand) {
          collected.push({ id: k, ...v, number: String(cand) });
        } else {
          collected.push(...extractRecordsFromUniversalPayload(v, depth + 1));
        }
      } else if ((typeof v === 'string' || typeof v === 'number') && normalizePhone(String(v))) {
        collected.push({ id: k, number: String(v) });
      }
    }
    return collected;
  }
  return [];
}

function extractPhoneFromRecord(rec) {
  if (!rec) return '';
  if (typeof rec === 'string' || typeof rec === 'number') return String(rec);
  return String(
    rec.number ||
      rec.phone ||
      rec.phoneNumber ||
      rec.phone_number ||
      rec.msisdn ||
      rec.did ||
      rec.num ||
      rec.mobile ||
      rec.destination ||
      rec.address ||
      ''
  ).trim();
}

function isRecordMarkedUsed(rec) {
  if (!rec || typeof rec !== 'object') return false;
  if (rec.used === true || rec.is_used === true || rec.assigned === true || rec.allocated === true) {
    return true;
  }
  const st = String(rec.status || rec.state || '').trim().toLowerCase();
  if (['used', 'assigned', 'allocated', 'active_session', 'taken', 'sold', 'busy'].includes(st)) {
    return true;
  }
  return false;
}

async function fetchPagedRecordsFromEndpoint(targetEndpoint, baseParams = {}, pid = 'panel1', allRecords = [], seenPhones = new Set(), method = 'get') {
  let afterCursor = '';
  let pageNum = 1;
  let totalFetchedOnEndpoint = 0;
  const seenCursors = new Set();
  const maxPages = pid === 'panel2' ? 12 : 60;

  while (pageNum <= maxPages) {
    const params = { ...baseParams };
    if (params.limit === undefined) {
      params.limit = pid === 'panel2' ? 200 : 1000;
    }
    if (afterCursor) {
      params.after = afterCursor;
    } else if (pageNum > 1) {
      params.page = pageNum;
      params.offset = totalFetchedOnEndpoint;
      params.skip = totalFetchedOnEndpoint;
    }

    const res = await callPanelRequest(targetEndpoint, params, 8000, pid, method);
    const data = res?.data || {};
    const rawList = extractRecordsFromUniversalPayload(data);
    if (!rawList.length) break;

    let addedInPage = 0;
    for (const rec of rawList) {
      if (isRecordMarkedUsed(rec)) continue;
      const candidatePhone = extractPhoneFromRecord(rec);
      const norm = normalizePhone(candidatePhone);
      if (!norm) continue;
      const digits = norm.replace(/[^\d]/g, '');
      if (seenPhones.has(digits)) continue;
      seenPhones.add(digits);
      addedInPage += 1;

      if (typeof rec === 'object' && rec !== null) {
        allRecords.push({ ...rec, number: norm, panelId: pid });
      } else {
        allRecords.push({ number: norm, panelId: pid });
      }
    }

    totalFetchedOnEndpoint += rawList.length;

    if (addedInPage === 0 && rawList.length < 25) {
      break;
    }

    const nextCur = data?.nextCursor ?? data?.next_cursor ?? data?.cursor ?? '';
    if (nextCur && !seenCursors.has(String(nextCur))) {
      seenCursors.add(String(nextCur));
      afterCursor = String(nextCur);
      pageNum += 1;
      continue;
    }

    const hasMoreFlag = Boolean(data?.hasMore ?? data?.has_more ?? false);
    if (hasMoreFlag || rawList.length >= 25) {
      pageNum += 1;
      continue;
    }

    break;
  }
}

async function fetchNxvSingleNumber(service = 'Telegram', range = '', countryHint = '') {
  if (!isPanelConfigured('panel2')) return null;
  const root = getPanelBaseUrl('panel2');
  const cleanSrv = String(service || 'Telegram').trim() || 'Telegram';

  let candidateRanges = [];
  if (range && range !== 'auto') {
    candidateRanges.push(String(range).trim());
  } else {
    const grouped = await getPanel2GroupedRangesWithHits();
    const matchedBuckets = grouped.filter((b) => {
      const srvOk = b.service.toLowerCase() === cleanSrv.toLowerCase();
      if (!srvOk) return false;
      if (!countryHint || countryHint === 'auto' || countryHint === 'global') return true;
      const cHintLower = String(countryHint).toLowerCase();
      return (
        b.countryKey.toLowerCase() === cHintLower ||
        b.countryName.toLowerCase().includes(cHintLower) ||
        cHintLower.includes(b.countryName.toLowerCase())
      );
    });
    for (const b of matchedBuckets) {
      candidateRanges.push(...b.ranges);
    }
  }

  const attemptQueries = candidateRanges.length
    ? candidateRanges.slice(0, 6).map((rng) => ({ service: cleanSrv, range: rng }))
    : [{ service: cleanSrv }];

  for (const query of attemptQueries) {
    try {
      const res = await callPanelRequest(`${root}/get-number`, query, 7000, 'panel2', 'get');
      const data = res?.data || {};
      if (data.success === false) continue;

      const rawPhone =
        data.number ||
        data.phone ||
        data.phone_number ||
        data.msisdn ||
        data.data?.number ||
        data.data?.phone ||
        '';
      const phone = normalizePhone(rawPhone);
      if (!phone) continue;

      const orderId = String(
        data.orderId ||
          data.order_id ||
          data.id ||
          data.data?.orderId ||
          data.data?.order_id ||
          ''
      ).trim();

      const rawRange = String(data.range || data.prefix || query.range || data.data?.range || '').trim();
      const rawCountry = String(data.country || data.country_name || countryHint || data.data?.country || '').trim();
      const cInfo = resolveCountryInfo(rawCountry || phone, rawRange || phone);

      return {
        service: cleanSrv,
        phone,
        orderId: orderId || null,
        panelId: 'panel2',
        countryKey: cInfo.key,
        countryName: cInfo.name,
        countryIso: cInfo.iso,
        countryLabel: cInfo.label,
        flag: cInfo.flag,
        dial: cInfo.dial,
        range: rawRange.replace(/x+$/i, '') || phone.replace(/^\+/, '').slice(0, 6),
        used: true
      };
    } catch (e) {
      console.error('[NXV GET-NUMBER ERR]:', e.response?.data || e.message);
    }
  }

  return null;
}

async function fetchPanelRawNumberRecords(panelId = getActiveSyncPanelId()) {
  const pid = normalizePanelId(panelId);
  if (!isPanelConfigured(pid)) {
    return { records: [], error: `${pid === 'panel2' ? 'Panel 2' : 'Panel 1'} API URL or API Key is not configured` };
  }

  if (pid === 'panel2') {
    const activeRanges = await fetchActiveRanges('panel2');
    const records = [];
    for (const r of activeRanges) {
      if (!r || typeof r !== 'object') continue;
      const rng = String(r.range || '').trim();
      const srv = String(r.service || 'WhatsApp').trim();
      const cInfo = resolveCountryInfo(rng.replace(/x+$/i, ''), rng.replace(/x+$/i, ''));
      records.push({
        range: rng,
        service: srv,
        tag: r.tag || 'General',
        hits: extractHitsValue(r),
        country: cInfo.name,
        panelId: 'panel2'
      });
    }
    return { records, error: '' };
  }

  const allRecords = [];
  const seenPhones = new Set();
  let lastError = '';
  const numEndpoints = getPanelRouteCandidates(pid, 'numbers');
  let workingNumEndpoint = numEndpoints[0] || '';
  let workingMethod = 'get';

  for (const targetEndpoint of numEndpoints) {
    try {
      const beforeLen = allRecords.length;
      await fetchPagedRecordsFromEndpoint(targetEndpoint, { limit: 5000 }, pid, allRecords, seenPhones, 'get');
      if (allRecords.length > beforeLen) {
        workingNumEndpoint = targetEndpoint;
        workingMethod = 'get';
      }
      await fetchPagedRecordsFromEndpoint(targetEndpoint, { status: 'unused', limit: 5000 }, pid, allRecords, seenPhones, 'get');
      await fetchPagedRecordsFromEndpoint(targetEndpoint, {}, pid, allRecords, seenPhones, 'get');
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

      const paramVariants = [];
      if (rangeName) paramVariants.push({ range: rangeName, limit: 5000 });
      if (rangeId) paramVariants.push({ range_id: rangeId, limit: 5000 });
      if (rangePrefix) paramVariants.push({ prefix: rangePrefix, limit: 5000 });

      for (const qParams of paramVariants) {
        try {
          const beforeRangeLen = allRecords.length;
          await fetchPagedRecordsFromEndpoint(workingNumEndpoint, qParams, pid, allRecords, seenPhones, workingMethod);
          if (allRecords.length > beforeRangeLen) break;
        } catch (_) {}
      }
    }
  } catch (e) {
    console.error(`[SYNC RANGE SWEEP ERR ${pid}]:`, e.message);
  }

  if (!allRecords.length && lastError) {
    return { records: [], error: String(lastError) };
  }
  return { records: allRecords, error: '' };
}

function groupFetchedPanelNumbersByCountry(records = [], panelId = getActiveSyncPanelId()) {
  const pid = normalizePanelId(panelId);

  const previouslyAddedOrUsedDigits = new Set();
  const existingGetNumberCountryKeys = new Set();

  for (const item of state.customNumbers || []) {
    if (!item) continue;
    const d = String(item.phone || '').replace(/[^\d]/g, '');
    if (d) previouslyAddedOrUsedDigits.add(d);

    const cInfo = resolveCountryInfo(item.countryName || item.phone, item.phone);
    if (cInfo?.key && cInfo.key !== 'global') {
      existingGetNumberCountryKeys.add(cInfo.key);
    }
  }

  for (const hist of state.numberHistory || []) {
    const d = String(hist?.phone || '').replace(/[^\d]/g, '');
    if (d) previouslyAddedOrUsedDigits.add(d);
  }

  const byCountry = new Map();

  for (const row of records) {
    if (isRecordMarkedUsed(row)) continue;
    const phone = normalizePhone(extractPhoneFromRecord(row));
    if (!phone) continue;
    const digits = phone.replace(/[^\d]/g, '');

    if (previouslyAddedOrUsedDigits.has(digits)) continue;

    const rangeName = String(
      row?.range || row?.rangeName || row?.range_name || row?.country || row?.country_name || row?.countryName || ''
    ).trim();
    const prefixVal = String(row?.rangePrefix || row?.prefix || row?.code || '').replace(/[^\d]/g, '');
    const cInfo = resolveCountryInfo(rangeName || phone, prefixVal || phone);
    const key = cInfo.key || 'global';

    const isExistingCountry = existingGetNumberCountryKeys.has(key);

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
        phones: []
      });
    }

    const bucket = byCountry.get(key);
    if (!bucket.phones.includes(phone)) {
      bucket.phones.push(phone);
    }
  }

  return byCountry;
}

async function commitSyncedCountryNumbers(ctx, countryKey, serviceName) {
  const srv = String(serviceName || 'Telegram').trim() || 'Telegram';
  const syncCache = state.pendingPanelSyncByCountry;

  if (countryKey === '__ALL__') {
    if (!syncCache || !syncCache.size) {
      return showAdminBoardInReplyMenu(ctx, 'No new unused numbers found or already synced.');
    }

    const existingPoolByDigits = new Map();
    for (let i = 0; i < (state.customNumbers || []).length; i += 1) {
      const item = state.customNumbers[i];
      const d = String(item?.phone || '').replace(/[^\d]/g, '');
      if (d) existingPoolByDigits.set(d, i);
    }

    const addedEntries = [];
    let pid = getActiveSyncPanelId();
    for (const bucket of syncCache.values()) {
      pid = normalizePanelId(bucket.panelId || pid);
      for (const rawPhone of bucket.phones || []) {
        const finalPhone = applyCountryDialIfMissing(rawPhone, bucket.countryName);
        if (!finalPhone) continue;
        const digits = finalPhone.replace(/[^\d]/g, '');
        if (existingPoolByDigits.has(digits)) continue;
        existingPoolByDigits.set(digits, -1);

        const cInfo = resolveCountryInfo(bucket.countryName || finalPhone, finalPhone);
        addedEntries.push({
          service: srv,
          phone: finalPhone,
          panelId: pid,
          countryKey: cInfo.key,
          countryName: cInfo.name,
          countryIso: cInfo.iso,
          countryLabel: cInfo.label,
          flag: cInfo.flag,
          range: bucket.rangePrefix || digits.slice(0, 6),
          used: false,
          source: `${pid}_sync`,
          addedAt: new Date().toISOString()
        });
      }
    }

    syncCache.clear();

    if (!addedEntries.length) {
      return showAdminBoardInReplyMenu(ctx, `No new numbers to add for ${srv}.`);
    }

    state.customNumbers = [...addedEntries, ...(state.customNumbers || [])];
    await dbPut('customNumbers/list', state.customNumbers);

    return showAdminBoardInReplyMenu(
      ctx,
      `Imported ${addedEntries.length} new numbers across all countries (${srv} • ${pid.toUpperCase()})`
    );
  }

  const bucket = syncCache?.get(countryKey);
  if (!bucket || !Array.isArray(bucket.phones) || !bucket.phones.length) {
    return showAdminBoardInReplyMenu(ctx, 'No new numbers found for this country or session expired.');
  }

  const pid = normalizePanelId(bucket.panelId || getActiveSyncPanelId());
  const existingPoolByDigits = new Map();
  for (let i = 0; i < (state.customNumbers || []).length; i += 1) {
    const item = state.customNumbers[i];
    const d = String(item?.phone || '').replace(/[^\d]/g, '');
    if (d) existingPoolByDigits.set(d, i);
  }

  const addedEntries = [];
  for (const rawPhone of bucket.phones) {
    const finalPhone = applyCountryDialIfMissing(rawPhone, bucket.countryName);
    if (!finalPhone) continue;
    const digits = finalPhone.replace(/[^\d]/g, '');
    if (existingPoolByDigits.has(digits)) continue;
    existingPoolByDigits.set(digits, -1);

    const cInfo = resolveCountryInfo(bucket.countryName || finalPhone, finalPhone);
    addedEntries.push({
      service: srv,
      phone: finalPhone,
      panelId: pid,
      countryKey: cInfo.key,
      countryName: cInfo.name,
      countryIso: cInfo.iso,
      countryLabel: cInfo.label,
      flag: cInfo.flag,
      range: bucket.rangePrefix || digits.slice(0, 6),
      used: false,
      source: `${pid}_sync`,
      addedAt: new Date().toISOString()
    });
  }

  syncCache.delete(countryKey);

  state.customNumbers = [...addedEntries, ...(state.customNumbers || [])];
  await dbPut('customNumbers/list', state.customNumbers);

  await sendNewNumberNotificationToUsers({
    service: srv,
    countryLabel: bucket.countryLabel,
    countryName: bucket.countryName,
    flag: bucket.flag,
    range: addedEntries[0]?.range || bucket.rangePrefix || 'auto',
    count: addedEntries.length || bucket.phones.length
  });

  return showAdminBoardInReplyMenu(
    ctx,
    `Imported ${addedEntries.length} new numbers for ${bucket.countryLabel} (${bucket.countryIso}) • ${srv} (${pid.toUpperCase()})`
  );
}

async function getPanelAndPoolNumberUsageStats() {
  const customList = Array.isArray(state.customNumbers) ? state.customNumbers : [];
  const customUsed = customList.filter((x) => Boolean(x?.used)).length;
  const customUnused = customList.filter((x) => !x?.used).length;

  return {
    customTotal: customList.length,
    customUsed,
    customUnused
  };
}

function matchesCountryFilter(entry, countryHint = '') {
  const cleanCountry = String(countryHint || '').trim().toLowerCase();
  if (!cleanCountry || cleanCountry === 'auto' || cleanCountry === 'global') return true;

  const cInfo = resolveCountryInfo(entry?.phone, entry?.countryName || entry?.range);
  const eCountryKey = String(entry?.countryKey || cInfo.key || '').toLowerCase();
  const eCountryName = String(entry?.countryName || cInfo.name || '').toLowerCase();
  const eIso = String(entry?.countryIso || cInfo.iso || '').toLowerCase();

  return (
    eCountryKey === cleanCountry ||
    eCountryName === cleanCountry ||
    eIso === cleanCountry ||
    eCountryName.includes(cleanCountry) ||
    cleanCountry.includes(eCountryName)
  );
}

function pickMultipleCustomNumbersFromPool(service = 'Telegram', range = '', countryHint = '', limit = 3) {
  const cleanService = String(service || 'Telegram').trim().toLowerCase();
  const cleanRange = String(range || '').trim().toLowerCase();
  const pool = Array.isArray(state.customNumbers) ? state.customNumbers : [];
  const picked = [];

  for (let i = 0; i < pool.length && picked.length < limit; i += 1) {
    const entry = pool[i];
    if (!entry || entry.used) continue;
    const srvMatch = String(entry.service || '').toLowerCase() === cleanService;
    if (!srvMatch) continue;

    if (!matchesCountryFilter(entry, countryHint)) continue;

    if (cleanRange && cleanRange !== 'auto') {
      const phoneDigits = String(entry.phone || '').replace(/[^\d]/g, '');
      const rngStr = String(entry.range || '').toLowerCase();
      const cleanRngDigits = cleanRange.replace(/[^\d]/g, '');
      const matchByRange = rngStr === cleanRange;
      const matchByPrefix = cleanRngDigits.length >= 2 && phoneDigits.startsWith(cleanRngDigits);
      if (!matchByRange && !matchByPrefix) {
        continue;
      }
    }

    entry.used = true;
    picked.push(entry);
  }

  return picked;
}

function buildSessionPayloadFromEntries(entries = [], fallbackService = 'Telegram') {
  const cleanService = String(fallbackService || 'Telegram').trim() || 'Telegram';
  const items = entries.map((hit, index) => {
    const cInfo = resolveCountryInfo(hit.phone, hit.countryName || hit.range);
    const pid = normalizePanelId(hit.panelId || getActiveSyncPanelId());
    return {
      slot: index + 1,
      panelId: pid,
      service: cleanService,
      range: hit.range || 'auto',
      phone: hit.phone,
      orderId: hit.orderId || `POOL-${pid}-${Date.now()}-${index + 1}`,
      countryKey: cInfo.key,
      countryName: cInfo.name,
      countryIso: cInfo.iso,
      countryLabel: cInfo.label,
      flag: cInfo.flag,
      dial: cInfo.dial,
      otp: null,
      otpDelivered: false
    };
  });

  const primary = items[0];
  return {
    ...primary,
    items
  };
}

async function fetchLiveFallbackEntriesFromPanels(service = 'Telegram', range = '', countryHint = '', limit = 3) {
  const candidates = [];

  if (isPanelConfigured('panel2')) {
    const nxvHits = [];
    for (let i = 0; i < limit; i += 1) {
      const one = await fetchNxvSingleNumber(service, range, countryHint);
      if (!one || !one.phone) break;
      if (!matchesCountryFilter(one, countryHint)) continue;
      if (!nxvHits.some((x) => x.phone === one.phone)) {
        nxvHits.push(one);
      }
    }
    candidates.push(...nxvHits);
  }

  if (candidates.length < limit && isPanelConfigured('panel1')) {
    const { records } = await fetchPanelRawNumberRecords('panel1');
    for (const rec of records) {
      if (isRecordMarkedUsed(rec)) continue;
      const phone = normalizePhone(extractPhoneFromRecord(rec));
      if (!phone) continue;
      const rangeName = String(
        rec?.range || rec?.rangeId || rec?.country || rec?.country_name || rec?.countryName || ''
      ).trim();
      const prefixVal = String(rec?.rangePrefix || rec?.prefix || rec?.code || '').replace(/[^\d]/g, '');
      const cInfo = resolveCountryInfo(rangeName || phone, prefixVal || phone);
      const entry = {
        service,
        phone,
        panelId: 'panel1',
        countryKey: cInfo.key,
        countryName: cInfo.name,
        countryIso: cInfo.iso,
        countryLabel: cInfo.label,
        flag: cInfo.flag,
        range: prefixVal || phone.replace(/^\+/, '').slice(0, 6),
        used: true
      };
      if (!matchesCountryFilter(entry, countryHint)) continue;
      if (range && range !== 'auto') {
        const cleanRngDigits = String(range).replace(/[^\d]/g, '');
        const phoneDigits = phone.replace(/[^\d]/g, '');
        if (cleanRngDigits && !phoneDigits.startsWith(cleanRngDigits)) continue;
      }
      if (!candidates.some((x) => x.phone === entry.phone)) {
        candidates.push(entry);
      }
      if (candidates.length >= limit) break;
    }
  }

  return candidates.slice(0, limit);
}

async function requestGetNumberFromIms(service = 'Telegram', range = '', countryHint = '') {
  const cleanService = String(service || 'Telegram').trim() || 'Telegram';
  const hits = pickMultipleCustomNumbersFromPool(cleanService, range, countryHint, 3);
  if (hits.length > 0) {
    await dbPut('customNumbers/list', state.customNumbers);
    return buildSessionPayloadFromEntries(hits, cleanService);
  }

  const liveHits = await fetchLiveFallbackEntriesFromPanels(cleanService, range, countryHint, 3);
  if (liveHits.length > 0) {
    return buildSessionPayloadFromEntries(liveHits, cleanService);
  }

  return { error: 'No unused numbers available for this selection.' };
}

async function requestNotificationNumber(service = 'Telegram', range = 'auto', country = '') {
  const cleanService = String(service || 'Telegram').trim() || 'Telegram';
  const cleanRange = String(range || 'auto').trim() || 'auto';
  const cleanCountry = String(country || '').trim();

  const hits = pickMultipleCustomNumbersFromPool(cleanService, cleanRange, cleanCountry, 3);
  if (hits.length > 0) {
    await dbPut('customNumbers/list', state.customNumbers);
    return buildSessionPayloadFromEntries(hits, cleanService);
  }

  const liveHits = await fetchLiveFallbackEntriesFromPanels(cleanService, cleanRange, cleanCountry, 3);
  if (liveHits.length > 0) {
    return buildSessionPayloadFromEntries(liveHits, cleanService);
  }

  return { error: 'No unused numbers available for this selection.' };
}

async function handleNotificationNumberAction(ctx, service, range, country = '') {
  await registerUser(ctx.from.id);
  const cleanService = String(service || 'Telegram').trim() || 'Telegram';
  const cleanRange = String(range || 'auto').trim() || 'auto';

  try {
    const res = await requestNotificationNumber(cleanService, cleanRange, country);
    if (!res || res.error) {
      return sendCleanBoard(
        ctx,
        `🟧 *NOTIFICATION NUMBER*\n🟦 *${cleanService}* ${cleanRange !== 'auto' ? `(Range: \`${cleanRange}\`) ` : ''}numbers unavailable\n${res?.error ? `🟨 *Reason:* \`${res.error}\`` : ''}`,
        null,
        false
      );
    }

    const sess = {
      item: res,
      items: res.items || [res],
      countryKey: res.countryKey || 'global',
      countryName: res.countryName || 'Global',
      stripCC: false,
      autoChecker: true,
      otpDelivered: false,
      otpValue: null,
      chatId: ctx.chat?.id,
      cardMsgId: null
    };
    state.userSession.set(ctx.from.id, sess);
    await saveNumberToHistory(ctx.from.id, res);
    const card = buildNumberCard(sess);
    const sent = await sendCleanBoard(ctx, card.text, card.reply_markup, false);
    if (sent?.message_id) {
      sess.cardMsgId = sent.message_id;
      sess.chatId = ctx.chat?.id;
      state.userSession.set(ctx.from.id, sess);
    }
    pollActiveSessionsForOtp().catch(() => {});
  } catch (err) {
    console.error('[NOTIF-NUMBER ERR]:', err.response?.data || err.message);
    await sendCleanBoard(
      ctx,
      `🟧 *NOTIFICATION NUMBER ERROR*\n🟦 *Failed to fetch notification numbers*`,
      null,
      false
    );
  }
}

function extractMessagesArrayFromPayload(rawData, depth = 0) {
  if (!rawData || depth > 4) return [];
  if (Array.isArray(rawData)) return rawData;
  const keysToTry = ['records', 'data', 'messages', 'sms', 'items', 'rows', 'list', 'results', 'inbox'];
  for (const k of keysToTry) {
    if (Array.isArray(rawData?.[k])) return rawData[k];
    if (rawData?.[k] && typeof rawData[k] === 'object') {
      const nested = extractMessagesArrayFromPayload(rawData[k], depth + 1);
      if (nested.length > 0) return nested;
    }
  }
  return [];
}

async function checkNxvOrderOtp(orderId) {
  if (!orderId || !isPanelConfigured('panel2')) return null;
  const root = getPanelBaseUrl('panel2');
  try {
    const res = await callPanelRequest(`${root}/get-otp`, { order_id: String(orderId).trim() }, 5500, 'panel2', 'get');
    const data = res?.data || {};
    if (String(data.status || '').toUpperCase() === 'RECEIVED') {
      const rawOtp = data.otp || data.code || data.data?.otp || extractOtpCodeFromText(data.sms || data.message || '');
      if (rawOtp) return String(rawOtp).trim();
    }
  } catch (_) {}
  return null;
}

async function fetchPanelMessagesRows(cleanDigits, panelId = 'panel1') {
  const pid = normalizePanelId(panelId);
  if (!isPanelConfigured(pid)) return [];

  const nowUtc = new Date();
  const fromIso = new Date(nowUtc.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const toIso = new Date(nowUtc.getTime() + 60 * 60 * 1000).toISOString();

  const endpointList = getPanelRouteCandidates(pid, 'messages');
  const queryList = [
    { from: fromIso, to: toIso, number: cleanDigits, limit: 100 },
    { number: cleanDigits, limit: 100 },
    { phone: cleanDigits, limit: 100 },
    { limit: 100 }
  ];

  const probeTasks = [];
  for (const endpointUrl of endpointList) {
    for (const params of queryList) {
      probeTasks.push(
        callPanelRequest(endpointUrl, params, 4500, pid, 'get')
          .then((res) => extractMessagesArrayFromPayload(res.data))
          .catch(() => [])
      );
    }
  }

  const results = await Promise.allSettled(probeTasks);
  for (const r of results) {
    if (r.status === 'fulfilled' && Array.isArray(r.value) && r.value.length > 0) {
      return r.value;
    }
  }

  return [];
}

async function requestOtpFromPanel(orderId, phone, panelId = 'panel1') {
  const preferredPid = normalizePanelId(panelId);

  if (preferredPid === 'panel2') {
    if (orderId && !String(orderId).startsWith('POOL-')) {
      const nxvOtp = await checkNxvOrderOtp(orderId);
      if (nxvOtp) return nxvOtp;
    }
  }

  if (!phone) return null;
  const cleanDigits = String(phone).replace(/[^\d]/g, '');
  if (!cleanDigits) return null;

  const otherPid = preferredPid === 'panel2' ? 'panel1' : 'panel2';
  const panelsToCheck = [preferredPid];
  if (isPanelConfigured(otherPid)) panelsToCheck.push(otherPid);

  const panelRowLists = await Promise.all(
    panelsToCheck.map((pid) => fetchPanelMessagesRows(cleanDigits, pid))
  );

  for (const rows of panelRowLists) {
    for (const row of rows) {
      const rowPhone = String(
        row?.number ||
          row?.to ||
          row?.destination ||
          row?.phone ||
          row?.phoneNumber ||
          row?.phone_number ||
          row?.msisdn ||
          row?.did ||
          row?.recipient ||
          ''
      ).replace(/[^\d]/g, '');

      if (rowPhone && !rowPhone.endsWith(cleanDigits) && !cleanDigits.endsWith(rowPhone)) {
        continue;
      }

      const textBody = String(
        row?.content ||
          row?.message ||
          row?.text ||
          row?.sms ||
          row?.body ||
          row?.otp ||
          row?.code ||
          ''
      );
      const code = extractOtpCodeFromText(textBody);
      if (code) return code;
    }
  }

  return null;
}

async function recordTraffic(phone) {
  const info = resolveCountryInfo(phone);
  const cur = state.otpStats.byCountry[info.key] || { label: info.label, count: 0 };
  cur.count = Number(cur.count || 0) + 1;
  state.otpStats.byCountry[info.key] = cur;
  state.otpStats.total = Number(state.otpStats.total || 0) + 1;
  await dbPut('stats/otps', state.otpStats);
}

async function deliverOtpToUserAndGroup(uid, item, rawOtp, options = {}) {
  const { sendToUser = true } = options;
  const formattedOtp = formatDashedOtp(rawOtp);
  const digits = String(item.phone || '').replace(/[^\d]/g, '');
  const maskedPhone = maskPhoneForPublicChannel(digits);
  const serviceName = item.service || 'WhatsApp';

  if (sendToUser && uid) {
    const userText =
      `${item.flag} *${serviceName}*\n` +
      `📞 \`+${digits}\`\n` +
      `🔐 \`${formattedOtp}\``;
    const userMarkup = {
      inline_keyboard: [
        [
          {
            text: `📋 ${formattedOtp}`,
            type: 'copy_text',
            copy_text: { text: formattedOtp },
            style: 'success'
          }
        ]
      ]
    };

    try {
      await rawSendMessage(uid, userText, userMarkup);
    } catch (_) {}
  }

  const otpGroupTarget = String(state.otpGroupId || '').trim() || extractUsernameFromLink(state.otpGroupLink);
  if (!otpGroupTarget) {
    return {
      ok: false,
      reason: 'OTP Group/Channel ID or Username is not set (provide -100... Chat ID for private links).'
    };
  }

  const shortTag = getServiceShortTag(serviceName);
  const prefix = digits.slice(0, 4) || 'N/A';
  const rngCode = item.range && item.range !== 'auto' ? String(item.range) : digits.slice(0, 6);

  const groupText = state.shortMsgMode
    ? `🟩 *OTP* 🟩 ${item.flag} *${item.countryName}* \`${maskedPhone}\` | \`${formattedOtp}\``
    : `🟩 *LIVE OTP BOARD*\n` +
      `🟦 *${item.flag} ${item.countryName}* 🟢 *${shortTag}*\n` +
      `🟪 \`#${item.countryIso}\` *${maskedPhone}*\n` +
      `🟨 *Prefix:* \`${prefix}\` | *Range:* \`#${rngCode}\`\n` +
      `🔐 *OTP:* \`${formattedOtp}\``;

  const grpButtons = [
    [
      {
        text: `📋 ${formattedOtp}`,
        type: 'copy_text',
        copy_text: { text: formattedOtp },
        style: 'success'
      }
    ]
  ];

  const linkRow = [];
  if (state.mainGroupLink && /^https?:\/\//i.test(state.mainGroupLink)) {
    linkRow.push({ text: '📢 Channel', url: state.mainGroupLink, style: 'primary' });
  }
  if (bot.botInfo?.username) {
    linkRow.push({ text: '🤖 Bot Link', url: `https://t.me/${bot.botInfo.username}`, style: 'success' });
  }
  if (linkRow.length) grpButtons.push(linkRow);

  try {
    await rawSendMessage(
      otpGroupTarget,
      groupText,
      { inline_keyboard: grpButtons }
    );
    return { ok: true, target: otpGroupTarget };
  } catch (e) {
    console.error('[OTP GROUP SEND ERR]:', e.message);
    return { ok: false, reason: e.message };
  }
}

async function sendNewNumberNotificationToUsers(summary) {
  if (!state.newNumberNotify || !Array.isArray(state.users) || !state.users.length) return;

  const cInfo = resolveCountryInfo(summary.countryName || summary.countryLabel || '');
  const flag = summary.flag || cInfo.flag || '🌍';
  const countryName = summary.countryName || cInfo.name || summary.countryLabel || 'Global';
  const serviceName = summary.service || 'WhatsApp';
  const rangeVal = summary.range || 'auto';

  const text =
    `⚡ *New Stock Added!*\n` +
    `• ${flag} *${countryName}* 🟢 *${serviceName}*\n` +
    `🚀 _Grab now before stock runs out!_`;

  const markup = {
    inline_keyboard: [
      [
        {
          text: `${flag} ${countryName} (${cInfo.iso}) — ${serviceName} ↗`,
          callback_data: `notif_num_${encodeURIComponent(serviceName)}__${encodeURIComponent(rangeVal)}__${encodeURIComponent(countryName)}`,
          style: 'primary'
        }
      ]
    ]
  };

  const uniqueUsers = [...new Set(state.users.map((id) => String(id).trim()).filter(Boolean))];
  const newlyBlocked = new Set();

  for (const uid of uniqueUsers) {
    try {
      await rawSendMessage(uid, text, markup);
    } catch (e) {
      const msg = String(e?.message || '');
      if (
        e?.response?.error_code === 403 ||
        /bot was blocked by the user|user is deactivated|chat not found/i.test(msg)
      ) {
        newlyBlocked.add(uid);
      } else {
        console.error(`[NOTIFY ERR ${uid}]:`, msg);
      }
    }
  }

  if (newlyBlocked.size > 0) {
    state.blockedUsers = [...new Set([...state.blockedUsers, ...newlyBlocked])];
    await dbPut('users/blocked', state.blockedUsers);
  }
}

function recordHitSnapshot(key, hits, now = Date.now()) {
  const list = hitSnapshotsByKey.get(key) || [];
  list.push({ ts: now, hits: Number(hits || 0) });
  const cutoff = now - 30 * 60 * 1000;
  const trimmed = list.filter((entry) => entry.ts >= cutoff);
  hitSnapshotsByKey.set(key, trimmed);
  return trimmed;
}

function getHitsFromTenMinutesAgo(key, now = Date.now()) {
  const list = hitSnapshotsByKey.get(key) || [];
  if (!list.length) return null;

  const targetTs = now - TEN_MIN_MS;
  let best = null;
  for (const entry of list) {
    if (entry.ts <= targetTs + 30 * 1000) {
      if (!best || Math.abs(entry.ts - targetTs) < Math.abs(best.ts - targetTs)) {
        best = entry;
      }
    }
  }
  return best ? best.hits : list[0].hits;
}

async function collectLast10MinHitUpdates() {
  if (!isImsReady()) return [];
  const ranges = await fetchActiveRanges();
  const now = Date.now();
  const currentMap = new Map();

  for (const r of ranges) {
    if (!r || typeof r !== 'object') continue;
    const srv = String(r.service || r.app || r.app_name || r.name || 'Number').trim() || 'Number';
    const rawCountry = String(r.country || r.countryName || r.country_name || r.iso || '').trim();
    const rng = String(r.range || r.prefix || r.code || '').trim();
    const phone = normalizePhone(r.phoneNumber || r.number || r.phone || '');
    const cInfo = resolveCountryInfo(phone || rng || rawCountry, rawCountry);
    const hits = extractHitsValue(r);

    const effectiveRange = rng || (phone ? phone.replace(/^\+/, '').slice(0, 6) : 'auto');
    const key = `${srv.toLowerCase()}__${cInfo.key}__${effectiveRange.toLowerCase()}`;

    if (!currentMap.has(key)) {
      currentMap.set(key, {
        key,
        service: srv,
        range: effectiveRange,
        countryLabel: cInfo.label,
        countryName: cInfo.name,
        flag: cInfo.flag,
        hitsNow: 0
      });
    }
    currentMap.get(key).hitsNow += hits;
  }

  const updates = [];
  for (const [key, item] of currentMap.entries()) {
    const prev10MinHits = getHitsFromTenMinutesAgo(key, now);
    recordHitSnapshot(key, item.hitsNow, now);

    if (typeof prev10MinHits === 'number') {
      const gainedLast10Min = item.hitsNow - prev10MinHits;
      if (gainedLast10Min > 0) {
        updates.push({
          ...item,
          gainedLast10Min
        });
      }
    }
  }

  return updates;
}

async function sendTwentyMinNotificationToUsers(item) {
  if (!state.newNumberNotify || !Array.isArray(state.users) || !state.users.length) return;

  const cInfo = resolveCountryInfo(item.countryName || item.countryLabel || '');
  const text = `${item.countryName} (${cInfo.iso}) ${item.flag} 💬 *High Access* 🔥`;

  const markup = {
    inline_keyboard: [
      [
        {
          text: `${item.flag} ${item.countryName} (${cInfo.iso}) — ${item.service} ↗`,
          callback_data: `notif_num_${encodeURIComponent(item.service)}__${encodeURIComponent(item.range || 'auto')}__${encodeURIComponent(item.countryName || '')}`,
          style: 'primary'
        }
      ]
    ]
  };

  const uniqueUsers = [...new Set(state.users.map((id) => String(id).trim()).filter(Boolean))];
  for (const uid of uniqueUsers) {
    try {
      await rawSendMessage(uid, text, markup);
    } catch (_) {}
  }
}

setInterval(async () => {
  if (!isImsReady()) return;
  try {
    const ranges = await fetchActiveRanges();
    const now = Date.now();
    const tempMap = new Map();
    for (const r of ranges) {
      if (!r || typeof r !== 'object') continue;
      const srv = String(r.service || r.app || r.app_name || r.name || 'Number').trim() || 'Number';
      const rawCountry = String(r.country || r.countryName || r.country_name || r.iso || '').trim();
      const rng = String(r.range || r.prefix || r.code || '').trim();
      const phone = normalizePhone(r.phoneNumber || r.number || r.phone || '');
      const cInfo = resolveCountryInfo(phone || rng || rawCountry, rawCountry);
      const effectiveRange = rng || (phone ? phone.replace(/^\+/, '').slice(0, 6) : 'auto');
      const key = `${srv.toLowerCase()}__${cInfo.key}__${effectiveRange.toLowerCase()}`;
      tempMap.set(key, (tempMap.get(key) || 0) + extractHitsValue(r));
    }
    for (const [key, h] of tempMap.entries()) {
      recordHitSnapshot(key, h, now);
    }
  } catch (_) {}
}, TEN_MIN_MS);

setInterval(async () => {
  if (!state.newNumberNotify || !isImsReady()) return;
  try {
    const updates = await collectLast10MinHitUpdates();
    for (const item of updates) {
      await sendTwentyMinNotificationToUsers(item);
    }
  } catch (err) {
    console.error('[20M INTERVAL ERR]:', err.message);
  }
}, TWENTY_MIN_MS);

function formatDisplayedPhoneNumber(rawPhone, dial, stripCC) {
  const digits = String(rawPhone || '').replace(/[^\d]/g, '');
  if (stripCC && dial && digits.startsWith(dial)) {
    return digits.slice(dial.length);
  }
  return `+${digits}`;
}

function buildNumberCard(sess) {
  const items = Array.isArray(sess.items) && sess.items.length ? sess.items : [sess.item];
  const primary = items[0];
  const serviceName = primary.service || 'WhatsApp';
  const currentCountry = primary.countryName || sess.countryName || 'auto';

  const receivedOtps = items
    .map((entry, idx) =>
      entry.otp ? `✅ *#${idx + 1} (\`${formatDisplayedPhoneNumber(entry.phone, entry.dial, sess.stripCC)}\`):* \`${formatDashedOtp(entry.otp)}\`` : null
    )
    .filter(Boolean);

  const statusLine = receivedOtps.length
    ? receivedOtps.join('\n')
    : `⏳ *Waiting for OTP....* 🔥`;

  const text =
    `${primary.flag} 💬 *${serviceName} Number Assigned:*\n` +
    `${statusLine}`;

  const rows = [];
  for (const entry of items) {
    const shown = formatDisplayedPhoneNumber(entry.phone, entry.dial, sess.stripCC);
    rows.push([
      {
        text: `${entry.flag} 📋 ${shown}`,
        type: 'copy_text',
        copy_text: { text: shown },
        style: 'success'
      }
    ]);
  }

  rows.push([
    {
      text: sess.autoChecker !== false ? '🟢 Auto Checker On' : '⏸️ Auto Checker Off',
      callback_data: 'toggle_auto_chk',
      style: sess.autoChecker !== false ? 'success' : 'primary'
    },
    {
      text: sess.stripCC ? '🟢 Restore CC' : '❌ Remove CC',
      callback_data: 'toggle_cc',
      style: 'danger'
    }
  ]);

  rows.push([
    {
      text: '🔄 Change Number',
      callback_data: `chg_num_${encodeURIComponent(serviceName)}__auto__${encodeURIComponent(currentCountry)}`,
      style: 'danger'
    }
  ]);

  rows.push([
    {
      text: '🔢 Set Range',
      callback_data: `ask_rng_${encodeURIComponent(serviceName)}`,
      style: 'primary'
    }
  ]);

  rows.push([
    {
      text: '🌐 Change Country',
      callback_data: `pick_srv_${encodeURIComponent(serviceName)}`,
      style: 'primary'
    }
  ]);

  if (state.otpGroupLink && /^https?:\/\//i.test(state.otpGroupLink)) {
    rows.push([{ text: '📩 Otp Group', url: state.otpGroupLink }]);
  }

  return { text, reply_markup: { inline_keyboard: rows } };
}

async function openServiceMenu(ctx, preferEdit = false) {
  const activeServices = new Set();

  for (const c of state.customNumbers || []) {
    if (!c || c.used || !c.service) continue;
    activeServices.add(String(c.service).trim());
  }

  for (const p2 of state.panel2SyncedRanges || []) {
    if (p2?.service) activeServices.add(String(p2.service).trim());
  }

  const serviceList = activeServices.size
    ? [...activeServices]
    : ['Telegram', 'WhatsApp', 'Facebook', 'Instagram'];

  const rows = [];
  for (let i = 0; i < serviceList.length; i += 2) {
    const s1 = serviceList[i];
    const row = [
      {
        text: `🟢 ${s1}`,
        callback_data: `pick_srv_${encodeURIComponent(s1)}`,
        style: 'primary'
      }
    ];
    if (serviceList[i + 1]) {
      const s2 = serviceList[i + 1];
      row.push({
        text: `🟢 ${s2}`,
        callback_data: `pick_srv_${encodeURIComponent(s2)}`,
        style: 'primary'
      });
    }
    rows.push(row);
  }

  const boardText =
    `📲 *Select a Service*\n` +
    `🟢 *Select a service below*`;

  return sendCleanBoard(ctx, boardText, { inline_keyboard: rows }, preferEdit);
}

async function openCountryMenu(ctx, service, preferEdit = true) {
  const cleanService = String(service || 'Telegram').trim() || 'Telegram';
  const seenCountries = new Map();

  for (const c of state.customNumbers || []) {
    if (!c || c.used || String(c.service || '').toLowerCase() !== cleanService.toLowerCase()) continue;
    const cInfo = resolveCountryInfo(c.countryName || c.phone, c.phone);
    if (!seenCountries.has(cInfo.key)) {
      seenCountries.set(cInfo.key, {
        label: cInfo.label,
        iso: cInfo.iso,
        countryName: cInfo.name,
        range: c.range || 'auto',
        hits: 0
      });
    }
  }

  for (const p2 of state.panel2SyncedRanges || []) {
    if (!p2 || String(p2.service || '').toLowerCase() !== cleanService.toLowerCase()) continue;
    const cKey = p2.countryKey || resolveCountryInfo(p2.countryName).key;
    if (!seenCountries.has(cKey)) {
      seenCountries.set(cKey, {
        label: p2.countryLabel || resolveCountryInfo(p2.countryName).label,
        iso: p2.countryIso || resolveCountryInfo(p2.countryName).iso,
        countryName: p2.countryName || 'Global',
        range: p2.range || (Array.isArray(p2.ranges) && p2.ranges[0]) || 'auto',
        hits: Number(p2.hits || 0)
      });
    }
  }

  const countryList = [...seenCountries.values()].slice(0, 24);
  const rows = [
    [{ text: '🌐 Auto Country', callback_data: `get_num_${encodeURIComponent(cleanService)}__auto__auto`, style: 'success' }]
  ];

  for (let i = 0; i < countryList.length; i += 2) {
    const c1 = countryList[i];
    const row = [
      {
        text: `${c1.label} (${c1.iso})`,
        callback_data: `get_num_${encodeURIComponent(cleanService)}__${encodeURIComponent(c1.range)}__${encodeURIComponent(c1.countryName)}`,
        style: 'primary'
      }
    ];
    if (countryList[i + 1]) {
      const c2 = countryList[i + 1];
      row.push({
        text: `${c2.label} (${c2.iso})`,
        callback_data: `get_num_${encodeURIComponent(cleanService)}__${encodeURIComponent(c2.range)}__${encodeURIComponent(c2.countryName)}`,
        style: 'primary'
      });
    }
    rows.push(row);
  }

  rows.push([{ text: '⬅️ Back to Services', callback_data: 'back_services', style: 'danger' }]);

  const boardText = `🌍 *${cleanService} — Select Country*`;

  return sendCleanBoard(ctx, boardText, { inline_keyboard: rows }, preferEdit);
}

async function showAdminBoardInReplyMenu(ctx, statusNote = '') {
  if (ctx.message?.message_id && ctx.chat?.id) {
    await rawDeleteMessage(ctx.chat.id, ctx.message.message_id);
  }
  await clearPreviousBoards(ctx.chat.id, ctx.from.id, null);

  const activePid = getActiveSyncPanelId();
  const statusData = await fetchPanelBalanceRaw(activePid);
  const p2Ready = isPanelConfigured('panel2');
  const rate = state.otpReward;
  const totalNums = state.numberHistory.length;
  const totalOtps = state.otpStats.total;
  const unusedCustom = (state.customNumbers || []).filter((x) => !x.used).length;
  const usedCustom = (state.customNumbers || []).filter((x) => Boolean(x?.used)).length;
  const p2SyncedCount = (state.panel2SyncedRanges || []).length;
  const uStats = getUserUsageCounts();
  const extraCount = (state.extraAdmins || []).length;
  const apiStatusText = statusData?.status === 'connected'
    ? `Connected (${statusData.panel})`
    : 'Not Connected / Check URL & Key';

  const text =
    (statusNote ? `🟨 *STATUS BOARD*\n🟩 *${statusNote}*\n\n` : '') +
    `🟦 *ADMIN CONTROL BOARD*\n` +
    `🟩 *Active Users:* *${uStats.activeUsers}* | *Blocked:* *${uStats.blockedUsers}* (Total: *${uStats.totalUsers}*)\n` +
    `🟪 *Numbers:* *${totalNums}* | *OTPs:* *${totalOtps}* | *Rate:* *৳${state.rewardEnabled ? rate : 0}*\n` +
    `🟦 *Status:* *${apiStatusText}*\n` +
    `🟦 *Active Panel:* *${activePid === 'panel2' ? 'Panel 2 (NXV SMS)' : 'Panel 1 (IMS)'}*\n` +
    `🟦 *Panel 1 URL:* \`${getPanelBaseUrl('panel1') || 'Not Set'}\`\n` +
    `🟨 *Panel 1 Key:* \`${maskImsToken(getPanelApiToken('panel1'))}\`\n` +
    `🟪 *Panel 2 URL:* \`${getPanelBaseUrl('panel2') || 'Not Set'}\` (${p2Ready ? 'Ready' : 'Not Set'})\n` +
    `🟨 *Panel 2 Key:* \`${maskImsToken(getPanelApiToken('panel2'))}\`\n` +
    `🟩 *Number Pool:* *${unusedCustom} Ready* | *${usedCustom} Used* | *P2 Synced: ${p2SyncedCount}*\n` +
    `🟦 *Main:* \`${state.mainGroupLink}\` (\`${state.mainGroupId || 'No ID'}\`)\n` +
    `🟩 *OTP:* \`${state.otpGroupLink}\` (\`${state.otpGroupId || 'No ID'}\`)\n` +
    `🟪 *Range:* \`${state.rangeGroupLink}\` (\`${state.rangeGroupId || 'No ID'}\`)\n` +
    `🟧 *Owner:* \`${state.ownerContact}\` (Extra Admins: *${extraCount}*)`;

  const sent = await rawSendMessage(ctx.chat.id, text, getAdminPanelAsMainKeyboard());
  if (ctx.from?.id && sent?.message_id) {
    state.lastBotBoardMsg.set(ctx.from.id, sent.message_id);
    state.userBoardHistory.set(`${ctx.chat.id}_${ctx.from.id}`, [sent.message_id]);
  }
  return sent;
}

async function openSinglePanelManagerBoard(ctx, targetPanelId = 'panel1', preferEdit = false) {
  const pid = normalizePanelId(targetPanelId);
  state.activeSyncPanel = pid;
  await dbPut('config/activeSyncPanel', pid);

  const panelPool = (state.customNumbers || []).filter(
    (x) => normalizePanelId(x?.panelId || 'panel1') === pid
  );
  const unusedPanel = panelPool.filter((x) => !x.used).length;
  const usedPanel = panelPool.filter((x) => Boolean(x?.used)).length;
  const totalPanel = panelPool.length;
  const p2SyncedCount = (state.panel2SyncedRanges || []).length;
  const title = pid === 'panel2' ? 'PANEL 2 (NXV SMS API)' : 'PANEL 1 (IMS PANEL)';

  const p2InfoLine =
    pid === 'panel2'
      ? `📡 *Synced to GET NUMBER:* *${p2SyncedCount}* Service/Country items\n`
      : '';

  const text =
    `⚙️ *${title}*\n` +
    `🟦 *API URL:* \`${getPanelBaseUrl(pid) || 'Not Set'}\`\n` +
    `🟨 *API Key:* \`${maskImsToken(getPanelApiToken(pid))}\`\n` +
    p2InfoLine +
    `🟩 *${pid === 'panel2' ? 'Panel 2' : 'Panel 1'} Numbers:* *${unusedPanel} Ready / ${usedPanel} Used / ${totalPanel} Total*\n\n` +
    `Configure *API URL* & *API Key*, use *Add Number* or *Sync Numbers*, or *Delete Numbers* for this panel.`;

  const markup = {
    inline_keyboard: [
      [
        {
          text: '🌐 API URL',
          callback_data: pid === 'panel2' ? 'adm_set_p2_url' : 'adm_set_baseurl',
          style: 'primary'
        },
        {
          text: '🔑 API Key',
          callback_data: pid === 'panel2' ? 'adm_set_p2_key' : 'adm_set_apikey',
          style: 'primary'
        }
      ],
      [
        {
          text: '➕ Add Number',
          callback_data: `adm_add_number_${pid}`,
          style: 'success'
        },
        {
          text: '🔄 Sync Numbers',
          callback_data: `adm_sync_panel_${pid}`,
          style: 'primary'
        }
      ],
      [
        {
          text: '🧹 Delete Used',
          callback_data: `adm_del_used_${pid}`,
          style: 'danger'
        },
        {
          text: '🗑️ Delete Menu',
          callback_data: `adm_del_menu_${pid}`,
          style: 'danger'
        }
      ],
      [
        {
          text: '⬅️ Back to Admin',
          callback_data: 'adm_back_board',
          style: 'primary'
        }
      ]
    ]
  };

  return sendCleanBoard(ctx, text, markup, preferEdit);
}

function groupCustomNumbersByServiceAndCountry(filterPanelId = null) {
  const grouped = new Map();
  for (const item of state.customNumbers || []) {
    if (!item || !item.phone) continue;
    if (filterPanelId && normalizePanelId(item.panelId || 'panel1') !== normalizePanelId(filterPanelId)) {
      continue;
    }

    const srv = String(item.service || 'Telegram').trim() || 'Telegram';
    const cInfo = resolveCountryInfo(item.countryName || item.phone, item.phone);
    const cKey = cInfo.key || 'global';

    if (!grouped.has(srv)) {
      grouped.set(srv, {
        service: srv,
        countries: new Map()
      });
    }

    const srvObj = grouped.get(srv);
    if (!srvObj.countries.has(cKey)) {
      srvObj.countries.set(cKey, {
        countryKey: cKey,
        countryIso: cInfo.iso,
        countryLabel: item.countryLabel || cInfo.label
      });
    }
  }
  return grouped;
}

async function openDeleteNumbersMenu(ctx, panelId = 'panel1', preferEdit = true) {
  const pid = normalizePanelId(panelId);
  const grouped = groupCustomNumbersByServiceAndCountry(pid);

  if (!grouped.size) {
    return sendCleanBoard(
      ctx,
      `🗑️ *DELETE NUMBERS (${pid.toUpperCase()})*\n🟩 *No numbers available to delete for this panel.*`,
      {
        inline_keyboard: [[{ text: '⬅️ Back', callback_data: `adm_open_${pid}`, style: 'danger' }]]
      },
      preferEdit
    );
  }

  const rows = [
    [
      {
        text: '🧹 Delete All Used Numbers',
        callback_data: `adm_del_used_${pid}`,
        style: 'danger'
      }
    ]
  ];

  for (const [srv, srvObj] of grouped.entries()) {
    rows.push([
      {
        text: `🗑️ All ${srv}`,
        callback_data: `adm_del_srv_${pid}__${encodeURIComponent(srv)}`,
        style: 'danger'
      }
    ]);

    const countryArr = [...srvObj.countries.values()];
    for (let i = 0; i < countryArr.length; i += 2) {
      const c1 = countryArr[i];
      const row = [
        {
          text: `🗑️ ${srv} • ${c1.countryLabel} (${c1.countryIso})`,
          callback_data: `adm_del_sc_${pid}__${encodeURIComponent(srv)}__${encodeURIComponent(c1.countryKey)}`,
          style: 'primary'
        }
      ];
      if (countryArr[i + 1]) {
        const c2 = countryArr[i + 1];
        row.push({
          text: `🗑️ ${srv} • ${c2.countryLabel} (${c2.countryIso})`,
          callback_data: `adm_del_sc_${pid}__${encodeURIComponent(srv)}__${encodeURIComponent(c2.countryKey)}`,
          style: 'primary'
        });
      }
      rows.push(row);
    }
  }

  rows.push([{ text: '⬅️ Back', callback_data: `adm_open_${pid}`, style: 'danger' }]);

  const text =
    `🗑️ *DELETE NUMBERS — ${pid.toUpperCase()}*\n` +
    `🟨 *Select used numbers, service, or country to delete:*`;

  return sendCleanBoard(ctx, text, { inline_keyboard: rows }, preferEdit);
}

async function openOwnerManagerBoard(ctx, preferEdit = false) {
  const extraList = Array.isArray(state.extraAdmins)
    ? state.extraAdmins.map((id) => Number(id)).filter((n) => Number.isFinite(n) && n > 0 && n !== MAIN_ADMIN_ID)
    : [];
  const mainFlag = isMainOwner(ctx.from.id);

  const lines = [
    `👤 *OWNER & ADMIN MANAGER*`,
    `🟧 *Owner Contact:* \`${state.ownerContact}\``,
    `👑 *Main Owner ID:* \`${MAIN_ADMIN_ID}\``,
    `👥 *Added Owners (${extraList.length}):* ${extraList.length ? extraList.map((id) => `\`${id}\``).join(', ') : '_None_'}`
  ];

  const rows = [];
  if (mainFlag) {
    rows.push([
      { text: '➕ Add New Owner ID', callback_data: 'own_add_id', style: 'success' },
      { text: '✏️ Edit Owner Tag', callback_data: 'own_set_tag', style: 'primary' }
    ]);
    for (const eid of extraList) {
      rows.push([
        {
          text: `🗑️ Delete Owner ${eid}`,
          callback_data: `own_del_id_${eid}`,
          style: 'danger'
        }
      ]);
    }
  } else {
    lines.push(`\n⚠️ _Only Main Owner can add or remove owners._`);
  }
  rows.push([{ text: '⬅️ Back to Admin', callback_data: 'adm_back_board', style: 'primary' }]);

  return sendCleanBoard(ctx, lines.join('\n'), { inline_keyboard: rows }, preferEdit);
}

async function pollActiveSessionsForOtp() {
  if (isOtpPollingRunning) return;
  isOtpPollingRunning = true;

  try {
    const tasks = [];
    for (const [uid, sess] of state.userSession.entries()) {
      if (!sess || sess.autoChecker === false) continue;
      const entries = Array.isArray(sess.items) && sess.items.length
        ? sess.items
        : sess.item
        ? [sess.item]
        : [];
      if (!entries.length) continue;

      tasks.push(
        (async () => {
          let anyUpdated = false;
          for (const entry of entries) {
            if (!entry || !entry.phone || entry.otpDelivered) continue;
            const pid = normalizePanelId(entry.panelId || sess.item?.panelId || 'panel1');
            const otp = await requestOtpFromPanel(entry.orderId, entry.phone, pid);
            if (!otp) continue;

            const digits = String(entry.phone || '').replace(/[^\d]/g, '');
            const dedupeKey = `${digits}__${String(otp).trim()}`;
            if (deliveredOtpKeys.has(dedupeKey)) {
              entry.otp = entry.otp || otp;
              entry.otpDelivered = true;
              anyUpdated = true;
              continue;
            }
            deliveredOtpKeys.add(dedupeKey);

            entry.otp = otp;
            entry.otpDelivered = true;
            sess.otpDelivered = true;
            sess.otpValue = otp;
            anyUpdated = true;

            await recordTraffic(entry.phone);

            if (state.rewardEnabled && Number(state.otpReward) > 0) {
              const curBal = Number(state.balances[String(uid)] || 0);
              const nextBal = Number((curBal + Number(state.otpReward)).toFixed(2));
              state.balances[String(uid)] = nextBal;
              await dbPut(`balances/${uid}`, nextBal);
            }

            await deliverOtpToUserAndGroup(uid, entry, otp, { sendToUser: true });
          }

          if (anyUpdated) {
            state.userSession.set(uid, sess);
            if (sess.chatId && sess.cardMsgId) {
              const updatedCard = buildNumberCard(sess);
              try {
                await rawEditMessageText(sess.chatId, sess.cardMsgId, updatedCard.text, updatedCard.reply_markup);
              } catch (_) {}
            }
          }
        })()
      );
    }

    if (tasks.length) {
      await Promise.allSettled(tasks);
    }
  } catch (err) {
    console.error('[GET-OTP ERR]:', err.response?.data || err.message);
  } finally {
    isOtpPollingRunning = false;
  }
}

setInterval(pollActiveSessionsForOtp, OTP_POLL_MS);

bot.command('getnumber', async (ctx) => {
  await registerUser(ctx.from.id);
  await openServiceMenu(ctx, false);
});

bot.start(async (ctx) => {
  await registerUser(ctx.from.id);
  const isAdmin = isAnyAdmin(ctx.from.id);

  if (!isAdmin && state.joinCheckEnabled) {
    const chk = await verifyUserInTwoGroups(ctx.from.id);
    if (!chk.ok) {
      return sendJoinGateBoard(ctx, chk.missingMain, chk.missingOtp, false);
    }
  }

  const welcomeText =
    `🟩 *WELCOME BOARD*\n` +
    `🟦 *Welcome! Choose an option from the menu below*`;

  await sendCleanBoard(ctx, welcomeText, getMainKeyboard(isAdmin));
});

bot.action('verify_groups', async (ctx) => {
  await registerUser(ctx.from.id);
  const idStr = String(ctx.from.id);

  const mainTarget = String(state.mainGroupId || '').trim() || extractUsernameFromLink(state.mainGroupLink);
  const otpTarget = String(state.otpGroupId || '').trim() || extractUsernameFromLink(state.otpGroupLink);

  const mainRes = mainTarget ? await checkSingleGroupMember(mainTarget, ctx.from.id) : true;
  const otpRes = otpTarget ? await checkSingleGroupMember(otpTarget, ctx.from.id) : true;

  if (mainRes === false || otpRes === false) {
    await ctx.answerCbQuery('Join both groups first!', { show_alert: true });
    return sendJoinGateBoard(ctx, mainRes === false, otpRes === false, true);
  }

  state.verifiedUsers[idStr] = true;
  await dbPut(`verifiedUsers/${idStr}`, true);
  await ctx.answerCbQuery('Verified successfully!');
  await openServiceMenu(ctx, true);
});

bot.hears(/^🟢 GET NUMBER(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  await registerUser(ctx.from.id);
  const isAdmin = isAnyAdmin(ctx.from.id);

  if (!isAdmin && state.joinCheckEnabled) {
    const chk = await verifyUserInTwoGroups(ctx.from.id);
    if (!chk.ok) {
      return sendJoinGateBoard(ctx, chk.missingMain, chk.missingOtp, false);
    }
  }

  await openServiceMenu(ctx, false);
});

bot.action(/^pick_srv_(.+)$/, async (ctx) => {
  const service = decodeURIComponent(ctx.match[1] || 'Telegram');
  await ctx.answerCbQuery();
  await openCountryMenu(ctx, service, true);
});

bot.action('back_services', async (ctx) => {
  await ctx.answerCbQuery();
  await openServiceMenu(ctx, true);
});

bot.action(/^ask_rng_(.+)$/, async (ctx) => {
  if (!state.rangeEnabled) {
    return ctx.answerCbQuery('Range option is currently disabled.', { show_alert: true });
  }
  const service = decodeURIComponent(ctx.match[1] || 'Telegram');
  state.waitingRangeFrom.set(ctx.from.id, service);
  await ctx.answerCbQuery();
  await sendCleanBoard(
    ctx,
    `🟨 *CUSTOM RANGE BOARD*\n🟦 *Enter the Range for ${service} (e.g. \`249\` or \`84123\`)*`,
    {
      inline_keyboard: [[{ text: '❌ Cancel', callback_data: 'cancel_rng_input', style: 'danger' }]]
    },
    true
  );
});

bot.action('cancel_rng_input', async (ctx) => {
  state.waitingRangeFrom.delete(ctx.from.id);
  await ctx.answerCbQuery('Cancelled');
  const sess = state.userSession.get(ctx.from.id);
  if (sess?.item) {
    const card = buildNumberCard(sess);
    return sendCleanBoard(ctx, card.text, card.reply_markup, true);
  }
  return openServiceMenu(ctx, true);
});

async function assignAndShowNumber(ctx, service, range, countryHint = '', preferEdit = true) {
  const cleanService = String(service || 'Telegram').trim() || 'Telegram';
  const cleanRange = state.rangeEnabled ? String(range || 'auto').trim() || 'auto' : 'auto';
  const cleanCountry = String(countryHint || '').trim();

  try {
    const res = await requestGetNumberFromIms(cleanService, cleanRange, cleanCountry);
    if (!res || res.error) {
      return sendCleanBoard(
        ctx,
        `🟧 *NO NUMBER BOARD*\n🟦 *No unused numbers available for ${cleanService}* ${cleanCountry && cleanCountry !== 'auto' ? `(${cleanCountry}) ` : ''}${cleanRange !== 'auto' ? `(Range: \`${cleanRange}\`)` : ''}\n${res?.error ? `🟨 *Reason:* \`${res.error}\`` : ''}`,
        {
          inline_keyboard: [
            [{ text: '🔢 Set Range', callback_data: `ask_rng_${encodeURIComponent(cleanService)}`, style: 'primary' }],
            [{ text: '🌐 Change Country', callback_data: `pick_srv_${encodeURIComponent(cleanService)}`, style: 'primary' }]
          ]
        },
        preferEdit
      );
    }
    const sess = {
      item: res,
      items: res.items || [res],
      countryKey: res.countryKey || 'global',
      countryName: res.countryName || 'Global',
      stripCC: false,
      autoChecker: true,
      otpDelivered: false,
      otpValue: null,
      chatId: ctx.chat?.id,
      cardMsgId: null
    };
    state.userSession.set(ctx.from.id, sess);
    await saveNumberToHistory(ctx.from.id, res);
    const card = buildNumberCard(sess);
    const sent = await sendCleanBoard(ctx, card.text, card.reply_markup, preferEdit);
    if (sent?.message_id) {
      sess.cardMsgId = sent.message_id;
      sess.chatId = ctx.chat?.id;
      state.userSession.set(ctx.from.id, sess);
    }
    pollActiveSessionsForOtp().catch(() => {});
  } catch (err) {
    console.error('[GET-NUMBER ERR]:', err.response?.data || err.message);
    await sendCleanBoard(
      ctx,
      `🟧 *PANEL ERROR BOARD*\n🟦 *Failed to assign numbers*`,
      {
        inline_keyboard: [
          [{ text: '🔢 Set Range', callback_data: `ask_rng_${encodeURIComponent(cleanService)}`, style: 'primary' }]
        ]
      },
      preferEdit
    );
  }
}

bot.action(/^get_num_(.+)__(.+?)__(.*)$/, async (ctx) => {
  await ctx.answerCbQuery('Assigning numbers...');
  await assignAndShowNumber(
    ctx,
    decodeURIComponent(ctx.match[1]),
    decodeURIComponent(ctx.match[2]),
    decodeURIComponent(ctx.match[3] || ''),
    true
  );
});

bot.action(/^notif_num_(.+)__(.+?)__(.*)$/, async (ctx) => {
  const service = decodeURIComponent(ctx.match[1] || 'Telegram');
  const range = decodeURIComponent(ctx.match[2] || 'auto');
  const country = decodeURIComponent(ctx.match[3] || '');
  await ctx.answerCbQuery('Fetching numbers...');
  await handleNotificationNumberAction(ctx, service, range, country);
});

bot.action(/^chg_num_(.+)__(.+?)__(.*)$/, async (ctx) => {
  const srv = decodeURIComponent(ctx.match[1] || 'Telegram');
  const rng = decodeURIComponent(ctx.match[2] || 'auto');
  let cHint = decodeURIComponent(ctx.match[3] || '');
  const sess = state.userSession.get(ctx.from.id);
  if (!cHint || cHint === 'auto') {
    cHint = sess?.item?.countryName || sess?.countryName || '';
  }
  await ctx.answerCbQuery('Fetching new numbers in same country...');
  await assignAndShowNumber(ctx, srv, rng, cHint, true);
});

bot.action('toggle_auto_chk', async (ctx) => {
  const sess = state.userSession.get(ctx.from.id);
  if (!sess?.item) return ctx.answerCbQuery('No active number session.');
  sess.autoChecker = sess.autoChecker === false ? true : false;
  state.userSession.set(ctx.from.id, sess);
  await ctx.answerCbQuery(sess.autoChecker ? 'Auto Checker On' : 'Auto Checker Off');
  const card = buildNumberCard(sess);
  try {
    await rawEditMessageText(ctx.chat.id, ctx.callbackQuery.message.message_id, card.text, card.reply_markup);
  } catch (_) {}
  if (sess.autoChecker) {
    pollActiveSessionsForOtp().catch(() => {});
  }
});

bot.action('toggle_cc', async (ctx) => {
  const sess = state.userSession.get(ctx.from.id);
  if (!sess?.item) return ctx.answerCbQuery('No active number session.');
  sess.stripCC = !sess.stripCC;
  state.userSession.set(ctx.from.id, sess);
  await ctx.answerCbQuery(sess.stripCC ? 'CC Removed' : 'CC Restored');
  const card = buildNumberCard(sess);
  try {
    await rawEditMessageText(ctx.chat.id, ctx.callbackQuery.message.message_id, card.text, card.reply_markup);
  } catch (_) {}
});

bot.hears(/^🟣 WALLET(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  await registerUser(ctx.from.id);
  const bal = state.rewardEnabled ? Number(state.balances[String(ctx.from.id)] || 0) : 0;
  const walletText =
    `🟪 *WALLET BOARD*\n` +
    `🟦 *ID:* \`${ctx.from.id}\`\n` +
    `🟩 *Balance:* *${bal}*\n` +
    `🟨 *Min Withdraw:* *${state.minWithdraw}*`;
  await sendCleanBoard(
    ctx,
    walletText,
    { inline_keyboard: [[{ text: '🟢 Get Number', callback_data: 'back_services', style: 'success' }]] }
  );
});

bot.hears(/^🔵 TRAFFIC(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  await registerUser(ctx.from.id);
  const total = Number(state.otpStats.total || 0);
  const list = Object.values(state.otpStats.byCountry || {});
  const body = !total || !list.length
    ? '🟩 *No OTPs received yet*'
    : `🟨 *Total:* *${total}*\n` + list.map((x) => {
        const pct = ((Number(x.count || 0) / total) * 100).toFixed(1);
        return `🟦 ${x.label}: *${x.count}/${total}* (*${pct}%*)`;
      }).join('\n');

  await sendCleanBoard(
    ctx,
    `🟦 *TRAFFIC BOARD*\n${body}`,
    { inline_keyboard: [[{ text: '🟢 Get Number', callback_data: 'back_services', style: 'primary' }]] }
  );
});

bot.hears(/^🟡 NUMBER FILE(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  await registerUser(ctx.from.id);
  const myHist = state.numberHistory.filter((x) => String(x.uid) === String(ctx.from.id)).slice(0, 10);
  const body = !myHist.length
    ? '🟩 *No number history yet*'
    : myHist.map((h, idx) => `🟦 ${idx + 1}. *${h.service}* (${h.country || ''}) | \`${h.phone}\` (Range: \`${h.range || 'auto'}\`)`).join('\n');

  await sendCleanBoard(
    ctx,
    `🟨 *NUMBER FILE BOARD*\n${body}`,
    { inline_keyboard: [[{ text: '🟢 Get Number', callback_data: 'back_services', style: 'success' }]] }
  );
});

bot.hears(/^🩷 SUPPORT(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  await registerUser(ctx.from.id);
  state.waitingSupportFrom.add(ctx.from.id);
  await sendCleanBoard(
    ctx,
    `🟪 *SUPPORT BOARD*\n🟩 *Type and send your support message*`,
    { inline_keyboard: [[{ text: '👤 Owner', url: `https://t.me/${String(state.ownerContact || 'noobxvau').replace(/^@/, '')}`, style: 'primary' }]] }
  );
});

bot.hears(/^💠 ADMIN PANEL(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  await showAdminBoardInReplyMenu(ctx);
});

bot.hears(/^⚙️ Panel 1(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  await openSinglePanelManagerBoard(ctx, 'panel1', false);
});

bot.hears(/^⚙️ Panel 2(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  await openSinglePanelManagerBoard(ctx, 'panel2', false);
});

bot.action(/^adm_open_(panel1|panel2)$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const pid = normalizePanelId(ctx.match[1]);
  state.adminWizard.delete(ctx.from.id);
  await ctx.answerCbQuery();
  await openSinglePanelManagerBoard(ctx, pid, true);
});

bot.action('adm_set_baseurl', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.set(ctx.from.id, { step: 'baseurl', panelId: 'panel1' });
  await ctx.answerCbQuery();
  await sendCleanBoard(
    ctx,
    `🌐 *SET PANEL 1 API URL*\n🟦 *Send Panel 1 Base URL (e.g. \`https://imssms.org/api/v1\`)*`,
    { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'adm_open_panel1', style: 'danger' }]] },
    true
  );
});

bot.action('adm_set_apikey', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.set(ctx.from.id, { step: 'key', panelId: 'panel1' });
  await ctx.answerCbQuery();
  await sendCleanBoard(
    ctx,
    `🔑 *SET PANEL 1 API KEY*\n🟦 *Send Panel 1 API Token / Key*`,
    { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'adm_open_panel1', style: 'danger' }]] },
    true
  );
});

bot.action('adm_set_p2_url', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.set(ctx.from.id, { step: 'p2_url', panelId: 'panel2' });
  await ctx.answerCbQuery();
  await sendCleanBoard(
    ctx,
    `🌐 *SET PANEL 2 API URL (NXV SMS)*\n🟦 *Send Panel 2 Base URL (e.g. \`https://nxv-sms.vercel.app\`)*`,
    { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'adm_open_panel2', style: 'danger' }]] },
    true
  );
});

bot.action('adm_set_p2_key', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.set(ctx.from.id, { step: 'p2_key', panelId: 'panel2' });
  await ctx.answerCbQuery();
  await sendCleanBoard(
    ctx,
    `🔑 *SET PANEL 2 API KEY*\n🟦 *Send Panel 2 API Key (e.g. \`nxv_live_...\`)*`,
    { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'adm_open_panel2', style: 'danger' }]] },
    true
  );
});

bot.action(/^adm_add_number_(panel1|panel2)$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const pid = normalizePanelId(ctx.match[1]);
  state.adminWizard.set(ctx.from.id, { step: 'add_num_service', panelId: pid });
  await ctx.answerCbQuery();
  await sendCleanBoard(
    ctx,
    `➕ *ADD NUMBER (${pid.toUpperCase()}) — STEP 1/3 (SERVICE)*\n` +
      `🟩 *Enter service name (e.g. \`Telegram\`, \`WhatsApp\`, \`Facebook\`)*`,
    { inline_keyboard: [[{ text: '⬅️ Back', callback_data: `adm_open_${pid}`, style: 'danger' }]] },
    true
  );
});

bot.action(/^adm_sync_panel_(panel1|panel2)$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const pid = normalizePanelId(ctx.match[1]);
  state.activeSyncPanel = pid;
  state.cachedRanges = null;
  state.pendingPanelSyncByCountry = new Map();
  await dbPut('config/activeSyncPanel', pid);
  await ctx.answerCbQuery(`Checking ${pid.toUpperCase()}...`);

  if (pid === 'panel2') {
    const groupedBuckets = await getPanel2GroupedRangesWithHits();
    if (!groupedBuckets.length) {
      return sendCleanBoard(
        ctx,
        `🔄 *SYNC PANEL 2 (NXV SMS)*\n🟩 *No active ranges/services found.*`,
        { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'adm_open_panel2', style: 'danger' }]] },
        true
      );
    }

    const rows = [
      [
        {
          text: `⚡ Send All to GET NUMBER (${groupedBuckets.length})`,
          callback_data: `p2_push_${encodeURIComponent('__ALL__')}`,
          style: 'success'
        }
      ]
    ];

    const topBuckets = groupedBuckets.slice(0, 20);
    for (let i = 0; i < topBuckets.length; i += 2) {
      const b1 = topBuckets[i];
      const row = [
        {
          text: `${b1.flag} ${b1.countryName} • ${b1.service} (${b1.hits} Hits)`,
          callback_data: `p2_push_${encodeURIComponent(b1.key)}`,
          style: 'primary'
        }
      ];
      if (topBuckets[i + 1]) {
        const b2 = topBuckets[i + 1];
        row.push({
          text: `${b2.flag} ${b2.countryName} • ${b2.service} (${b2.hits} Hits)`,
          callback_data: `p2_push_${encodeURIComponent(b2.key)}`,
          style: 'primary'
        });
      }
      rows.push(row);
    }
    rows.push([{ text: '⬅️ Back', callback_data: 'adm_open_panel2', style: 'danger' }]);

    const hitSummary = topBuckets
      .slice(0, 8)
      .map((b) => `• ${b.flag} *${b.countryName}* — *${b.service}* | Hits: *${b.hits}*`)
      .join('\n');

    const text =
      `🔄 *PANEL 2 (NXV SMS) SYNC & HITS*\n` +
      `${hitSummary}\n\n` +
      `🟩 *Tap any Service • Country button to send to GET NUMBER:*`;

    return sendCleanBoard(ctx, text, { inline_keyboard: rows }, true);
  }

  const fetched = await fetchPanelRawNumberRecords(pid);
  if (fetched.error) {
    return showAdminBoardInReplyMenu(ctx, `Failed to fetch numbers from ${pid.toUpperCase()}: ${fetched.error}`);
  }

  const grouped = groupFetchedPanelNumbersByCountry(fetched.records, pid);
  const availableCountries = [...grouped.values()].filter(
    (c) => Array.isArray(c.phones) && c.phones.length > 0
  );

  const filteredMap = new Map();
  const existingCountryNewLines = [];
  const brandNewCountryNames = [];

  for (const c of availableCountries) {
    filteredMap.set(c.countryKey, c);
    if (c.isExistingCountry) {
      existingCountryNewLines.push(`• ${c.countryLabel} (${c.countryIso}): *+${c.phones.length} new*`);
    } else {
      brandNewCountryNames.push(`${c.countryLabel} (${c.countryIso})`);
    }
  }
  state.pendingPanelSyncByCountry = filteredMap;

  if (!availableCountries.length) {
    return sendCleanBoard(
      ctx,
      `🔄 *SYNC NEW NUMBERS (${pid.toUpperCase()})*\n🟩 *No new unadded numbers found on this panel.*`,
      { inline_keyboard: [[{ text: '⬅️ Back', callback_data: `adm_open_${pid}`, style: 'danger' }]] },
      true
    );
  }

  const rows = [
    [
      {
        text: '⚡ Import All New',
        callback_data: `adm_sync_c_${encodeURIComponent('__ALL__')}`,
        style: 'success'
      }
    ]
  ];

  const formatSyncBtn = (c) =>
    c.isExistingCountry
      ? `${c.countryLabel} (${c.countryIso}) [+${c.phones.length} New]`
      : `${c.countryLabel} (${c.countryIso})`;

  for (let i = 0; i < availableCountries.length; i += 2) {
    const c1 = availableCountries[i];
    const row = [
      {
        text: formatSyncBtn(c1),
        callback_data: `adm_sync_c_${encodeURIComponent(c1.countryKey)}`,
        style: 'primary'
      }
    ];
    if (availableCountries[i + 1]) {
      const c2 = availableCountries[i + 1];
      row.push({
        text: formatSyncBtn(c2),
        callback_data: `adm_sync_c_${encodeURIComponent(c2.countryKey)}`,
        style: 'primary'
      });
    }
    rows.push(row);
  }
  rows.push([{ text: '⬅️ Back', callback_data: `adm_open_${pid}`, style: 'danger' }]);

  let infoSections = '';
  if (existingCountryNewLines.length) {
    infoSections += `\n🆕 *New Numbers in Existing GET NUMBER Countries:*\n${existingCountryNewLines.join('\n')}\n`;
  }
  if (brandNewCountryNames.length) {
    infoSections += `\n🌍 *New Countries (Never Added):*\n• ${brandNewCountryNames.join(', ')}\n`;
  }

  const text =
    `🔄 *SYNC UNADDED & NEW NUMBERS — ${pid.toUpperCase()}*\n` +
    `${infoSections}\n` +
    `🟩 *Select a country to add into GET NUMBER or import all:*`;

  return sendCleanBoard(ctx, text, { inline_keyboard: rows }, true);
});

bot.action(/^p2_push_(.+)$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const bucketKey = decodeURIComponent(ctx.match[1] || '');
  await ctx.answerCbQuery('Sending to GET NUMBER...');
  return addPanel2BucketToGetNumber(ctx, bucketKey);
});

bot.action(/^adm_sync_c_(.+)$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const cKey = decodeURIComponent(ctx.match[1] || '');
  await ctx.answerCbQuery();

  if (cKey === '__ALL__') {
    const cache = state.pendingPanelSyncByCountry;
    if (!cache || !cache.size) {
      return showAdminBoardInReplyMenu(ctx, 'Sync session expired. Tap Sync Numbers again.');
    }
    const pid = getActiveSyncPanelId();
    const text =
      `📲 *SELECT SERVICE FOR ALL COUNTRIES (${pid.toUpperCase()})*\n` +
      `🟦 *Choose a service below or tap Custom Service:*`;

    const markup = {
      inline_keyboard: [
        [
          { text: '🟢 Telegram', callback_data: `adm_sync_s_${encodeURIComponent('__ALL__')}__Telegram`, style: 'success' },
          { text: '🟢 WhatsApp', callback_data: `adm_sync_s_${encodeURIComponent('__ALL__')}__WhatsApp`, style: 'success' }
        ],
        [
          { text: '🔵 Facebook', callback_data: `adm_sync_s_${encodeURIComponent('__ALL__')}__Facebook`, style: 'primary' },
          { text: '✍️ Custom Service', callback_data: `adm_sync_custom_${encodeURIComponent('__ALL__')}`, style: 'primary' }
        ],
        [
          { text: '⬅️ Back to Countries', callback_data: `adm_sync_panel_${pid}`, style: 'danger' }
        ]
      ]
    };

    return sendCleanBoard(ctx, text, markup, true);
  }

  const bucket = state.pendingPanelSyncByCountry?.get(cKey);
  if (!bucket) {
    return showAdminBoardInReplyMenu(ctx, 'Sync session expired. Tap Sync Numbers again.');
  }

  const pid = normalizePanelId(bucket.panelId || 'panel1');
  const text =
    `📲 *SELECT SERVICE FOR ${bucket.countryLabel.toUpperCase()} (${bucket.countryIso}) — ${pid.toUpperCase()}*\n` +
    `🟦 *Choose a service below or tap Custom Service:*`;

  const markup = {
    inline_keyboard: [
      [
        { text: '🟢 Telegram', callback_data: `adm_sync_s_${encodeURIComponent(cKey)}__Telegram`, style: 'success' },
        { text: '🟢 WhatsApp', callback_data: `adm_sync_s_${encodeURIComponent(cKey)}__WhatsApp`, style: 'success' }
      ],
      [
        { text: '🔵 Facebook', callback_data: `adm_sync_s_${encodeURIComponent(cKey)}__Facebook`, style: 'primary' },
        { text: '✍️ Custom Service', callback_data: `adm_sync_custom_${encodeURIComponent(cKey)}`, style: 'primary' }
      ],
      [
        { text: '⬅️ Back to Countries', callback_data: `adm_sync_panel_${pid}`, style: 'danger' }
      ]
    ]
  };

  return sendCleanBoard(ctx, text, markup, true);
});

bot.action(/^adm_sync_s_(.+)__(.+)$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const cKey = decodeURIComponent(ctx.match[1] || '');
  const srv = decodeURIComponent(ctx.match[2] || 'Telegram');
  await ctx.answerCbQuery(`Importing into ${srv}...`);
  return commitSyncedCountryNumbers(ctx, cKey, srv);
});

bot.action(/^adm_sync_custom_(.+)$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const cKey = decodeURIComponent(ctx.match[1] || '');
  await ctx.answerCbQuery();

  if (cKey === '__ALL__') {
    const cache = state.pendingPanelSyncByCountry;
    if (!cache || !cache.size) {
      return showAdminBoardInReplyMenu(ctx, 'Sync session expired. Tap Sync Numbers again.');
    }
    state.adminWizard.set(ctx.from.id, {
      step: 'sync_custom_service',
      countryKey: '__ALL__'
    });
    return sendCleanBoard(
      ctx,
      `✍️ *CUSTOM SERVICE — ALL COUNTRIES*\n` +
        `🟩 *Type the service name for all synced new numbers*`,
      { inline_keyboard: [[{ text: '⬅️ Back', callback_data: `adm_sync_c_${encodeURIComponent('__ALL__')}`, style: 'danger' }]] },
      true
    );
  }

  const bucket = state.pendingPanelSyncByCountry?.get(cKey);
  if (!bucket) {
    return showAdminBoardInReplyMenu(ctx, 'Sync session expired. Tap Sync Numbers again.');
  }

  state.adminWizard.set(ctx.from.id, {
    step: 'sync_custom_service',
    countryKey: cKey
  });

  return sendCleanBoard(
    ctx,
    `✍️ *CUSTOM SERVICE — ${bucket.countryLabel} (${bucket.countryIso})*\n` +
      `🟩 *Type the service name for these new numbers*`,
    { inline_keyboard: [[{ text: '⬅️ Back', callback_data: `adm_sync_c_${encodeURIComponent(cKey)}`, style: 'danger' }]] },
    true
  );
});

bot.action(/^adm_del_used_(panel1|panel2)$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const pid = normalizePanelId(ctx.match[1]);
  const beforeCount = (state.customNumbers || []).length;

  state.customNumbers = (state.customNumbers || []).filter((x) => {
    const itemPid = normalizePanelId(x?.panelId || 'panel1');
    return !(itemPid === pid && Boolean(x?.used));
  });
  const removedCount = beforeCount - state.customNumbers.length;
  await dbPut('customNumbers/list', state.customNumbers);

  await ctx.answerCbQuery(`Deleted ${removedCount} used numbers`);
  await showAdminBoardInReplyMenu(
    ctx,
    `Deleted ${removedCount} used numbers from ${pid.toUpperCase()}.`
  );
});

bot.action(/^adm_del_menu_(panel1|panel2)$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const pid = normalizePanelId(ctx.match[1]);
  await ctx.answerCbQuery();
  await openDeleteNumbersMenu(ctx, pid, true);
});

bot.action(/^adm_del_srv_(panel1|panel2)__(.+)$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const pid = normalizePanelId(ctx.match[1]);
  const rawSrv = decodeURIComponent(ctx.match[2] || '').trim();
  const targetSrv = rawSrv.toLowerCase();
  const beforeCount = (state.customNumbers || []).length;

  state.customNumbers = (state.customNumbers || []).filter((x) => {
    const itemPid = normalizePanelId(x?.panelId || 'panel1');
    const itemSrv = (String(x?.service || 'Telegram').trim() || 'Telegram').toLowerCase();
    return !(itemPid === pid && itemSrv === targetSrv);
  });
  const removedCount = beforeCount - state.customNumbers.length;
  await dbPut('customNumbers/list', state.customNumbers);

  await ctx.answerCbQuery(`Deleted ${removedCount} numbers`);
  await showAdminBoardInReplyMenu(
    ctx,
    `Deleted ${removedCount} ${rawSrv} numbers from ${pid.toUpperCase()}.`
  );
});

bot.action(/^adm_del_sc_(panel1|panel2)__(.+)__(.+)$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const pid = normalizePanelId(ctx.match[1]);
  const rawSrv = decodeURIComponent(ctx.match[2] || '').trim();
  const rawCountryKey = decodeURIComponent(ctx.match[3] || '').trim();
  const targetSrv = rawSrv.toLowerCase();
  const targetCountryKey = rawCountryKey.toLowerCase();
  const beforeCount = (state.customNumbers || []).length;

  state.customNumbers = (state.customNumbers || []).filter((x) => {
    const itemPid = normalizePanelId(x?.panelId || 'panel1');
    const itemSrv = (String(x?.service || 'Telegram').trim() || 'Telegram').toLowerCase();
    const cInfo = resolveCountryInfo(x?.countryName || x?.phone, x?.phone);
    const itemCountryKey = String(x?.countryKey || cInfo.key || 'global').toLowerCase();
    return !(itemPid === pid && itemSrv === targetSrv && itemCountryKey === targetCountryKey);
  });

  const removedCount = beforeCount - state.customNumbers.length;
  await dbPut('customNumbers/list', state.customNumbers);

  await ctx.answerCbQuery(`Deleted ${removedCount} numbers`);
  await showAdminBoardInReplyMenu(
    ctx,
    `Deleted ${removedCount} ${rawSrv} (${rawCountryKey.toUpperCase()}) numbers from ${pid.toUpperCase()}.`
  );
});

bot.action('own_add_id', async (ctx) => {
  if (!isMainOwner(ctx.from.id)) {
    return ctx.answerCbQuery('Only Main Owner can add new owners.', { show_alert: true });
  }
  state.adminWizard.set(ctx.from.id, { step: 'add_owner_id' });
  await ctx.answerCbQuery();
  await sendCleanBoard(
    ctx,
    `➕ *ADD NEW OWNER ID*\n🟦 *Send Telegram User ID of the new owner (numbers only)*`,
    { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'own_back_menu', style: 'danger' }]] },
    true
  );
});

bot.action('own_set_tag', async (ctx) => {
  if (!isMainOwner(ctx.from.id)) {
    return ctx.answerCbQuery('Only Main Owner can edit owner contact.', { show_alert: true });
  }
  state.adminWizard.set(ctx.from.id, { step: 'owner' });
  await ctx.answerCbQuery();
  await sendCleanBoard(
    ctx,
    `✏️ *SET OWNER CONTACT*\n🟦 *Send new Owner username (@username)*`,
    { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'own_back_menu', style: 'danger' }]] },
    true
  );
});

bot.action(/^own_del_id_(\d+)$/, async (ctx) => {
  if (!isMainOwner(ctx.from.id)) {
    return ctx.answerCbQuery('Only Main Owner can delete owners.', { show_alert: true });
  }
  const targetId = Number(ctx.match[1]);
  if (targetId === MAIN_ADMIN_ID) {
    return ctx.answerCbQuery('Main Owner cannot be deleted.', { show_alert: true });
  }
  state.extraAdmins = (state.extraAdmins || []).filter((id) => Number(id) !== targetId);
  await dbPut('config/extraAdmins', state.extraAdmins);
  await ctx.answerCbQuery(`Removed owner ${targetId}`);
  await openOwnerManagerBoard(ctx, true);
});

bot.action('own_back_menu', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.delete(ctx.from.id);
  await ctx.answerCbQuery();
  await openOwnerManagerBoard(ctx, true);
});

bot.action('adm_back_board', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.delete(ctx.from.id);
  await ctx.answerCbQuery();
  await showAdminBoardInReplyMenu(ctx);
});

bot.hears(/^⬅️ Main Menu(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.delete(ctx.from.id);
  await sendCleanBoard(
    ctx,
    `🟩 *MAIN MENU BOARD*\n🟦 *Returned to main menu*`,
    getMainKeyboard(true)
  );
});

bot.hears(/^🧪 Test SMS(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const sampleItem = {
    service: 'Telegram',
    range: '249',
    phone: '+249123456789',
    countryName: 'Sudan',
    countryIso: 'SD',
    flag: '🇸🇩'
  };
  const sent = await deliverOtpToUserAndGroup(ctx.from.id, sampleItem, '284915', {
    sendToUser: false
  });

  if (sent.ok) {
    await showAdminBoardInReplyMenu(
      ctx,
      `Test SMS sent to OTP Group (${sent.target}) (Code: 284-915)`
    );
  } else {
    await showAdminBoardInReplyMenu(
      ctx,
      `Failed to send Test SMS: ${sent.reason}`
    );
  }
});

bot.hears(/^(?:🟢 API: ON|🔴 API: OFF)(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.apiEnabled = !state.apiEnabled;
  state.cachedRanges = null;
  state.cachedNumbers = null;
  await dbPut('config/apiUrlEnabled', state.apiEnabled);
  await showAdminBoardInReplyMenu(ctx, state.apiEnabled ? 'Panel API enabled.' : 'Panel API disabled.');
});

bot.hears(/^🔢 Range: (?:ON|OFF)(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.rangeEnabled = !state.rangeEnabled;
  await dbPut('config/rangeEnabled', state.rangeEnabled);
  await showAdminBoardInReplyMenu(ctx, state.rangeEnabled ? 'Range enabled.' : 'Range disabled.');
});

bot.hears(/^(?:💰 Reward: ON|⚪ Zero Mode)(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.rewardEnabled = !state.rewardEnabled;
  await dbPut('config/rewardEnabled', state.rewardEnabled);
  await showAdminBoardInReplyMenu(ctx, state.rewardEnabled ? 'Reward enabled.' : 'Zero balance mode enabled.');
});

bot.hears(/^(?:🔔 Alert: ON|🔕 Alert: OFF)(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.newNumberNotify = !state.newNumberNotify;
  await dbPut('config/newNumberNotify', state.newNumberNotify);
  await showAdminBoardInReplyMenu(ctx, state.newNumberNotify ? 'Stock & Hit Alerts enabled.' : 'Stock & Hit Alerts disabled.');
});

bot.hears(/^(?:📝 Mode: Short|📄 Mode: Long)(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.shortMsgMode = !state.shortMsgMode;
  await dbPut('config/shortMsgMode', state.shortMsgMode);
  await showAdminBoardInReplyMenu(ctx, `OTP Group format: ${state.shortMsgMode ? 'Short' : 'Long'}`);
});

bot.hears(/^(?:🔒 Gate: ON|🔓 Gate: OFF)(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.joinCheckEnabled = !state.joinCheckEnabled;
  await dbPut('config/joinCheckEnabled', state.joinCheckEnabled);
  await showAdminBoardInReplyMenu(ctx, state.joinCheckEnabled ? 'Join Gate enabled.' : 'Join Gate disabled.');
});

bot.hears(/^👤 Owner(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  await openOwnerManagerBoard(ctx, false);
});

bot.hears(/^📢 Main Group(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.set(ctx.from.id, { step: 'main_grp' });
  await sendCleanBoard(ctx, '📢 *MAIN GROUP BOARD*\n🟦 *Send Main Group link and Chat ID*', getAdminPanelAsMainKeyboard());
});

bot.hears(/^📩 OTP Group(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.set(ctx.from.id, { step: 'otp_grp' });
  await sendCleanBoard(
    ctx,
    '📩 *OTP GROUP BOARD*\n🟩 *Send OTP Group link and Chat ID (include -100... Chat ID for private links)*',
    getAdminPanelAsMainKeyboard()
  );
});

bot.hears(/^📡 Range Group(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.set(ctx.from.id, { step: 'rng_grp' });
  await sendCleanBoard(ctx, '📡 *RANGE GROUP BOARD*\n🟦 *Send Range Group link and Chat ID*', getAdminPanelAsMainKeyboard());
});

bot.hears(/^📣 Broadcast(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.set(ctx.from.id, { step: 'bcast' });
  await sendCleanBoard(ctx, '📣 *BROADCAST BOARD*\n🟨 *Type the broadcast message for all users*', getAdminPanelAsMainKeyboard());
});

bot.hears(/^👥 Stats(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const uStats = getUserUsageCounts();
  const totalBal = Object.values(state.balances || {}).reduce((a, b) => a + Number(b || 0), 0).toFixed(2);
  const text =
    `🟦 *SYSTEM STATS BOARD*\n` +
    `🟩 *Active Users:* *${uStats.activeUsers}*\n` +
    `🟥 *Blocked Bot Users:* *${uStats.blockedUsers}*\n` +
    `🟦 *Total Registered Users:* *${uStats.totalUsers}*\n` +
    `🟪 *Saved Numbers:* *${state.numberHistory.length}*\n` +
    `🟨 *Total OTPs:* *${state.otpStats.total}*\n` +
    `🟧 *User Balances Sum:* *${state.rewardEnabled ? totalBal : 0}*`;
  await sendCleanBoard(ctx, text, getAdminPanelAsMainKeyboard());
});

bot.hears(/^🧪 Balance API(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const activePid = getActiveSyncPanelId();
  const data = await fetchPanelBalanceRaw(activePid);
  const preview = JSON.stringify(data || { error: 'Panel API response unavailable' }, null, 2).slice(0, 1000);
  await sendCleanBoard(ctx, `🧪 *PANEL STATUS BOARD*\n🟦 \`${preview}\``, getAdminPanelAsMainKeyboard());
});

bot.hears(/^📡 Range API(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.cachedRanges = null;
  const list = await fetchActiveRanges(getActiveSyncPanelId());
  const preview = JSON.stringify(list.slice(0, 5), null, 2).slice(0, 1000);
  await sendCleanBoard(ctx, `📡 *ACTIVE RANGES (${list.length}) BOARD*\n🟪 \`${preview}\``, getAdminPanelAsMainKeyboard());
});

bot.hears(/^📊 Num Status(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const st = await getPanelAndPoolNumberUsageStats();

  const customSection =
    `🟩 *Number Pool (Panel 1 + Panel 2 + Uploaded):*\n` +
    `  • Total Numbers: *${st.customTotal}*\n` +
    `  • Used: *${st.customUsed}*\n` +
    `  • Unused (Ready): *${st.customUnused}*`;

  const text = `📊 *NUMBER USAGE STATUS*\n\n${customSection}`;
  await sendCleanBoard(ctx, text, getAdminPanelAsMainKeyboard());
});

bot.hears(/^🔗 Endpoints(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const ep1 = getPanelEndpoints('panel1');
  const ep2 = getPanelEndpoints('panel2');
  const text =
    `🔗 *DUAL PANEL ENDPOINTS*\n\n` +
    `🟦 *Panel 1 (IMS):*\n` +
    `• Messages (OTP): ${ep1.messages || 'Not Set'}\n` +
    `• Numbers (Sync): ${ep1.numbers || 'Not Set'}\n` +
    `• Ranges: ${ep1.ranges || 'Not Set'}\n\n` +
    `🟪 *Panel 2 (NXV SMS):*\n` +
    `• Base URL: ${ep2.base || 'Not Set'}\n` +
    `• Get Number: ${ep2.numbers || 'Not Set'}\n` +
    `• Get OTP: ${ep2.getOtp || 'Not Set'}\n` +
    `• Active Ranges: ${ep2.ranges || 'Not Set'}\n` +
    `• Balance: ${ep2.balance || 'Not Set'}`;
  await sendCleanBoard(ctx, text, getAdminPanelAsMainKeyboard());
});

bot.hears(/^🛡️ Info(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const text =
    `🛡️ *BOT INFO*\n\n` +
    `• Main Group: ${state.mainGroupLink}\n` +
    `• Owner: ${state.ownerContact}\n` +
    `• Email: mnshiddik11@gmail.com`;
  await sendCleanBoard(ctx, text, getAdminPanelAsMainKeyboard());
});

async function commitAddedNumbers(ctx, wiz) {
  const srv = String(wiz.service || 'Telegram').trim() || 'Telegram';
  const rawCountry = String(wiz.country || '').trim();
  const phones = Array.isArray(wiz.phones) ? wiz.phones : [];
  const pid = normalizePanelId(wiz.panelId || getActiveSyncPanelId());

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
    const resolvedRange = digits.slice(0, 6);

    addedEntries.push({
      service: srv,
      phone: finalPhone,
      panelId: pid,
      countryKey: cInfo.key,
      countryName: cInfo.name,
      countryIso: cInfo.iso,
      countryLabel: cInfo.label,
      flag: cInfo.flag,
      range: resolvedRange,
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
  await sendNewNumberNotificationToUsers({
    service: srv,
    countryLabel: firstEntry?.countryLabel || resolveCountryInfo(rawCountry).label,
    countryName: firstEntry?.countryName || resolveCountryInfo(rawCountry).name,
    flag: firstEntry?.flag || resolveCountryInfo(rawCountry).flag,
    range: firstEntry?.range || 'auto',
    count: addedEntries.length
  });

  return showAdminBoardInReplyMenu(
    ctx,
    `Added ${addedEntries.length} numbers (${firstEntry?.countryLabel || ''} • ${srv} • ${pid.toUpperCase()})`
  );
}

bot.on('document', async (ctx) => {
  const uid = ctx.from.id;
  await registerUser(uid);
  if (!isAnyAdmin(uid) || !state.adminWizard.has(uid)) return;

  const wiz = state.adminWizard.get(uid);
  if (wiz.step !== 'add_num_numbers') return;
  const pid = normalizePanelId(wiz.panelId || 'panel1');

  try {
    const fileId = ctx.message.document.file_id;
    const fileLink = await ctx.telegram.getFileLink(fileId);
    const resp = await axios.get(fileLink.href, { responseType: 'text', timeout: 25000 });
    const phones = parseNumbersFromInput(resp.data || '');

    if (!phones.length) {
      return sendCleanBoard(
        ctx,
        `⚠️ *No valid phone numbers found in file.*\nSend numbers or upload another \`.txt\` file.`,
        { inline_keyboard: [[{ text: '⬅️ Back', callback_data: `adm_open_${pid}`, style: 'danger' }]] },
        false
      );
    }

    state.adminWizard.delete(uid);
    wiz.phones = phones;
    return commitAddedNumbers(ctx, wiz);
  } catch (err) {
    console.error('[DOC ADD NUM ERR]:', err.message);
    return showAdminBoardInReplyMenu(ctx, 'Failed to read number file.');
  }
});

bot.on('text', async (ctx) => {
  const uid = ctx.from.id;
  await registerUser(uid);
  const txt = ctx.message.text.trim();

  if (state.waitingRangeFrom.has(uid)) {
    const service = state.waitingRangeFrom.get(uid);
    state.waitingRangeFrom.delete(uid);
    const cleanRange = txt.replace(/[^\dA-Za-z_-]/g, '');
    if (!cleanRange) {
      return sendCleanBoard(ctx, '🟧 *WARNING BOARD*\n🟦 *Enter a valid Range*', {
        inline_keyboard: [[{ text: '🔢 Set Range', callback_data: `ask_rng_${encodeURIComponent(service)}`, style: 'primary' }]]
      });
    }
    const sess = state.userSession.get(uid);
    const countryHint = sess?.item?.countryName || sess?.countryName || '';
    return assignAndShowNumber(ctx, service, cleanRange, countryHint, false);
  }

  if (isAnyAdmin(uid) && state.adminWizard.has(uid)) {
    const wiz = state.adminWizard.get(uid);
    const mode = wiz.step;
    const pid = normalizePanelId(wiz.panelId || 'panel1');

    if (mode === 'baseurl') {
      state.adminWizard.delete(uid);
      const cleanedUrl = txt.replace(/\/+$/, '');
      if (!/^https?:\/\/.+/i.test(cleanedUrl)) {
        return showAdminBoardInReplyMenu(ctx, 'Please enter a valid http/https Base URL for Panel 1.');
      }
      state.baseUrl = cleanedUrl;
      state.cachedRanges = null;
      state.cachedNumbers = null;
      hitSnapshotsByKey.clear();
      await dbPut('config/baseUrl', cleanedUrl);
      return showAdminBoardInReplyMenu(ctx, `Panel 1 API URL updated: ${getPanelBaseUrl('panel1')}`);
    }

    if (mode === 'key') {
      state.adminWizard.delete(uid);
      state.apiKey = txt;
      state.cachedRanges = null;
      state.cachedNumbers = null;
      await dbPut('config/apiKey', txt);
      return showAdminBoardInReplyMenu(ctx, 'Panel 1 API Key updated.');
    }

    if (mode === 'p2_url') {
      state.adminWizard.delete(uid);
      const cleanedUrl = txt.replace(/\/+$/, '');
      if (!/^https?:\/\/.+/i.test(cleanedUrl)) {
        return showAdminBoardInReplyMenu(ctx, 'Please enter a valid http/https API URL for Panel 2.');
      }
      state.panel2Url = cleanedUrl;
      state.cachedRanges = null;
      state.cachedNumbers = null;
      await dbPut('config/panel2Url', cleanedUrl);
      return showAdminBoardInReplyMenu(ctx, `Panel 2 API URL updated: ${getPanelBaseUrl('panel2')}`);
    }

    if (mode === 'p2_key') {
      state.adminWizard.delete(uid);
      state.panel2Key = txt;
      state.cachedRanges = null;
      state.cachedNumbers = null;
      await dbPut('config/panel2Key', txt);
      return showAdminBoardInReplyMenu(ctx, 'Panel 2 API Key updated.');
    }

    if (mode === 'sync_custom_service') {
      const cKey = wiz.countryKey;
      state.adminWizard.delete(uid);
      return commitSyncedCountryNumbers(ctx, cKey, txt);
    }

    if (mode === 'add_owner_id') {
      state.adminWizard.delete(uid);
      if (!isMainOwner(uid)) {
        return showAdminBoardInReplyMenu(ctx, 'Only Main Owner can add new owners.');
      }
      const newId = Number(txt.replace(/[^\d]/g, ''));
      if (!Number.isFinite(newId) || newId <= 0) {
        return showAdminBoardInReplyMenu(ctx, 'Invalid Telegram User ID.');
      }
      if (newId === MAIN_ADMIN_ID) {
        return showAdminBoardInReplyMenu(ctx, 'This ID is already Main Owner.');
      }
      state.extraAdmins = [...new Set([...(state.extraAdmins || []), newId])];
      await dbPut('config/extraAdmins', state.extraAdmins);
      return showAdminBoardInReplyMenu(ctx, `New owner added: ${newId}`);
    }

    if (mode === 'add_num_service') {
      wiz.service = txt;
      wiz.step = 'add_num_country';
      state.adminWizard.set(uid, wiz);
      return sendCleanBoard(
        ctx,
        `➕ *ADD NUMBER (${pid.toUpperCase()}) — STEP 2/3 (COUNTRY)*\n` +
          `🟦 *Service:* *${txt}*\n` +
          `🟩 *Enter country name or ISO code (e.g. \`Sudan\`, \`Vietnam\`, \`US\`)*`,
        { inline_keyboard: [[{ text: '⬅️ Back', callback_data: `adm_open_${pid}`, style: 'danger' }]] },
        false
      );
    }

    if (mode === 'add_num_country') {
      wiz.country = txt;
      wiz.step = 'add_num_numbers';
      state.adminWizard.set(uid, wiz);
      const cInfo = resolveCountryInfo(txt);
      return sendCleanBoard(
        ctx,
        `➕ *ADD NUMBER (${pid.toUpperCase()}) — STEP 3/3 (UNLIMITED NUMBERS OR FILE)*\n` +
          `🟦 *Service:* *${wiz.service}* | *Country:* *${cInfo.label} (${cInfo.iso})*\n` +
          `🟩 *Send unlimited numbers (one per line) or upload a \`.txt\` file*`,
        { inline_keyboard: [[{ text: '⬅️ Back', callback_data: `adm_open_${pid}`, style: 'danger' }]] },
        false
      );
    }

    if (mode === 'add_num_numbers') {
      const phones = parseNumbersFromInput(txt);
      if (!phones.length) {
        return sendCleanBoard(
          ctx,
          `⚠️ *No valid phone numbers found.*\nSend numbers or upload a \`.txt\` file.`,
          { inline_keyboard: [[{ text: '⬅️ Back', callback_data: `adm_open_${pid}`, style: 'danger' }]] },
          false
        );
      }
      state.adminWizard.delete(uid);
      wiz.phones = phones;
      return commitAddedNumbers(ctx, wiz);
    }

    state.adminWizard.delete(uid);

    if (mode === 'main_grp') {
      const parts = txt.split(/\s+/);
      state.mainGroupLink = parts[0];
      if (parts[1]) state.mainGroupId = parts[1];
      await dbPut('config/mainGroupLink', state.mainGroupLink);
      if (parts[1]) await dbPut('config/mainGroupId', state.mainGroupId);
      return showAdminBoardInReplyMenu(ctx, 'Main Group updated.');
    }
    if (mode === 'otp_grp') {
      const parts = txt.split(/\s+/);
      state.otpGroupLink = parts[0];
      if (parts[1]) state.otpGroupId = parts[1];
      await dbPut('config/otpGroupLink', state.otpGroupLink);
      if (parts[1]) await dbPut('config/otpGroupId', state.otpGroupId);
      return showAdminBoardInReplyMenu(ctx, 'OTP Group updated.');
    }
    if (mode === 'rng_grp') {
      const parts = txt.split(/\s+/);
      state.rangeGroupLink = parts[0];
      if (parts[1]) state.rangeGroupId = parts[1];
      await dbPut('config/rangeGroupLink', state.rangeGroupLink);
      if (parts[1]) await dbPut('config/rangeGroupId', state.rangeGroupId);
      return showAdminBoardInReplyMenu(ctx, 'Range Group updated.');
    }
    if (mode === 'owner') {
      state.ownerContact = txt;
      await dbPut('config/ownerContact', txt);
      return showAdminBoardInReplyMenu(ctx, 'Owner contact updated.');
    }
    if (mode === 'bcast') {
      let sent = 0;
      const newlyBlocked = new Set();
      for (const u of state.users) {
        try {
          await rawSendMessage(u, `🟧 *ANNOUNCEMENT BOARD*\n🟦 *${txt}*`, getMainKeyboard(isAnyAdmin(Number(u))));
          sent++;
        } catch (e) {
          const msg = String(e?.message || '');
          if (e?.response?.error_code === 403 || /bot was blocked by the user|user is deactivated/i.test(msg)) {
            newlyBlocked.add(String(u));
          }
        }
      }
      if (newlyBlocked.size > 0) {
        state.blockedUsers = [...new Set([...state.blockedUsers, ...newlyBlocked])];
        await dbPut('users/blocked', state.blockedUsers);
      }
      const uStats = getUserUsageCounts();
      return showAdminBoardInReplyMenu(
        ctx,
        `Broadcast sent to ${sent} users. Active: ${uStats.activeUsers}, Blocked: ${uStats.blockedUsers}`
      );
    }
  }

  if (state.waitingSupportFrom.has(uid)) {
    state.waitingSupportFrom.delete(uid);
    await rawSendMessage(SUPPORT_TARGET_ID, `📩 *SUPPORT FROM* \`${uid}\`\n🟩 *${txt}*`);
    return sendCleanBoard(ctx, '🟩 *SENT BOARD*\n🟦 *Your message has been sent to support*', {
      inline_keyboard: [[{ text: '🟢 Get Number', callback_data: 'back_services', style: 'success' }]]
    });
  }
});

http
  .createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Bot is running');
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
  if (FIREBASE_DB_URL) {
    const [
      u, blk, b, st, hist, activePanelDb, baseUrlDb, key, p2UrlDb, p2KeyDb, p2SyncedDb, customPool,
      en, rngEn, rewEn, notifEn, shMode, jc,
      mLink, mId, oLink, oId, rLink, rId, own, extraAdminsDb, vUsers
    ] = await Promise.all([
      dbGet('users/list'),
      dbGet('users/blocked'),
      dbGet('balances'),
      dbGet('stats/otps'),
      dbGet('history/numbers'),
      dbGet('config/activeSyncPanel'),
      dbGet('config/baseUrl'),
      dbGet('config/apiKey'),
      dbGet('config/panel2Url'),
      dbGet('config/panel2Key'),
      dbGet('config/panel2SyncedRanges'),
      dbGet('customNumbers/list'),
      dbGet('config/apiUrlEnabled'),
      dbGet('config/rangeEnabled'),
      dbGet('config/rewardEnabled'),
      dbGet('config/newNumberNotify'),
      dbGet('config/shortMsgMode'),
      dbGet('config/joinCheckEnabled'),
      dbGet('config/mainGroupLink'),
      dbGet('config/mainGroupId'),
      dbGet('config/otpGroupLink'),
      dbGet('config/otpGroupId'),
      dbGet('config/rangeGroupLink'),
      dbGet('config/rangeGroupId'),
      dbGet('config/ownerContact'),
      dbGet('config/extraAdmins'),
      dbGet('verifiedUsers')
    ]);
    if (Array.isArray(u)) state.users = u;
    if (Array.isArray(blk)) state.blockedUsers = blk;
    if (b && typeof b === 'object') state.balances = b;
    if (st && typeof st === 'object') {
      state.otpStats = { total: Number(st.total || 0), byCountry: st.byCountry || st.byRange || {} };
    }
    if (Array.isArray(hist)) state.numberHistory = hist;
    if (activePanelDb) state.activeSyncPanel = normalizePanelId(activePanelDb);
    if (baseUrlDb) state.baseUrl = String(baseUrlDb).trim();
    if (key) state.apiKey = key;
    if (p2UrlDb) state.panel2Url = String(p2UrlDb).trim();
    if (p2KeyDb) state.panel2Key = p2KeyDb;
    if (Array.isArray(p2SyncedDb)) state.panel2SyncedRanges = p2SyncedDb;
    if (Array.isArray(customPool)) state.customNumbers = customPool;
    if (typeof en === 'boolean') state.apiEnabled = en;
    if (typeof rngEn === 'boolean') state.rangeEnabled = rngEn;
    if (typeof rewEn === 'boolean') state.rewardEnabled = rewEn;
    if (typeof notifEn === 'boolean') state.newNumberNotify = notifEn;
    if (typeof shMode === 'boolean') state.shortMsgMode = shMode;
    if (typeof jc === 'boolean') state.joinCheckEnabled = jc;
    if (mLink) state.mainGroupLink = mLink;
    if (mId) state.mainGroupId = String(mId);
    if (oLink) state.otpGroupLink = oLink;
    if (oId) state.otpGroupId = String(oId);
    if (rLink) state.rangeGroupLink = rLink;
    if (rId) state.rangeGroupId = String(rId);
    if (own) state.ownerContact = String(own);
    if (Array.isArray(extraAdminsDb)) {
      state.extraAdmins = extraAdminsDb.map((id) => Number(id)).filter((n) => Number.isFinite(n) && n > 0 && n !== MAIN_ADMIN_ID);
    }
    if (vUsers && typeof vUsers === 'object') state.verifiedUsers = vUsers;
  }

  try {
    await bot.telegram.setMyCommands([
      { command: 'start', description: 'Open main menu' },
      { command: 'getnumber', description: 'Get new numbers' }
    ]);
  } catch (_) {}

  await bot.launch();
  console.log('English Dual-Panel Unlimited Bot running...');
})();

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
