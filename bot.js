const { Telegraf } = require('telegraf');
const axios = require('axios');
const http = require('http');

const BOT_TOKEN = process.env.BOT_TOKEN;
const RAW_FIREBASE_URL = String(process.env.FIREBASE_DB_URL || '').trim().replace(/\/+$/, '');
const FIREBASE_DB_URL = /^https?:\/\/.+/i.test(RAW_FIREBASE_URL) ? RAW_FIREBASE_URL : '';
const PORT = process.env.PORT || 10000;
const SELF_URL = String(process.env.RENDER_EXTERNAL_URL || process.env.WEBAPP_URL || '').trim().replace(/\/+$/, '');
const ENV_LEADERBOARD_URL = String(process.env.LEADERBOARD_WEBAPP_URL || '').trim();

const MAIN_ADMIN_ID = Number(process.env.MAIN_ADMIN_ID || 8771921458);
const BASE_ADMIN_IDS = [MAIN_ADMIN_ID];
const SUPPORT_TARGET_ID = MAIN_ADMIN_ID;

const LAMIX_DEFAULT_URL = String(process.env.LAMIX_BASE_URL || 'https://panel.lamix.org/api/v1')
  .trim()
  .replace(/\/+$/, '');
const LAMIX_DEFAULT_TOKEN = String(process.env.LAMIX_API_TOKEN || '').trim();

const IMS_DEFAULT_URL = String(process.env.IMS_BASE_URL || '').trim().replace(/\/+$/, '');
const IMS_DEFAULT_TOKEN = String(process.env.IMS_API_TOKEN || '').trim();

const UNIX_DEFAULT_URL = String(process.env.UNIX_BASE_URL || 'https://agent-api.unixsms.com/v2')
  .trim()
  .replace(/\/+$/, '');
const UNIX_DEFAULT_TOKEN = String(process.env.UNIX_API_TOKEN || '').trim();

const VOLTX_DEFAULT_URL = String(process.env.VOLTX_BASE_URL || 'https://api.2oo9.cloud/MXS47FLFX0U/tnevs/@public/api')
  .trim()
  .replace(/\/+$/, '');
const VOLTX_DEFAULT_TOKEN = String(process.env.VOLTX_API_TOKEN || '').trim();

const OTP_POLL_MS = 2500;

if (!BOT_TOKEN) {
  console.error('BOT_TOKEN missing');
  process.exit(1);
}

const bot = new Telegraf(BOT_TOKEN);
const httpClient = axios.create({
  timeout: 5000,
  maxContentLength: 20 * 1024 * 1024,
  maxBodyLength: 20 * 1024 * 1024
});
const regionNamesEn = typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;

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
  '204', '226', '236', '249', '250', '263', '289', '306', '343', '354', '365', '367', '368',
  '403', '416', '418', '428', '431', '437', '438', '450', '468', '474', '506', '514', '519',
  '548', '579', '581', '587', '604', '613', '639', '647', '672', '683', '705', '709', '742',
  '753', '778', '780', '782', '807', '819', '825', '867', '873', '902', '905', '942', '947'
]);

const DIAL_TO_ISO_ENTRIES = [
  ['1242', 'BS'], ['1246', 'BB'], ['1264', 'AI'], ['1268', 'AG'], ['1284', 'VG'], ['1340', 'VI'],
  ['1345', 'KY'], ['1441', 'BM'], ['1473', 'GD'], ['1649', 'TC'], ['1664', 'MS'], ['1670', 'MP'],
  ['1671', 'GU'], ['1684', 'AS'], ['1721', 'SX'], ['1758', 'LC'], ['1767', 'DM'], ['1784', 'VC'],
  ['1787', 'PR'], ['1809', 'DO'], ['1829', 'DO'], ['1849', 'DO'], ['1868', 'TT'], ['1869', 'KN'],
  ['1876', 'JM'], ['1939', 'PR'], ['211', 'SS'], ['212', 'MA'], ['213', 'DZ'], ['216', 'TN'],
  ['218', 'LY'], ['220', 'GM'], ['221', 'SN'], ['222', 'MR'], ['223', 'ML'], ['224', 'GN'],
  ['225', 'CI'], ['226', 'BF'], ['227', 'NE'], ['228', 'TG'], ['229', 'BJ'], ['230', 'MU'],
  ['231', 'LR'], ['232', 'SL'], ['233', 'GH'], ['234', 'NG'], ['235', 'TD'], ['236', 'CF'],
  ['237', 'CM'], ['238', 'CV'], ['239', 'ST'], ['240', 'GQ'], ['241', 'GA'], ['242', 'CG'],
  ['243', 'CD'], ['244', 'AO'], ['245', 'GW'], ['246', 'IO'], ['247', 'AC'], ['248', 'SC'],
  ['249', 'SD'], ['250', 'RW'], ['251', 'ET'], ['252', 'SO'], ['253', 'DJ'], ['254', 'KE'],
  ['255', 'TZ'], ['256', 'UG'], ['257', 'BI'], ['258', 'MZ'], ['260', 'ZM'], ['261', 'MG'],
  ['262', 'RE'], ['263', 'ZW'], ['264', 'NA'], ['265', 'MW'], ['266', 'LS'], ['267', 'BW'],
  ['268', 'SZ'], ['269', 'KM'], ['290', 'SH'], ['291', 'ER'], ['297', 'AW'], ['298', 'FO'],
  ['299', 'GL'], ['350', 'GI'], ['351', 'PT'], ['352', 'LU'], ['353', 'IE'], ['354', 'IS'],
  ['355', 'AL'], ['356', 'MT'], ['357', 'CY'], ['358', 'FI'], ['359', 'BG'], ['370', 'LT'],
  ['371', 'LV'], ['372', 'EE'], ['373', 'MD'], ['374', 'AM'], ['375', 'BY'], ['376', 'AD'],
  ['377', 'MC'], ['378', 'SM'], ['380', 'UA'], ['381', 'RS'], ['382', 'ME'], ['383', 'XK'],
  ['385', 'HR'], ['386', 'SI'], ['387', 'BA'], ['389', 'MK'], ['420', 'CZ'], ['421', 'SK'],
  ['423', 'LI'], ['500', 'FK'], ['501', 'BZ'], ['502', 'GT'], ['503', 'SV'], ['504', 'HN'],
  ['505', 'NI'], ['506', 'CR'], ['507', 'PA'], ['508', 'PM'], ['509', 'HT'], ['590', 'GP'],
  ['591', 'BO'], ['592', 'GY'], ['593', 'EC'], ['594', 'GF'], ['595', 'PY'], ['596', 'SR'],
  ['597', 'SR'], ['598', 'UY'], ['599', 'CW'], ['670', 'TL'], ['672', 'NF'], ['673', 'BN'],
  ['674', 'NR'], ['675', 'PG'], ['676', 'TO'], ['677', 'SB'], ['678', 'VU'], ['679', 'FJ'],
  ['680', 'PW'], ['681', 'WF'], ['682', 'CK'], ['683', 'NU'], ['685', 'WS'], ['686', 'KI'],
  ['687', 'NC'], ['688', 'TV'], ['689', 'PF'], ['690', 'TK'], ['691', 'FM'], ['692', 'MH'],
  ['850', 'KP'], ['852', 'HK'], ['853', 'MO'], ['855', 'KH'], ['856', 'LA'], ['880', 'BD'],
  ['886', 'TW'], ['960', 'MV'], ['961', 'LB'], ['962', 'JO'], ['963', 'SY'], ['964', 'IQ'],
  ['965', 'KW'], ['966', 'SA'], ['967', 'YE'], ['968', 'OM'], ['970', 'PS'], ['971', 'AE'],
  ['972', 'IL'], ['973', 'BH'], ['974', 'QA'], ['975', 'BT'], ['976', 'MN'], ['977', 'NP'],
  ['992', 'TJ'], ['993', 'TM'], ['994', 'AZ'], ['995', 'GE'], ['996', 'KG'], ['998', 'UZ'],
  ['20', 'EG'], ['27', 'ZA'], ['30', 'GR'], ['31', 'NL'], ['32', 'BE'], ['33', 'FR'],
  ['34', 'ES'], ['36', 'HU'], ['39', 'IT'], ['40', 'RO'], ['41', 'CH'], ['43', 'AT'],
  ['44', 'GB'], ['45', 'DK'], ['46', 'SE'], ['47', 'NO'], ['48', 'PL'], ['49', 'DE'],
  ['51', 'PE'], ['52', 'MX'], ['53', 'CU'], ['54', 'AR'], ['55', 'BR'], ['56', 'CL'],
  ['57', 'CO'], ['58', 'VE'], ['60', 'MY'], ['61', 'AU'], ['62', 'ID'], ['63', 'PH'],
  ['64', 'NZ'], ['65', 'SG'], ['66', 'TH'], ['81', 'JP'], ['82', 'KR'], ['84', 'VN'],
  ['86', 'CN'], ['90', 'TR'], ['91', 'IN'], ['92', 'PK'], ['93', 'AF'], ['94', 'LK'],
  ['95', 'MM'], ['98', 'IR'], ['7', 'RU'], ['1', 'US']
];

const ALL_ISO_CODES = [
  'AF','AX','AL','DZ','AS','AD','AO','AI','AQ','AG','AR','AM','AW','AU','AT','AZ','BS','BH','BD','BB','BY','BE','BZ','BJ','BM','BT','BO','BQ','BA','BW','BV','BR','IO','BN','BG','BF','BI','CV','KH','CM','CA','KY','CF','TD','CL','CN','CX','CC','CO','KM','CG','CD','CK','CR','CI','HR','CU','CW','CY','CZ','DK','DJ','DM','DO','EC','EG','SV','GQ','ER','EE','SZ','ET','FK','FO','FJ','FI','FR','GF','PF','TF','GA','GM','GE','DE','GH','GI','GR','GL','GD','GP','GU','GT','GG','GN','GW','GY','HT','HM','VA','HN','HK','HU','IS','IN','ID','IR','IQ','IE','IM','IL','IT','JM','JP','JE','JO','KZ','KE','KI','KP','KR','KW','KG','LA','LV','LB','LS','LR','LY','LI','LT','LU','MO','MG','MW','MY','MV','ML','MT','MH','MQ','MR','MU','YT','MX','FM','MD','MC','MN','ME','MS','MA','MZ','MM','NA','NR','NP','NL','NC','NZ','NI','NE','NG','NU','NF','MK','MP','NO','OM','PK','PW','PS','PA','PG','PY','PE','PH','PN','PL','PT','PR','QA','RE','RO','RU','RW','BL','SH','KN','LC','MF','PM','VC','WS','SM','ST','SA','SN','RS','SC','SL','SG','SX','SK','SI','SB','SO','ZA','GS','SS','ES','LK','SD','SR','SJ','SE','CH','SY','TW','TJ','TZ','TH','TL','TG','TK','TO','TT','TN','TR','TM','TC','TV','UG','UA','AE','GB','US','UM','UY','UZ','VU','VE','VN','VG','VI','WF','EH','YE','ZM','ZW'
];

const COUNTRY_NAME_TO_ISO = new Map(ALL_ISO_CODES.map((iso) => [isoToCountryName(iso).toLowerCase(), iso]));
COUNTRY_NAME_TO_ISO.set('uk', 'GB');
COUNTRY_NAME_TO_ISO.set('united kingdom', 'GB');
COUNTRY_NAME_TO_ISO.set('great britain', 'GB');
COUNTRY_NAME_TO_ISO.set('usa', 'US');
COUNTRY_NAME_TO_ISO.set('united states', 'US');
COUNTRY_NAME_TO_ISO.set('united states of america', 'US');
COUNTRY_NAME_TO_ISO.set('uae', 'AE');
COUNTRY_NAME_TO_ISO.set('guinea', 'GN');
COUNTRY_NAME_TO_ISO.set('republic of guinea', 'GN');
COUNTRY_NAME_TO_ISO.set('guinea-bissau', 'GW');
COUNTRY_NAME_TO_ISO.set('equatorial guinea', 'GQ');
COUNTRY_NAME_TO_ISO.set('maldives', 'MV');
COUNTRY_NAME_TO_ISO.set('ivory coast', 'CI');
COUNTRY_NAME_TO_ISO.set('ivory cost', 'CI');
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
  tableOtpMode: true,
  newNumberNotify: true,
  activeProvider: 'voltx',
  baseUrl: LAMIX_DEFAULT_URL,
  apiKey: LAMIX_DEFAULT_TOKEN,
  imsBaseUrl: IMS_DEFAULT_URL,
  imsApiKey: IMS_DEFAULT_TOKEN,
  unixBaseUrl: UNIX_DEFAULT_URL,
  unixApiKey: UNIX_DEFAULT_TOKEN,
  voltxBaseUrl: VOLTX_DEFAULT_URL,
  voltxApiKey: VOLTX_DEFAULT_TOKEN,
  customNumbers: [],
  joinCheckEnabled: true,
  mainGroupLink: process.env.MAIN_GROUP_LINK || 'https://t.me/nhbdofficial',
  mainGroupId: process.env.MAIN_GROUP_ID || '',
  otpGroupLink: process.env.OTP_GROUP_LINK || 'https://t.me/nhbdofficial',
  otpGroupId: process.env.OTP_GROUP_ID || '',
  supportGroupLink: process.env.SUPPORT_GROUP_LINK || process.env.MAIN_GROUP_LINK || 'https://t.me/nhbdofficial',
  supportGroupId: process.env.SUPPORT_GROUP_ID || '',
  rangeGroupLink: process.env.RANGE_GROUP_LINK || 'https://t.me/nhbdofficial',
  rangeGroupId: process.env.RANGE_GROUP_ID || '',
  withdrawGroupLink: process.env.WITHDRAW_GROUP_LINK || 'https://t.me/nhbdofficial',
  withdrawGroupId: process.env.WITHDRAW_GROUP_ID || '',
  leaderboardWebAppUrl: ENV_LEADERBOARD_URL,
  ownerContact: '@Owener07621',
  extraAdmins: [],
  userProfiles: {},
  userOtpCounts: {},
  verifiedUsers: {},
  otpReward: 0.55,
  referReward: 0.2,
  minWithdraw: 50,
  menuLabels: {
    getNumber: '🟢 GET NUMBER ⋮⋮⋮⋮',
    leaderboard: '🏆 LEADERBOARD',
    wallet: '🟣 WALLET ⋮⋮⋮⋮',
    traffic: '🔵 TRAFFIC ⋮⋮⋮⋮',
    numberFile: '🟡 NUMBER FILE ⋮⋮⋮⋮',
    support: '🩷 SUPPORT ⋮⋮⋮⋮'
  },
  fakeOtpConfig: {
    autoEnabled: false,
    intervalSeconds: 30,
    service: 'Facebook',
    countryName: 'Cameroon',
    prefix: '237',
    otpDigits: 6,
    templatePrefix: 'Your code is'
  },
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

const deliveredOtpKeys = new Set();
const usedFakeNumbers = new Set();
const avatarCache = new Map();
let lastProviderCallTs = 0;
let rateLimitedUntilTs = 0;
let isOtpPollingRunning = false;
let lastAutoFakeTs = 0;

function rememberDeliveredOtpKey(key) {
  if (!key) return;
  deliveredOtpKeys.add(key);
  if (deliveredOtpKeys.size > 10000) {
    const first = deliveredOtpKeys.values().next().value;
    deliveredOtpKeys.delete(first);
  }
}

