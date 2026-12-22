/** 全局常量：坐标单位均为米，+X 东、+Y 北、+Z 上。 */

export const SPAWN_POINT = Object.freeze({
  x: -3.0,
  y: 28.0,
  z: 0.0,
  yaw: 0.0,
  pitch: -0.14,
  zoom: 6.2,
  label: '逸夫图书馆南广场',
});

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

/** 小白校园通勤车固定 8 站（运营时间 08:00–21:30） */
export const SHUTTLE_STOPS = Object.freeze([
  { id: 'sh-south', name: '南门站', short: '南门', x: 29.4, y: -230.8 },
  { id: 'sh-lib', name: '逸夫图书馆站', short: '图书馆', x: -32.2, y: 38.1 },
  { id: 'sh-mingyuan', name: '明远·修远站', short: '明远修远', x: -156.1, y: 4.9 },
  { id: 'sh-zilan', name: '鸿翔园·滋兰苑站', short: '滋兰苑', x: -462.0, y: -4.4 },
  { id: 'sh-caiqin', name: '采芹苑·21号楼站', short: '21号楼', x: -861.5, y: 49.5 },
  { id: 'sh-north', name: '北门·1951商业街站', short: '北门1951', x: 417.5, y: 267.6 },
  { id: 'sh-shuhui', name: '朝晖园·树蕙园站', short: '树蕙园', x: 450.7, y: 112.1 },
  { id: 'sh-east', name: '东门站', short: '东门', x: 749.9, y: -57.8 },
]);

export const SHUTTLE_SCHEDULE = Object.freeze({
  OPEN_MINUTES: 8 * 60,        // 08:00
  CLOSE_MINUTES: 21 * 60 + 30, // 21:30
  DEFAULT_MINUTES: 9 * 60,     // 09:00
  DWELL_SECONDS: 8,
  CRUISE_SPEED: 6.2,
  BUS_COUNT: 4,
});

/** 优先支持门口 [F] 进入 + 室内自由行走的核心建筑清单 */
export const PRIORITY_ENTERABLE_IDS = Object.freeze([
  'LIB', 'D21A', 'D21B', 'FOOD1', 'FOOD2', 'FOOD3', 'FOOD4',
  'WMA', 'WMB', 'WMC', 'WMD', 'WME', 'WX1', 'WX2', 'WX3', 'WX4', 'WH1', 'WH2',
]);

export const OUTFIT_PRESETS = Object.freeze([
  { id: 'changda-blue', name: '长大蓝卫衣', desc: '长安蓝连帽卫衣 · 青春百搭' },
  { id: 'autumn-knit', name: '渭水秋日针织', desc: '燕麦针织衫 + 焦糖围巾' },
  { id: 'campus-sport', name: '春日运动夹克', desc: '薄荷灰白学院运动风' },
  { id: 'graduate', name: '大四毕业学士服', desc: '工学蓝垂布 + 学士帽金流苏' },
]);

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
  { id: 'landmark', label: '地标' },
  { id: 'teaching', label: '教学楼' },
  { id: 'dorm', label: '学生公寓' },
  { id: 'dining', label: '餐厅' },
  { id: 'commercial', label: '商业街' },
  { id: 'sports', label: '运动' },
  { id: 'bikes', label: '7MA 停放点' },
]);

export const SITE_BOUNDARY_ID = 271773865;
