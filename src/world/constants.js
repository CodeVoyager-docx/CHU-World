// x/y 用于校内片区检索，跑道中心和旋转按 [555] / [561] 塑胶面实测，避开偏置的看台。
export const SPORTS_TRACKS = [
  { x: -722, y: -111.4, cx: -714.615, cy: -114.271, angle: -0.00649, radius: 42, count: 32 },
  { x: 729.5, y: 256.7, cx: 729.509, cy: 256.66, angle: -0.07318, radius: 41.5, count: 24 },
];

// 图书馆二层实际实例原点和旋角，玩家、行人和桌椅碰撞共用。
export const LIBRARY_DESKS = [
  [-39, 83.78583, 0.24073], [-34, 84.92363, 0.20677], [-29, 85.88475, 0.17305],
  [-24, 86.67261, 0.13953], [-19, 87.28993, 0.10616], [-14, 87.7388, 0.07291],
  [11, 87.48959, -0.09285], [16, 86.93987, -0.12616], [21, 86.22052, -0.15962],
  [26, 85.32907, -0.19325], [31, 84.2624, -0.22711],
].map(([cx, cy, angle]) => {
  const cosY = Math.cos(angle), sinY = Math.sin(angle);
  const point = y => ({ x: cx - 0.52 * cosY - y * sinY, y: cy - 0.52 * sinY + y * cosY });
  return { cx, cy, angle, cosY, sinY, point };
});

export const SPIDER_MIN_FLIGHT_Z = 3.8;

export function getSpiderBadgeState(player, active, blocked) {
  if (player?.flying !== true || blocked) return 'hidden';
  if (active) return 'active';
  return Number.isFinite(player.z) && player.z >= SPIDER_MIN_FLIGHT_Z ? 'ready' : 'locked';
}

export const FEEDBACK_CONFIG = Object.freeze({
  platformName: '飞书反馈表单',
  formUrl: '',
});

/** 全局常量：坐标单位均为米，+X 东、+Y 北、+Z 上。 */

export const APP_VERSION = '2.0.0';

/** 国内免梯子高速下载页：jsDelivr 多 CDN 分片拉取并本地拼回 CHU-World.html（托管在 github.io 上，域名国内直连可达）。 */
export const OFFLINE_DOWNLOAD_PAGE_URL = 'https://codevoyager-docx.github.io/CHU-World/download.html';
/** 原版 .html 的 GitHub Release 永久直链（锁定 tag=latest 资产，原生 attachment 强制下载，适合有梯子用户）。 */
export const OFFLINE_DOWNLOAD_URL = 'https://github.com/CodeVoyager-docx/CHU-World/releases/download/latest/CHU-World.html';

export const SPAWN_POINT = Object.freeze({
  x: -0.6,
  y: 26.5,
  z: 0.0,
  yaw: 0.0,
  pitch: -0.14,
  zoom: 6.2,
  label: '逸夫图书馆南广场',
});

// [466] 门槛中心。铺面与街区轴线相差 1.59°，局部 +Y 进店。
export const LUCKIN = {
  key: 'B1202005649', x: 427.6045, y: 285.1296, angle: 0.412,
  entryDepth: 1.76, // 进门松开方向键时也能在 3.2 米内与咖啡师交互
};
export function luckinPoint(u, v, z) {
  const { x, y, angle } = LUCKIN;
  const c = Math.cos(angle), s = Math.sin(angle);
  return [x + u * c - v * s, y + u * s + v * c, z];
}

export const ANNIVERSARIES = [
  { name: '逸夫图书馆南广场', x: -1, y: 61.5, z: 0.105, angle: 0 },
  { name: '公路学院草坪', x: -994, y: -23, z: 0.021, angle: Math.PI / 2 },
  { name: '南校门迎宾广场', x: 11.5, y: -222, z: 0.178, angle: 0 },
  { name: '1951 商业街南侧', x: 458.1, y: 256, z: 0.021, angle: 0.44 },
];

export const COMMUNITY_PLAZA = { x: -1107, y: 111, width: 22, depth: 54 };
export function inCommunityPlaza(x, y) {
  const p = COMMUNITY_PLAZA;
  return Math.abs(x - p.x) <= p.width / 2 && Math.abs(y - p.y) <= p.depth / 2;
}

export const CAMPUS_CENTER = Object.freeze({ x: -315, y: 72, z: 0 });