function getLeaderboardMiniAppUrl() {
  const explicit = String(state.leaderboardWebAppUrl || ENV_LEADERBOARD_URL || '').trim();
  if (/^https:\/\//i.test(explicit)) return explicit;
  if (/^https:\/\//i.test(SELF_URL)) return `${SELF_URL}/leaderboard`;
  return '';
}

function getDisplayNameForUser(uid, fallbackName = '') {
  const idStr = String(uid || '').trim();
  const prof = state.userProfiles?.[idStr];
  const combined = [prof?.first_name, prof?.last_name].filter(Boolean).join(' ').trim();
  if (combined) return combined;
  if (prof?.username) return `@${String(prof.username).replace(/^@/, '')}`;
  if (fallbackName) return fallbackName;
  return idStr.length > 6 ? `User ${idStr.slice(-4)}` : `User ${idStr}`;
}

function isUserBlocked(userId) {
  return (state.blockedUsers || []).map((x) => String(x).trim()).includes(String(userId || '').trim());
}

function getLeaderboardRows(limit = 25) {
  const allIds = [...new Set([
    ...(state.users || []),
    ...(state.blockedUsers || []),
    ...Object.keys(state.balances || {}),
    ...Object.keys(state.userProfiles || {}),
    ...Object.keys(state.userOtpCounts || {}),
    String(MAIN_ADMIN_ID)
  ].map((id) => String(id).trim()).filter(Boolean))];

  const countByUid = new Map();
  for (const h of state.numberHistory || []) {
    const uid = String(h?.uid || '').trim();
    if (!uid) continue;
    countByUid.set(uid, (countByUid.get(uid) || 0) + 1);
  }

  const rawList = allIds.map((uid) => {
    const numbersCount = countByUid.get(uid) || 0;
    const balance = state.rewardEnabled ? Number(state.balances[uid] || 0) : 0;
    const receivedOtps = Number(state.userOtpCounts?.[uid] || 0);
    const displayName = getDisplayNameForUser(uid);
    return {
      uid,
      name: displayName,
      shortUid: uid.length > 6 ? `${uid.slice(0, 3)}•••${uid.slice(-3)}` : uid,
      avatarUrl: `/api/avatar/${encodeURIComponent(uid)}`,
      otps: receivedOtps,
      numbers: numbersCount,
      balance: Number(balance.toFixed(2)),
      blocked: isUserBlocked(uid)
    };
  });

  rawList.sort((a, b) => b.otps - a.otps || b.numbers - a.numbers || b.balance - a.balance);
  return rawList.slice(0, limit).map((row, index) => ({ rank: index + 1, ...row }));
}

function createFallbackAvatarSvg(userId) {
  const idStr = String(userId || '').trim();
  const label = getDisplayNameForUser(idStr).replace(/^@/, '').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || 'TG';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#16a34a"/><stop offset="100%" stop-color="#0284c7"/></linearGradient></defs><rect width="96" height="96" rx="48" fill="url(#g)"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="Arial,sans-serif" font-size="34" font-weight="bold">${label}</text></svg>`;
}

function detectImageMimeType(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return 'image/gif';
  if (buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46) return 'image/webp';
  return 'image/jpeg';
}

async function fetchTelegramUserAvatarBuffer(userId) {
  const uid = String(userId || '').replace(/[^\d]/g, '');
  if (!uid) return null;
  const cached = avatarCache.get(uid);
  if (cached && Date.now() - cached.ts < 30 * 60 * 1000) return cached.buf;
  try {
    const photosRes = await bot.telegram.callApi('getUserProfilePhotos', { user_id: Number(uid), limit: 1 });
    const sizes = photosRes?.photos?.[0];
    if (!Array.isArray(sizes) || !sizes.length) {
      avatarCache.set(uid, { buf: null, ts: Date.now() });
      return null;
    }
    const bestPhoto = sizes[sizes.length - 1];
    const fileRes = await bot.telegram.callApi('getFile', { file_id: bestPhoto.file_id });
    if (!fileRes?.file_path) {
      avatarCache.set(uid, { buf: null, ts: Date.now() });
      return null;
    }
    const fileUrl = `https://api.telegram.org/file/bot${BOT_TOKEN}/${fileRes.file_path}`;
    const imgResp = await httpClient.get(fileUrl, { responseType: 'arraybuffer', timeout: 3000 });
    const buf = Buffer.from(imgResp.data);
    avatarCache.set(uid, { buf, ts: Date.now() });
    return buf;
  } catch (_) {
    avatarCache.set(uid, { buf: null, ts: Date.now() });
    return null;
  }
}

function renderLeaderboardMiniAppHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>OTP Leaderboard Mini App</title>
  <script src="https://telegram.org/js/telegram-web-app.js"></script>
  <style>
    :root {
      --bg: #0f172a; --card: #1e293b; --card-2: #26354d; --text: #f8fafc; --muted: #94a3b8;
      --accent-2: #38bdf8; --gold: #facc15; --silver: #e2e8f0; --bronze: #fb923c;
      --border: rgba(148, 163, 184, 0.16);
    }
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    body { background: var(--bg); color: var(--text); min-height: 100vh; padding: 16px 14px 32px; }
    .container { max-width: 520px; margin: 0 auto; }
    .header { background: linear-gradient(135deg, #16a34a 0%, #0284c7 100%); border-radius: 18px; padding: 18px; margin-bottom: 14px; }
    .header-top { display: flex; align-items: center; gap: 12px; }
    .avatar-circle { width: 46px; height: 46px; border-radius: 50%; display: grid; place-items: center; font-weight: 800; font-size: 16px; background: rgba(15,23,42,0.45); border: 2px solid rgba(255,255,255,0.85); color: #fff; flex-shrink: 0; }
    .avatar-img { width: 42px; height: 42px; border-radius: 50%; object-fit: cover; border: 2px solid rgba(148, 163, 184, 0.35); background: #0f172a; flex-shrink: 0; }
    .header h1 { font-size: 19px; font-weight: 800; }
    .header p { font-size: 12.5px; opacity: 0.94; margin-top: 3px; }
    .me-card { background: var(--card); border: 1px solid var(--border); border-radius: 14px; padding: 12px 14px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center; gap: 10px; }
    .me-left { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .me-title { font-size: 11px; color: var(--muted); }
    .me-name { font-size: 14px; font-weight: 700; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .me-badge { background: rgba(34, 197, 94, 0.15); color: #4ade80; border: 1px solid rgba(34, 197, 94, 0.35); padding: 6px 11px; border-radius: 999px; font-weight: 700; font-size: 12px; flex-shrink: 0; }
    .list { display: flex; flex-direction: column; gap: 10px; }
    .row { background: var(--card); border: 1px solid var(--border); border-radius: 14px; padding: 11px 13px; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .row.me { border-color: var(--accent-2); background: var(--card-2); }
    .left { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .rank { width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center; font-weight: 800; font-size: 12px; background: rgba(148,163,184,0.12); flex-shrink: 0; }
    .r1 { background: rgba(250, 204, 21, 0.2); color: var(--gold); }
    .r2 { background: rgba(226, 232, 240, 0.2); color: var(--silver); }
    .r3 { background: rgba(251, 146, 60, 0.2); color: var(--bronze); }
    .uid { font-weight: 700; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sub { font-size: 11.5px; color: var(--muted); margin-top: 2px; }
    .right { text-align: right; flex-shrink: 0; }
    .pts { font-weight: 800; font-size: 14px; color: #4ade80; }
    .bal { font-size: 11.5px; color: var(--accent-2); margin-top: 2px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="header-top">
        <div class="avatar-circle">🏆</div>
        <div>
          <h1>Top OTP Leaderboard</h1>
          <p id="summaryText">Live rankings ready</p>
        </div>
      </div>
    </div>
    <div class="me-card">
      <div class="me-left">
        <img class="avatar-img" id="myAvatar" src="/api/avatar/${MAIN_ADMIN_ID}" alt="Profile" />
        <div style="min-width:0;">
          <div class="me-title">YOUR TELEGRAM PROFILE</div>
          <div class="me-name" id="myName">Telegram User</div>
        </div>
      </div>
      <div class="me-badge" id="myRankBadge">Rank #1 • 0 OTP</div>
    </div>
    <div class="list" id="lbList"></div>
  </div>
  <script>
    const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
    if (tg) {
      try { tg.ready(); } catch (_) {}
      try { tg.expand(); } catch (_) {}
    }
    const tgUser = tg && tg.initDataUnsafe && tg.initDataUnsafe.user ? tg.initDataUnsafe.user : null;
    const currentUserId = tgUser && tgUser.id ? String(tgUser.id) : '${MAIN_ADMIN_ID}';
    const currentUserName = tgUser
      ? ([tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ') || (tgUser.username ? '@' + tgUser.username : 'User ' + currentUserId))
      : 'Telegram User';

    document.getElementById('myName').textContent = currentUserName;
    const myAvatarEl = document.getElementById('myAvatar');
    myAvatarEl.src = '/api/avatar/' + encodeURIComponent(currentUserId) + '?t=' + Date.now();

    function buildFallbackRows(totalOtps, activeUsers) {
      return [{
        rank: 1,
        uid: currentUserId,
        name: currentUserName,
        shortUid: currentUserId.length > 6 ? currentUserId.slice(0, 3) + '•••' + currentUserId.slice(-3) : currentUserId,
        avatarUrl: '/api/avatar/' + encodeURIComponent(currentUserId),
        otps: 0,
        numbers: 0,
        balance: 0
      }];
    }

    function renderRows(rows, totalOtps, activeUsers) {
      const list = Array.isArray(rows) && rows.length ? rows : buildFallbackRows(totalOtps, activeUsers);
      const countActive = Math.max(Number(activeUsers) || 0, list.length);
      document.getElementById('summaryText').textContent =
        'Total OTPs: ' + (Number(totalOtps) || 0) + ' • Active Users: ' + countActive;

      const meRow = list.find(r => String(r.uid) === currentUserId) || list[0];
      if (meRow) {
        document.getElementById('myRankBadge').textContent = 'Rank #' + meRow.rank + ' • ' + (Number(meRow.otps) || 0) + ' OTP';
      }

      const listEl = document.getElementById('lbList');
      listEl.innerHTML = list.map(r => {
        const isMe = String(r.uid) === currentUserId;
        const rankClass = r.rank === 1 ? 'r1' : r.rank === 2 ? 'r2' : r.rank === 3 ? 'r3' : '';
        const medal = r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : '#' + r.rank;
        const labelName = r.name || r.shortUid;
        const avSrc = r.avatarUrl || ('/api/avatar/' + encodeURIComponent(r.uid));
        return '<div class="row ' + (isMe ? 'me' : '') + '">' +
          '<div class="left">' +
            '<div class="rank ' + rankClass + '">' + medal + '</div>' +
            '<img class="avatar-img" src="' + avSrc + '" alt="Avatar" loading="lazy" />' +
            '<div style="min-width:0;">' +
              '<div class="uid">' + (isMe ? 'You • ' : '') + labelName + '</div>' +
              '<div class="sub">ID: ' + r.shortUid + ' • Numbers: ' + (Number(r.numbers) || 0) + '</div>' +
            '</div>' +
          '</div>' +
          '<div class="right">' +
            '<div class="pts">' + (Number(r.otps) || 0) + ' OTP</div>' +
            '<div class="bal">৳' + Number(r.balance || 0).toFixed(2) + '</div>' +
          '</div>' +
        '</div>';
      }).join('');
    }

    renderRows([], 0, 1);

    async function loadLeaderboard() {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      try {
        const res = await fetch('/api/leaderboard?t=' + Date.now(), { signal: controller.signal, cache: 'no-store' });
        clearTimeout(timer);
        if (!res.ok) return;
        const data = await res.json();
        renderRows(data.leaderboard, data.totalOtps || 0, data.activeUsers || 1);
      } catch (_) {
        clearTimeout(timer);
      }
    }

    loadLeaderboard();
    setInterval(loadLeaderboard, 15000);
  </script>
</body>
</html>`;
}

function safeAnswerCb(ctx, text = '', showAlert = false) {
  if (!ctx?.callbackQuery) return Promise.resolve();
  return ctx.answerCbQuery(text, showAlert ? { show_alert: true } : undefined).catch(() => {});
}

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

function normalizeProvider(p) {
  const val = String(p || '').trim().toLowerCase();
  if (val === 'ims') return 'ims';
  if (val === 'unix' || val === 'unixsms' || val === 'unix_sms') return 'unix';
  if (val === 'voltx' || val === 'voltx_sms' || val === 'voltxsms' || val === '2oo9') return 'voltx';
  return 'lamix';
}

function getActiveProvider() {
  return normalizeProvider(state.activeProvider);
}

function cleanBaseUrl(rawUrl, provider = 'lamix') {
  const p = normalizeProvider(provider);
  let cleaned = String(rawUrl || '').trim().replace(/\/+$/, '');
  cleaned = cleaned
    .replace(/\/(messages|numbers|ranges|cdrs|cdr|sms|otp|getnumber|getnum|getnumbers|get_numbers|get-number|get-otp|liveaccess|success-otp|console|active-rangre|active-range|cancel-number|balance)$/i, '')
    .replace(/\/+$/, '');
  if (!cleaned) return '';
  if (!/^https?:\/\//i.test(cleaned)) cleaned = `https://${cleaned}`;
  if (p === 'lamix' && !/\/api\/v1$/i.test(cleaned) && /panel\.lamix\.org$/i.test(cleaned)) {
    cleaned = `${cleaned}/api/v1`;
  }
  if (p === 'unix' && !/\/v2$/i.test(cleaned) && /agent-api\.unixsms\.com$/i.test(cleaned)) {
    cleaned = `${cleaned}/v2`;
  }
  if (p === 'voltx' && !/\/@public\/api$/i.test(cleaned) && /2oo9\.cloud/i.test(cleaned)) {
    cleaned = `${cleaned}/@public/api`;
  }
  return cleaned;
}

function getProviderBaseUrl(provider = getActiveProvider()) {
  const p = normalizeProvider(provider);
  if (p === 'ims') return cleanBaseUrl(state.imsBaseUrl || IMS_DEFAULT_URL || '', 'ims');
  if (p === 'unix') return cleanBaseUrl(state.unixBaseUrl || UNIX_DEFAULT_URL || 'https://agent-api.unixsms.com/v2', 'unix');
  if (p === 'voltx') return cleanBaseUrl(state.voltxBaseUrl || VOLTX_DEFAULT_URL || 'https://api.2oo9.cloud/MXS47FLFX0U/tnevs/@public/api', 'voltx');
  return cleanBaseUrl(state.baseUrl || LAMIX_DEFAULT_URL || 'https://panel.lamix.org/api/v1', 'lamix');
}

function getProviderApiToken(provider = getActiveProvider()) {
  const p = normalizeProvider(provider);
  if (p === 'ims') return String(state.imsApiKey || IMS_DEFAULT_TOKEN || '').trim();
  if (p === 'unix') return String(state.unixApiKey || UNIX_DEFAULT_TOKEN || '').trim();
  if (p === 'voltx') return String(state.voltxApiKey || VOLTX_DEFAULT_TOKEN || '').trim();
  return String(state.apiKey || LAMIX_DEFAULT_TOKEN || '').trim();
}

function maskToken(token) {
  const t = String(token || '').trim();
  if (!t) return 'Not Set';
  if (t.length <= 10) return `${t.slice(0, 3)}****`;
  return `${t.slice(0, 8)}••••••••••••${t.slice(-4)}`;
}

function isProviderConfigured(provider = getActiveProvider()) {
  return Boolean(state.apiEnabled && getProviderBaseUrl(provider) && getProviderApiToken(provider));
}

function getProviderEndpoints(provider = getActiveProvider()) {
  const p = normalizeProvider(provider);
  const root = getProviderBaseUrl(p);
  if (!root) return { provider: p, base: '', ranges: '', numbers: '', cdrs: '', messages: '' };
  if (p === 'voltx') {
    return {
      provider: 'voltx',
      base: root,
      ranges: `${root}/liveaccess`,
      numbers: `${root}/getnum`,
      cdrs: `${root}/console`,
      messages: `${root}/success-otp`
    };
  }
  if (p === 'unix') {
    return {
      provider: 'unix',
      base: root,
      ranges: '',
      numbers: '',
      cdrs: `${root}/cdr`,
      messages: `${root}/cdr`
    };
  }
  return {
    provider: p,
    base: root,
    ranges: `${root}/ranges`,
    numbers: `${root}/numbers`,
    cdrs: `${root}/cdrs`,
    messages: `${root}/messages`
  };
}

function buildProviderUrl(endpointUrl, extraParams = {}, provider = getActiveProvider()) {
  const p = normalizeProvider(provider);
  const rawEndpoint = String(endpointUrl || '').trim();
  const base = getProviderBaseUrl(p);
  const validEndpoint = /^https?:\/\//i.test(rawEndpoint)
    ? rawEndpoint
    : `${base}/${rawEndpoint.replace(/^\/+/, '')}`;
  const token = getProviderApiToken(p);
  const url = new URL(validEndpoint);
  if (token && p !== 'voltx') {
    url.searchParams.set('token', token);
  }
  Object.entries(extraParams).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      url.searchParams.set(k, String(v).trim());
    }
  });
  return url.toString();
}

async function paceProviderRateLimit(minGapMs = 450) {
  const now = Date.now();
  if (rateLimitedUntilTs > now) {
    await new Promise((resolve) => setTimeout(resolve, Math.min(rateLimitedUntilTs - now, 2500)));
  }
  const waitMs = Math.max(0, minGapMs - (Date.now() - lastProviderCallTs));
  if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
  lastProviderCallTs = Date.now();
}

async function callProviderRequest(endpointUrl, extraParams = {}, timeout = 5000, provider = getActiveProvider(), method = 'GET', bodyData = null) {
  const p = normalizeProvider(provider);
  await paceProviderRateLimit(p === 'lamix' ? 750 : 300);
  const token = getProviderApiToken(p);
  const fullUrl = buildProviderUrl(endpointUrl, method === 'GET' ? extraParams : {}, p);
  const headers = { Accept: 'application/json, text/plain, */*' };
  if (p === 'voltx') {
    if (token) headers.mauthapi = token;
    if (method === 'POST') headers['Content-Type'] = 'application/json';
  } else if (token && p !== 'unix') {
    headers.Authorization = `Bearer ${token}`;
  }
  try {
    if (method === 'POST') {
      return await httpClient.post(fullUrl, bodyData || extraParams || {}, { timeout, headers });
    }
    return await httpClient.get(fullUrl, { timeout, headers });
  } catch (err) {
    if (err?.response?.status === 429) {
      const retrySec = Number(err.response.headers?.['retry-after']) || 10;
      rateLimitedUntilTs = Date.now() + Math.min(retrySec, 30) * 1000;
    }
    throw err;
  }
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
  const candidates = [primaryInput, secondaryInput].filter((v) => v !== undefined && v !== null && String(v).trim() !== '');
  for (const raw of candidates) {
    const str = String(raw).trim();
    const cleanedText = str.replace(/x+$/i, '').trim();
    const lower = cleanedText.toLowerCase();
    if (/^[a-z]{2}$/i.test(lower)) return buildCountryResultFromIso(lower.toUpperCase());
    if (COUNTRY_NAME_TO_ISO.has(lower)) return buildCountryResultFromIso(COUNTRY_NAME_TO_ISO.get(lower));
    for (const [cName, iso] of COUNTRY_NAME_TO_ISO.entries()) {
      if (cName.length >= 4 && lower === cName) return buildCountryResultFromIso(iso);
    }
    for (const [cName, iso] of COUNTRY_NAME_TO_ISO.entries()) {
      if (cName.length >= 4 && new RegExp(`\\b${cName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lower)) {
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
      if (CANADA_AREA_CODES.has(area3)) return buildCountryResultFromIso('CA', `1${area3}`);
    }
    for (const [dial, iso] of DIAL_TO_ISO_ENTRIES) {
      if (digits.startsWith(dial)) return buildCountryResultFromIso(iso, dial);
    }
  }
  return { key: 'global', name: 'Global', iso: 'GL', label: '🌍 Global', flag: '🌍', dial: '' };
}

function cleanDoubleDialDigits(digits, dial) {
  let d = String(digits || '').replace(/[^\d]/g, '');
  const code = String(dial || '').replace(/[^\d]/g, '');
  if (!code) return d;
  const doubleCode = `${code}${code}`;
  while (d.startsWith(doubleCode)) {
    d = d.slice(code.length);
  }
  return d;
}

function isValidNumberForCountry(digits) {
  const cleanDigits = String(digits || '').replace(/[^\d]/g, '');
  return cleanDigits.length >= 7 && cleanDigits.length <= 15;
}

function normalizePhone(raw, countryHint = '') {
  const s = String(raw || '').trim();
  if (!s || /[xX*]{2,}/.test(s)) return null;
  let digits = s.replace(/[^\d]/g, '');
  if (digits.startsWith('00') && digits.length > 8) digits = digits.slice(2);
  const cInfo = countryHint ? resolveCountryInfo(countryHint, digits) : resolveCountryInfo(digits);
  if (cInfo?.dial) {
    digits = cleanDoubleDialDigits(digits, cInfo.dial);
  }
  if (!isValidNumberForCountry(digits)) return null;
  return `+${digits}`;
}

function parseNumbersFromInput(rawText) {
  const phones = [];
  for (const rawLine of String(rawText || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || (/^range\b/i.test(line) && /\bnumber\b/i.test(line))) continue;
    let picked = null;
    for (const tok of line.split(/[\t,|;]+|\s{2,}|\s+/)) {
      const cleanTok = tok.trim();
      if (!cleanTok || /[$@/A-Za-z_.]/.test(cleanTok)) continue;
      const digitsOnly = cleanTok.replace(/[^\d]/g, '');
      if (/^\d{7,15}$/.test(digitsOnly)) {
        const normalized = normalizePhone(digitsOnly);
        if (normalized) { picked = normalized; break; }
      }
    }
    if (!picked) {
      for (const m of line.match(/\+?\d[\d\s\-()]{6,18}\d/g) || []) {
        const d = m.replace(/[^\d]/g, '');
        if (/^\d{7,15}$/.test(d)) {
          const normalized = normalizePhone(d);
          if (normalized) { picked = normalized; break; }
        }
      }
    }
    if (picked && !phones.includes(picked)) phones.push(picked);
  }
  return phones;
}

function applyCountryDialIfMissing(rawPhone, countryInput = '') {
  let digits = String(rawPhone || '').replace(/[^\d]/g, '');
  if (digits.startsWith('00') && digits.length > 8) digits = digits.slice(2);
  if (!digits) return null;
  const cInfo = resolveCountryInfo(countryInput || digits, digits);
  if (cInfo?.dial) {
    digits = cleanDoubleDialDigits(digits, cInfo.dial);
    if (countryInput && !digits.startsWith(cInfo.dial)) {
      digits = `${cInfo.dial}${digits}`;
    }
  }
  if (!isValidNumberForCountry(digits)) return null;
  return `+${digits}`;
}

function maskPhoneForPublicChannel(rawPhone) {
  const digits = String(rawPhone || '').replace(/[^\d]/g, '');
  if (!digits) return 'ARF';
  if (digits.length >= 7) return `${digits.slice(0, digits.length - 6)}ARF${digits.slice(-3)}`;
  if (digits.length > 3) return `ARF${digits.slice(-3)}`;
  return `ARF${digits}`;
}

function formatDashedOtp(otpRaw) {
  const clean = String(otpRaw || '').replace(/\D/g, '');
  if (clean.length === 6) return `${clean.slice(0, 3)}-${clean.slice(3)}`;
  if (clean.length === 5 || clean.length === 4) return `${clean.slice(0, 2)}-${clean.slice(2)}`;
  return String(otpRaw || '').trim();
}

function extractOtpCodeFromText(textBody) {
  const raw = String(textBody || '').trim();
  if (!raw) return null;
  if (/^\d{4,8}$/.test(raw)) return raw;
  const labeledMatch = raw.match(/(?:code|otp|pin|verification|verify|telegram|whatsapp|facebook|instagram|tiktok|auth|login)[^\d]{0,18}(\d{4,8})\b/i);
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
  if (s.includes('tiktok')) return 'TT';
  return String(service || 'OTP').slice(0, 3).toUpperCase();
}

const FAKE_OTP_PROFILES = [
  { country: 'Maldives', iso: 'MV', code: '960', prefixes: ['960', '77', '79', '99'], len: 7, service: 'WhatsApp' },
  { country: 'Cameroon', iso: 'CM', code: '237', prefixes: ['67', '68', '69', '65'], len: 7, service: 'Facebook' },
  { country: 'Guinea', iso: 'GN', code: '224', prefixes: ['62', '66', '65', '61'], len: 7, service: 'WhatsApp' },
  { country: 'Indonesia', iso: 'ID', code: '62', prefixes: ['812', '813', '821', '852'], len: 8, service: 'Telegram' },
  { country: 'Philippines', iso: 'PH', code: '63', prefixes: ['917', '918', '927', '995'], len: 7, service: 'Instagram' },
  { country: 'Morocco', iso: 'MA', code: '212', prefixes: ['61', '62', '66', '67'], len: 7, service: 'WhatsApp' },
  { country: 'Colombia', iso: 'CO', code: '57', prefixes: ['300', '310', '320', '350'], len: 7, service: 'Facebook' },
  { country: 'Kenya', iso: 'KE', code: '254', prefixes: ['71', '72', '70', '74'], len: 7, service: 'Telegram' }
];

function randomDigitString(count) {
  let out = '';
  for (let i = 0; i < count; i++) out += Math.floor(Math.random() * 10);
  return out;
}

function generateUniqueFakeOtpItem() {
  const cfg = state.fakeOtpConfig || {};
  const otpLen = Number(cfg.otpDigits) === 5 ? 5 : 6;
  const preferredService = String(cfg.service || '').trim();
  const preferredCountry = String(cfg.countryName || '').trim();
  const preferredPrefix = String(cfg.prefix || '').replace(/[^\d]/g, '');

  for (let attempt = 0; attempt < 25; attempt++) {
    const p = FAKE_OTP_PROFILES[Math.floor(Math.random() * FAKE_OTP_PROFILES.length)];
    const cInfo = preferredCountry
      ? resolveCountryInfo(preferredCountry, preferredPrefix)
      : preferredPrefix
        ? resolveCountryInfo(preferredPrefix)
        : resolveCountryInfo(p.code);

    const dialCode = preferredPrefix || cInfo.dial || p.code;
    const prefix = p.prefixes[Math.floor(Math.random() * p.prefixes.length)];
    const rest = randomDigitString(Math.max(4, p.len - prefix.length));
    const phone = `+${dialCode}${prefix}${rest}`;

    if (!usedFakeNumbers.has(phone)) {
      usedFakeNumbers.add(phone);
      if (usedFakeNumbers.size > 5000) {
        const first = usedFakeNumbers.values().next().value;
        usedFakeNumbers.delete(first);
      }
      const otp = randomDigitString(otpLen);
      const finalCountryName = preferredCountry || (cInfo.name !== 'Global' ? cInfo.name : p.country);
      const finalIso = cInfo.iso !== 'GL' ? cInfo.iso : p.iso;
      const finalFlag = cInfo.flag !== '🌍' ? cInfo.flag : isoToFlag(p.iso);

      return {
        service: preferredService || p.service,
        range: `${dialCode}${prefix}`,
        phone,
        countryName: finalCountryName,
        countryIso: finalIso,
        flag: finalFlag,
        otp,
        smsText: `${cfg.templatePrefix || 'Your code is'} ${otp}`
      };
    }
  }

  const fallbackDigits = `${preferredPrefix || '960'}${randomDigitString(7)}`;
  const cInfo = resolveCountryInfo(preferredCountry || fallbackDigits, fallbackDigits);
  const otp = randomDigitString(otpLen);
  return {
    service: preferredService || 'WhatsApp',
    range: fallbackDigits.slice(0, 5),
    phone: `+${fallbackDigits}`,
    countryName: preferredCountry || cInfo.name,
    countryIso: cInfo.iso,
    flag: cInfo.flag,
    otp,
    smsText: `${cfg.templatePrefix || 'Your code is'} ${otp}`
  };
}

function sanitizeFirebasePath(dbPath) {
  return String(dbPath || '').split('/').map((seg) => encodeURIComponent(seg)).join('/');
}

async function dbGet(dbPath) {
  if (!FIREBASE_DB_URL) return null;
  try {
    const res = await httpClient.get(`${FIREBASE_DB_URL}/${sanitizeFirebasePath(dbPath)}.json`, { timeout: 3500 });
    return res.data;
  } catch (_) {
    return null;
  }
}

function dbPut(dbPath, data) {
  if (!FIREBASE_DB_URL) return Promise.resolve(false);
  return httpClient
    .put(`${FIREBASE_DB_URL}/${sanitizeFirebasePath(dbPath)}.json`, JSON.stringify(data === undefined ? null : data), {
      timeout: 3500,
      headers: { 'Content-Type': 'application/json' }
    })
    .then(() => true)
    .catch(() => false);
}

function persistUserSession(uid, sess) {
  if (!uid || !sess) return Promise.resolve();
  state.userSession.set(uid, sess);
  if (!FIREBASE_DB_URL) return Promise.resolve();
  const serializable = {
    uid: String(uid),
    item: sess.item || null,
    items: Array.isArray(sess.items) ? sess.items : (sess.item ? [sess.item] : []),
    countryKey: sess.countryKey || 'global',
    countryName: sess.countryName || 'Global',
    stripCC: Boolean(sess.stripCC),
    autoChecker: sess.autoChecker !== false,
    otpDelivered: Boolean(sess.otpDelivered),
    otpValue: sess.otpValue || null,
    chatId: sess.chatId || null,
    cardMsgId: sess.cardMsgId || null,
    updatedAt: Date.now()
  };
  return dbPut(`sessions/active/${uid}`, serializable);
}

function registerUser(userId, fromObj = null) {
  if (!userId) return Promise.resolve();
  const idStr = String(userId);
  const tasks = [];
  if (!state.users.includes(idStr)) {
    state.users.push(idStr);
    tasks.push(dbPut('users/list', state.users));
  }
  if (state.balances[idStr] === undefined) {
    state.balances[idStr] = 0;
    tasks.push(dbPut(`balances/${idStr}`, 0));
  }
  if (state.userOtpCounts[idStr] === undefined) {
    state.userOtpCounts[idStr] = 0;
    tasks.push(dbPut(`stats/userOtps/${idStr}`, 0));
  }
  if (fromObj && typeof fromObj === 'object') {
    const prof = {
      first_name: String(fromObj.first_name || '').trim(),
      last_name: String(fromObj.last_name || '').trim(),
      username: String(fromObj.username || '').trim(),
      updatedAt: Date.now()
    };
    const prev = state.userProfiles[idStr];
    if (!prev || prev.first_name !== prof.first_name || prev.last_name !== prof.last_name || prev.username !== prof.username) {
      state.userProfiles[idStr] = prof;
      tasks.push(dbPut(`users/profiles/${idStr}`, prof));
    }
  }
  return tasks.length ? Promise.allSettled(tasks) : Promise.resolve();
}

function markUserAsBlocked(userId) {
  const idStr = String(userId || '').trim();
  if (idStr && !state.blockedUsers.includes(idStr)) {
    state.blockedUsers.push(idStr);
    return dbPut('users/blocked', state.blockedUsers);
  }
  return Promise.resolve();
}

function unmarkUserAsBlocked(userId) {
  const idStr = String(userId || '').trim();
  if (!idStr) return Promise.resolve();
  const next = (state.blockedUsers || []).filter((x) => String(x).trim() !== idStr);
  if (next.length !== state.blockedUsers.length) {
    state.blockedUsers = next;
    return dbPut('users/blocked', state.blockedUsers);
  }
  return Promise.resolve();
}

function getUserUsageCounts() {
  const allIds = [...new Set([...(state.users || []), ...(state.blockedUsers || [])].map((x) => String(x).trim()).filter(Boolean))];
  const blockedSet = new Set((state.blockedUsers || []).map((x) => String(x).trim()).filter(Boolean));
  return { totalUsers: allIds.length, activeUsers: allIds.filter((id) => !blockedSet.has(id)).length, blockedUsers: blockedSet.size };
}

function getUserNumberUsageSummary(uid) {
  const idStr = String(uid || '').trim();
  const userEntries = (state.numberHistory || []).filter((h) => String(h?.uid || '').trim() === idStr);
  const countryCountMap = new Map();
  const serviceCountMap = new Map();

  for (const h of userEntries) {
    const cInfo = resolveCountryInfo(h?.country || h?.phone, h?.phone);
    const cLabel = h?.country && h.country !== '🌍 Global' ? h.country : cInfo.label;
    countryCountMap.set(cLabel, (countryCountMap.get(cLabel) || 0) + 1);
    const srv = String(h?.service || 'Unknown').trim();
    serviceCountMap.set(srv, (serviceCountMap.get(srv) || 0) + 1);
  }

  return {
    totalNumbers: userEntries.length,
    entries: userEntries,
    countries: [...countryCountMap.entries()].sort((a, b) => b[1] - a[1]),
    services: [...serviceCountMap.entries()].sort((a, b) => b[1] - a[1])
  };
}

function saveNumberToHistory(uid, item) {
  const list = Array.isArray(item.items) && item.items.length ? item.items : [item];
  const provider = normalizeProvider(item.panelId || getActiveProvider());
  for (const sub of list) {
    if (!sub?.phone || /[xX*]{2,}/.test(String(sub.phone))) continue;
    const entry = {
      uid: String(uid),
      service: sub.service,
      range: sub.range || 'auto',
      phone: sub.phone,
      panelId: provider,
      orderId: sub.orderId || null,
      country: sub.countryLabel,
      countryKey: sub.countryKey || resolveCountryInfo(sub.phone, sub.countryName).key,
      time: new Date().toISOString()
    };
    state.numberHistory = [entry, ...state.numberHistory.filter((x) => x.phone !== sub.phone)].slice(0, 1000);
  }
  return dbPut('history/numbers', state.numberHistory);
}

async function rawSendMessage(chatId, text, reply_markup = null) {
  const payload = { chat_id: chatId, text, parse_mode: 'Markdown' };
  if (reply_markup) payload.reply_markup = reply_markup;
  try {
    return await bot.telegram.callApi('sendMessage', payload);
  } catch (e) {
    if (e?.response?.error_code === 403 || /bot was blocked by the user|user is deactivated/i.test(String(e?.message || ''))) {
      markUserAsBlocked(chatId).catch(() => {});
    }
    throw e;
  }
}

async function rawEditMessageText(chatId, messageId, text, reply_markup = null) {
  const payload = { chat_id: chatId, message_id: messageId, text, parse_mode: 'Markdown' };
  if (reply_markup) payload.reply_markup = reply_markup;
  return bot.telegram.callApi('editMessageText', payload);
}

function rawDeleteMessage(chatId, messageId) {
  if (!chatId || !messageId) return Promise.resolve(null);
  return bot.telegram.callApi('deleteMessage', { chat_id: chatId, message_id: Number(messageId) }).catch(() => null);
}

function getMainKeyboard(isAdmin) {
  const labels = state.menuLabels || {};
  const rows = [
    [{ text: labels.getNumber || '🟢 GET NUMBER ⋮⋮⋮⋮', style: 'danger' }],
    [
      { text: labels.wallet || '🟣 WALLET ⋮⋮⋮⋮', style: 'success' },
      { text: labels.traffic || '🔵 TRAFFIC ⋮⋮⋮⋮', style: 'primary' }
    ],
    [
      { text: labels.numberFile || '🟡 NUMBER FILE ⋮⋮⋮⋮', style: 'danger' },
      { text: labels.support || '🩷 SUPPORT ⋮⋮⋮⋮', style: 'primary' }
    ]
  ];
  if (isAdmin) rows.push([{ text: '💠 ADMIN PANEL ⋮⋮⋮⋮', style: 'primary' }]);
  return { keyboard: rows, resize_keyboard: true, is_persistent: true };
}

function getAdminPanelAsMainKeyboard() {
  const lbUrl = getLeaderboardMiniAppUrl();
  const lbBtn = /^https:\/\//i.test(lbUrl)
    ? { text: '🏆 Admin Leaderboard', web_app: { url: lbUrl } }
    : { text: '🏆 Admin Leaderboard ⋮⋮⋮⋮', style: 'success' };
  const activeProv = getActiveProvider().toUpperCase();

  return {
    keyboard: [
      [lbBtn, { text: '🧹 Unused Nos ⋮⋮⋮⋮', style: 'danger' }],
      [{ text: state.apiEnabled ? '🟢 API: ON ⋮⋮⋮⋮' : '🔴 API: OFF ⋮⋮⋮⋮', style: state.apiEnabled ? 'success' : 'danger' }, { text: state.rangeEnabled ? '🔢 Range: ON ⋮⋮⋮⋮' : '🔢 Range: OFF ⋮⋮⋮⋮', style: state.rangeEnabled ? 'success' : 'danger' }],
      [{ text: state.rewardEnabled ? '💰 Reward: ON ⋮⋮⋮⋮' : '⚪ Zero Mode ⋮⋮⋮⋮', style: state.rewardEnabled ? 'success' : 'primary' }, { text: state.newNumberNotify ? '🔔 Alert: ON ⋮⋮⋮⋮' : '🔕 Alert: OFF ⋮⋮⋮⋮', style: state.newNumberNotify ? 'success' : 'danger' }],
      [{ text: state.tableOtpMode ? '📊 OTP: Table ⋮⋮⋮⋮' : '📄 OTP: Normal ⋮⋮⋮⋮', style: 'primary' }, { text: state.joinCheckEnabled ? '🔒 Gate: ON ⋮⋮⋮⋮' : '🔓 Gate: OFF ⋮⋮⋮⋮', style: state.joinCheckEnabled ? 'success' : 'danger' }],
      [{ text: `⚙️ Panels (${activeProv}) ⋮⋮⋮⋮`, style: 'success' }, { text: '💬 Support Grp ⋮⋮⋮⋮', style: 'primary' }],
      [{ text: '👥 Users ⋮⋮⋮⋮', style: 'success' }, { text: '📣 Broadcast ⋮⋮⋮⋮', style: 'primary' }],
      [{ text: '📢 Main Group ⋮⋮⋮⋮', style: 'primary' }, { text: '📩 OTP Group ⋮⋮⋮⋮', style: 'primary' }],
      [{ text: '📡 Range Group ⋮⋮⋮⋮', style: 'primary' }, { text: '🏦 Withdraw Grp ⋮⋮⋮⋮', style: 'primary' }],
      [{ text: '🏆 WebApp URL ⋮⋮⋮⋮', style: 'success' }, { text: '🎨 Menu Design ⋮⋮⋮⋮', style: 'primary' }],
      [{ text: state.fakeOtpConfig?.autoEnabled ? '🤖 Auto Fake: ON' : '🎲 Fake OTP ⋮⋮⋮⋮', style: 'success' }, { text: '⚙️ Fake Config ⋮⋮⋮⋮', style: 'primary' }],
      [{ text: '💸 Reward/Min ⋮⋮⋮⋮', style: 'success' }, { text: '🧪 Test SMS ⋮⋮⋮⋮', style: 'primary' }],
      [{ text: '📊 Stats ⋮⋮⋮⋮', style: 'primary' }, { text: '🧪 Balance API ⋮⋮⋮⋮', style: 'success' }],
      [{ text: '📡 Range API ⋮⋮⋮⋮', style: 'success' }, { text: '📊 Num Status ⋮⋮⋮⋮', style: 'primary' }],
      [{ text: '🔗 Endpoints ⋮⋮⋮⋮', style: 'primary' }, { text: '👤 Owner ⋮⋮⋮⋮', style: 'primary' }],
      [{ text: '🛡️ Info ⋮⋮⋮⋮', style: 'primary' }, { text: '⬅️ Main Menu ⋮⋮⋮⋮', style: 'danger' }]
    ],
    resize_keyboard: true,
    is_persistent: true
  };
}

function getHideReplyKeyboardMarkup() {
  return { remove_keyboard: true };
}

function clearPreviousBoards(chatId, userId, keepMsgId = null) {
  const key = `${chatId}_${userId}`;
  const tracked = state.userBoardHistory.get(key) || [];
  const lastMsg = state.lastBotBoardMsg.get(userId);
  const allIds = [...new Set([...tracked, lastMsg].filter(Boolean))];
  state.userBoardHistory.set(key, keepMsgId ? [Number(keepMsgId)] : []);
  if (!keepMsgId) state.lastBotBoardMsg.delete(userId);
  const targets = allIds.filter((mid) => !(keepMsgId && Number(mid) === Number(keepMsgId)));
  return targets.length ? Promise.allSettled(targets.map((mid) => rawDeleteMessage(chatId, mid))) : Promise.resolve();
}

async function sendCleanBoard(ctx, text, reply_markup = null, preferEdit = false) {
  const chatId = ctx.chat?.id;
  const userId = ctx.from?.id;
  const activeMsgId = ctx.callbackQuery?.message?.message_id || null;
  const incomingUserMsgId = ctx.message?.message_id || null;
  if (incomingUserMsgId && chatId) rawDeleteMessage(chatId, incomingUserMsgId);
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
  clearPreviousBoards(chatId, userId, null);
  const effectiveMarkup = reply_markup || getHideReplyKeyboardMarkup();
  const sent = await rawSendMessage(chatId, text, effectiveMarkup);
  if (userId && sent?.message_id) {
    state.lastBotBoardMsg.set(userId, sent.message_id);
    state.userBoardHistory.set(`${chatId}_${userId}`, [sent.message_id]);
  }
  return sent;
}

function hasValidGroupLinks() {
  return /^https?:\/\//i.test(String(state.mainGroupLink || '').trim()) && /^https?:\/\//i.test(String(state.otpGroupLink || '').trim());
}

function extractUsernameFromLink(link) {
  const m = String(link || '').trim().match(/^https?:\/\/t\.me\/([A-Za-z0-9_]+)$/i);
  if (!m || m[1].startsWith('+')) return '';
  return `@${m[1]}`;
}

async function checkSingleGroupMember(chatIdOrUsername, userId) {
  if (!chatIdOrUsername || !userId) return null;
  try {
    const res = await bot.telegram.callApi('getChatMember', { chat_id: chatIdOrUsername, user_id: Number(userId) });
    return ['creator', 'administrator', 'member', 'restricted'].includes(res?.status);
  } catch (_) {
    return null;
  }
}

async function verifyUserInTwoGroups(userId) {
  const idStr = String(userId);
  if (!state.joinCheckEnabled || isAnyAdmin(userId)) return { ok: true, missingMain: false, missingOtp: false };
  const mainTarget = String(state.mainGroupId || '').trim() || extractUsernameFromLink(state.mainGroupLink);
  const otpTarget = String(state.otpGroupId || '').trim() || extractUsernameFromLink(state.otpGroupLink);
  const [mainRes, otpRes] = await Promise.all([
    mainTarget ? checkSingleGroupMember(mainTarget, userId) : Promise.resolve(null),
    otpTarget ? checkSingleGroupMember(otpTarget, userId) : Promise.resolve(null)
  ]);
  if (mainRes === false || otpRes === false) return { ok: false, missingMain: mainRes === false, missingOtp: otpRes === false };
  if (mainRes === true && otpRes === true) {
    state.verifiedUsers[idStr] = true;
    dbPut(`verifiedUsers/${idStr}`, true).catch(() => {});
    return { ok: true, missingMain: false, missingOtp: false };
  }
  if (state.verifiedUsers[idStr]) return { ok: true, missingMain: false, missingOtp: false };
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
  const text = `🟪 *JOIN VERIFICATION BOARD*\n🟦 *Join both groups and tap Verify to use GET NUMBER*\n🟩 ${missingMain ? '❌ Main Group' : '✅ Main Group'}  |  ${missingOtp ? '❌ OTP Group' : '✅ OTP Group'}`;
  return sendCleanBoard(ctx, text, { inline_keyboard: rows }, preferEdit);
}

function getProviderRouteCandidates(kind = 'numbers', provider = getActiveProvider()) {
  const p = normalizeProvider(provider);
  const root = getProviderBaseUrl(p);
  if (!root) return [];
  if (p === 'voltx') {
    if (kind === 'ranges' || kind === 'liveaccess') return [`${root}/liveaccess`];
    if (kind === 'numbers' || kind === 'getnum') return [`${root}/getnum`];
    if (kind === 'messages' || kind === 'cdrs') return [`${root}/success-otp`, `${root}/console`];
    return [`${root}/liveaccess`];
  }
  if (p === 'unix') {
    if (kind === 'messages' || kind === 'cdrs') return [`${root}/cdr`];
    return [];
  }
  if (kind === 'ranges') return [`${root}/ranges`];
  if (kind === 'messages') return [`${root}/messages`, `${root}/cdrs`];
  return [`${root}/numbers`];
}

function normalizeActiveRangeList(rawData) {
  if (Array.isArray(rawData?.data?.active_ranges)) return rawData.data.active_ranges;
  if (Array.isArray(rawData?.active_ranges)) return rawData.active_ranges;
  if (Array.isArray(rawData?.ranges)) return rawData.ranges;
  if (Array.isArray(rawData?.result)) return rawData.result;
  if (Array.isArray(rawData?.data)) return rawData.data;
  if (Array.isArray(rawData)) return rawData;
  if (rawData?.data && typeof rawData.data === 'object') {
    return Object.entries(rawData.data)
      .filter(([, v]) => v && typeof v === 'object')
      .map(([k, v]) => ({ rid: v.rid || v.id || k, ...v }));
  }
  if (rawData && typeof rawData === 'object') {
    return Object.entries(rawData)
      .filter(([, v]) => v && typeof v === 'object' && !['meta', 'message', 'status'].includes(k))
      .map(([k, v]) => ({ service: v.service || v.app || k, ...v }));
  }
  return [];
}

async function fetchActiveRangesWithDebug(provider = getActiveProvider()) {
  const p = normalizeProvider(provider);
  if (!isProviderConfigured(p)) {
    return { items: [], debug: `${p.toUpperCase()} API URL or Token is not configured` };
  }
  if (p === 'unix') {
    return { items: [], debug: 'UNIX agent API provides CDR/SMS records (/cdr), not ranges' };
  }
  if (state.cachedRanges?.[p] && Date.now() - state.cachedRanges[p].ts < 20000) {
    return { items: state.cachedRanges[p].items, debug: `cached (${p.toUpperCase()})` };
  }
  let lastErr = `Empty response from ${p.toUpperCase()} ranges`;
  for (const url of getProviderRouteCandidates('ranges', p)) {
    try {
      const res = await callProviderRequest(url, p === 'voltx' ? {} : { limit: 500 }, 4500, p);
      const list = normalizeActiveRangeList(res.data);
      if (Array.isArray(list) && list.length > 0) {
        state.cachedRanges = { ...(state.cachedRanges || {}), [p]: { items: list, ts: Date.now() } };
        return { items: list, debug: `OK (${url})` };
      }
      lastErr = `${url} -> HTTP ${res.status}, 0 items`;
    } catch (err) {
      lastErr = `${url} -> ${err.response?.status || err.message}`;
    }
  }
  return { items: state.cachedRanges?.[p]?.items || [], debug: lastErr };
}

function sendNewNumberNotificationToUsers(summary) {
  if (!state.newNumberNotify || !Array.isArray(state.users) || !state.users.length) return Promise.resolve();
  const cInfo = resolveCountryInfo(summary.countryName || summary.countryLabel || '');
  const flag = summary.flag || cInfo.flag || '🌍';
  const countryName = summary.countryName || cInfo.name || summary.countryLabel || 'Global';
  const serviceName = summary.service || 'WhatsApp';
  const rangeVal = summary.range || 'auto';
  const text = `⚡ *New Stock Added to GET NUMBER!*\n• ${flag} *${countryName}* 🟢 *${serviceName}*\n🚀 _Grab now before stock runs out!_`;
  const markup = {
    inline_keyboard: [[{
      text: `${flag} ${countryName} (${cInfo.iso}) — ${serviceName} ↗`,
      callback_data: `notif_num_${encodeURIComponent(serviceName)}__${encodeURIComponent(rangeVal)}__${encodeURIComponent(countryName)}`.slice(0, 64),
      style: 'primary'
    }]]
  };
  const newlyBlocked = new Set();
  return Promise.allSettled(
    [...new Set(state.users.map((id) => String(id).trim()).filter(Boolean))].map(async (uid) => {
      try {
        await rawSendMessage(uid, text, markup);
      } catch (e) {
        if (e?.response?.error_code === 403 || /bot was blocked by the user|user is deactivated|chat not found/i.test(String(e?.message || ''))) {
          newlyBlocked.add(uid);
        }
      }
    })
  ).then(() => {
    if (newlyBlocked.size > 0) {
      state.blockedUsers = [...new Set([...state.blockedUsers, ...newlyBlocked])];
      dbPut('users/blocked', state.blockedUsers).catch(() => {});
    }
  });
}

async function fetchProviderStatusRaw(provider = getActiveProvider()) {
  const p = normalizeProvider(provider);
  if (!isProviderConfigured(p)) return null;
  if (p === 'voltx') {
    for (const url of [`${getProviderBaseUrl('voltx')}/liveaccess`, `${getProviderBaseUrl('voltx')}/console`]) {
      try {
        const res = await callProviderRequest(url, {}, 4500, 'voltx');
        if (res?.data !== undefined && res?.data !== null) {
          const items = normalizeActiveRangeList(res.data);
          return {
            provider: 'voltx',
            panel: `Voltx (${getProviderBaseUrl('voltx')})`,
            status: res.data?.meta?.status || res.data?.status || 'connected',
            activeItems: items.length
          };
        }
      } catch (_) {}
    }
    return null;
  }
  const routes = p === 'unix'
    ? getProviderRouteCandidates('messages', p)
    : [...getProviderRouteCandidates('messages', p), ...getProviderRouteCandidates('ranges', p)];
  for (const url of routes) {
    try {
      const params = p === 'unix' ? { records: 1 } : { limit: 1 };
      const res = await callProviderRequest(url, params, 4000, p);
      if (res?.data !== undefined && res?.data !== null) {
        const labelMap = {
          ims: `IMS (${getProviderBaseUrl('ims')})`,
          unix: `Unix SMS (${getProviderBaseUrl('unix')})`,
          lamix: `Lamix SMS (${getProviderBaseUrl('lamix')})`
        };
        return { provider: p, panel: labelMap[p], status: res.data?.status || 'connected', sampleCount: Array.isArray(res.data?.data) ? res.data.data.length : undefined };
      }
    } catch (_) {}
  }
  return null;
}

function extractPhoneFromRecord(rec) {
  if (!rec) return '';
  if (typeof rec === 'string' || typeof rec === 'number') return String(rec);
  return String(
    rec.full_number || rec.no_plus_number || rec.national_number ||
    rec.number || rec.phone || rec.phoneNumber || rec.phone_number ||
    rec.msisdn || rec.did || rec.num || rec.mobile || rec.destination || rec.address ||
    rec.to || rec.recipient || rec.cli || ''
  ).trim();
}

function isRecordMarkedUsed(rec) {
  if (!rec || typeof rec !== 'object') return false;
  if (rec.used === true || rec.is_used === true || rec.assigned === true || rec.allocated === true) return true;
  return ['used', 'assigned', 'allocated', 'active_session', 'taken', 'sold', 'busy'].includes(
    String(rec.status || rec.state || '').trim().toLowerCase()
  );
}

function extractRecordsFromUniversalPayload(rawData, depth = 0) {
  if (!rawData || depth > 5) return [];
  if (typeof rawData === 'string') return parseNumbersFromInput(rawData).map((num) => ({ number: num }));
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
  if (rawData?.data && typeof rawData.data === 'object' && !Array.isArray(rawData.data)) {
    const directPhone = extractPhoneFromRecord(rawData.data);
    if (directPhone && normalizePhone(directPhone)) {
      return [{ ...rawData.data, rid: rawData.rid || rawData.data.rid }];
    }
  }
  for (const k of ['records', 'data', 'cdr', 'cdrs', 'numbers', 'available_numbers', 'phone_list', 'result', 'items', 'rows', 'list', 'results', 'dids', 'phones', 'stock', 'available', 'pool', 'active_ranges', 'ranges']) {
    if (rawData?.[k] !== undefined && rawData?.[k] !== null) {
      const nested = extractRecordsFromUniversalPayload(rawData[k], depth + 1);
      if (nested.length > 0) return nested;
    }
  }
  return [];
}

function matchesCountryFilter(entry, countryHint = '') {
  const rawHint = String(countryHint || '').trim();
  const cleanCountry = rawHint.toLowerCase();
  if (!cleanCountry || cleanCountry === 'auto' || cleanCountry === 'global') return true;

  const targetInfo = resolveCountryInfo(rawHint, entry?.phone);
  const entryInfo = resolveCountryInfo(entry?.countryName || entry?.countryLabel || entry?.range || '', entry?.phone);

  const targetKey = String(targetInfo.key || '').toLowerCase();
  const entryKey = String(entry?.countryKey || entryInfo.key || '').toLowerCase();

  if (targetKey && targetKey !== 'global' && entryKey && entryKey !== 'global') {
    return targetKey === entryKey;
  }

  const eCountryName = String(entry?.countryName || entryInfo.name || '').trim().toLowerCase();
  const targetName = String(targetInfo.name || cleanCountry).trim().toLowerCase();
  if (eCountryName && targetName) {
    return eCountryName === targetName;
  }
  return false;
}

async function allocateVoltxNumbersFromLiveAccess(rangeFilter = '', countryHint = '', maxAllocations = 1) {
  if (!isProviderConfigured('voltx')) return { records: [], error: 'Voltx API URL or Token is not configured' };
  const baseUrl = getProviderBaseUrl('voltx');
  let liveRanges = [];
  try {
    const res = await callProviderRequest(`${baseUrl}/liveaccess`, {}, 5000, 'voltx', 'GET');
    liveRanges = normalizeActiveRangeList(res?.data);
  } catch (err) {
    return { records: [], error: `Voltx /liveaccess failed: ${err.response?.data?.message || err.message}` };
  }

  const cleanRng = String(rangeFilter || '').replace(/[^\d]/g, '');
  const matchingRanges = liveRanges.filter((r) => {
    const rid = String(r?.rid || r?.id || r?.range_id || r?.prefix || '').replace(/[^\d]/g, '');
    const cName = String(r?.country || r?.country_name || r?.countryName || r?.name || r?.range || '').trim();
    if (cleanRng && rid && !rid.startsWith(cleanRng) && !cleanRng.startsWith(rid)) return false;
    if (countryHint && countryHint !== 'auto' && countryHint !== 'global') {
      const cInfo = resolveCountryInfo(cName || rid, rid);
      return matchesCountryFilter({ countryKey: cInfo.key, countryName: cInfo.name, phone: rid }, countryHint);
    }
    return true;
  });

  const targets = matchingRanges.length ? matchingRanges : (cleanRng ? [{ rid: cleanRng }] : liveRanges);
  if (!targets.length) {
    return { records: [], error: 'No active ranges found on Voltx /liveaccess' };
  }

  const allocated = [];
  const seenDigits = new Set();

  for (const item of targets) {
    if (allocated.length >= maxAllocations) break;
    const rid = String(item?.rid || item?.id || item?.range_id || item?.prefix || '').replace(/x+$/i, '').trim();
    if (!rid) continue;
    const perRangeAttempts = Math.min(3, maxAllocations - allocated.length);
    for (let attempt = 0; attempt < perRangeAttempts; attempt++) {
      try {
        const allocRes = await callProviderRequest(`${baseUrl}/getnum`, {}, 5000, 'voltx', 'POST', { rid });
        const dataObj = allocRes?.data?.data || allocRes?.data || {};
        const rawNum = dataObj.full_number || dataObj.no_plus_number || dataObj.national_number || extractPhoneFromRecord(dataObj);
        const norm = normalizePhone(rawNum, dataObj.country || item?.country || countryHint);
        if (!norm) break;
        const d = norm.replace(/[^\d]/g, '');
        if (seenDigits.has(d)) continue;
        seenDigits.add(d);
        const cInfo = resolveCountryInfo(dataObj.country || item?.country || norm, norm);
        allocated.push({
          number: norm,
          phone: norm,
          panelId: 'voltx',
          rid: String(allocRes?.data?.rid || rid),
          rangePrefix: rid,
          countryName: dataObj.country || item?.country || cInfo.name,
          operator: dataObj.operator || item?.operator || '',
          service: item?.service || item?.app || 'WhatsApp'
        });
      } catch (_) {
        break;
      }
    }
  }

  return { records: allocated, error: allocated.length ? '' : 'Voltx /getnum returned out of stock for active ranges' };
}

async function fetchProviderRawNumberRecords(provider = getActiveProvider()) {
  const p = normalizeProvider(provider);
  if (!isProviderConfigured(p)) {
    return { records: [], error: `${p.toUpperCase()} API URL or Token is not configured` };
  }
  if (p === 'voltx') {
    return allocateVoltxNumbersFromLiveAccess('', '', 5);
  }
  if (p === 'unix') {
    return { records: [], error: 'UNIX agent API provides CDR/SMS records; add numbers via Add Number' };
  }
  const allRecords = [];
  const seenPhones = new Set();
  for (const targetEndpoint of getProviderRouteCandidates('numbers', p)) {
    try {
      const res = await callProviderRequest(targetEndpoint, { limit: 500 }, 4000, p);
      for (const rec of extractRecordsFromUniversalPayload(res?.data || {})) {
        if (isRecordMarkedUsed(rec)) continue;
        const norm = normalizePhone(extractPhoneFromRecord(rec));
        if (!norm) continue;
        const d = norm.replace(/[^\d]/g, '');
        if (seenPhones.has(d)) continue;
        seenPhones.add(d);
        allRecords.push(typeof rec === 'object' ? { ...rec, number: norm, panelId: p } : { number: norm, panelId: p });
      }
      if (allRecords.length > 0) break;
    } catch (_) {}
  }
  return { records: allRecords, error: '' };
}

function groupFetchedPanelNumbersByCountry(records = [], provider = getActiveProvider()) {
  const p = normalizeProvider(provider);
  const previouslyAddedOrUsedDigits = new Set();
  const existingGetNumberCountryKeys = new Set();
  for (const item of state.customNumbers || []) {
    if (!item) continue;
    const d = String(item.phone || '').replace(/[^\d]/g, '');
    if (d) previouslyAddedOrUsedDigits.add(d);
    const cInfo = resolveCountryInfo(item.countryName || item.phone, item.phone);
    if (cInfo?.key && cInfo.key !== 'global') existingGetNumberCountryKeys.add(cInfo.key);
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
    const rangeName = String(row?.range || row?.rangeName || row?.range_name || row?.country || row?.country_name || row?.countryName || '').trim();
    const prefixVal = String(row?.rid || row?.rangePrefix || row?.prefix || row?.code || '').replace(/[^\d]/g, '');
    const cInfo = resolveCountryInfo(rangeName || phone, prefixVal || phone);
    const key = cInfo.key || 'global';
    if (!byCountry.has(key)) {
      byCountry.set(key, {
        countryKey: key,
        countryName: cInfo.name,
        countryIso: cInfo.iso,
        countryLabel: cInfo.label,
        flag: cInfo.flag,
        dial: cInfo.dial,
        panelId: p,
        rangePrefix: prefixVal || digits.slice(0, 6),
        isExistingCountry: existingGetNumberCountryKeys.has(key),
        phones: []
      });
    }
    const bucket = byCountry.get(key);
    if (!bucket.phones.includes(phone)) bucket.phones.push(phone);
  }
  return byCountry;
}

async function commitSyncedCountryNumbers(ctx, countryKey, serviceName, provider = getActiveProvider()) {
  const p = normalizeProvider(provider);
  const srv = String(serviceName || 'Telegram').trim() || 'Telegram';
  const syncCache = state.pendingPanelSyncByCountry;
  const existingPoolByDigits = new Set((state.customNumbers || []).map((item) => String(item?.phone || '').replace(/[^\d]/g, '')).filter(Boolean));
  const bucketsToProcess = countryKey === '__ALL__' ? [...(syncCache?.values() || [])] : syncCache?.get(countryKey) ? [syncCache.get(countryKey)] : [];
  if (!bucketsToProcess.length) return showAdminBoardInReplyMenu(ctx, 'No new unused numbers found or session expired.');
  const addedEntries = [];
  for (const bucket of bucketsToProcess) {
    for (const rawPhone of bucket.phones || []) {
      const finalPhone = applyCountryDialIfMissing(rawPhone, bucket.countryName);
      if (!finalPhone) continue;
      const digits = finalPhone.replace(/[^\d]/g, '');
      if (existingPoolByDigits.has(digits)) continue;
      existingPoolByDigits.add(digits);
      const cInfo = resolveCountryInfo(bucket.countryName || finalPhone, finalPhone);
      addedEntries.push({
        service: srv,
        phone: finalPhone,
        panelId: p,
        countryKey: cInfo.key,
        countryName: cInfo.name,
        countryIso: cInfo.iso,
        countryLabel: cInfo.label,
        flag: cInfo.flag,
        range: bucket.rangePrefix || digits.slice(0, 6),
        used: false,
        source: `${p}_sync`,
        addedAt: new Date().toISOString()
      });
    }
  }
  if (countryKey === '__ALL__') syncCache.clear();
  else syncCache.delete(countryKey);
  if (!addedEntries.length) return showAdminBoardInReplyMenu(ctx, `No new valid numbers to add for ${srv}.`);
  state.customNumbers = [...addedEntries, ...(state.customNumbers || [])];
  dbPut('customNumbers/list', state.customNumbers).catch(() => {});

  if (countryKey !== '__ALL__' && bucketsToProcess[0]) {
    sendNewNumberNotificationToUsers({
      service: srv,
      countryLabel: bucketsToProcess[0].countryLabel,
      countryName: bucketsToProcess[0].countryName,
      flag: bucketsToProcess[0].flag,
      range: addedEntries[0]?.range || bucketsToProcess[0].rangePrefix || 'auto',
      count: addedEntries.length
    }).catch(() => {});
  } else {
    sendNewNumberNotificationToUsers({
      service: srv,
      countryLabel: 'Multiple Countries',
      countryName: 'Global',
      flag: '🌍',
      range: 'auto',
      count: addedEntries.length
    }).catch(() => {});
  }
  return showAdminBoardInReplyMenu(ctx, `Imported ${addedEntries.length} new numbers (${srv} • ${p.toUpperCase()})`);
}

function getPanelAndPoolNumberUsageStats() {
  const customList = Array.isArray(state.customNumbers) ? state.customNumbers : [];
  const lamixPool = customList.filter((x) => normalizeProvider(x?.panelId) === 'lamix');
  const imsPool = customList.filter((x) => normalizeProvider(x?.panelId) === 'ims');
  const unixPool = customList.filter((x) => normalizeProvider(x?.panelId) === 'unix');
  const voltxPool = customList.filter((x) => normalizeProvider(x?.panelId) === 'voltx');
  return {
    customTotal: customList.length,
    customUsed: customList.filter((x) => Boolean(x?.used)).length,
    customUnused: customList.filter((x) => !x?.used).length,
    lamixTotal: lamixPool.length,
    imsTotal: imsPool.length,
    unixTotal: unixPool.length,
    voltxTotal: voltxPool.length
  };
}

function pickMultipleCustomNumbersFromPool(service = 'Telegram', range = '', countryHint = '', limit = 1) {
  const cleanService = String(service || 'Telegram').trim().toLowerCase();
  const cleanRange = String(range || '').trim().toLowerCase();
  const maxItems = Math.max(1, Number(limit) || 1);
  const pool = Array.isArray(state.customNumbers) ? state.customNumbers : [];
  const picked = [];
  const seenDigits = new Set();
  for (let i = 0; i < pool.length && picked.length < maxItems; i += 1) {
    const entry = pool[i];
    if (!entry || entry.used || /[xX*]{2,}/.test(String(entry.phone || ''))) continue;
    if (String(entry.service || '').trim().toLowerCase() !== cleanService || !matchesCountryFilter(entry, countryHint)) continue;
    const normalized = normalizePhone(entry.phone, entry.countryName || countryHint);
    if (!normalized) continue;
    const digits = normalized.replace(/[^\d]/g, '');
    if (seenDigits.has(digits)) continue;
    if (cleanRange && cleanRange !== 'auto' && !/[xX*]{2,}/.test(cleanRange)) {
      const cleanRngDigits = cleanRange.replace(/[^\d]/g, '');
      if (String(entry.range || '').trim().toLowerCase() !== cleanRange && !(cleanRngDigits.length >= 2 && digits.startsWith(cleanRngDigits))) continue;
    }
    const cInfo = resolveCountryInfo(entry.countryName || countryHint || normalized, normalized);
    entry.phone = normalized;
    entry.countryKey = cInfo.key;
    entry.countryName = cInfo.name;
    entry.countryIso = cInfo.iso;
    entry.countryLabel = cInfo.label;
    entry.flag = cInfo.flag;
    entry.used = true;
    seenDigits.add(digits);
    picked.push(entry);
  }
  return picked;
}

function buildSessionPayloadFromEntries(entries = [], fallbackService = 'Telegram') {
  const cleanService = String(fallbackService || 'Telegram').trim() || 'Telegram';
  const validEntries = entries.filter((hit) => hit && normalizePhone(hit.phone, hit.countryName || hit.countryLabel));
  if (!validEntries.length) return null;
  const items = validEntries.map((hit, index) => {
    const cInfo = resolveCountryInfo(hit.countryName || hit.countryLabel || hit.phone, hit.phone);
    const p = normalizeProvider(hit.panelId || getActiveProvider());
    return {
      slot: index + 1,
      panelId: p,
      service: cleanService,
      range: hit.range || hit.rid || 'auto',
      phone: normalizePhone(hit.phone, hit.countryName || hit.countryLabel),
      orderId: hit.orderId || `${p.toUpperCase()}-${Date.now()}-${index + 1}`,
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
  return { ...items[0], items };
}

async function fetchLiveFallbackEntriesFromProvider(service = 'Telegram', range = '', countryHint = '', limit = 1, provider = getActiveProvider()) {
  const p = normalizeProvider(provider);
  if (p === 'unix' || !isProviderConfigured(p)) return [];
  const maxItems = Math.max(1, Number(limit) || 1);
  if (p === 'voltx') {
    const res = await allocateVoltxNumbersFromLiveAccess(range, countryHint, maxItems);
    return (res.records || []).map((rec) => {
      const cInfo = resolveCountryInfo(rec.countryName || countryHint || rec.phone, rec.phone);
      return {
        service,
        phone: rec.phone,
        panelId: 'voltx',
        countryKey: cInfo.key,
        countryName: cInfo.name,
        countryIso: cInfo.iso,
        countryLabel: cInfo.label,
        flag: cInfo.flag,
        range: rec.rid || rec.rangePrefix || 'auto',
        used: true
      };
    });
  }
  const candidates = [];
  const seenDigits = new Set();
  const { records } = await fetchProviderRawNumberRecords(p);
  for (const rec of records) {
    if (isRecordMarkedUsed(rec)) continue;
    const phone = normalizePhone(extractPhoneFromRecord(rec), countryHint);
    if (!phone) continue;
    const digits = phone.replace(/[^\d]/g, '');
    if (seenDigits.has(digits)) continue;
    const rangeName = String(rec?.range || rec?.rangeId || rec?.country || rec?.country_name || rec?.countryName || '').trim();
    const prefixVal = String(rec?.rangePrefix || rec?.prefix || rec?.code || '').replace(/[^\d]/g, '');
    const cInfo = resolveCountryInfo(rangeName || countryHint || phone, prefixVal || phone);
    const entry = {
      service,
      phone,
      panelId: p,
      countryKey: cInfo.key,
      countryName: cInfo.name,
      countryIso: cInfo.iso,
      countryLabel: cInfo.label,
      flag: cInfo.flag,
      range: prefixVal || digits.slice(0, 6),
      used: true
    };
    if (!matchesCountryFilter(entry, countryHint)) continue;
    if (range && range !== 'auto' && !/[xX*]{2,}/.test(String(range))) {
      const cleanRngDigits = String(range).replace(/[^\d]/g, '');
      if (cleanRngDigits && !digits.startsWith(cleanRngDigits)) continue;
    }
    seenDigits.add(digits);
    candidates.push(entry);
    if (candidates.length >= maxItems) break;
  }
  return candidates.slice(0, maxItems);
}

async function requestGetNumberFromProvider(service = 'Telegram', range = '', countryHint = '') {
  const cleanService = String(service || 'Telegram').trim() || 'Telegram';
  const hits = pickMultipleCustomNumbersFromPool(cleanService, range, countryHint, 1);
  if (hits.length > 0) {
    dbPut('customNumbers/list', state.customNumbers).catch(() => {});
    const payload = buildSessionPayloadFromEntries(hits, cleanService);
    if (payload) return payload;
  }
  const activeProv = getActiveProvider();
  const providersOrder = [...new Set([activeProv, 'voltx', 'lamix', 'ims', 'unix'])];
  for (const prov of providersOrder) {
    const liveHits = await fetchLiveFallbackEntriesFromProvider(cleanService, range, countryHint, 1, prov);
    if (liveHits.length > 0) {
      const payload = buildSessionPayloadFromEntries(liveHits, cleanService);
      if (payload) return payload;
    }
  }
  return { error: 'No active numbers returned from panel/pool right now.' };
}

async function requestNotificationNumber(service = 'Telegram', range = 'auto', country = '') {
  return requestGetNumberFromProvider(service, range, country);
}

async function handleNotificationNumberAction(ctx, service, range, country = '') {
  registerUser(ctx.from.id, ctx.from).catch(() => {});
  const cleanService = String(service || 'Telegram').trim() || 'Telegram';
  try {
    const res = await requestNotificationNumber(cleanService, String(range || 'auto').trim() || 'auto', String(country || '').trim());
    if (!res || res.error) return sendCleanBoard(ctx, `🟧 *NOTIFICATION NUMBER*\n🟦 *${cleanService}* numbers unavailable`, null, false);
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
    persistUserSession(ctx.from.id, sess).catch(() => {});
    saveNumberToHistory(ctx.from.id, res).catch(() => {});
    const card = buildNumberCard(sess);
    const sent = await sendCleanBoard(ctx, card.text, card.reply_markup, false);
    if (sent?.message_id) {
      sess.cardMsgId = sent.message_id;
      sess.chatId = ctx.chat?.id;
      persistUserSession(ctx.from.id, sess).catch(() => {});
    }
    pollActiveSessionsForOtp().catch(() => {});
  } catch (_) {
    await sendCleanBoard(ctx, `🟧 *NOTIFICATION NUMBER ERROR*\n🟦 *Failed to fetch notification numbers*`, null, false);
  }
}

function extractMessagesArrayFromPayload(rawData, depth = 0) {
  if (!rawData || depth > 5) return [];
  if (Array.isArray(rawData)) return rawData;
  if (typeof rawData === 'object') {
    const code = extractOtpCodeFromPayloadObject(rawData);
    const phone = String(
      rawData.full_number || rawData.no_plus_number || rawData.national_number ||
      rawData.number || rawData.to || rawData.destination || rawData.phone ||
      rawData.phoneNumber || rawData.phone_number || rawData.msisdn || rawData.did ||
      rawData.num || rawData.recipient || rawData.cli || ''
    ).trim();
    if (code && phone) {
      return [{ number: phone, message: rawData.sms || rawData.message || rawData.msg || rawData.text || rawData.content || rawData.body || code, otp: code }];
    }
  }
  for (const k of ['records', 'data', 'cdr', 'cdrs', 'messages', 'sms', 'items', 'rows', 'list', 'results', 'inbox']) {
    if (Array.isArray(rawData?.[k])) return rawData[k];
    if (rawData?.[k] && typeof rawData[k] === 'object') {
      const nested = extractMessagesArrayFromPayload(rawData[k], depth + 1);
      if (nested.length > 0) return nested;
    }
  }
  return [];
}

function extractOtpCodeFromPayloadObject(obj) {
  if (!obj || typeof obj !== 'object') return null;
  const directCandidates = [
    obj.otp, obj.code, obj.pin, obj.verification_code, obj.verificationCode,
    obj.data?.otp, obj.data?.code, obj.data?.pin, obj.result?.otp, obj.result?.code
  ];
  for (const val of directCandidates) {
    if (val === undefined || val === null || val === '') continue;
    const parsed = extractOtpCodeFromText(String(val));
    if (parsed) return parsed;
  }
  const textCandidates = [
    obj.sms, obj.message, obj.msg, obj.text, obj.content, obj.body,
    obj.data?.sms, obj.data?.message, obj.data?.msg, obj.data?.text, obj.data?.content, obj.data?.body
  ];
  for (const txt of textCandidates) {
    if (!txt) continue;
    const parsed = extractOtpCodeFromText(String(txt));
    if (parsed) return parsed;
  }
  return null;
}

function isPhoneDigitsMatch(rowPhoneDigits, targetDigits) {
  const a = String(rowPhoneDigits || '').replace(/[^\d]/g, '');
  const b = String(targetDigits || '').replace(/[^\d]/g, '');
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.endsWith(b) || b.endsWith(a)) return true;
  const tailLen = Math.min(8, a.length, b.length);
  return tailLen >= 7 && a.slice(-tailLen) === b.slice(-tailLen);
}

async function fetchProviderMessagesRows(cleanDigits, provider = getActiveProvider()) {
  const p = normalizeProvider(provider);
  if (!isProviderConfigured(p)) return [];
  if (p === 'voltx') {
    const collected = [];
    for (const endpointUrl of getProviderRouteCandidates('messages', 'voltx')) {
      try {
        const res = await callProviderRequest(endpointUrl, {}, 4500, 'voltx', 'GET');
        const rows = extractMessagesArrayFromPayload(res.data);
        if (Array.isArray(rows) && rows.length > 0) collected.push(...rows);
      } catch (_) {}
    }
    return collected;
  }
  if (p === 'unix') {
    for (const endpointUrl of getProviderRouteCandidates('messages', p)) {
      for (const params of [{ filternum: cleanDigits, records: 50 }, { records: 50 }]) {
        try {
          const res = await callProviderRequest(endpointUrl, params, 4500, p);
          const rows = extractMessagesArrayFromPayload(res.data);
          if (Array.isArray(rows) && rows.length > 0) return rows;
        } catch (_) {}
      }
    }
    return [];
  }
  for (const endpointUrl of getProviderRouteCandidates('messages', p)) {
    for (const params of [{ number: cleanDigits, limit: 50 }, { limit: 50 }]) {
      try {
        const res = await callProviderRequest(endpointUrl, params, 4500, p);
        const rows = extractMessagesArrayFromPayload(res.data);
        if (Array.isArray(rows) && rows.length > 0) return rows;
      } catch (_) {}
    }
  }
  return [];
}

async function requestOtpFromProvider(_orderId, phone, provider = getActiveProvider()) {
  if (!phone) return null;
  const cleanDigits = String(phone).replace(/[^\d]/g, '');
  if (!cleanDigits) return null;
  const p = normalizeProvider(provider);
  const providersToCheck = isProviderConfigured(p)
    ? [p]
    : ['voltx', 'lamix', 'ims', 'unix'].filter((x) => isProviderConfigured(x));
  for (const prov of providersToCheck) {
    const rows = await fetchProviderMessagesRows(cleanDigits, prov);
    for (const row of rows) {
      const rowPhone = String(
        row?.full_number || row?.no_plus_number || row?.national_number ||
        row?.number || row?.to || row?.destination || row?.phone ||
        row?.phoneNumber || row?.phone_number || row?.msisdn || row?.did ||
        row?.num || row?.recipient || row?.cli || ''
      ).replace(/[^\d]/g, '');
      if (rowPhone && !isPhoneDigitsMatch(rowPhone, cleanDigits)) continue;
      const code = extractOtpCodeFromPayloadObject(row);
      if (code) return code;
    }
  }
  return null;
}

function recordTraffic(phone, uid = null) {
  const info = resolveCountryInfo(phone);
  const cur = state.otpStats.byCountry[info.key] || { label: info.label, count: 0 };
  cur.count = Number(cur.count || 0) + 1;
  state.otpStats.byCountry[info.key] = cur;
  state.otpStats.total = Number(state.otpStats.total || 0) + 1;
  dbPut('stats/otps', state.otpStats).catch(() => {});

  if (uid !== null && uid !== undefined && String(uid).trim() !== '') {
    const idStr = String(uid).trim();
    const nextUserOtps = Number(state.userOtpCounts[idStr] || 0) + 1;
    state.userOtpCounts[idStr] = nextUserOtps;
    dbPut(`stats/userOtps/${idStr}`, nextUserOtps).catch(() => {});
  }
}

async function deliverOtpToUserAndGroup(uid, item, rawOtp, options = {}) {
  const { sendToUser = true } = options;
  const formattedOtp = formatDashedOtp(rawOtp);
  const digits = String(item.phone || '').replace(/[^\d]/g, '');
  const maskedPhone = maskPhoneForPublicChannel(digits);
  const serviceName = item.service || 'WhatsApp';

  if (sendToUser && uid) {
    try {
      await rawSendMessage(
        uid,
        `✅ *OTP RECEIVED!*\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `• *Service:* ${item.flag} *${serviceName}*\n` +
          `• *Number:* \`+${digits}\`\n` +
          `• *OTP Code:* \`${formattedOtp}\`\n` +
          `━━━━━━━━━━━━━━━━━━━━`,
        {
          inline_keyboard: [
            [{ text: `📋 Copy OTP: ${formattedOtp}`, type: 'copy_text', copy_text: { text: formattedOtp }, style: 'success' }]
          ]
        }
      );
    } catch (_) {}
  }

  const otpGroupTarget = String(state.otpGroupId || '').trim() || extractUsernameFromLink(state.otpGroupLink);
  if (!otpGroupTarget) {
    return { ok: false, reason: 'OTP Group/Channel ID or Username is not set.' };
  }

  const shortTag = getServiceShortTag(serviceName);
  const prefix = digits.slice(0, 4) || 'N/A';
  const rngCode = item.range && item.range !== 'auto' ? String(item.range) : digits.slice(0, 6);

  const groupText = state.tableOtpMode
    ? `╔════════════════════════╗\n` +
      `║     ⚡ *LIVE OTP TABLE*     ║\n` +
      `╠════════════════════════╣\n` +
      `║ 🌍 *Country:* ${item.flag} ${item.countryName} (\`#${item.countryIso}\`)\n` +
      `║ 📱 *Service:* ${serviceName} (\`${shortTag}\`)\n` +
      `║ 📞 *Number:*  \`${maskedPhone}\`\n` +
      `║ 🔢 *Range:*   \`#${rngCode}\` (\`${prefix}\`)\n` +
      `║ 🔐 *OTP Code:* \`${formattedOtp}\`\n` +
      `╚════════════════════════╝`
    : `📩 *NEW OTP RECEIVED*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `• *Country:* ${item.flag} *${item.countryName}* (\`#${item.countryIso}\`)\n` +
      `• *Service:* *${serviceName}* (\`${shortTag}\`)\n` +
      `• *Number:* \`${maskedPhone}\`\n` +
      `• *Range:* \`#${rngCode}\` | *Prefix:* \`${prefix}\`\n` +
      `• *OTP:* \`${formattedOtp}\`\n` +
      `━━━━━━━━━━━━━━━━━━━━`;

  const grpButtons = [
    [{ text: `📋 ${formattedOtp}`, type: 'copy_text', copy_text: { text: formattedOtp }, style: 'success' }]
  ];
  const linkRow = [];
  if (state.mainGroupLink && /^https?:\/\//i.test(state.mainGroupLink)) {
    linkRow.push({ text: '📢 Channel', url: state.mainGroupLink, style: 'primary' });
  }
  if (bot.botInfo?.username) {
    linkRow.push({ text: '🤖 Get Number', url: `https://t.me/${bot.botInfo.username}`, style: 'success' });
  }
  if (linkRow.length) grpButtons.push(linkRow);

  try {
    await rawSendMessage(otpGroupTarget, groupText, { inline_keyboard: grpButtons });
    return { ok: true, target: otpGroupTarget };
  } catch (e) {
    return { ok: false, reason: e.message };
  }
}

function formatDisplayedPhoneNumber(rawPhone, dial, stripCC) {
  let digits = String(rawPhone || '').replace(/[^\d]/g, '');
  if (dial) {
    digits = cleanDoubleDialDigits(digits, dial);
  }
  if (stripCC && dial && digits.startsWith(dial)) {
    return digits.slice(dial.length);
  }
  return `+${digits}`;
}

function buildNumberCard(sess) {
  const items = (Array.isArray(sess.items) && sess.items.length ? sess.items : [sess.item]).filter(
    (entry) => entry && normalizePhone(entry.phone, entry.countryName || entry.countryLabel)
  );
  const primary = items[0];
  const serviceName = primary.service || 'WhatsApp';
  const currentCountry = primary.countryName || sess.countryName || 'auto';
  const receivedOtps = items
    .map((entry, idx) =>
      entry.otp
        ? `✅ *#${idx + 1} (\`${formatDisplayedPhoneNumber(entry.phone, entry.dial, sess.stripCC)}\`):* \`${formatDashedOtp(entry.otp)}\``
        : null
    )
    .filter(Boolean);

  const text =
    `${primary.flag} *${serviceName} (${primary.countryIso}) — Number Assigned*\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `• *Country:* ${primary.flag} *${primary.countryName}*\n` +
    `• *Service:* *${serviceName}*\n` +
    `• *Status:* ${receivedOtps.length ? '🟢 *OTP Received*' : '⏳ *Waiting for OTP...*'}\n` +
    (receivedOtps.length ? `\n${receivedOtps.join('\n')}` : '');

  const rows = items.map((entry) => {
    const shown = formatDisplayedPhoneNumber(entry.phone, entry.dial, sess.stripCC);
    return [{ text: `${entry.flag} 📋 ${shown}`, type: 'copy_text', copy_text: { text: shown }, style: 'success' }];
  });

  rows.push([
    {
      text: sess.autoChecker !== false ? '🟢 Auto Checker: ON' : '⏸️ Auto Checker: OFF',
      callback_data: 'toggle_auto_chk',
      style: sess.autoChecker !== false ? 'success' : 'primary'
    },
    {
      text: sess.stripCC ? '🟢 Restore CC' : '✂️ Remove CC',
      callback_data: 'toggle_cc',
      style: 'danger'
    }
  ]);

  rows.push([
    {
      text: '🔄 Change Number',
      callback_data: `chg_num_${encodeURIComponent(serviceName)}__auto__${encodeURIComponent(currentCountry)}`.slice(0, 64),
      style: 'danger'
    }
  ]);

  rows.push([
    { text: '🔢 Set Range', callback_data: `ask_rng_${encodeURIComponent(serviceName)}`.slice(0, 64), style: 'primary' },
    { text: '🌐 Change Country', callback_data: `pick_srv_${encodeURIComponent(serviceName)}`.slice(0, 64), style: 'primary' }
  ]);

  if (state.otpGroupLink && /^https?:\/\//i.test(state.otpGroupLink)) {
    rows.push([{ text: '📩 OTP Group', url: state.otpGroupLink }]);
  }

  return { text, reply_markup: { inline_keyboard: rows } };
}

async function openServiceMenu(ctx, preferEdit = false) {
  const activeServices = new Set();
  for (const c of state.customNumbers || []) {
    if (c && !c.used && c.service) activeServices.add(String(c.service).trim());
  }
  if (!activeServices.size && (isProviderConfigured('voltx') || isProviderConfigured('lamix') || isProviderConfigured('ims') || isProviderConfigured('unix'))) {
    ['WhatsApp', 'Telegram', 'Facebook', 'Instagram'].forEach((s) => activeServices.add(s));
  }
  if (!activeServices.size) {
    return sendCleanBoard(ctx, `📲 *Select a Service*\n🟧 *No services added yet. Set Voltx/Lamix/IMS/Unix API URL & Token or add numbers first.*`, null, preferEdit);
  }
  const serviceList = [...activeServices];
  const rows = [];
  for (let i = 0; i < serviceList.length; i += 2) {
    const row = [{ text: `🟢 ${serviceList[i]}`, callback_data: `pick_srv_${encodeURIComponent(serviceList[i])}`.slice(0, 64), style: 'primary' }];
    if (serviceList[i + 1]) row.push({ text: `🟢 ${serviceList[i + 1]}`, callback_data: `pick_srv_${encodeURIComponent(serviceList[i + 1])}`.slice(0, 64), style: 'primary' });
    rows.push(row);
  }
  return sendCleanBoard(ctx, `📲 *Select a Service*\n🟢 *Select a service below*`, { inline_keyboard: rows }, preferEdit);
}

async function openCountryMenu(ctx, service, preferEdit = true) {
  const cleanService = String(service || 'Telegram').trim() || 'Telegram';
  const seenCountries = new Map();
  for (const c of state.customNumbers || []) {
    if (!c || c.used || String(c.service || '').toLowerCase() !== cleanService.toLowerCase()) continue;
    const cInfo = resolveCountryInfo(c.countryName || c.countryLabel || c.phone, c.phone);
    if (!seenCountries.has(cInfo.key)) {
      seenCountries.set(cInfo.key, { label: cInfo.label, flag: cInfo.flag, iso: cInfo.iso, countryName: cInfo.name });
    }
  }
  const countryList = [...seenCountries.values()].slice(0, 24);
  const rows = [[{ text: '🌐 Auto Country', callback_data: `get_num_${encodeURIComponent(cleanService)}__auto__auto`.slice(0, 64), style: 'success' }]];
  for (let i = 0; i < countryList.length; i += 2) {
    const c1 = countryList[i];
    const lbl1 = `${c1.flag || ''} ${c1.countryName} (${c1.iso})`.trim();
    const row = [{ text: lbl1, callback_data: `get_num_${encodeURIComponent(cleanService)}__auto__${encodeURIComponent(c1.countryName)}`.slice(0, 64), style: 'primary' }];
    if (countryList[i + 1]) {
      const c2 = countryList[i + 1];
      const lbl2 = `${c2.flag || ''} ${c2.countryName} (${c2.iso})`.trim();
      row.push({ text: lbl2, callback_data: `get_num_${encodeURIComponent(cleanService)}__auto__${encodeURIComponent(c2.countryName)}`.slice(0, 64), style: 'primary' });
    }
    rows.push(row);
  }
  rows.push([{ text: '⬅️ Back to Services', callback_data: 'back_services', style: 'danger' }]);
  return sendCleanBoard(ctx, `🌍 *${cleanService} — Select Country*`, { inline_keyboard: rows }, preferEdit);
}

async function openUnusedNumbersBoard(ctx, preferEdit = false) {
  const unused = (state.customNumbers || []).filter((x) => !x?.used);
  const lines = [
    `🧹 *UNUSED NUMBERS POOL (${unused.length})*`,
    `━━━━━━━━━━━━━━━━━━━━`
  ];
  if (!unused.length) {
    lines.push(`_No unused numbers in pool right now._`);
  } else {
    unused.slice(0, 15).forEach((item, idx) => {
      const tag = normalizeProvider(item.panelId).toUpperCase();
      lines.push(`${idx + 1}. ${item.flag || '🌍'} \`${item.phone}\` — *${item.service || 'OTP'}* (${tag})`);
    });
    if (unused.length > 15) lines.push(`_...and ${unused.length - 15} more unused numbers_`);
  }
  const rows = [];
  if (unused.length > 0) {
    rows.push([{ text: `🗑️ Clear All Unused (${unused.length})`, callback_data: 'adm_clear_all_unused', style: 'danger' }]);
  }
  rows.push([{ text: '⬅️ Back to Admin', callback_data: 'adm_back_board', style: 'primary' }]);
  return sendCleanBoard(ctx, lines.join('\n'), { inline_keyboard: rows }, preferEdit);
}

async function openMenuDesignBoard(ctx, preferEdit = true) {
  const lbl = state.menuLabels || {};
  const text =
    `🎨 *MENU DESIGN CUSTOMIZER*\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `• Get Number: \`${lbl.getNumber}\`\n` +
    `• Wallet: \`${lbl.wallet}\`\n` +
    `• Traffic: \`${lbl.traffic}\`\n` +
    `• Number File: \`${lbl.numberFile}\`\n` +
    `• Support: \`${lbl.support}\``;
  return sendCleanBoard(ctx, text, {
    inline_keyboard: [
      [{ text: '✏️ Get Number Btn', callback_data: 'mcfg_getNumber', style: 'primary' }, { text: '✏️ Wallet Btn', callback_data: 'mcfg_wallet', style: 'primary' }],
      [{ text: '✏️ Traffic Btn', callback_data: 'mcfg_traffic', style: 'primary' }, { text: '✏️ Number File Btn', callback_data: 'mcfg_numberFile', style: 'primary' }],
      [{ text: '✏️ Support Btn', callback_data: 'mcfg_support', style: 'primary' }, { text: '🔄 Reset Default', callback_data: 'mcfg_reset', style: 'danger' }],
      [{ text: '⬅️ Back to Admin', callback_data: 'adm_back_board', style: 'success' }]
    ]
  }, preferEdit);
}

function formatIntervalLabel(sec) {
  const s = Math.max(5, Number(sec) || 30);
  if (s >= 60 && s % 60 === 0) return `${s / 60} min (${s}s)`;
  return `${s} sec`;
}

async function openFakeOtpConfigBoard(ctx, preferEdit = true) {
  const cfg = state.fakeOtpConfig || {};
  const text =
    `⚙️ *FAKE OTP SETTINGS*\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `• *Auto Mode:* *${cfg.autoEnabled ? '🟢 ON' : '🔴 OFF'}*\n` +
    `• *Interval:* *${formatIntervalLabel(cfg.intervalSeconds)}*\n` +
    `• *Service:* *${cfg.service || 'Facebook'}*\n` +
    `• *Country / Dial:* *${cfg.countryName || 'Cameroon'}* (\`+${cfg.prefix || '237'}\`)\n` +
    `• *OTP Digits:* *${cfg.otpDigits || 6}*\n` +
    `• *Text Prefix:* \`${cfg.templatePrefix || 'Your code is'}\``;

  return sendCleanBoard(ctx, text, {
    inline_keyboard: [
      [
        { text: cfg.autoEnabled ? '🔴 Auto: OFF' : '🟢 Auto: ON', callback_data: 'fcfg_toggle_auto', style: cfg.autoEnabled ? 'danger' : 'success' },
        { text: '⏱️ Time (Sec/Min)', callback_data: 'fcfg_interval', style: 'primary' }
      ],
      [
        { text: '📱 Service', callback_data: 'fcfg_service', style: 'primary' },
        { text: '🌍 Country / Code', callback_data: 'fcfg_country', style: 'primary' }
      ],
      [
        { text: '🔢 5 / 6 Digits', callback_data: 'fcfg_digits', style: 'success' },
        { text: '📝 Code Text', callback_data: 'fcfg_template', style: 'primary' }
      ],
      [
        { text: '🎲 Send Fake Now', callback_data: 'fcfg_send_now', style: 'success' },
        { text: '⬅️ Back to Admin', callback_data: 'adm_back_board', style: 'danger' }
      ]
    ]
  }, preferEdit);
}

async function openRewardMinConfigBoard(ctx, preferEdit = true) {
  const text =
    `💸 *REWARD & WITHDRAW SETTINGS*\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `• *OTP Reward:* *৳${Number(state.otpReward || 0)}*\n` +
    `• *Refer Reward:* *৳${Number(state.referReward || 0)}*\n` +
    `• *Min Withdraw:* *৳${Number(state.minWithdraw || 0)}*\n` +
    `• *Withdraw Group:* \`${state.withdrawGroupLink || 'Not Set'}\``;
  return sendCleanBoard(ctx, text, {
    inline_keyboard: [
      [{ text: '💰 Set OTP Rate', callback_data: 'rcfg_otp', style: 'success' }, { text: '🎁 Set Refer Rate', callback_data: 'rcfg_ref', style: 'primary' }],
      [{ text: '🏦 Set Min Withdraw', callback_data: 'rcfg_minw', style: 'primary' }, { text: '⬅️ Back to Admin', callback_data: 'adm_back_board', style: 'danger' }]
    ]
  }, preferEdit);
}

async function openUserManagementBoard(ctx, page = 0, preferEdit = false) {
  const allUserIds = [...new Set([...(state.users || []), ...(state.blockedUsers || [])].map((id) => String(id).trim()).filter(Boolean))];
  const sortedIds = allUserIds.sort((a, b) => getUserNumberUsageSummary(b).totalNumbers - getUserNumberUsageSummary(a).totalNumbers);
  const pageSize = 6;
  const maxPage = Math.max(0, Math.ceil(sortedIds.length / pageSize) - 1);
  const safePage = Math.min(Math.max(0, Number(page) || 0), maxPage);
  const sliceIds = sortedIds.slice(safePage * pageSize, safePage * pageSize + pageSize);

  const lines = [
    `👥 *USER MANAGEMENT & NUMBER USAGE*`,
    `🟩 *Total Users:* *${sortedIds.length}* | *Page:* *${safePage + 1}/${maxPage + 1}*`,
    `━━━━━━━━━━━━━━━━━━━━`
  ];

  const rows = [];
  if (!sliceIds.length) {
    lines.push(`_No users found yet._`);
  } else {
    sliceIds.forEach((uid, idx) => {
      const usage = getUserNumberUsageSummary(uid);
      const bal = state.rewardEnabled ? Number(state.balances[uid] || 0).toFixed(2) : '0.00';
      const statusBadge = isUserBlocked(uid) ? '🔴 Blocked' : '🟢 Active';
      const uName = getDisplayNameForUser(uid);
      lines.push(
        `${safePage * pageSize + idx + 1}. *${uName}* (\`${uid}\`) — *${statusBadge}*`,
        `   📞 *Numbers:* *${usage.totalNumbers}* | 💰 *৳${bal}*`
      );
      rows.push([{ text: `👤 ${uName} • ${usage.totalNumbers} Nos`, callback_data: `adm_usr_view_${uid}__${safePage}`.slice(0, 64), style: 'primary' }]);
    });
  }

  const navRow = [];
  if (safePage > 0) navRow.push({ text: '⬅️ Prev', callback_data: `adm_usr_page_${safePage - 1}`, style: 'primary' });
  if (safePage < maxPage) navRow.push({ text: 'Next ➡️', callback_data: `adm_usr_page_${safePage + 1}`, style: 'primary' });
  if (navRow.length) rows.push(navRow);
  rows.push([{ text: '🔍 Search User by ID', callback_data: 'adm_usr_search', style: 'success' }]);
  rows.push([{ text: '⬅️ Back to Admin', callback_data: 'adm_back_board', style: 'danger' }]);

  return sendCleanBoard(ctx, lines.join('\n'), { inline_keyboard: rows }, preferEdit);
}

async function openSingleUserDetailBoard(ctx, targetUid, backPage = 0, preferEdit = true) {
  const uidStr = String(targetUid || '').trim();
  const usage = getUserNumberUsageSummary(uidStr);
  const bal = state.rewardEnabled ? Number(state.balances[uidStr] || 0).toFixed(2) : '0.00';
  const blocked = isUserBlocked(uidStr);
  const uName = getDisplayNameForUser(uidStr);
  const recentNumbersText = usage.entries.slice(0, 8).map((e, i) => `${i + 1}. ${e.country || '🌍'} \`${e.phone}\` (${e.service || 'OTP'})`).join('\n') || '_No numbers taken yet_';

  const text =
    `👤 *USER DETAILS — ${uName} (\`${uidStr}\`)*\n` +
    `• *Status:* ${blocked ? '🔴 Blocked' : '🟢 Active'}\n` +
    `• *Total Numbers Used:* *${usage.totalNumbers}*\n` +
    `• *Balance:* *৳${bal}*\n\n` +
    `📞 *Recent Numbers:*\n${recentNumbersText}`;

  const rows = [
    [
      { text: blocked ? '✅ Unblock User' : '🚫 Block User', callback_data: `adm_usr_toggleblk_${uidStr}__${backPage}`.slice(0, 64), style: blocked ? 'success' : 'danger' },
      { text: '💰 Set Balance', callback_data: `adm_usr_setbal_${uidStr}__${backPage}`.slice(0, 64), style: 'primary' }
    ],
    [{ text: '⬅️ Back to Users', callback_data: `adm_usr_page_${backPage}`, style: 'danger' }]
  ];

  return sendCleanBoard(ctx, text, { inline_keyboard: rows }, preferEdit);
}

async function showAdminBoardInReplyMenu(ctx, statusNote = '') {
  if (ctx.message?.message_id && ctx.chat?.id) rawDeleteMessage(ctx.chat.id, ctx.message.message_id);
  clearPreviousBoards(ctx.chat.id, ctx.from.id, null);
  const unusedCustom = (state.customNumbers || []).filter((x) => !x.used).length;
  const usedCustom = (state.customNumbers || []).filter((x) => Boolean(x?.used)).length;
  const uStats = getUserUsageCounts();
  const extraCount = (state.extraAdmins || []).length;
  const activeProv = getActiveProvider().toUpperCase();
  const apiStatusText = isProviderConfigured() ? `Ready (${activeProv})` : 'Not Configured';
  const lbUrlText = getLeaderboardMiniAppUrl() || 'Not Set (HTTPS required)';

  const text =
    (statusNote ? `🟨 *STATUS BOARD*\n🟩 *${statusNote}*\n\n` : '') +
    `🟦 *ADMIN CONTROL BOARD*\n` +
    `🟩 *Active Users:* *${uStats.activeUsers}* | *Blocked:* *${uStats.blockedUsers}* (Total: *${uStats.totalUsers}*)\n` +
    `🟪 *Numbers:* *${state.numberHistory.length}* | *OTPs:* *${state.otpStats.total}* | *Rate:* *৳${state.rewardEnabled ? state.otpReward : 0}* | *Min W:* *৳${state.minWithdraw}*\n` +
    `📊 *OTP Format:* *${state.tableOtpMode ? 'Table' : 'Normal'}* | *Fake Auto:* *${state.fakeOtpConfig.autoEnabled ? 'ON (' + formatIntervalLabel(state.fakeOtpConfig.intervalSeconds) + ')' : 'OFF'}*\n` +
    `🏆 *Mini App URL:* \`${lbUrlText}\`\n` +
    `🟦 *Status:* *${apiStatusText}*\n` +
    `🟦 *Active Panel:* *${activeProv}* (Voltx + Lamix + IMS + Unix ready)\n` +
    `🟩 *Number Pool:* *${unusedCustom} Ready* | *${usedCustom} Used*\n` +
    `💬 *Support Grp:* \`${state.supportGroupLink}\` (\`${state.supportGroupId || 'No ID'}\`)\n` +
    `🟦 *Main:* \`${state.mainGroupLink}\` (\`${state.mainGroupId || 'No ID'}\`)\n` +
    `🟩 *OTP:* \`${state.otpGroupLink}\` (\`${state.otpGroupId || 'No ID'}\`)\n` +
    `🟪 *Range:* \`${state.rangeGroupLink}\` (\`${state.rangeGroupId || 'No ID'}\`)\n` +
    `🟨 *Withdraw:* \`${state.withdrawGroupLink}\` (\`${state.withdrawGroupId || 'No ID'}\`)\n` +
    `🟧 *Owner:* \`${state.ownerContact}\` (Extra Admins: *${extraCount}*)`;

  const sent = await rawSendMessage(ctx.chat.id, text, getAdminPanelAsMainKeyboard());
  if (ctx.from?.id && sent?.message_id) {
    state.lastBotBoardMsg.set(ctx.from.id, sent.message_id);
    state.userBoardHistory.set(`${ctx.chat.id}_${ctx.from.id}`, [sent.message_id]);
  }
  return sent;
}

async function openPanelManagerBoard(ctx, preferEdit = false) {
  const p = getActiveProvider();
  const pool = state.customNumbers || [];
  const unusedPanel = pool.filter((x) => !x.used).length;
  const usedPanel = pool.filter((x) => Boolean(x?.used)).length;
  const text =
    `⚙️ *PANEL MANAGER (${p.toUpperCase()})*\n` +
    `⚡ *Voltx URL:* \`${getProviderBaseUrl('voltx') || 'Not Set'}\` | *Token:* \`${maskToken(getProviderApiToken('voltx'))}\`\n` +
    `🟦 *Lamix URL:* \`${getProviderBaseUrl('lamix') || 'Not Set'}\` | *Token:* \`${maskToken(getProviderApiToken('lamix'))}\`\n` +
    `🟪 *IMS URL:* \`${getProviderBaseUrl('ims') || 'Not Set'}\` | *Token:* \`${maskToken(getProviderApiToken('ims'))}\`\n` +
    `🟨 *Unix URL:* \`${getProviderBaseUrl('unix') || 'Not Set'}\` | *Token:* \`${maskToken(getProviderApiToken('unix'))}\`\n` +
    `🟩 *Numbers Pool:* *${unusedPanel} Ready / ${usedPanel} Used / ${pool.length} Total*`;

  return sendCleanBoard(ctx, text, {
    inline_keyboard: [
      [
        { text: p === 'voltx' ? '🟢 Active: Voltx' : 'Voltx', callback_data: 'adm_prov_voltx', style: p === 'voltx' ? 'success' : 'primary' },
        { text: p === 'lamix' ? '🟢 Active: Lamix' : 'Lamix', callback_data: 'adm_prov_lamix', style: p === 'lamix' ? 'success' : 'primary' }
      ],
      [
        { text: p === 'ims' ? '🟢 Active: IMS' : 'IMS', callback_data: 'adm_prov_ims', style: p === 'ims' ? 'success' : 'primary' },
        { text: p === 'unix' ? '🟢 Active: Unix' : 'Unix', callback_data: 'adm_prov_unix', style: p === 'unix' ? 'success' : 'primary' }
      ],
      [{ text: '🌐 Base URL', callback_data: 'adm_set_baseurl', style: 'primary' }, { text: '🔑 API Token', callback_data: 'adm_set_apikey', style: 'primary' }],
      [{ text: '➕ Add Number', callback_data: 'adm_add_number', style: 'success' }, { text: '🔄 Sync Numbers', callback_data: 'adm_sync_panel', style: 'primary' }],
      [{ text: '🧹 Delete Used', callback_data: 'adm_del_used', style: 'danger' }, { text: '🗑️ Delete Menu', callback_data: 'adm_del_menu', style: 'danger' }],
      [{ text: '⬅️ Back to Admin', callback_data: 'adm_back_board', style: 'primary' }]
    ]
  }, preferEdit);
}

function groupCustomNumbersByServiceAndCountry() {
  const grouped = new Map();
  for (const item of state.customNumbers || []) {
    if (!item || !item.phone) continue;
    const srv = String(item.service || 'Telegram').trim() || 'Telegram';
    const cInfo = resolveCountryInfo(item.countryName || item.phone, item.phone);
    const cKey = String(item.countryKey || cInfo.key || 'global').toLowerCase();
    if (!grouped.has(srv)) grouped.set(srv, { service: srv, countries: new Map() });
    const srvObj = grouped.get(srv);
    if (!srvObj.countries.has(cKey)) {
      srvObj.countries.set(cKey, { countryKey: cKey, countryIso: cInfo.iso, countryLabel: item.countryLabel || cInfo.label });
    }
  }
  return grouped;
}

async function openDeleteNumbersMenu(ctx, preferEdit = true) {
  const grouped = groupCustomNumbersByServiceAndCountry();
  if (!grouped.size) {
    return sendCleanBoard(
      ctx,
      `🗑️ *DELETE NUMBERS*\n🟩 *No numbers available to delete.*`,
      { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'adm_open_panel', style: 'danger' }]] },
      preferEdit
    );
  }
  const rows = [[{ text: '🧹 Delete All Used Numbers', callback_data: 'adm_del_used', style: 'danger' }]];
  for (const [srv, srvObj] of grouped.entries()) {
    rows.push([{ text: `🗑️ All ${srv}`, callback_data: `adm_del_srv__${encodeURIComponent(srv)}`.slice(0, 64), style: 'danger' }]);
    const countryArr = [...srvObj.countries.values()];
    for (let i = 0; i < countryArr.length; i += 2) {
      const c1 = countryArr[i];
      const row = [{ text: `🗑️ ${srv} • ${c1.countryLabel} (${c1.countryIso})`, callback_data: `adm_del_sc__${encodeURIComponent(srv)}__${encodeURIComponent(c1.countryKey)}`.slice(0, 64), style: 'primary' }];
      if (countryArr[i + 1]) {
        row.push({ text: `🗑️ ${srv} • ${countryArr[i + 1].countryLabel} (${countryArr[i + 1].countryIso})`, callback_data: `adm_del_sc__${encodeURIComponent(srv)}__${encodeURIComponent(countryArr[i + 1].countryKey)}`.slice(0, 64), style: 'primary' });
      }
      rows.push(row);
    }
  }
  rows.push([{ text: '⬅️ Back', callback_data: 'adm_open_panel', style: 'danger' }]);
  return sendCleanBoard(ctx, `🗑️ *DELETE NUMBERS*\n🟨 *Select used numbers, service, or country to delete:*`, { inline_keyboard: rows }, preferEdit);
}

async function openOwnerManagerBoard(ctx, preferEdit = false) {
  const extraList = Array.isArray(state.extraAdmins) ? state.extraAdmins.map((id) => Number(id)).filter((n) => Number.isFinite(n) && n > 0 && n !== MAIN_ADMIN_ID) : [];
  const mainFlag = isMainOwner(ctx.from.id);
  const lines = [
    `👤 *OWNER & ADMIN MANAGER*`,
    `🟧 *Owner Contact:* \`${state.ownerContact}\``,
    `👑 *Main Owner ID:* \`${MAIN_ADMIN_ID}\``,
    `👥 *Added Owners (${extraList.length}):* ${extraList.length ? extraList.map((id) => `\`${id}\``).join(', ') : '_None_'}`
  ];
  const rows = [];
  if (mainFlag) {
    rows.push([{ text: '➕ Add New Owner ID', callback_data: 'own_add_id', style: 'success' }, { text: '✏️ Edit Owner Tag', callback_data: 'own_set_tag', style: 'primary' }]);
    for (const eid of extraList) rows.push([{ text: `🗑️ Delete Owner ${eid}`, callback_data: `own_del_id_${eid}`, style: 'danger' }]);
  } else {
    rows.push([{ text: '✏️ Edit Owner Tag', callback_data: 'own_set_tag', style: 'primary' }]);
  }
  rows.push([{ text: '⬅️ Back to Admin', callback_data: 'adm_back_board', style: 'primary' }]);
  return sendCleanBoard(ctx, lines.join('\n'), { inline_keyboard: rows }, preferEdit);
}

async function openInfoBoard(ctx, preferEdit = false) {
  const text =
    `🛡️ *BOT INFO*\n\n` +
    `• *Support Group:* \`${state.supportGroupLink}\` (\`${state.supportGroupId || 'No ID'}\`)\n` +
    `• *Main Group:* \`${state.mainGroupLink}\` (\`${state.mainGroupId || 'No ID'}\`)\n` +
    `• *OTP Group:* \`${state.otpGroupLink}\` (\`${state.otpGroupId || 'No ID'}\`)\n` +
    `• *Owner:* \`${state.ownerContact}\``;
  return sendCleanBoard(ctx, text, {
    inline_keyboard: [
      [{ text: '✏️ Edit Support Grp', callback_data: 'info_edit_sup_grp', style: 'success' }, { text: '✏️ Edit Main Group', callback_data: 'info_edit_main_grp', style: 'primary' }],
      [{ text: '✏️ Edit OTP Group', callback_data: 'info_edit_otp_grp', style: 'primary' }, { text: '⬅️ Back to Admin', callback_data: 'adm_back_board', style: 'danger' }]
    ]
  }, preferEdit);
}

async function pollActiveSessionsForOtp() {
  if (isOtpPollingRunning || !state.userSession.size) return;
  isOtpPollingRunning = true;
  try {
    const snapshots = [...state.userSession.entries()];
    for (const [uid, sess] of snapshots) {
      if (!sess || sess.autoChecker === false) continue;
      const entries = (Array.isArray(sess.items) && sess.items.length ? sess.items : sess.item ? [sess.item] : [])
        .filter((e) => e && normalizePhone(e.phone, e.countryName || e.countryLabel) && !e.otpDelivered);
      if (!entries.length) continue;

      let anyUpdated = false;
      for (const entry of entries) {
        const otp = await requestOtpFromProvider(entry.orderId, entry.phone, entry.panelId || getActiveProvider());
        if (!otp) continue;

        const cleanPhoneDigits = String(entry.phone || '').replace(/[^\d]/g, '');
        const cleanOtpStr = String(otp).trim();
        const dedupeKey = `${cleanPhoneDigits}__${cleanOtpStr}`;
        const isFirstTimeForCode = !deliveredOtpKeys.has(dedupeKey);
        if (isFirstTimeForCode) {
          rememberDeliveredOtpKey(dedupeKey);
          recordTraffic(entry.phone, uid);
          if (state.rewardEnabled && Number(state.otpReward) > 0) {
            const nextBal = Number((Number(state.balances[String(uid)] || 0) + Number(state.otpReward)).toFixed(2));
            state.balances[String(uid)] = nextBal;
            dbPut(`balances/${uid}`, nextBal).catch(() => {});
          }
        }

        entry.otp = cleanOtpStr;
        entry.otpDelivered = true;
        sess.otpDelivered = true;
        sess.otpValue = cleanOtpStr;
        anyUpdated = true;

        await deliverOtpToUserAndGroup(uid, entry, cleanOtpStr, { sendToUser: true });
      }

      if (anyUpdated) {
        persistUserSession(uid, sess).catch(() => {});
        if (sess.chatId && sess.cardMsgId) {
          const updatedCard = buildNumberCard(sess);
          rawEditMessageText(sess.chatId, sess.cardMsgId, updatedCard.text, updatedCard.reply_markup).catch(() => {});
        }
      }
    }
  } catch (err) {
    console.error('[GET-OTP ERR]:', err.response?.data || err.message);
  } finally {
    isOtpPollingRunning = false;
  }
}

setInterval(pollActiveSessionsForOtp, OTP_POLL_MS);

setInterval(async () => {
  try {
    const cfg = state.fakeOtpConfig || {};
    if (!cfg.autoEnabled) return;
    const intervalMs = Math.max(5, Number(cfg.intervalSeconds) || 30) * 1000;
    if (Date.now() - lastAutoFakeTs < intervalMs) return;
    lastAutoFakeTs = Date.now();
    const fakeItem = generateUniqueFakeOtpItem();
    await deliverOtpToUserAndGroup(null, fakeItem, fakeItem.otp, { sendToUser: false });
  } catch (_) {}
}, 4000);

bot.command('getnumber', async (ctx) => {
  if (isUserBlocked(ctx.from.id) && !isAnyAdmin(ctx.from.id)) return;
  registerUser(ctx.from.id, ctx.from);
  await openServiceMenu(ctx, false);
});

bot.start(async (ctx) => {
  if (isUserBlocked(ctx.from.id) && !isAnyAdmin(ctx.from.id)) return;
  registerUser(ctx.from.id, ctx.from);
  const isAdmin = isAnyAdmin(ctx.from.id);
  if (!isAdmin && state.joinCheckEnabled) {
    const chk = await verifyUserInTwoGroups(ctx.from.id);
    if (!chk.ok) return sendJoinGateBoard(ctx, chk.missingMain, chk.missingOtp, false);
  }
  await sendCleanBoard(ctx, `🟩 *WELCOME BOARD*\n🟦 *Welcome! Choose an option from the menu below*`, getMainKeyboard(isAdmin));
});

bot.action('verify_groups', async (ctx) => {
  safeAnswerCb(ctx, 'Checking...');
  registerUser(ctx.from.id, ctx.from);
  const mainTarget = String(state.mainGroupId || '').trim() || extractUsernameFromLink(state.mainGroupLink);
  const otpTarget = String(state.otpGroupId || '').trim() || extractUsernameFromLink(state.otpGroupLink);
  const [mainRes, otpRes] = await Promise.all([
    mainTarget ? checkSingleGroupMember(mainTarget, ctx.from.id) : Promise.resolve(true),
    otpTarget ? checkSingleGroupMember(otpTarget, ctx.from.id) : Promise.resolve(true)
  ]);
  if (mainRes === false || otpRes === false) {
    return sendJoinGateBoard(ctx, mainRes === false, otpRes === false, true);
  }
  state.verifiedUsers[String(ctx.from.id)] = true;
  dbPut(`verifiedUsers/${ctx.from.id}`, true).catch(() => {});
  await openServiceMenu(ctx, true);
});

bot.hears(/GET NUMBER/i, async (ctx) => {
  if (isUserBlocked(ctx.from.id) && !isAnyAdmin(ctx.from.id)) return;
  if (isAnyAdmin(ctx.from.id) && /ADMIN PANEL|LEADERBOARD|UNUSED|MENU DESIGN|FAKE|REWARD|WITHDRAW|WEBAPP|BROADCAST|GROUP|STATS|BALANCE|RANGE|NUM STATUS|ENDPOINTS|OWNER|INFO|MAIN MENU|PANELS|LAMIX|IMS|UNIX|VOLTX|SUPPORT GRP/i.test(ctx.message.text)) return;
  registerUser(ctx.from.id, ctx.from);
  const isAdmin = isAnyAdmin(ctx.from.id);
  if (!isAdmin && state.joinCheckEnabled) {
    const chk = await verifyUserInTwoGroups(ctx.from.id);
    if (!chk.ok) return sendJoinGateBoard(ctx, chk.missingMain, chk.missingOtp, false);
  }
  await openServiceMenu(ctx, false);
});

bot.action(/^pick_srv_(.+)$/, async (ctx) => {
  safeAnswerCb(ctx);
  await openCountryMenu(ctx, decodeURIComponent(ctx.match[1] || 'Telegram'), true);
});

bot.action('back_services', async (ctx) => {
  safeAnswerCb(ctx);
  await openServiceMenu(ctx, true);
});

bot.action(/^ask_rng_(.+)$/, async (ctx) => {
  if (!state.rangeEnabled) return safeAnswerCb(ctx, 'Range option is currently disabled.', true);
  const service = decodeURIComponent(ctx.match[1] || 'Telegram');
  state.waitingRangeFrom.set(ctx.from.id, service);
  safeAnswerCb(ctx);
  await sendCleanBoard(ctx, `🟨 *CUSTOM RANGE BOARD*\n🟦 *Enter the Range for ${service} (e.g. \`26134\` or \`960\`)*`, { inline_keyboard: [[{ text: '❌ Cancel', callback_data: 'cancel_rng_input', style: 'danger' }]] }, true);
});

bot.action('cancel_rng_input', async (ctx) => {
  state.waitingRangeFrom.delete(ctx.from.id);
  safeAnswerCb(ctx, 'Cancelled');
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
    const res = await requestGetNumberFromProvider(cleanService, cleanRange, cleanCountry);
    if (!res || res.error || !res.phone) {
      return sendCleanBoard(ctx, `🟧 *NO NUMBER BOARD*\n🟦 *No active numbers available for ${cleanService}* ${cleanCountry && cleanCountry !== 'auto' ? `(${cleanCountry})` : ''}`, {
        inline_keyboard: [[{ text: '🔢 Set Range', callback_data: `ask_rng_${encodeURIComponent(cleanService)}`.slice(0, 64), style: 'primary' }], [{ text: '🌐 Change Country', callback_data: `pick_srv_${encodeURIComponent(cleanService)}`.slice(0, 64), style: 'primary' }]]
      }, preferEdit);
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
    persistUserSession(ctx.from.id, sess).catch(() => {});
    saveNumberToHistory(ctx.from.id, res).catch(() => {});
    const card = buildNumberCard(sess);
    const sent = await sendCleanBoard(ctx, card.text, card.reply_markup, preferEdit);
    if (sent?.message_id) {
      sess.cardMsgId = sent.message_id;
      sess.chatId = ctx.chat?.id;
      persistUserSession(ctx.from.id, sess).catch(() => {});
    }
    pollActiveSessionsForOtp().catch(() => {});
  } catch (_) {
    await sendCleanBoard(ctx, `🟧 *PANEL ERROR BOARD*\n🟦 *Failed to assign numbers*`, null, preferEdit);
  }
}

bot.action(/^get_num_(.+)__(.+?)__(.*)$/, async (ctx) => {
  safeAnswerCb(ctx, 'Getting...');
  await assignAndShowNumber(ctx, decodeURIComponent(ctx.match[1]), decodeURIComponent(ctx.match[2]), decodeURIComponent(ctx.match[3] || ''), true);
});

bot.action(/^notif_num_(.+)__(.+?)__(.*)$/, async (ctx) => {
  safeAnswerCb(ctx, 'Fetching...');
  await handleNotificationNumberAction(ctx, decodeURIComponent(ctx.match[1] || 'Telegram'), decodeURIComponent(ctx.match[2] || 'auto'), decodeURIComponent(ctx.match[3] || ''));
});

bot.action(/^chg_num_(.+)__(.+?)__(.*)$/, async (ctx) => {
  let cHint = decodeURIComponent(ctx.match[3] || '');
  const sess = state.userSession.get(ctx.from.id);
  if (!cHint || cHint === 'auto') cHint = sess?.item?.countryName || sess?.countryName || '';
  safeAnswerCb(ctx, 'Changing...');
  await assignAndShowNumber(ctx, decodeURIComponent(ctx.match[1] || 'Telegram'), decodeURIComponent(ctx.match[2] || 'auto'), cHint, true);
});

bot.action('toggle_auto_chk', async (ctx) => {
  const sess = state.userSession.get(ctx.from.id);
  if (!sess?.item) return safeAnswerCb(ctx, 'No active number session.');
  sess.autoChecker = sess.autoChecker === false;
  safeAnswerCb(ctx, sess.autoChecker ? 'Auto Checker On' : 'Auto Checker Off');
  const card = buildNumberCard(sess);
  rawEditMessageText(ctx.chat.id, ctx.callbackQuery.message.message_id, card.text, card.reply_markup).catch(() => {});
  persistUserSession(ctx.from.id, sess).catch(() => {});
  if (sess.autoChecker) pollActiveSessionsForOtp().catch(() => {});
});

bot.action('toggle_cc', async (ctx) => {
  const sess = state.userSession.get(ctx.from.id);
  if (!sess?.item) return safeAnswerCb(ctx, 'No active number session.');
  sess.stripCC = !sess.stripCC;
  safeAnswerCb(ctx, sess.stripCC ? 'CC Removed' : 'CC Restored');
  const card = buildNumberCard(sess);
  rawEditMessageText(ctx.chat.id, ctx.callbackQuery.message.message_id, card.text, card.reply_markup).catch(() => {});
  persistUserSession(ctx.from.id, sess).catch(() => {});
});

bot.hears(/^🏆 Admin Leaderboard(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const appUrl = getLeaderboardMiniAppUrl();
  if (/^https:\/\//i.test(appUrl)) {
    return sendCleanBoard(
      ctx,
      `🏆 *ADMIN MINI APP LEADERBOARD*\n🟩 *Tap below to open Mini App directly:*`,
      {
        inline_keyboard: [
          [{ text: '🏆 Open Leaderboard Mini App', web_app: { url: appUrl } }],
          [{ text: '⬅️ Back to Admin', callback_data: 'adm_back_board', style: 'danger' }]
        ]
      },
      false
    );
  }
  return showAdminBoardInReplyMenu(ctx, 'Set an HTTPS Mini App URL via 🏆 WebApp URL first.');
});

bot.hears(/^🧹 Unused Nos(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  await openUnusedNumbersBoard(ctx, false);
});

bot.action('adm_clear_all_unused', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const before = (state.customNumbers || []).length;
  state.customNumbers = (state.customNumbers || []).filter((x) => Boolean(x?.used));
  dbPut('customNumbers/list', state.customNumbers).catch(() => {});
  safeAnswerCb(ctx, 'Cleared');
  await showAdminBoardInReplyMenu(ctx, `Cleared ${before - state.customNumbers.length} unused numbers from pool.`);
});

bot.hears(/^🎨 Menu Design(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  await openMenuDesignBoard(ctx, false);
});

bot.action(/^mcfg_(getNumber|wallet|traffic|numberFile|support)$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const key = ctx.match[1];
  state.adminWizard.set(ctx.from.id, { step: 'menu_label', key });
  safeAnswerCb(ctx);
  await sendCleanBoard(ctx, `✏️ *EDIT MENU BUTTON (${key})*\n🟩 *Send new button text*`, { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'mcfg_back', style: 'danger' }]] }, true);
});

bot.action('mcfg_reset', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.menuLabels = { getNumber: '🟢 GET NUMBER ⋮⋮⋮⋮', leaderboard: '🏆 LEADERBOARD', wallet: '🟣 WALLET ⋮⋮⋮⋮', traffic: '🔵 TRAFFIC ⋮⋮⋮⋮', numberFile: '🟡 NUMBER FILE ⋮⋮⋮⋮', support: '🩷 SUPPORT ⋮⋮⋮⋮' };
  dbPut('config/menuLabels', state.menuLabels).catch(() => {});
  safeAnswerCb(ctx, 'Reset');
  await openMenuDesignBoard(ctx, true);
});

bot.action('mcfg_back', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.delete(ctx.from.id);
  safeAnswerCb(ctx);
  await openMenuDesignBoard(ctx, true);
});

bot.hears(/^⚙️ Fake Config(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  await openFakeOtpConfigBoard(ctx, false);
});

bot.action('fcfg_toggle_auto', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.fakeOtpConfig.autoEnabled = !state.fakeOtpConfig.autoEnabled;
  dbPut('config/fakeOtpConfig', state.fakeOtpConfig).catch(() => {});
  safeAnswerCb(ctx, state.fakeOtpConfig.autoEnabled ? 'Auto Fake OTP ON' : 'Auto Fake OTP OFF');
  await openFakeOtpConfigBoard(ctx, true);
});

