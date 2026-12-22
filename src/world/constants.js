/** 全局常量：坐标单位均为米，+X 东、+Y 北、+Z 上。 */

export const SPAWN_POINT = Object.freeze({
  x: -3.0,
  y: 28.0,
  z: 0.0,
  yaw: 0.0,
  pitch: -0.16,
  zoom: 7.2,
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

export const OUTFIT_PRESETS = Object.freeze([
  { id: 'changda-blue', name: '长大蓝卫衣', desc: '长安大学蓝 · 清爽连帽卫衣' },
  { id: 'casual', name: '经典休闲', desc: '米白外套 · 轻松校园风' },
  { id: 'graduate', name: '大四毕业学士服', desc: '学士袍 + 学士帽流苏彩蛋' },
]);

export const TIME_PRESETS = Object.freeze([
  { id: 'day', name: '白天', index: 0 },
  { id: 'sunset', name: '日落', index: 1 },
  { id: 'dusk', name: '暮色', index: 2 },
  { id: 'night', name: '入夜', index: 3 },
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
  { id: 'high', name: '优质', scale: 1.35 },
]);

export const UI_THEMES = Object.freeze([
  { id: 'light', name: '亮色' },
  { id: 'auto', name: '随昼夜' },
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
