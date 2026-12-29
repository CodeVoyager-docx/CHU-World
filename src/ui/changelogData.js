/**
 * CHU-World 版本更新记录数据源（面向玩家的自然中文说明）。
 * 渲染层严格使用 textContent 纯文本写入，防止任何 HTML 注入。
 */
export const CHANGELOG_ENTRIES = Object.freeze([
  Object.freeze({
    version: '2.0.0',
    date: '正式版',
    tag: '2.0版',
    defaultOpen: true,
    summary: '从校园漫步到飞越试验场，线上和离线都能玩。',
    groups: Object.freeze([
      Object.freeze({
        title: '新增功能',
        items: Object.freeze([
          '根据实拍和校方航拍调整了教学楼、公寓、食堂和运动场，人物保留像素风格。',
          '按 M 打开大地图，按 / 直接搜索档口和商铺。',
          '去 1951 瑞幸点咖啡，打卡四处 75 周年地标。',
          '骑车冲上试验场坡道，按住 Shift 飞得更远。',
          '开车按 V 切换第一人称，按住左键自由观察。',
          '地面按 Z 趴下，按 Alt 或 Option 显示指针。',
          '飞行时蜘蛛侠按钮亮起，按 Z 或点击即可进入。',
          '设置中可选 15 首原创轻音乐，也能跟随场景换曲，断网照常播放。',
          '右上角反馈可拍照、录屏，复制或保存附件。',
        ]),
      }),
      Object.freeze({
        title: '问题修复',
        items: Object.freeze([
          '修复了一堆屎山bug。',
        ]),
      }),
    ]),
  }),
  Object.freeze({
    version: '1.0.0',
    date: '2025 初始发布',
    tag: '首个正式版',
    defaultOpen: false,
    summary: 'CHU-World 首个浏览器端 3D 长安大学渭水校区自由漫游版本。',
    groups: Object.freeze([
      Object.freeze({
        title: '核心基础能力',
        items: Object.freeze([
          '支持逸夫图书馆、四大食堂、明远/修远/鸿远教学楼、21A/21B 宿舍与商业街 3D 校园漫游。',
          '上线 7MA 共享单车、电动单车、校园汽车、小白环校通勤车、自由飞行与屋顶蜘蛛侠飞丝彩蛋。',
          '提供实时昼夜光影、晴雨雪天气、男女各 10 套穿搭、校园猫咪与互动大小地图检索。',
        ]),
      }),
    ]),
  }),
]);