bot.action('fcfg_interval', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.set(ctx.from.id, { step: 'fake_interval' });
  safeAnswerCb(ctx);
  await sendCleanBoard(ctx, `⏱️ *SET FAKE OTP INTERVAL*\n🟩 *Send time in seconds (e.g. \`15\`, \`30\`) or minutes with \`m\` (e.g. \`1m\`, \`2m\`)*`, { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'fcfg_back', style: 'danger' }]] }, true);
});

bot.action('fcfg_service', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.set(ctx.from.id, { step: 'fake_service' });
  safeAnswerCb(ctx);
  await sendCleanBoard(ctx, `📱 *FAKE OTP SERVICE*\n🟩 *Send service name (e.g. Facebook, WhatsApp, Instagram)*`, { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'fcfg_back', style: 'danger' }]] }, true);
});

bot.action('fcfg_country', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.set(ctx.from.id, { step: 'fake_country' });
  safeAnswerCb(ctx);
  await sendCleanBoard(ctx, `🌍 *SET FAKE OTP COUNTRY / DIAL CODE*\n🟩 *Send country name or dial code (e.g. \`Maldives\`, \`960\`, \`Cameroon\`, \`237\`)*`, { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'fcfg_back', style: 'danger' }]] }, true);
});

bot.action('fcfg_digits', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.fakeOtpConfig.otpDigits = Number(state.fakeOtpConfig.otpDigits) === 5 ? 6 : 5;
  dbPut('config/fakeOtpConfig', state.fakeOtpConfig).catch(() => {});
  safeAnswerCb(ctx, `OTP digits: ${state.fakeOtpConfig.otpDigits}`);
  await openFakeOtpConfigBoard(ctx, true);
});