export const BIKE_STATIONS = Object.freeze([
  { id: 'st01', name: '逸夫图书馆东侧广场', x: 18.0, y: 22.0, bikes: 3, short: '图书馆东' },
  { id: 'st02', name: '南门内广场', x: 16.0, y: -215.0, bikes: 3, short: '南门' },
  { id: 'st03', name: '北辰楼前广场', x: 26.0, y: -165.0, bikes: 2, short: '北辰楼' },
  { id: 'st04', name: '明远-修远中轴路', x: -175.0, y: -10.0, bikes: 3, short: '明远中轴' },
  { id: 'st05', name: '修远教学楼南路', x: -200.0, y: 12.0, bikes: 2, short: '修远南路' },
  { id: 'st06', name: '鸿远教学楼北路', x: -495.0, y: -45.0, bikes: 3, short: '鸿远北路' },
  { id: 'st07', name: '树蕙园餐厅广场', x: 455.0, y: 72.0, bikes: 3, short: '树蕙园' },
  { id: 'st08', name: '滋兰苑餐厅南广场', x: -502.0, y: 42.0, bikes: 3, short: '滋兰苑' },
  { id: 'st09', name: '采芹苑南广场（小蓝车点）', x: -892.0, y: 76.0, bikes: 3, short: '采芹苑' },
  { id: 'st10', name: '鸿翔园宿舍主路', x: -498.0, y: 118.0, bikes: 2, short: '鸿翔园' },
  { id: 'st11', name: '朝晖园宿舍主路', x: 442.0, y: 130.0, bikes: 2, short: '朝晖园' },
  { id: 'st12', name: '1951 商业街南口', x: 422.0, y: 268.0, bikes: 3, short: '1951' },
  { id: 'st13', name: '东门广场', x: 802.0, y: -45.0, bikes: 3, short: '东门' },
  { id: 'st14', name: '乾健体育馆广场', x: -1030.0, y: -88.0, bikes: 2, short: '体育馆' },
]);

/** 小白校园通勤车固定 8 站（运营时间 07:30–21:00，21:00 末班发车跑完回库；严格对齐图16 官方逆时针外环蓝虚线） */
export const SHUTTLE_STOPS = Object.freeze([
  { id: 'sh-south', name: '南门·明远南站', short: '南门', x: -15.9, y: -261.1 },
  { id: 'sh-east-south', name: '北辰南·东南试验区站', short: '东南区', x: 613.7, y: -291.6 },
  { id: 'sh-shuhui', name: '树蕙园·东门外站', short: '树蕙园', x: 613.7, y: 32.4 },
  { id: 'sh-zhaohui', name: '朝晖园·东体育场站', short: '朝晖园', x: 608.7, y: 226.9 },
  { id: 'sh-north', name: '1951商业街·天行健站', short: '1951', x: 455.0, y: 285.1 },
  { id: 'sh-lib-north', name: '逸夫图书馆北·修远北站', short: '图书馆北', x: -115.2, y: 255.0 },
  { id: 'sh-zilan', name: '鸿翔园·滋兰苑站', short: '滋兰苑', x: -558.5, y: 168.1 },
  { id: 'sh-caiqin', name: '采芹苑·西体育馆站', short: '采芹苑', x: -862.0, y: -2.6 },
]);

export const SHUTTLE_SCHEDULE = Object.freeze({
  FIRST_DEPART_MINUTES: 7 * 60 + 30, // 07:30 首班发车
  LAST_DEPART_MINUTES: 21 * 60,      // 21:00 末班发车（跑完本圈回库）
  OPEN_MINUTES: 7 * 60 + 30,         // 兼容别名：07:30
  CLOSE_MINUTES: 21 * 60,            // 兼容别名：21:00
  DEFAULT_MINUTES: 9 * 60,           // 09:00
  DWELL_SECONDS: 8,
  CRUISE_SPEED: 6.2,
  BUS_COUNT: 5,
});

/** 开放绝大多数校园建筑自由进入（65+ 栋：图书馆/四大食堂/12 教学楼/公路学院/25 公寓含 21A&21B/体育馆/游泳馆/1951 商街/生活配套/创客咖啡） */
export const ENTERABLE_IDS = Object.freeze([
  'LIB', 'LIB-W', 'BC', 'BCC', 'SVC', 'ART', 'ROAD',
  'FOOD1', 'FOOD2', 'FOOD3', 'FOOD4',
  'WMA', 'WMB', 'WMC', 'WMD', 'WME',
  'WX1', 'WX2', 'WX3', 'WX4',
  'WH1', 'WH2', 'WT',
  'D01', 'D02', 'D03', 'D04', 'D05', 'D06', 'D07', 'D08', 'D09', 'D10',
  'D11', 'D12', 'D13', 'D14', 'D15', 'D16', 'D17', 'D18', 'D19', 'D20',
  'D21A', 'D21B', 'D22', 'D23A', 'D23B',
  'GYM', 'SWIM',
  'B1202005649', 'HS2', 'B1202005653', 'B1202005650', 'B1202005652',
  'B255892580', 'B393548955', 'B1202005693', 'B1547090977',
  'MAKER_CAFE',
]);
export const ENTERABLE_ID_SET = new Set(ENTERABLE_IDS);