bot.action('fcfg_template', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.set(ctx.from.id, { step: 'fake_template' });
  safeAnswerCb(ctx);
  await sendCleanBoard(ctx, `📝 *FAKE OTP TEXT PREFIX*\n🟩 *Send text prefix (e.g. \`Your code is\`)*`, { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'fcfg_back', style: 'danger' }]] }, true);
});

bot.action('fcfg_send_now', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const fakeItem = generateUniqueFakeOtpItem();
  const sent = await deliverOtpToUserAndGroup(null, fakeItem, fakeItem.otp, { sendToUser: false });
  safeAnswerCb(ctx, sent.ok ? 'Sent' : 'Failed');
  await openFakeOtpConfigBoard(ctx, true);
});

bot.action('fcfg_back', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.delete(ctx.from.id);
  safeAnswerCb(ctx);
  await openFakeOtpConfigBoard(ctx, true);
});

bot.hears(/^💸 Reward\/Min(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  await openRewardMinConfigBoard(ctx, false);
});

bot.action('rcfg_otp', async (ctx) => { if (!isAnyAdmin(ctx.from.id)) return; state.adminWizard.set(ctx.from.id, { step: 'set_otp_reward' }); safeAnswerCb(ctx); await sendCleanBoard(ctx, `💰 *SET OTP REWARD*\n🟩 *Send reward per OTP (e.g. \`0.70\`)*`, { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'rcfg_back', style: 'danger' }]] }, true); });
bot.action('rcfg_ref', async (ctx) => { if (!isAnyAdmin(ctx.from.id)) return; state.adminWizard.set(ctx.from.id, { step: 'set_ref_reward' }); safeAnswerCb(ctx); await sendCleanBoard(ctx, `🎁 *SET REFER REWARD*\n🟩 *Send referral reward (e.g. \`1.0\`)*`, { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'rcfg_back', style: 'danger' }]] }, true); });
bot.action('rcfg_minw', async (ctx) => { if (!isAnyAdmin(ctx.from.id)) return; state.adminWizard.set(ctx.from.id, { step: 'set_min_withdraw' }); safeAnswerCb(ctx); await sendCleanBoard(ctx, `🏦 *SET MIN WITHDRAW*\n🟩 *Send minimum withdraw amount (e.g. \`50\`)*`, { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'rcfg_back', style: 'danger' }]] }, true); });
bot.action('rcfg_back', async (ctx) => { if (!isAnyAdmin(ctx.from.id)) return; state.adminWizard.delete(ctx.from.id); safeAnswerCb(ctx); await openRewardMinConfigBoard(ctx, true); });

bot.hears(/^🟣 WALLET(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (isUserBlocked(ctx.from.id) && !isAnyAdmin(ctx.from.id)) return;
  registerUser(ctx.from.id, ctx.from);
  const bal = state.rewardEnabled ? Number(state.balances[String(ctx.from.id)] || 0) : 0;
  await sendCleanBoard(ctx, `🟪 *WALLET BOARD*\n🟦 *ID:* \`${ctx.from.id}\`\n🟩 *Balance:* *${bal}*\n🟨 *Min Withdraw:* *${state.minWithdraw}*`, { inline_keyboard: [[{ text: '🟢 Get Number', callback_data: 'back_services', style: 'success' }]] });
});

bot.hears(/^🔵 TRAFFIC(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (isUserBlocked(ctx.from.id) && !isAnyAdmin(ctx.from.id)) return;
  registerUser(ctx.from.id, ctx.from);
  const total = Number(state.otpStats.total || 0);
  const list = Object.values(state.otpStats.byCountry || {});
  const body = !total || !list.length ? '🟩 *No OTPs received yet*' : `🟨 *Total:* *${total}*\n` + list.map((x) => `🟦 ${x.label}: *${x.count}/${total}* (*${((Number(x.count || 0) / total) * 100).toFixed(1)}%*)`).join('\n');
  await sendCleanBoard(ctx, `🟦 *TRAFFIC BOARD*\n${body}`, { inline_keyboard: [[{ text: '🟢 Get Number', callback_data: 'back_services', style: 'primary' }]] });
});