/**
 * Round 6 (U-14)：室内禁飞区精确集合（39 栋：全部 25 栋宿舍楼 + 4 大食堂 + 乾健体育馆/游泳馆 + 1951 商业街 5 栋 + 创客咖啡 + 东西区生活配套商铺）。
 * 教学楼（WMA–WME / WX1–WX4 / WH1–WH2 / WT）、图书馆、北辰楼及室外露天区域均保持允许飞行。
 */
export const FLIGHT_BANNED_INDOOR_IDS = Object.freeze([
  'FOOD1', 'FOOD2', 'FOOD3', 'FOOD4',
  'D01', 'D02', 'D03', 'D04', 'D05', 'D06', 'D07', 'D08', 'D09', 'D10',
  'D11', 'D12', 'D13', 'D14', 'D15', 'D16', 'D17', 'D18', 'D19', 'D20',
  'D21A', 'D21B', 'D22', 'D23A', 'D23B',
  'GYM', 'SWIM',
  'B1202005649', 'HS2', 'B1202005653', 'B1202005650', 'B1202005652',
  'B255892580', 'B393548955',
  'MAKER_CAFE',
]);
export const FLIGHT_BANNED_INDOOR_SET = new Set(FLIGHT_BANNED_INDOOR_IDS);

export function isFlightBannedSite(site) {
  if (!site) return false;
  const id = typeof site === 'string' ? site : site.id;
  if (id && FLIGHT_BANNED_INDOOR_SET.has(id)) return true;
  if (typeof site === 'object') {
    if (site.group === '学生公寓' || site.group === '商业街') return true;
  }
  return false;
}

export const OUTFIT_PRESETS = Object.freeze([
  // 男生穿搭（10 套）
  { id: 'changda-blue', gender: 'male', name: '长大蓝卫衣', desc: '长安蓝连帽卫衣 · 青春百搭', swatch: 'linear-gradient(145deg,#2d78ff,#123d9e 62%,#f4f8ff)' },
  { id: 'm-autumn-knit', gender: 'male', name: '渭水秋日针织', desc: '燕麦针织衫 + 焦糖围巾', swatch: 'linear-gradient(145deg,#e2d1b6,#b86f43 65%,#54463c)' },
  { id: 'm-denim', gender: 'male', name: '复古牛仔夹克', desc: '水洗靛蓝牛仔 · 白内搭', swatch: 'linear-gradient(145deg,#4d739e,#273f5c 65%,#f4f7fb)' },
  { id: 'm-sport-navy', gender: 'male', name: '操场深海运动', desc: '藏青拼接白条 · 活力晨跑', swatch: 'linear-gradient(145deg,#1f4e8c,#102542 65%,#edf2f7)' },
  { id: 'm-olive-cargo', gender: 'male', name: '工装橄榄冲锋', desc: '军绿工装外套 · 理工硬朗风', swatch: 'linear-gradient(145deg,#667855,#3c4732 65%,#e4dfd5)' },
  { id: 'm-charcoal-coat', gender: 'male', name: '图书馆灰呢大衣', desc: '炭灰学院风衣 · 温润书卷气', swatch: 'linear-gradient(145deg,#5a616d,#2e333b 65%,#e5e7eb)' },
  { id: 'm-white-shirt', gender: 'male', name: '夏日白衬衫', desc: '清爽白衬衫 + 深灰西裤', swatch: 'linear-gradient(145deg,#f8fafc,#cbd5e1 65%,#334155)' },
  { id: 'm-burgundy', gender: 'male', name: '明远酒红毛衣', desc: '复古酒红针织 · 温暖秋冬', swatch: 'linear-gradient(145deg,#9b3344,#5c1a25 65%,#f5ebe0)' },
  { id: 'm-forest-hoodie', gender: 'male', name: '松林墨绿卫衣', desc: '墨绿落肩卫衣 · 街头休闲', swatch: 'linear-gradient(145deg,#2d6a4f,#1b4332 65%,#d8f3dc)' },
  { id: 'graduate', gender: 'male', name: '大四毕业学士服', desc: '工学蓝垂布 + 学士帽金流苏', swatch: 'linear-gradient(145deg,#252a36,#11141c 65%,#f1c84b)' },
  // 女生穿搭（10 套）
  { id: 'campus-sport', gender: 'female', name: '薄荷运动夹克', desc: '薄荷灰白学院运动风', swatch: 'linear-gradient(145deg,#47b79a,#2f7363 65%,#f0f5f4)' },
  { id: 'f-sakura-knit', gender: 'female', name: '樱粉软糯开衫', desc: '柔粉针织开衫 · 春日元气', swatch: 'linear-gradient(145deg,#f7b2c4,#d96c8a 65%,#fff5f7)' },
  { id: 'f-cream-coat', gender: 'female', name: '奶白小香风衣', desc: '温柔米白外套 + 浅褐裙裤', swatch: 'linear-gradient(145deg,#faf3e8,#d6c3a5 65%,#6d5846)' },
  { id: 'f-sky-hoodie', gender: 'female', name: '晴空蓝卫衣', desc: '天青色连帽卫衣 · 青春减龄', swatch: 'linear-gradient(145deg,#74c0fc,#228be6 65%,#f8fafc)' },
  { id: 'f-lavender', gender: 'female', name: '暮色香芋紫', desc: '香芋紫毛衣 · 浪漫暮色风', swatch: 'linear-gradient(145deg,#c4b5fd,#7c3aed 65%,#f5f3ff)' },
  { id: 'f-mustard', gender: 'female', name: '银杏姜黄毛衣', desc: '明远银杏季专属暖黄穿搭', swatch: 'linear-gradient(145deg,#f4c44e,#c2821c 65%,#fdf6e3)' },
  { id: 'f-denim-girl', gender: 'female', name: '清新牛仔外套', desc: '浅蓝牛仔 + 暖白围巾', swatch: 'linear-gradient(145deg,#78a2cc,#3b648f 65%,#f8f9fa)' },
  { id: 'f-cocoa', gender: 'female', name: '拿铁摩卡针织', desc: '咖啡馆风焦糖拿铁配色', swatch: 'linear-gradient(145deg,#b08968,#6f4e37 65%,#ede0d4)' },
  { id: 'f-crimson-preppy', gender: 'female', name: '学院红白针织', desc: '酒红背心针织 · 图书馆优雅', swatch: 'linear-gradient(145deg,#c94a58,#7d1f2d 65%,#fff1f2)' },
  { id: 'f-graduate', gender: 'female', name: '女生毕业学士服', desc: '高马尾 + 工学蓝垂布学士帽', swatch: 'linear-gradient(145deg,#334155,#182030 65%,#f5cc4e)' },
]);

/** 根据一天中的分钟数（0~1439）自动匹配最贴合的校园时段预设。 */
export function resolveTimePresetForMinutes(minutes) {
  const m = ((Math.floor(Number(minutes) || 0) % 1440) + 1440) % 1440;
  if (m >= 6 * 60 && m < 17 * 60) return 'day';
  if (m >= 17 * 60 && m < 19 * 60) return 'sunset';
  if (m >= 19 * 60 && m < 20 * 60 + 30) return 'dusk';
  return 'night';
}

export const TIME_PRESETS = Object.freeze([
  { id: 'day', name: '白天', index: 0, clockMinutes: 9 * 60 + 30 },
  { id: 'sunset', name: '日落', index: 1, clockMinutes: 17 * 60 + 45 },
  { id: 'dusk', name: '暮色', index: 2, clockMinutes: 19 * 60 + 30 },
  { id: 'night', name: '入夜', index: 3, clockMinutes: 22 * 60 },
]);

export const WEATHER_PRESETS = Object.freeze([
  { id: 'clear', name: '晴朗' },
  { id: 'rain', name: '微雨' },
  { id: 'snow', name: '飘雪' },
]);

export const ACTIVITY_PRESETS = Object.freeze([
  { id: 'daily', name: '日常', mask: 0, description: '安静的渭水日常' },
  { id: '1951', name: '1951 商业街', mask: 2, description: '商业街灯火与市集摊位' },
  { id: 'charity', name: '社团义卖', mask: 1, description: '树蕙园、滋兰苑广场帐篷集市' },
  { id: 'west-concert', name: '西区歌会', mask: 4, description: '西区毕业歌会与观众席' },
  { id: 'graduation', name: '毕业典礼', mask: 8, description: '东区毕业典礼与学位服海洋' },
]);

export const QUALITY_PRESETS = Object.freeze([
  { id: 'low', name: '轻量', scale: 0.72 },
  { id: 'normal', name: '普通', scale: 1.0 },
  { id: 'high', name: '优质', scale: 1.3 },
]);

export const UI_THEMES = Object.freeze([
  { id: 'auto', name: '随昼夜' },
  { id: 'light', name: '亮色' },
  { id: 'dark', name: '深色' },
]);

export const MAP_FILTERS = Object.freeze([
  { id: 'all', label: '全部' },
  { id: 'shuttle', label: '通勤车路线' },
  { id: 'landmark', label: '地标' },
  { id: 'teaching', label: '教学楼' },
  { id: 'dorm', label: '学生公寓' },
  { id: 'dining', label: '餐厅' },
  { id: 'commercial', label: '商业街' },
  { id: 'sports', label: '运动' },
  { id: 'bikes', label: '7MA 停放点' },
]);

export const SITE_BOUNDARY_ID = 271773865;