bot.hears(/^🟡 NUMBER FILE(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (isUserBlocked(ctx.from.id) && !isAnyAdmin(ctx.from.id)) return;
  registerUser(ctx.from.id, ctx.from);
  const myHist = state.numberHistory.filter((x) => String(x.uid) === String(ctx.from.id)).slice(0, 10);
  const body = !myHist.length ? '🟩 *No number history yet*' : myHist.map((h, idx) => `🟦 ${idx + 1}. *${h.service}* (${h.country || ''}) | \`${h.phone}\` (Range: \`${h.range || 'auto'}\`)`).join('\n');
  await sendCleanBoard(ctx, `🟨 *NUMBER FILE BOARD*\n${body}`, { inline_keyboard: [[{ text: '🟢 Get Number', callback_data: 'back_services', style: 'success' }]] });
});

bot.hears(/^🩷 SUPPORT(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (isUserBlocked(ctx.from.id) && !isAnyAdmin(ctx.from.id)) return;
  registerUser(ctx.from.id, ctx.from);
  state.waitingSupportFrom.add(ctx.from.id);
  const btns = [];
  if (state.supportGroupLink && /^https?:\/\//i.test(state.supportGroupLink)) {
    btns.push({ text: '💬 Support Group', url: state.supportGroupLink, style: 'success' });
  }
  btns.push({ text: '👤 Owner', url: `https://t.me/${String(state.ownerContact || 'Owener07621').replace(/^@/, '')}`, style: 'primary' });
  await sendCleanBoard(ctx, `🟪 *SUPPORT BOARD*\n🟩 *Type and send your support message or join Support Group*`, { inline_keyboard: [btns] });
});

bot.hears(/^💠 ADMIN PANEL(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => { if (isAnyAdmin(ctx.from.id)) await showAdminBoardInReplyMenu(ctx); });
bot.hears(/^⚙️ Panels(?:\s*\((?:LAMIX|IMS|UNIX|VOLTX)\))?(?:\s*⋮⋮⋮⋮)?$/i, async (ctx) => { if (isAnyAdmin(ctx.from.id)) await openPanelManagerBoard(ctx, false); });
bot.hears(/^💬 Support Grp(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.set(ctx.from.id, { step: 'sup_grp' });
  await sendCleanBoard(ctx, '💬 *SUPPORT GROUP BOARD*\n🟩 *Send Support Group link and optional Chat ID*');
});
bot.hears(/^👥 Users(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => { if (isAnyAdmin(ctx.from.id)) await openUserManagementBoard(ctx, 0, false); });

bot.action(/^adm_usr_page_(\d+)$/, async (ctx) => { if (!isAnyAdmin(ctx.from.id)) return; safeAnswerCb(ctx); await openUserManagementBoard(ctx, Number(ctx.match[1] || 0), true); });
bot.action(/^adm_usr_view_(\d+)__(\d+)$/, async (ctx) => { if (!isAnyAdmin(ctx.from.id)) return; safeAnswerCb(ctx); await openSingleUserDetailBoard(ctx, ctx.match[1], Number(ctx.match[2] || 0), true); });

bot.action(/^adm_usr_toggleblk_(\d+)__(\d+)$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const targetUid = String(ctx.match[1] || '').trim();
  const backPage = Number(ctx.match[2] || 0);
  if (isUserBlocked(targetUid)) {
    await unmarkUserAsBlocked(targetUid);
    safeAnswerCb(ctx, 'Unblocked');
  } else {
    await markUserAsBlocked(targetUid);
    safeAnswerCb(ctx, 'Blocked');
  }
  await openSingleUserDetailBoard(ctx, targetUid, backPage, true);
});

bot.action(/^adm_usr_setbal_(\d+)__(\d+)$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const targetUid = String(ctx.match[1] || '').trim();
  const backPage = Number(ctx.match[2] || 0);
  state.adminWizard.set(ctx.from.id, { step: 'set_user_balance', targetUid, backPage });
  safeAnswerCb(ctx);
  await sendCleanBoard(ctx, `💰 *SET BALANCE FOR \`${targetUid}\`*\n🟩 *Send new balance amount (e.g. \`25.50\`)*`, { inline_keyboard: [[{ text: '⬅️ Back', callback_data: `adm_usr_view_${targetUid}__${backPage}`, style: 'danger' }]] }, true);
});

bot.action('adm_usr_search', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.set(ctx.from.id, { step: 'search_user_id' });
  safeAnswerCb(ctx);
  await sendCleanBoard(ctx, `🔍 *SEARCH USER BY ID*\n🟩 *Send Telegram User ID to inspect numbers & countries*`, { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'adm_usr_page_0', style: 'danger' }]] }, true);
});

bot.action('adm_open_panel', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.delete(ctx.from.id);
  safeAnswerCb(ctx);
  await openPanelManagerBoard(ctx, true);
});

bot.action(/^adm_prov_(lamix|ims|unix|voltx)$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const nextProv = normalizeProvider(ctx.match[1]);
  state.activeProvider = nextProv;
  dbPut('config/activeProvider', nextProv).catch(() => {});
  safeAnswerCb(ctx, `Active: ${nextProv.toUpperCase()}`);
  await openPanelManagerBoard(ctx, true);
});

bot.action('adm_set_baseurl', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const p = getActiveProvider();
  state.adminWizard.set(ctx.from.id, { step: 'baseurl', provider: p });
  safeAnswerCb(ctx);
  await sendCleanBoard(ctx, `🌐 *SET ${p.toUpperCase()} API BASE URL*\n🟦 *Send Base URL for ${p.toUpperCase()}*`, { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'adm_open_panel', style: 'danger' }]] }, true);
});

bot.action('adm_set_apikey', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const p = getActiveProvider();
  state.adminWizard.set(ctx.from.id, { step: 'key', provider: p });
  safeAnswerCb(ctx);
  await sendCleanBoard(ctx, `🔑 *SET ${p.toUpperCase()} API TOKEN*\n🟦 *Send ${p.toUpperCase()} API Token*`, { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'adm_open_panel', style: 'danger' }]] }, true);
});

bot.action('adm_add_number', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const p = getActiveProvider();
  state.adminWizard.set(ctx.from.id, { step: 'add_num_service', provider: p });
  safeAnswerCb(ctx);
  await sendCleanBoard(ctx, `➕ *ADD NUMBER (${p.toUpperCase()}) — STEP 1/3 (SERVICE)*\n🟩 *Enter service name (e.g. \`Telegram\`, \`WhatsApp\`)*`, { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'adm_open_panel', style: 'danger' }]] }, true);
});

bot.action('adm_sync_panel', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const p = getActiveProvider();
  safeAnswerCb(ctx, `Syncing ${p.toUpperCase()}...`);
  state.cachedRanges = null;
  state.cachedNumbers = null;
  state.pendingPanelSyncByCountry = new Map();

  const fetched = await fetchProviderRawNumberRecords(p);
  if (fetched.error) return showAdminBoardInReplyMenu(ctx, `Failed to fetch numbers from ${p.toUpperCase()}: ${fetched.error}`);
  const grouped = groupFetchedPanelNumbersByCountry(fetched.records, p);
  const availableCountries = [...grouped.values()].filter((c) => Array.isArray(c.phones) && c.phones.length > 0);
  const filteredMap = new Map();
  const existingCountryNewLines = [];
  const brandNewCountryNames = [];
  for (const c of availableCountries) {
    filteredMap.set(c.countryKey, c);
    if (c.isExistingCountry) existingCountryNewLines.push(`• ${c.countryLabel} (${c.countryIso}): *+${c.phones.length} new*`);
    else brandNewCountryNames.push(`${c.countryLabel} (${c.countryIso})`);
  }
  state.pendingPanelSyncByCountry = filteredMap;
  if (!availableCountries.length) {
    return sendCleanBoard(
      ctx,
      `🔄 *SYNC NEW NUMBERS (${p.toUpperCase()})*\n🟩 *No new unadded numbers found on ${p.toUpperCase()} panel.*`,
      { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'adm_open_panel', style: 'danger' }]] },
      true
    );
  }
  const rows = [[{ text: '⚡ Import All New', callback_data: 'adm_sync_c___ALL__', style: 'success' }]];
  const formatSyncBtn = (c) => (c.isExistingCountry ? `${c.countryLabel} (${c.countryIso}) [+${c.phones.length} New]` : `${c.countryLabel} (${c.countryIso})`);
  for (let i = 0; i < availableCountries.length; i += 2) {
    const row = [{ text: formatSyncBtn(availableCountries[i]), callback_data: `adm_sync_c_${encodeURIComponent(availableCountries[i].countryKey)}`.slice(0, 64), style: 'primary' }];
    if (availableCountries[i + 1]) row.push({ text: formatSyncBtn(availableCountries[i + 1]), callback_data: `adm_sync_c_${encodeURIComponent(availableCountries[i + 1].countryKey)}`.slice(0, 64), style: 'primary' });
    rows.push(row);
  }
  rows.push([{ text: '⬅️ Back', callback_data: 'adm_open_panel', style: 'danger' }]);
  let infoSections = '';
  if (existingCountryNewLines.length) infoSections += `\n🆕 *New Numbers in Existing GET NUMBER Countries:*\n${existingCountryNewLines.join('\n')}\n`;
  if (brandNewCountryNames.length) infoSections += `\n🌍 *New Countries (Never Added):*\n• ${brandNewCountryNames.join(', ')}\n`;
  return sendCleanBoard(ctx, `🔄 *SYNC UNADDED & NEW NUMBERS — ${p.toUpperCase()}*\n${infoSections}\n🟩 *Select a country to add into GET NUMBER or import all:*`, { inline_keyboard: rows }, true);
});

bot.action(/^adm_sync_c_(.+)$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const p = getActiveProvider();
  const cKey = decodeURIComponent(ctx.match[1] || '');
  safeAnswerCb(ctx);
  const label = cKey === '__ALL__' ? 'ALL COUNTRIES' : `${state.pendingPanelSyncByCountry?.get(cKey)?.countryLabel || cKey}`;
  return sendCleanBoard(ctx, `📲 *SELECT SERVICE FOR ${label.toUpperCase()} (${p.toUpperCase()})*\n🟦 *Choose a service below or tap Custom Service:*`, {
    inline_keyboard: [
      [{ text: '🟢 Telegram', callback_data: `adm_sync_s_${encodeURIComponent(cKey)}__Telegram`.slice(0, 64), style: 'success' }, { text: '🟢 WhatsApp', callback_data: `adm_sync_s_${encodeURIComponent(cKey)}__WhatsApp`.slice(0, 64), style: 'success' }],
      [{ text: '🔵 Facebook', callback_data: `adm_sync_s_${encodeURIComponent(cKey)}__Facebook`.slice(0, 64), style: 'primary' }, { text: '✍️ Custom Service', callback_data: `adm_sync_custom_${encodeURIComponent(cKey)}`.slice(0, 64), style: 'primary' }],
      [{ text: '⬅️ Back to Countries', callback_data: 'adm_sync_panel', style: 'danger' }]
    ]
  }, true);
});

bot.action(/^adm_sync_s_(.+)__(.+)$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  safeAnswerCb(ctx, 'Importing...');
  return commitSyncedCountryNumbers(ctx, decodeURIComponent(ctx.match[1] || ''), decodeURIComponent(ctx.match[2] || 'Telegram'), getActiveProvider());
});

bot.action(/^adm_sync_custom_(.+)$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const cKey = decodeURIComponent(ctx.match[1] || '');
  safeAnswerCb(ctx);
  state.adminWizard.set(ctx.from.id, { step: 'sync_custom_service', countryKey: cKey, provider: getActiveProvider() });
  return sendCleanBoard(ctx, `✍️ *CUSTOM SERVICE*\n🟩 *Type the service name for these new numbers*`, { inline_keyboard: [[{ text: '⬅️ Back', callback_data: `adm_sync_c_${encodeURIComponent(cKey)}`.slice(0, 64), style: 'danger' }]] }, true);
});

bot.action('adm_del_used', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const beforeCount = (state.customNumbers || []).length;
  state.customNumbers = (state.customNumbers || []).filter((x) => !Boolean(x?.used));
  dbPut('customNumbers/list', state.customNumbers).catch(() => {});
  safeAnswerCb(ctx, 'Deleted');
  await showAdminBoardInReplyMenu(ctx, `Deleted ${beforeCount - state.customNumbers.length} used numbers from pool.`);
});

bot.action('adm_del_menu', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  safeAnswerCb(ctx);
  await openDeleteNumbersMenu(ctx, true);
});

bot.action(/^adm_del_srv__(.+)$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const rawSrv = decodeURIComponent(ctx.match[1] || '').trim();
  const beforeNumCount = (state.customNumbers || []).length;
  state.customNumbers = (state.customNumbers || []).filter(
    (x) => ((String(x?.service || 'Telegram').trim() || 'Telegram').toLowerCase() !== rawSrv.toLowerCase())
  );
  dbPut('customNumbers/list', state.customNumbers).catch(() => {});
  safeAnswerCb(ctx, 'Deleted');
  await showAdminBoardInReplyMenu(ctx, `Deleted ${beforeNumCount - state.customNumbers.length} ${rawSrv} numbers from pool.`);
});

bot.action(/^adm_del_sc__(.+)__(.+)$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const rawSrv = decodeURIComponent(ctx.match[1] || '').trim();
  const rawCountryKey = decodeURIComponent(ctx.match[2] || '').trim().toLowerCase();
  const beforeNumCount = (state.customNumbers || []).length;
  state.customNumbers = (state.customNumbers || []).filter((x) => {
    const cInfo = resolveCountryInfo(x?.countryName || x?.phone, x?.phone);
    return !(((String(x?.service || 'Telegram').trim() || 'Telegram').toLowerCase() === rawSrv.toLowerCase()) && (String(x?.countryKey || cInfo.key || 'global').toLowerCase() === rawCountryKey));
  });
  dbPut('customNumbers/list', state.customNumbers).catch(() => {});
  safeAnswerCb(ctx, 'Deleted');
  await showAdminBoardInReplyMenu(ctx, `Deleted ${beforeNumCount - state.customNumbers.length} ${rawSrv} (${rawCountryKey.toUpperCase()}) numbers from pool.`);
});

bot.action('own_add_id', async (ctx) => {
  if (!isMainOwner(ctx.from.id)) return safeAnswerCb(ctx, 'Only Main Owner can add new owners.', true);
  state.adminWizard.set(ctx.from.id, { step: 'add_owner_id' });
  safeAnswerCb(ctx);
  await sendCleanBoard(ctx, `➕ *ADD NEW OWNER ID*\n🟦 *Send Telegram User ID of the new owner*`, { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'own_back_menu', style: 'danger' }]] }, true);
});

bot.action('own_set_tag', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.set(ctx.from.id, { step: 'owner' });
  safeAnswerCb(ctx);
  await sendCleanBoard(ctx, `✏️ *EDIT OWNER CONTACT*\n🟦 *Current:* \`${state.ownerContact}\`\n🟩 *Send new Owner username (\`@username\`)*`, { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'own_back_menu', style: 'danger' }]] }, true);
});

bot.action('info_edit_sup_grp', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.set(ctx.from.id, { step: 'sup_grp' });
  safeAnswerCb(ctx);
  await sendCleanBoard(ctx, `✏️ *EDIT SUPPORT GROUP*\n🟦 *Current:* \`${state.supportGroupLink}\` (\`${state.supportGroupId || 'No ID'}\`)\n🟩 *Send new Support Group link and optional Chat ID*`, { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'info_back_board', style: 'danger' }]] }, true);
});

bot.action('info_edit_main_grp', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.set(ctx.from.id, { step: 'main_grp' });
  safeAnswerCb(ctx);
  await sendCleanBoard(ctx, `✏️ *EDIT MAIN GROUP*\n🟦 *Current:* \`${state.mainGroupLink}\` (\`${state.mainGroupId || 'No ID'}\`)\n🟩 *Send new Main Group link and Chat ID*`, { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'info_back_board', style: 'danger' }]] }, true);
});

bot.action('info_edit_otp_grp', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.set(ctx.from.id, { step: 'otp_grp' });
  safeAnswerCb(ctx);
  await sendCleanBoard(ctx, `✏️ *EDIT OTP GROUP*\n🟦 *Current:* \`${state.otpGroupLink}\` (\`${state.otpGroupId || 'No ID'}\`)\n🟩 *Send new OTP Group link and Chat ID*`, { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'info_back_board', style: 'danger' }]] }, true);
});

bot.action('info_back_board', async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.delete(ctx.from.id);
  safeAnswerCb(ctx);
  await openInfoBoard(ctx, true);
});

bot.action(/^own_del_id_(\d+)$/, async (ctx) => {
  if (!isMainOwner(ctx.from.id)) return safeAnswerCb(ctx, 'Only Main Owner can delete owners.', true);
  const targetId = Number(ctx.match[1]);
  if (targetId === MAIN_ADMIN_ID) return safeAnswerCb(ctx, 'Main Owner cannot be deleted.', true);
  state.extraAdmins = (state.extraAdmins || []).filter((id) => Number(id) !== targetId);
  dbPut('config/extraAdmins', state.extraAdmins).catch(() => {});
  safeAnswerCb(ctx, `Removed ${targetId}`);
  await openOwnerManagerBoard(ctx, true);
});

bot.action('own_back_menu', async (ctx) => { if (!isAnyAdmin(ctx.from.id)) return; state.adminWizard.delete(ctx.from.id); safeAnswerCb(ctx); await openOwnerManagerBoard(ctx, true); });
bot.action('adm_back_board', async (ctx) => { if (!isAnyAdmin(ctx.from.id)) return; state.adminWizard.delete(ctx.from.id); safeAnswerCb(ctx); await showAdminBoardInReplyMenu(ctx); });

bot.hears(/^⬅️ Main Menu(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.delete(ctx.from.id);
  await sendCleanBoard(ctx, `🟩 *MAIN MENU BOARD*\n🟦 *Returned to main menu*`, getMainKeyboard(true));
});

bot.hears(/^(?:🎲 Fake OTP|🤖 Auto Fake: ON)(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const fakeItem = generateUniqueFakeOtpItem();
  const sent = await deliverOtpToUserAndGroup(null, fakeItem, fakeItem.otp, { sendToUser: false });
  await showAdminBoardInReplyMenu(
    ctx,
    sent.ok
      ? `Fake OTP sent from ${fakeItem.flag} ${fakeItem.countryName} (${fakeItem.phone}) • Code: ${formatDashedOtp(fakeItem.otp)}`
      : `Failed to send Fake OTP: ${sent.reason}`
  );
});

bot.hears(/^🧪 Test SMS(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const sent = await deliverOtpToUserAndGroup(null, { service: 'WhatsApp', range: '960', phone: '+9609973733', countryName: 'Maldives', countryIso: 'MV', flag: '🇲🇻' }, '284915', { sendToUser: false });
  await showAdminBoardInReplyMenu(ctx, sent.ok ? `Test SMS sent to OTP Group (${sent.target}) (Code: 284-915)` : `Failed to send Test SMS: ${sent.reason}`);
});

bot.hears(/^🏆 WebApp URL(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.adminWizard.set(ctx.from.id, { step: 'webapp_url' });
  await sendCleanBoard(ctx, `🏆 *LEADERBOARD MINI APP URL*\n🟦 *Send HTTPS URL for Mini App Leaderboard*`);
});

bot.hears(/^(?:🟢 API: ON|🔴 API: OFF)(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  state.apiEnabled = !state.apiEnabled;
  state.cachedRanges = null;
  state.cachedNumbers = null;
  dbPut('config/apiUrlEnabled', state.apiEnabled).catch(() => {});
  await showAdminBoardInReplyMenu(ctx, state.apiEnabled ? 'Panel API enabled.' : 'Panel API disabled.');
});

bot.hears(/^🔢 Range: (?:ON|OFF)(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => { if (!isAnyAdmin(ctx.from.id)) return; state.rangeEnabled = !state.rangeEnabled; dbPut('config/rangeEnabled', state.rangeEnabled).catch(() => {}); await showAdminBoardInReplyMenu(ctx, state.rangeEnabled ? 'Range enabled.' : 'Range disabled.'); });
bot.hears(/^(?:💰 Reward: ON|⚪ Zero Mode)(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => { if (!isAnyAdmin(ctx.from.id)) return; state.rewardEnabled = !state.rewardEnabled; dbPut('config/rewardEnabled', state.rewardEnabled).catch(() => {}); await showAdminBoardInReplyMenu(ctx, state.rewardEnabled ? 'Reward enabled.' : 'Zero balance mode enabled.'); });
bot.hears(/^(?:🔔 Alert: ON|🔕 Alert: OFF)(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => { if (!isAnyAdmin(ctx.from.id)) return; state.newNumberNotify = !state.newNumberNotify; dbPut('config/newNumberNotify', state.newNumberNotify).catch(() => {}); await showAdminBoardInReplyMenu(ctx, state.newNumberNotify ? 'GET NUMBER Stock Alerts enabled.' : 'GET NUMBER Stock Alerts disabled.'); });
bot.hears(/^(?:📊 OTP: Table|📄 OTP: Normal)(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => { if (!isAnyAdmin(ctx.from.id)) return; state.tableOtpMode = !state.tableOtpMode; dbPut('config/tableOtpMode', state.tableOtpMode).catch(() => {}); await showAdminBoardInReplyMenu(ctx, `OTP Group format: ${state.tableOtpMode ? 'Table' : 'Normal'}`); });
bot.hears(/^(?:🔒 Gate: ON|🔓 Gate: OFF)(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => { if (!isAnyAdmin(ctx.from.id)) return; state.joinCheckEnabled = !state.joinCheckEnabled; dbPut('config/joinCheckEnabled', state.joinCheckEnabled).catch(() => {}); await showAdminBoardInReplyMenu(ctx, state.joinCheckEnabled ? 'Join Gate enabled.' : 'Join Gate disabled.'); });
bot.hears(/^👤 Owner(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => { if (isAnyAdmin(ctx.from.id)) await openOwnerManagerBoard(ctx, false); });
bot.hears(/^📢 Main Group(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => { if (!isAnyAdmin(ctx.from.id)) return; state.adminWizard.set(ctx.from.id, { step: 'main_grp' }); await sendCleanBoard(ctx, '📢 *MAIN GROUP BOARD*\n🟦 *Send Main Group link and Chat ID*'); });
bot.hears(/^📩 OTP Group(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => { if (!isAnyAdmin(ctx.from.id)) return; state.adminWizard.set(ctx.from.id, { step: 'otp_grp' }); await sendCleanBoard(ctx, '📩 *OTP GROUP BOARD*\n🟩 *Send OTP Group link and Chat ID*'); });
bot.hears(/^📡 Range Group(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => { if (!isAnyAdmin(ctx.from.id)) return; state.adminWizard.set(ctx.from.id, { step: 'rng_grp' }); await sendCleanBoard(ctx, '📡 *RANGE GROUP BOARD*\n🟦 *Send Range Group link and Chat ID*'); });
bot.hears(/^🏦 Withdraw Grp(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => { if (!isAnyAdmin(ctx.from.id)) return; state.adminWizard.set(ctx.from.id, { step: 'wdr_grp' }); await sendCleanBoard(ctx, '🏦 *WITHDRAW GROUP BOARD*\n🟨 *Send Withdraw Group link and Chat ID*'); });
bot.hears(/^📣 Broadcast(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => { if (!isAnyAdmin(ctx.from.id)) return; state.adminWizard.set(ctx.from.id, { step: 'bcast' }); await sendCleanBoard(ctx, '📣 *BROADCAST CARD BOARD*\n🟨 *Type the broadcast message card for all users*'); });

bot.hears(/^📊 Stats(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const uStats = getUserUsageCounts();
  const totalBal = Object.values(state.balances || {}).reduce((a, b) => a + Number(b || 0), 0).toFixed(2);
  await sendCleanBoard(ctx, `🟦 *SYSTEM STATS BOARD*\n🟩 *Active Users:* *${uStats.activeUsers}*\n🟥 *Blocked Bot Users:* *${uStats.blockedUsers}*\n🟦 *Total Registered Users:* *${uStats.totalUsers}*\n🟪 *Saved Numbers:* *${state.numberHistory.length}*\n🟨 *Total OTPs:* *${state.otpStats.total}*\n🟧 *User Balances Sum:* *${state.rewardEnabled ? totalBal : 0}*`);
});

bot.hears(/^🧪 Balance API(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const p = getActiveProvider();
  const data = await fetchProviderStatusRaw(p);
  await sendCleanBoard(ctx, `🧪 *${p.toUpperCase()} PANEL STATUS*\n🟦 \`${JSON.stringify(data || { error: `${p.toUpperCase()} API response unavailable` }, null, 2).slice(0, 1000)}\``);
});

bot.hears(/^📡 Range API(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const p = getActiveProvider();
  state.cachedRanges = null;
  const { items, debug } = await fetchActiveRangesWithDebug(p);
  await sendCleanBoard(ctx, `📡 *${p.toUpperCase()} RANGES (${items.length})*\n🟨 *Debug:* \`${debug}\`\n🟪 \`${JSON.stringify(items.slice(0, 5), null, 2).slice(0, 900)}\``);
});

bot.hears(/^📊 Num Status(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const st = getPanelAndPoolNumberUsageStats();
  await sendCleanBoard(ctx, `📊 *NUMBER USAGE STATUS*\n\n🟩 *Number Pool:*\n  • Total Numbers: *${st.customTotal}* (Voltx: *${st.voltxTotal}* | Lamix: *${st.lamixTotal}* | IMS: *${st.imsTotal}* | Unix: *${st.unixTotal}*)\n  • Used: *${st.customUsed}*\n  • Unused (Ready): *${st.customUnused}*`);
});

bot.hears(/^🔗 Endpoints(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  const ep = getProviderEndpoints(getActiveProvider());
  await sendCleanBoard(ctx, `🔗 *${ep.provider.toUpperCase()} ENDPOINTS*\n\n🟦 *Base URL:* ${ep.base || 'Not Set'}\n• Messages: ${ep.messages || 'Not Set'}\n• CDRs: ${ep.cdrs || 'Not Set'}\n• Ranges: ${ep.ranges || 'Not Set'}\n• Numbers: ${ep.numbers || 'Not Set'}`);
});

bot.hears(/^🛡️ Info(?:\s*⋮⋮⋮⋮)?$/, async (ctx) => {
  if (!isAnyAdmin(ctx.from.id)) return;
  await openInfoBoard(ctx, false);
});

async function commitAddedNumbers(ctx, wiz) {
  const p = normalizeProvider(wiz.provider || getActiveProvider());
  const srv = String(wiz.service || 'Telegram').trim() || 'Telegram';
  const rawCountry = String(wiz.country || '').trim();
  const phones = Array.isArray(wiz.phones) ? wiz.phones : [];
  const existingPhones = new Set((state.customNumbers || []).map((x) => String(x?.phone || '').replace(/[^\d]/g, '')).filter(Boolean));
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
      panelId: p,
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
  if (!addedEntries.length) return showAdminBoardInReplyMenu(ctx, 'No new valid phone numbers found to add.');
  state.customNumbers = [...addedEntries, ...(state.customNumbers || [])];
  dbPut('customNumbers/list', state.customNumbers).catch(() => {});

  sendNewNumberNotificationToUsers({
    service: srv,
    countryLabel: addedEntries[0]?.countryLabel || resolveCountryInfo(rawCountry).label,
    countryName: addedEntries[0]?.countryName || resolveCountryInfo(rawCountry).name,
    flag: addedEntries[0]?.flag || resolveCountryInfo(rawCountry).flag,
    range: addedEntries[0]?.range || 'auto',
    count: addedEntries.length
  }).catch(() => {});
  return showAdminBoardInReplyMenu(ctx, `Added ${addedEntries.length} numbers (${addedEntries[0]?.countryLabel || ''} • ${srv} • ${p.toUpperCase()})`);
}

bot.on('document', async (ctx) => {
  const uid = ctx.from.id;
  registerUser(uid, ctx.from);
  if (!isAnyAdmin(uid) || !state.adminWizard.has(uid)) return;
  const wiz = state.adminWizard.get(uid);
  if (wiz.step !== 'add_num_numbers') return;
  try {
    const fileLink = await ctx.telegram.getFileLink(ctx.message.document.file_id);
    const resp = await httpClient.get(fileLink.href, { responseType: 'text', timeout: 7000 });
    const phones = parseNumbersFromInput(resp.data || '');
    if (!phones.length) {
      return sendCleanBoard(ctx, `⚠️ *No valid phone numbers found in file.*`, { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'adm_open_panel', style: 'danger' }]] }, false);
    }
    state.adminWizard.delete(uid);
    wiz.phones = phones;
    return commitAddedNumbers(ctx, wiz);
  } catch (_) {
    return showAdminBoardInReplyMenu(ctx, 'Failed to read number file.');
  }
});

bot.on('text', async (ctx) => {
  const uid = ctx.from.id;
  if (isUserBlocked(uid) && !isAnyAdmin(uid)) return;
  registerUser(uid, ctx.from);
  const txt = ctx.message.text.trim();

  if (state.waitingRangeFrom.has(uid)) {
    const service = state.waitingRangeFrom.get(uid);
    state.waitingRangeFrom.delete(uid);
    const cleanRange = txt.replace(/[^\dA-Za-z_-]/g, '');
    if (!cleanRange) return sendCleanBoard(ctx, '🟧 *WARNING BOARD*\n🟦 *Enter a valid Range*');
    const sess = state.userSession.get(uid);
    return assignAndShowNumber(ctx, service, cleanRange, sess?.item?.countryName || sess?.countryName || '', false);
  }

  if (isAnyAdmin(uid) && state.adminWizard.has(uid)) {
    const wiz = state.adminWizard.get(uid);
    const mode = wiz.step;

    if (mode === 'search_user_id') {
      state.adminWizard.delete(uid);
      const targetUid = txt.replace(/[^\d]/g, '');
      if (!targetUid) return openUserManagementBoard(ctx, 0, false);
      return openSingleUserDetailBoard(ctx, targetUid, 0, false);
    }

    if (mode === 'set_user_balance') {
      const targetUid = String(wiz.targetUid || '').trim();
      const backPage = Number(wiz.backPage || 0);
      state.adminWizard.delete(uid);
      const amount = Number(txt);
      if (!Number.isFinite(amount) || amount < 0) return openSingleUserDetailBoard(ctx, targetUid, backPage, false);
      const rounded = Number(amount.toFixed(2));
      state.balances[targetUid] = rounded;
      dbPut(`balances/${targetUid}`, rounded).catch(() => {});
      return openSingleUserDetailBoard(ctx, targetUid, backPage, false);
    }

    if (mode === 'menu_label') {
      const key = wiz.key;
      state.adminWizard.delete(uid);
      if (key && state.menuLabels) {
        state.menuLabels[key] = txt;
        dbPut('config/menuLabels', state.menuLabels).catch(() => {});
      }
      return openMenuDesignBoard(ctx, false);
    }

    if (mode === 'fake_interval') {
      state.adminWizard.delete(uid);
      const raw = txt.trim().toLowerCase();
      let sec = 30;
      if (/^\d+(\.\d+)?\s*m(in)?$/.test(raw)) {
        sec = Math.round(parseFloat(raw) * 60);
      } else if (/^\d+(\.\d+)?\s*s(ec)?$/.test(raw)) {
        sec = Math.round(parseFloat(raw));
      } else if (/^\d+$/.test(raw)) {
        sec = Number(raw);
      }
      state.fakeOtpConfig.intervalSeconds = Math.max(5, Math.min(86400, sec || 30));
      dbPut('config/fakeOtpConfig', state.fakeOtpConfig).catch(() => {});
      return openFakeOtpConfigBoard(ctx, false);
    }

    if (mode === 'fake_service') {
      state.adminWizard.delete(uid);
      state.fakeOtpConfig.service = txt || 'Facebook';
      dbPut('config/fakeOtpConfig', state.fakeOtpConfig).catch(() => {});
      return openFakeOtpConfigBoard(ctx, false);
    }

    if (mode === 'fake_country') {
      state.adminWizard.delete(uid);
      const cInfo = resolveCountryInfo(txt);
      const digitsOnly = txt.replace(/[^\d]/g, '');
      state.fakeOtpConfig.countryName = cInfo.name !== 'Global' ? cInfo.name : (txt || 'Maldives');
      state.fakeOtpConfig.prefix = digitsOnly || cInfo.dial || state.fakeOtpConfig.prefix || '960';
      dbPut('config/fakeOtpConfig', state.fakeOtpConfig).catch(() => {});
      return openFakeOtpConfigBoard(ctx, false);
    }

    if (mode === 'fake_template') {
      state.adminWizard.delete(uid);
      state.fakeOtpConfig.templatePrefix = txt || 'Your code is';
      dbPut('config/fakeOtpConfig', state.fakeOtpConfig).catch(() => {});
      return openFakeOtpConfigBoard(ctx, false);
    }

    if (mode === 'set_otp_reward') {
      state.adminWizard.delete(uid);
      const val = Number(txt);
      if (Number.isFinite(val) && val >= 0) {
        state.otpReward = Number(val.toFixed(2));
        dbPut('config/otpReward', state.otpReward).catch(() => {});
      }
      return openRewardMinConfigBoard(ctx, false);
    }

    if (mode === 'set_ref_reward') {
      state.adminWizard.delete(uid);
      const val = Number(txt);
      if (Number.isFinite(val) && val >= 0) {
        state.referReward = Number(val.toFixed(2));
        dbPut('config/referReward', state.referReward).catch(() => {});
      }
      return openRewardMinConfigBoard(ctx, false);
    }

    if (mode === 'set_min_withdraw') {
      state.adminWizard.delete(uid);
      const val = Number(txt);
      if (Number.isFinite(val) && val >= 0) {
        state.minWithdraw = Number(val.toFixed(2));
        dbPut('config/minWithdraw', state.minWithdraw).catch(() => {});
      }
      return openRewardMinConfigBoard(ctx, false);
    }

    if (mode === 'webapp_url') {
      state.adminWizard.delete(uid);
      const cleanWebUrl = txt.trim();
      if (!/^https:\/\//i.test(cleanWebUrl)) {
        return showAdminBoardInReplyMenu(ctx, 'Telegram Mini App requires a valid https:// URL.');
      }
      state.leaderboardWebAppUrl = cleanWebUrl;
      dbPut('config/leaderboardWebAppUrl', cleanWebUrl).catch(() => {});
      return showAdminBoardInReplyMenu(ctx, `Mini App Leaderboard URL updated: ${cleanWebUrl}`);
    }

    if (mode === 'baseurl') {
      const p = normalizeProvider(wiz.provider || getActiveProvider());
      state.adminWizard.delete(uid);
      const cleanedUrl = cleanBaseUrl(txt, p);
      if (!/^https?:\/\//i.test(cleanedUrl)) return showAdminBoardInReplyMenu(ctx, 'Please enter a valid http/https URL.');
      if (p === 'ims') {
        state.imsBaseUrl = cleanedUrl;
        dbPut('config/imsBaseUrl', cleanedUrl).catch(() => {});
      } else if (p === 'unix') {
        state.unixBaseUrl = cleanedUrl;
        dbPut('config/unixBaseUrl', cleanedUrl).catch(() => {});
      } else if (p === 'voltx') {
        state.voltxBaseUrl = cleanedUrl;
        dbPut('config/voltxBaseUrl', cleanedUrl).catch(() => {});
      } else {
        state.baseUrl = cleanedUrl;
        dbPut('config/baseUrl', cleanedUrl).catch(() => {});
      }
      state.cachedRanges = null;
      state.cachedNumbers = null;
      return showAdminBoardInReplyMenu(ctx, `${p.toUpperCase()} Base URL updated: ${cleanedUrl}`);
    }

    if (mode === 'key') {
      const p = normalizeProvider(wiz.provider || getActiveProvider());
      state.adminWizard.delete(uid);
      if (p === 'ims') {
        state.imsApiKey = txt;
        dbPut('config/imsApiKey', txt).catch(() => {});
      } else if (p === 'unix') {
        state.unixApiKey = txt;
        dbPut('config/unixApiKey', txt).catch(() => {});
      } else if (p === 'voltx') {
        state.voltxApiKey = txt;
        dbPut('config/voltxApiKey', txt).catch(() => {});
      } else {
        state.apiKey = txt;
        dbPut('config/apiKey', txt).catch(() => {});
      }
      state.cachedRanges = null;
      state.cachedNumbers = null;
      return showAdminBoardInReplyMenu(ctx, `${p.toUpperCase()} API Token updated.`);
    }

    if (mode === 'sync_custom_service') {
      const cKey = wiz.countryKey;
      const p = normalizeProvider(wiz.provider || getActiveProvider());
      state.adminWizard.delete(uid);
      return commitSyncedCountryNumbers(ctx, cKey, txt, p);
    }

    if (mode === 'add_owner_id') {
      state.adminWizard.delete(uid);
      if (!isMainOwner(uid)) return showAdminBoardInReplyMenu(ctx, 'Only Main Owner can add new owners.');
      const newId = Number(txt.replace(/[^\d]/g, ''));
      if (!Number.isFinite(newId) || newId <= 0 || newId === MAIN_ADMIN_ID) return showAdminBoardInReplyMenu(ctx, 'Invalid Telegram User ID.');
      state.extraAdmins = [...new Set([...(state.extraAdmins || []), newId])];
      dbPut('config/extraAdmins', state.extraAdmins).catch(() => {});
      return showAdminBoardInReplyMenu(ctx, `New owner added: ${newId}`);
    }

    if (mode === 'add_num_service') {
      wiz.service = txt;
      wiz.step = 'add_num_country';
      state.adminWizard.set(uid, wiz);
      return sendCleanBoard(ctx, `➕ *ADD NUMBER (${normalizeProvider(wiz.provider).toUpperCase()}) — STEP 2/3 (COUNTRY)*\n🟦 *Service:* *${txt}*\n🟩 *Enter country name or ISO code*`, { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'adm_open_panel', style: 'danger' }]] }, false);
    }

    if (mode === 'add_num_country') {
      wiz.country = txt;
      wiz.step = 'add_num_numbers';
      state.adminWizard.set(uid, wiz);
      const cInfo = resolveCountryInfo(txt);
      return sendCleanBoard(ctx, `➕ *ADD NUMBER (${normalizeProvider(wiz.provider).toUpperCase()}) — STEP 3/3 (NUMBERS OR FILE)*\n🟦 *Service:* *${wiz.service}* | *Country:* *${cInfo.label} (${cInfo.iso})*\n🟩 *Send numbers or upload a \`.txt\` file*`, { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'adm_open_panel', style: 'danger' }]] }, false);
    }

    if (mode === 'add_num_numbers') {
      const phones = parseNumbersFromInput(txt);
      if (!phones.length) {
        return sendCleanBoard(ctx, `⚠️ *No valid phone numbers found.*`, { inline_keyboard: [[{ text: '⬅️ Back', callback_data: 'adm_open_panel', style: 'danger' }]] }, false);
      }
      state.adminWizard.delete(uid);
      wiz.phones = phones;
      return commitAddedNumbers(ctx, wiz);
    }

    state.adminWizard.delete(uid);
    if (mode === 'sup_grp' || mode === 'main_grp' || mode === 'otp_grp' || mode === 'rng_grp' || mode === 'wdr_grp') {
      const parts = txt.split(/\s+/);
      if (mode === 'sup_grp') {
        state.supportGroupLink = parts[0];
        dbPut('config/supportGroupLink', state.supportGroupLink).catch(() => {});
        if (parts[1]) { state.supportGroupId = parts[1]; dbPut('config/supportGroupId', state.supportGroupId).catch(() => {}); }
      }
      if (mode === 'main_grp') { state.mainGroupLink = parts[0]; dbPut('config/mainGroupLink', state.mainGroupLink).catch(() => {}); if (parts[1]) { state.mainGroupId = parts[1]; dbPut('config/mainGroupId', state.mainGroupId).catch(() => {}); } }
      if (mode === 'otp_grp') { state.otpGroupLink = parts[0]; dbPut('config/otpGroupLink', state.otpGroupLink).catch(() => {}); if (parts[1]) { state.otpGroupId = parts[1]; dbPut('config/otpGroupId', state.otpGroupId).catch(() => {}); } }
      if (mode === 'rng_grp') { state.rangeGroupLink = parts[0]; dbPut('config/rangeGroupLink', state.rangeGroupLink).catch(() => {}); if (parts[1]) { state.rangeGroupId = parts[1]; dbPut('config/rangeGroupId', state.rangeGroupId).catch(() => {}); } }
      if (mode === 'wdr_grp') { state.withdrawGroupLink = parts[0]; dbPut('config/withdrawGroupLink', state.withdrawGroupLink).catch(() => {}); if (parts[1]) { state.withdrawGroupId = parts[1]; dbPut('config/withdrawGroupId', state.withdrawGroupId).catch(() => {}); } }
      return showAdminBoardInReplyMenu(ctx, 'Group settings updated.');
    }
    if (mode === 'owner') {
      state.ownerContact = txt;
      dbPut('config/ownerContact', txt).catch(() => {});
      return openOwnerManagerBoard(ctx, false);
    }
    if (mode === 'bcast') {
      let sent = 0;
      const newlyBlocked = new Set();
      const bcastCard = `🟩 *BROADCAST CARD*\n━━━━━━━━━━━━━━━\n🟦 *${txt}*\n━━━━━━━━━━━━━━━\n⚡ _Official Update_`;
      const bcastMarkup = { inline_keyboard: [[{ text: '🟢 Get Number', callback_data: 'back_services', style: 'success' }]] };
      await Promise.allSettled(state.users.map(async (u) => {
        try { await rawSendMessage(u, bcastCard, bcastMarkup); sent += 1; } catch (e) {
          if (e?.response?.error_code === 403 || /bot was blocked by the user|user is deactivated/i.test(String(e?.message || ''))) newlyBlocked.add(String(u));
        }
      }));
      if (newlyBlocked.size > 0) {
        state.blockedUsers = [...new Set([...state.blockedUsers, ...newlyBlocked])];
        dbPut('users/blocked', state.blockedUsers).catch(() => {});
      }
      const uStats = getUserUsageCounts();
      return showAdminBoardInReplyMenu(ctx, `Broadcast card sent to ${sent} users. Active: ${uStats.activeUsers}, Blocked: ${uStats.blockedUsers}`);
    }
  }

  if (state.waitingSupportFrom.has(uid)) {
    state.waitingSupportFrom.delete(uid);
    const supportTarget = String(state.supportGroupId || '').trim() || SUPPORT_TARGET_ID;
    await rawSendMessage(supportTarget, `📩 *SUPPORT FROM* \`${uid}\`\n🟩 *${txt}*`);
    return sendCleanBoard(ctx, '🟩 *SENT BOARD*\n🟦 *Your message has been sent to support*', { inline_keyboard: [[{ text: '🟢 Get Number', callback_data: 'back_services', style: 'success' }]] });
  }
});

http.createServer(async (req, res) => {
  const reqPath = String(req.url || '/').split('?')[0];
  const avatarMatch = reqPath.match(/^\/api\/avatar\/(\d+)$/);
  if (avatarMatch) {
    const targetId = avatarMatch[1];
    const photoBuf = await fetchTelegramUserAvatarBuffer(targetId);
    if (photoBuf && Buffer.isBuffer(photoBuf) && photoBuf.length > 0) {
      res.writeHead(200, { 'Content-Type': detectImageMimeType(photoBuf), 'Cache-Control': 'public, max-age=1800' });
      res.end(photoBuf);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=600' });
    res.end(createFallbackAvatarSvg(targetId));
    return;
  }
  if (reqPath === '/api/leaderboard') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
    try {
      const uStats = getUserUsageCounts();
      const rows = getLeaderboardRows(25);
      res.end(JSON.stringify({
        ok: true,
        totalOtps: Number(state.otpStats?.total || 0),
        activeUsers: Math.max(uStats.activeUsers, rows.length, 1),
        leaderboard: rows
      }));
    } catch (_) {
      res.end(JSON.stringify({ ok: true, totalOtps: 0, activeUsers: 1, leaderboard: [] }));
    }
    return;
  }
  if (reqPath === '/leaderboard' || reqPath.startsWith('/leaderboard/')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(renderLeaderboardMiniAppHtml());
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(renderLeaderboardMiniAppHtml());
}).listen(PORT, () => console.log(`HTTP server listening on port ${PORT}`));

if (SELF_URL) setInterval(() => { httpClient.get(SELF_URL).catch(() => {}); }, 3 * 60 * 1000);

(async () => {
  if (FIREBASE_DB_URL) {
    const [
      u, blk, profs, b, st, userOtpsDb, hist, activeProvDb, baseUrlDb, key, imsUrlDb, imsKeyDb,
      unixUrlDb, unixKeyDb, voltxUrlDb, voltxKeyDb, customPool, en, rngEn, rewEn, notifEn, tblMode, jc,
      mLink, mId, oLink, oId, supLinkDb, supIdDb, rLink, rId, wLink, wId, own, extraAdminsDb,
      vUsers, savedSessionsDb, lbUrlDb, menuLblDb, fakeCfgDb, otpRewDb, refRewDb, minWDb
    ] = await Promise.all([
      dbGet('users/list'), dbGet('users/blocked'), dbGet('users/profiles'), dbGet('balances'),
      dbGet('stats/otps'), dbGet('stats/userOtps'), dbGet('history/numbers'), dbGet('config/activeProvider'),
      dbGet('config/baseUrl'), dbGet('config/apiKey'), dbGet('config/imsBaseUrl'), dbGet('config/imsApiKey'),
      dbGet('config/unixBaseUrl'), dbGet('config/unixApiKey'), dbGet('config/voltxBaseUrl'), dbGet('config/voltxApiKey'),
      dbGet('customNumbers/list'), dbGet('config/apiUrlEnabled'), dbGet('config/rangeEnabled'),
      dbGet('config/rewardEnabled'), dbGet('config/newNumberNotify'), dbGet('config/tableOtpMode'),
      dbGet('config/joinCheckEnabled'), dbGet('config/mainGroupLink'), dbGet('config/mainGroupId'),
      dbGet('config/otpGroupLink'), dbGet('config/otpGroupId'), dbGet('config/supportGroupLink'),
      dbGet('config/supportGroupId'), dbGet('config/rangeGroupLink'), dbGet('config/rangeGroupId'),
      dbGet('config/withdrawGroupLink'), dbGet('config/withdrawGroupId'), dbGet('config/ownerContact'),
      dbGet('config/extraAdmins'), dbGet('verifiedUsers'), dbGet('sessions/active'),
      dbGet('config/leaderboardWebAppUrl'), dbGet('config/menuLabels'), dbGet('config/fakeOtpConfig'),
      dbGet('config/otpReward'), dbGet('config/referReward'), dbGet('config/minWithdraw')
    ]);
    if (Array.isArray(u)) state.users = u;
    if (Array.isArray(blk)) state.blockedUsers = blk;
    if (profs && typeof profs === 'object') state.userProfiles = profs;
    if (b && typeof b === 'object') state.balances = b;
    if (st && typeof st === 'object') state.otpStats = { total: Number(st.total || 0), byCountry: st.byCountry || st.byRange || {} };
    if (userOtpsDb && typeof userOtpsDb === 'object') {
      const normalizedUserOtps = {};
      for (const [k, v] of Object.entries(userOtpsDb)) {
        normalizedUserOtps[String(k).trim()] = Math.max(0, Number(v) || 0);
      }
      state.userOtpCounts = normalizedUserOtps;
    }
    if (Array.isArray(hist)) state.numberHistory = hist;
    if (activeProvDb) state.activeProvider = normalizeProvider(activeProvDb);
    if (baseUrlDb) state.baseUrl = cleanBaseUrl(String(baseUrlDb).trim(), 'lamix');
    if (key) state.apiKey = key;
    if (imsUrlDb) state.imsBaseUrl = cleanBaseUrl(String(imsUrlDb).trim(), 'ims');
    if (imsKeyDb) state.imsApiKey = imsKeyDb;
    if (unixUrlDb) state.unixBaseUrl = cleanBaseUrl(String(unixUrlDb).trim(), 'unix');
    if (unixKeyDb) state.unixApiKey = unixKeyDb;
    if (voltxUrlDb) state.voltxBaseUrl = cleanBaseUrl(String(voltxUrlDb).trim(), 'voltx');
    if (voltxKeyDb) state.voltxApiKey = voltxKeyDb;
    if (Array.isArray(customPool)) state.customNumbers = customPool;
    if (typeof en === 'boolean') state.apiEnabled = en;
    if (typeof rngEn === 'boolean') state.rangeEnabled = rngEn;
    if (typeof rewEn === 'boolean') state.rewardEnabled = rewEn;
    if (typeof notifEn === 'boolean') state.newNumberNotify = notifEn;
    if (typeof tblMode === 'boolean') state.tableOtpMode = tblMode;
    if (typeof jc === 'boolean') state.joinCheckEnabled = jc;
    if (mLink) state.mainGroupLink = mLink;
    if (mId) state.mainGroupId = String(mId);
    if (oLink) state.otpGroupLink = oLink;
    if (oId) state.otpGroupId = String(oId);
    if (supLinkDb) state.supportGroupLink = supLinkDb;
    if (supIdDb) state.supportGroupId = String(supIdDb);
    if (rLink) state.rangeGroupLink = rLink;
    if (rId) state.rangeGroupId = String(rId);
    if (wLink) state.withdrawGroupLink = wLink;
    if (wId) state.withdrawGroupId = String(wId);
    if (own) state.ownerContact = String(own);
    if (lbUrlDb) state.leaderboardWebAppUrl = String(lbUrlDb).trim();
    if (menuLblDb && typeof menuLblDb === 'object') state.menuLabels = { ...state.menuLabels, ...menuLblDb };
    if (fakeCfgDb && typeof fakeCfgDb === 'object') state.fakeOtpConfig = { ...state.fakeOtpConfig, ...fakeCfgDb };
    if (typeof otpRewDb === 'number') state.otpReward = otpRewDb;
    if (typeof refRewDb === 'number') state.referReward = refRewDb;
    if (typeof minWDb === 'number') state.minWithdraw = minWDb;
    if (Array.isArray(extraAdminsDb)) state.extraAdmins = extraAdminsDb.map((id) => Number(id)).filter((n) => Number.isFinite(n) && n > 0 && n !== MAIN_ADMIN_ID);
    if (vUsers && typeof vUsers === 'object') state.verifiedUsers = vUsers;
    if (savedSessionsDb && typeof savedSessionsDb === 'object') {
      const nowTs = Date.now();
      for (const [uidKey, sVal] of Object.entries(savedSessionsDb)) {
        const numUid = Number(uidKey);
        if (!Number.isFinite(numUid) || !sVal || typeof sVal !== 'object') continue;
        if (sVal.updatedAt && nowTs - Number(sVal.updatedAt) > 24 * 60 * 60 * 1000) continue;
        if (!sVal.otpDelivered && sVal.item?.phone) {
          state.userSession.set(numUid, sVal);
        }
      }
    }
  }
  try { await bot.telegram.setMyCommands([{ command: 'start', description: 'Open main menu' }, { command: 'getnumber', description: 'Get new numbers' }]); } catch (_) {}
  await bot.launch();
  console.log('Bot running with Voltx (2oo9 SMS V4), Lamix, IMS & Unix SMS support...');
  if (state.userSession.size > 0) pollActiveSessionsForOtp().catch(() => {});
})();

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
