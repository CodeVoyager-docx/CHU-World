/**
 * CHU-World v4 富校园对话语料库（300+ 条生动接地气的长安大学渭水校园对话）：
 * - 按身份（中国学生/老师/外国留学生/情侣/干饭小队/骑行学生/运动健将/咖啡师）
 * - 按地点（图书馆/食堂/教学楼/操场/1951/明远湖折廊/明远创客咖啡/彩虹桥/21A 生活荟/小白站点/通用）
 * - 按时段与天气（白天/黄昏/入夜/微雨/飘雪）
 * - 支持多轮连贯对话、结伴小队接龙气泡与轻碰礼貌回应
 */

const CN_SURNAMES = ['张', '李', '王', '刘', '陈', '杨', '赵', '黄', '周', '吴', '徐', '孙', '马', '朱', '胡', '郭', '何', '高', '林', '罗'];
const CN_GIVEN = ['宇轩', '子墨', '思远', '雨桐', '嘉欣', '浩然', '诗涵', '明哲', '梓萱', '俊杰', '若琳', '晨曦', '博文', '晓彤', '天宇', '欣怡', '锐', '航', '悦', '晴'];
// NPC 使用的 20 个学院，全程按同一索引生成档案与对话。
const COLLEGES = [
  '信息工程学院',
  '机器人与具身智能学院',
  '机械工程与智能装备学院',
  '公路学院',
  '汽车学院',
  '运输工程学院',
  '建筑工程学院',
  '地质工程与测绘学院',
  '地球科学与资源学院',
  '土地工程学院',
  '水利与环境学院',
  '建筑学院',
  '材料科学与工程学院',
  '能源与电气工程学院',
  '经济与管理学院',
  '理学院',
  '人文学院',
  '外国语学院',
  '未来交通学院',
  '长安都柏林国际交通学院',
];

const INTL_PROFILES = [
  { name: 'Ali', country: '巴基斯坦留学生' },
  { name: 'Elena', country: '俄罗斯留学生' },
  { name: 'David', country: '肯尼亚留学生' },
  { name: 'Sofia', country: '西班牙交换生' },
  { name: 'Bekzod', country: '乌兹别克斯坦留学生' },
  { name: 'Mia', country: '德国交换生' },
  { name: 'Hassan', country: '巴基斯坦留学生' },
  { name: 'Yuki', country: '日本交换生' },
  { name: 'Amina', country: '哈萨克斯坦留学生' },
  { name: 'Liam', country: '爱尔兰交换生' },
  { name: 'Chloe', country: '法国交换生' },
  { name: 'Omar', country: '埃及留学生' },
];

const TOPIC_DIALOGUES = {
  library: [
    '二楼靠窗那排带插座的位子，七点半不来基本就没啦。',
    '刚才走图书馆门口的大台阶上来，吹着风心情都变好了。',
    '听说今晚报告厅有自动驾驶与智能交通前沿讲座！',
    '图书馆闭馆曲《回家》一响，感觉一整天都很踏实。',
    '期中周大家都在静音区疯狂敲键盘，氛围拉满。',
    '借了三本专业书和一本《长安的荔枝》，劳逸结合嘛。',
    '你有没有发现二楼大厅的检索机查馆藏超快？',
    '复习累了就站在二层平台望望南广场，眼睛瞬间舒服了。',
    '书架区三楼北侧特别安静，很适合背考研政治。',
    '带个保温杯来接温水，一下午能刷完一整套真题。',
    '图书馆的电子资源在宿舍也能查，翻资料方便多了。',
    '这里空调温度刚刚好，比宿舍凉快多啦！',
    '刚在西翼报告厅听完比赛宣讲，好想组队打一次国创。',
    '每次从图书馆两扇玻璃大门出来，阳光都洒在台阶上。',
    '记得离馆前把椅子推回桌底，给下一位同学留个整洁位置。',
    '馆里这批木桌和台灯的暖光，拍照特别有氛围感！',
    '读到这一章终于有点思路了，我决定再看两页。',
    '等会儿去采芹苑买杯喝的，顺便帮室友带个饭。',
  ],
  teaching: [
    '早八冲明远 A 栋，差点又错过老师的课堂签到！',
    '下节课在修远三区，骑电动单车三分钟飙过去刚刚好。',
    '鸿远这边机房配置挺不错，MATLAB 和仿真跑得飞快。',
    '这学期排课跨东西区，全靠小白和共享单车续命。',
    '修远二区的天光中庭太出片了，阴天也有柔光。',
    '刚交完小组报告，终于可以长舒一口气！',
    '教授刚刚讲的桥梁预应力案例太生动了，原来虹桥就是这样算的。',
    '明远阶梯教室最后一排视角居然也挺清晰。',
    '下课铃一响，走廊里瞬间变成了春运现场哈哈哈。',
    '刚才路过东侧小门进来，比绕正大门近了至少一分钟。',
    '我们组今天下午在研讨室对 PPT，欢迎来旁听提意见。',
    '老师板书写得像印刷体一样，抄笔记是一种享受。',
    '今天课间在窗边看见汽车试验场有车在跑圈。',
    '别忘啦，周五前要把小组作业交到教学楼一楼信箱。',
    '修远四区和明远之间这条中轴路，银杏黄的时候绝美。',
    '刚发现从侧门进楼不用挤电梯，爬一层楼梯还能醒醒神。',
    '这节课居然提前十分钟下课，冲食堂能排到第一波！',
    '你在哪个学院？我是{college}的，经常在明远和修远之间折返跑。',
  ],
  dining_shuhui: [
    '树蕙园二楼中炒部的番茄炒蛋配米饭永远的神。',
    '树蕙园三楼民族餐厅的牛肉面汤清肉厚，强烈推荐！',
    '树蕙园门前那排小蓝车，吃完就能骑回宿舍或教学楼。',
    '一楼自选餐的宫保鸡丁和清炒西兰花今天状态超好！',
    '饭点在树蕙园从东侧小门进来，有时候队伍比正门短好多。',
    '阿姨今天手真稳，给我打的鸡排盖饭堆得跟小山一样！',
  ],
  dining_zilan: [
    '滋兰苑一楼西侧的油泼面辣香扑鼻，多加勺蒜泥绝了！',
    '滋兰苑一楼有库迪咖啡，早八前顺手带杯生椰拿铁。',
    '滋兰苑二楼的特色小吃黄焖鸡和砂锅米线特别下饭。',
    '滋兰苑三楼民族餐厅窗口晚上开到九点多，练完球来吃正好。',
    '今天和室友在滋兰苑西餐厅点了黑椒意面，换换口味！',
    '每次吃完滋兰苑走出来，顺路还能看看南广场的社团展台。',
  ],
  dining_caiqin: [
    '采芹苑一楼的长安夜市烟火气十足，今晚必须来一份炒面！',
    '刚上采芹苑三楼买了杯蜜雪冰城，柠檬水才四块太良心。',
    '采芹苑二楼自选餐菜色挺丰富的，清蒸鱼很新鲜。',
    '西侧铁板鱿鱼摊一滋滋响，隔着半条街都能闻到香味。',
    '我纠结五分钟了，到底是吃肉夹馍还是凉皮配冰峰？',
    '下次可以试试采芹苑一楼的小笼包和豆浆，早饭超满足。',
  ],
  dining_tianxingjian: [
    '天行健餐厅二楼的冒菜和锡纸米线，冬天吃一碗浑身暖。',
    '今天室友过生日，我们约好了去天行健点桌小炒庆祝。',
    '天行健一楼长安夜市的烤冷面和煎饼果子人气超旺！',
    '逛完 1951 商业街顺路来天行健二楼吃风味小炒，幸福感拉满。',
    '西安的冬天配上天行健热乎乎的胡辣汤，绝配。',
    '这学期新开了窗口，麻辣烫能自选微辣，终于不怕被辣哭。',
  ],
  dining: [
    '饭点人多记得从侧门进去，有时队伍比正门短好多。',
    '吃完别忘啦，靠窗的景观位看夕阳超治愈。',
    '今天阿姨手真稳，给我打的盖饭堆得跟小山一样！',
    '这学期新开了窗口，麻辣烫能自选微辣，终于不怕被辣哭。',
  ],
  dorm21: [
    '生活荟地下街取快递高峰期，队伍能一直排到台阶上面。',
    '21A 和 21B 中间的下沉广场晚上灯光一亮特别热闹。',
    '从三跑阶梯走下去就能逛长大一九五一生活荟啦。',
    '楼下便利店能买到冰可乐和热烤肠，夜猫子福音！',
    '听说 07 号铺的咖啡很香，改天带笔记本下去坐一下午。',
    '刚在下面理完发，顺手去隔壁买杯甜品茶饮犒劳自己。',
    '生活荟的简餐和小炒性价比超高，下雪不想走远就来这。',
    '西侧还有条折返坡道，推小推车拿大箱子特别顺滑。',
    '这片草坪花坛修剪得真整齐，路边长凳晒太阳最舒服。',
    '下次和室友一起在 21 号楼下沉广场拍张大合照吧！',
    '刚才快递站帮我找了个压在最底下的大箱子，师傅人超好。',
    '晚上九点多下面还飘着吉他弹唱声，青春感满满。',
  ],
  commercial: [
    '1951 商业街晚上暖灯亮起来，真的特别有长安味道。',
    '从二层连桥下面直接穿过去，完全不用绕路啦。',
    '这家文创店的渭水明信片超精致，我买了一套寄给高中同学。',
    '傍晚坐在 1951 户外木桌边喝奶茶吹风，太惬意了。',
    '商业街口经常有社团摆摊发小徽章，周末尤其热闹。',
    '拍毕业照的时候，二层连桥和街角折板灯箱超级出片！',
    '刚在这边配了副新眼镜，老板还给打了学生价。',
    '北门出来就是 1951，每次带朋友来校逛都必打卡这里。',
    '前面那家面包店下午四点刚出炉的海盐卷巨好吃！',
    '雨后青石板反光加上灯箱倒影，随手一拍都是电影感。',
  ],
  bridge: [
    '晚上七点半之后彩虹桥亮灯，流光倒映在水面上太美啦！',
    '站在霓远桥上看问远路车流，渭水的黄昏真的超浪漫。',
    '好多情侣喜欢晚饭后绕着彩虹桥散步聊天呢。',
    '桥面斜坡走上去很稳，从上面俯瞰修远和明德园视野绝了。',
    '白天桥是简洁现代的钢构白，入夜就变身霓虹长廊啦。',
    '跨过彩虹桥去明德园智通大厦听讲座，路程缩短一半。',
  ],
  lake: [
    '明远湖的折廊新修了花岗岩台阶，直接从石板小路就能走上去！',
    '八角亭旁边吹吹湖风，夏天荷叶铺满水面特别清新。',
    '站在这边廊道上往北看，就是明远创客咖啡和 A 栋玻璃立面。',
    '下午三四点的阳光斜斜打在灰瓦上，拍照根本不用滤镜。',
    '湖边偶尔还能看到垂柳倒映着天色和锦鲤游过。',
    '下课绕折廊走一圈，比刷手机解压多啦。',
    '走上台阶到廊面歇会儿，听听水声感觉时间都慢下来了。',
    '你刚有没有从折廊对面的台阶走下来？那段超有江南感！',
  ],
  cafe: [
    '欢迎光临明远创客咖啡！今天想喝点什么？',
    '招牌「渭水桂花拿铁」现萃双份浓缩加陕南桂花蜜，超香！',
    '窗边那排插座位置专门给做创客项目和写论文的同学留着。',
    '外摆遮阳伞下面坐着吹湖风，看着明远湖折廊敲代码最舒服。',
    '我们的「彩虹桥冷萃」低酸回甘，下午提神神器！',
    '刚才还有两个学院的同学在这边白板前头脑风暴创业计划书。',
    '凭校园卡点美式和可颂有套餐优惠，早八后快来续命吧。',
    '晚上灯光暖黄黄的，窗外就是明远湖，超有氛围感。',
  ],
  sports: [
    '今晚操场跑五公里吗？风正好，配速肯定稳！',
    '乾健体育馆里面羽毛球场太抢手了，得提前一天预约。',
    '田径场塑胶跑道踩着挺弹，绕一圈正好四百米。',
    '篮球场那边刚才打了个绝杀三分，全场都在欢呼！',
    '运动完一定要拉伸十分钟，不然明天早八爬楼梯腿抖。',
    '傍晚在看台上吹风看落日，是渭水最治愈的日常之一。',
    '游泳馆水质超清澈，游完出来整个人都神清气爽。',
    '体育测试一千/八百米快到了，赶紧拉室友出来刷圈！',
  ],
  shuttle: [
    '小白通勤车早上七点半发车，晚上九点发末班车，跑完这一圈才回库哦。',
    '打开大地图点「通勤车路线」，就能看到官方蓝色虚线环校路线啦！',
    '去东门或北门还是等小白省力，直接沿着外环舒舒服服坐到门口。',
    '小白逆时针停南门、东南区、树蕙园、朝晖园、1951、图书馆北、滋兰苑和采芹苑。',
    '晚上九点末班车收班以后记得骑 7MA 或电动单车回宿舍。',
    '刚才那班刚开走，下一辆应该就在附近路段啦。',
    '靠近小白按 F 就能直接上车观光，再按 F 随时下车。',
    '早八高峰期小白车厢里全是背着书包赶课的同学！',
  ],
  general: [
    '同学你好呀！在渭水骑单车和电动单车记得停在划线区哦。',
    '路边看到共享单车或电动单车，靠近按 F 就能直接骑走！',
    '骑车时按住 Shift 可以持续加速冲刺，超爽的！',
    '如果想瞬移传送到大地图其他地方，记得先按 F 下车哦。',
    '渭水校区的树荫特别茂密，春秋天骑车逛一圈心情超好。',
    '长大「弘毅明德，笃学创新」，祝你在渭水每一天都开心！',
    '前面有个 1951 商业街，还有明远湖畔的创客咖啡都值得一逛。',
    '你知道吗？现在所有教学楼和食堂的大门、小门都能直接走进去！',
    '祝这届毕业生前程似锦，记得常回来看看彩虹桥和图书馆。',
    '听说最近校园里来了好多新同学和留学生，特别热闹。',
  ],
};

const ROLE_DIALOGUES = {
  teacher: [
    '同学你好，今天课程还跟得上吗？有疑问随时来办公室交流。',
    '刚在明远上完两节课，现在的同学提问越来越有深度了。',
    '做研究别只埋头读文献，多去操场走走、去明远湖边放松思考。',
    '这届本科生的智能交通课程设计做得相当扎实，很有创新意识！',
    '记得保持学术诚信，论文引用每一处都要标注规范。',
    '马上要开学院教研会了，咱们下回课堂上接着聊这个思路。',
    '图书馆二楼新进了一批交通与土木领域的英文原版专著，推荐看看。',
    '下雨天校园路面湿滑，骑电动单车一定要放慢车速注意安全。',
    '明远创客咖啡氛围不错，我和研究生经常在那里开小型组会。',
    '年轻真好呀，我在长大教了十五年书，最喜欢看到你们朝气蓬勃的样子。',
    '期中前把前面三章习题再梳理一遍，考试就不会觉得吃力了。',
    '要是准备考研或保研，大三上学期就可以提前进课题组熟悉流程。',
  ],
  international: [
    'Hi! Ni hao! Weishui campus is so big and beautiful! 渭水校园真大真美！',
    'I love Roujiamo and Liangpi near Caiqinyuan! 采芹苑肉夹馍太好吃了！',
    'Could you tell me where Mingyuan Maker Coffee is? Oh, right by the lake!',
    'Riding an e-bike around campus feels awesome! 骑电动车吹风超爽！',
    'The Rainbow Bridge lights up at night — so amazing! 彩虹桥晚上好漂亮！',
    'My Chinese is getting better every week thanks to my roommates!',
    'Let us grab bubble tea at Mixue on the 3rd floor later! 去三楼买蜜雪冰城吗？',
    'Xi\'an food is incredible — Biangbiang noodles are my favorite now.',
    'Everyone at Chang\'an University is super friendly and helpful!',
    'I love studying here. 我在{college}认识了好多新朋友！',
    'Watching the sunset at Mingyuan Lake makes me feel peaceful.',
    'Do you want to practice English and Chinese together this weekend? 语伴走起！',
    'Taking the Xiaobai shuttle bus saves so much energy on rainy days!',
    'Happy to meet you here! 很高兴在长大遇见你！',
  ],
  couple: [
    '晚饭后去彩虹桥看灯光吧，顺便拍两张合照～',
    '慢点走呀，你今天步数已经两万啦，去湖边长凳歇会儿。',
    '这家甜品店的芋泥奶绿三分糖正好，给你留了一半！',
    '还记得我们刚认识时，在明远湖的银杏树下拍的照片吗？',
    '等会儿去图书馆找俩挨着的位子，你看书我背单词。',
    '你围巾系好没？晚上起风了，别感冒啦。',
    '拍毕业照的时候一定要在逸夫图书馆台阶上拍一张！',
    '今天天色真温柔，就像刚认识你那个秋天的傍晚。',
    '前面 1951 街口有新开的章鱼小丸子，要不要一起买一份？',
    '走吧，陪我去采芹苑三楼买杯热奶茶暖暖手～',
  ],
  athlete: [
    '配速 4 分 50 秒，最后两圈再冲一波！',
    '操场上的风最舒服了，跑完五公里烦恼全飞走。',
    '兄弟，待会去体育馆打半场羽毛球吗？还缺一个人！',
    '体测一千/八百米加油啊，起跑别冲太猛稳住呼吸。',
    '运动前一定记得热身踝关节，安全第一。',
    '今天晚霞绝了，边跑边看夕阳简直像在电影里！',
    '游泳馆刚换了水，游完特别解乏。',
    '坚持打卡跑步第三十天啦，感觉早八都不困了！',
  ],
  cyclist: [
    '叮铃铃～借过一下下，早八要迟到啦！',
    '这辆车刚调好座椅，骑起来真轻松！',
    '按住 Shift 骑车冲刺太爽了，转眼就从东门到西区！',
    '小心点儿呀，前方路口弯道慢行～',
    '渭水这么大，没有小蓝车和电驴真走不动哈哈。',
    '去树蕙园干饭喽，赶在排队高峰前冲！',
    '下雨记得把车停雨棚底下，别淋湿坐垫啦。',
    '前面明远湖转弯风景超好，骑慢点吹吹风。',
  ],
  squad: [
    '兄弟们今晚吃啥？树蕙园还是采芹苑？',
    '走走走，滋兰苑新开的麻辣香锅听说超下饭！',
    '先占座还是先打饭？咱分头行动效率高！',
    '这把课程实验终于跑通了，今晚必须加个鸡腿庆祝。',
    '快点儿快点儿，再晚五分钟二楼自选餐红烧肉就没啦！',
    '吃完要不要去 1951 逛一圈，顺便买杯柠檬水？',
    '明儿早八谁叫我起床，请他吃肉夹馍加豆浆！',
    '下课集结速度拉满，不愧是咱宿舍干饭小分队。',
    '刚在教室差点睡着，还好同桌戳了我一下。',
    '周末约个剧本杀或者骑车绕校园打卡一整圈！',
  ],
  barista: [
    '你好！欢迎来到明远创客咖啡，需要点一杯「渭水桂花拿铁」吗？',
    '我们的豆子都是每周新鲜烘焙的，手冲风味很干净哦。',
    '累了就来吧台坐坐，窗外刚好能看见明远湖的折廊和八角亭。',
    '创客区白板免费使用，很多比赛获奖团队都是在我们这儿诞生的！',
    '点一杯「彩虹桥冷萃」，送你一张明远湖限定书签～',
    '晚上灯光暖呼呼的，特别适合赶稿、写代码或和朋友聊天。',
  ],
  warden: [
    '同学回来啦，进门记得刷校园卡哦！',
    '今天有几个大包裹在门口取件架，早点去拿别压底啦。',
    '晚上十一点半门禁，出去吃夜宵或者在实验室赶稿注意时间呀。',
    '从一楼门厅出来就是下沉广场，沿台阶走就到生活荟啦！',
    '天气转凉啦，宿舍阳台门窗随手关好，注意用电安全。',
  ],
  lecture_prof: [
    '同学们注意看大屏幕上的路径比选方案，A 到 B 的加权代价最小化是核心。',
    '信息工程学院和机器人与具身智能学院的同学可以结合强化学习来建模。',
    `${COLLEGES[2]}的课设里，这一段控制律也完全通用。`,
    '有空多去图书馆二楼和明远创客咖啡讨论，别一个人闷头写代码。',
  ],
};

const TIME_LINES = {
  sunset: [
    '哇，今天的夕阳把逸夫图书馆和教学楼都染成金色了！',
    '黄昏的风吹在脸上刚刚好，适合去明远湖边发会儿呆。',
    '晚霞配着彩虹桥的轮廓，渭水真的好浪漫。',
  ],
  dusk: [
    '天色渐暗啦，彩虹桥马上要亮灯，快去看看！',
    '1951 商业街的招牌亮起来了，晚上逛最有感觉。',
    '晚课下课天都黑透了，骑车记得开灯慢行哦。',
  ],
  night: [
    '晚上九点小白发完末班车就要回库啦，别错过时间哦。',
    '夜晚的逸夫图书馆灯火通明，大家都在为梦想努力呢。',
    '夜色里的明远创客咖啡像个温暖的发光玻璃盒。',
  ],
  rain: [
    '下微雨啦，空气里都是青草和泥土的清香味！',
    '下雨天记得收好伞，走教学楼内廊可以少淋点雨。',
    '雨滴打在明远湖水面上，一圈圈涟漪超好看。',
  ],
  snow: [
    '下雪啦！渭水一下子变成长安雪景明信片！',
    '雪地里踩脚印咯吱咯吱响，好想去堆个雪人。',
    '下雪路面滑，骑车记得减速慢行，去食堂喝碗热汤暖暖！',
  ],
};

// 依次为喊疼、责备、惊吓和抱怨。身份和地点在撞击瞬间确定。
export const CAR_KNOCK_LINES = {
  freshman_stem: ['哎哟，我的腿！还要体测呢！', '同学，校园里慢点开！', '吓得我把课表都忘了！', '我的高数卷子飞了！'],
  senior_grad: ['嘶，还得跑招聘会呢！','毕业照还没拍，注意点！','差一点就撞上了！','我的简历都撒了！'],
  postgrad_lab: ['哎哟，我的胳膊！','路口记得减速啊！','吓我一跳，数据还没存！','我还得回去做实验呢！'],
  professor: ['哎哟，腰闪了。','这就是校园为什么要限速。','同学，刚才太危险了。','我还有课要上啊。'],
  intl_student: ['Ouch！我的膝盖！','Slow down, please！','Oh my god！吓死我了！','我的书都掉了！'],
  couple_student: ['好疼！手都磕到了。','请让一让行人！','小心！快躲开！','散个步也不容易。'],
  foodie_squad: ['哎哟，脚疼！','赶饭点也不能抢道啊！','我的奶茶！','这下煎饼全凉了。'],
  athlete_runner: ['膝盖好疼！','你比我跑得还急啊！','还好练过折返跑！','今天这组白练了。'],
  commuter_cyclist: ['脚踝扭到了！','借道先减速！','差点没躲开！','我还得去取车呢。'],
  cafe_barista: ['手腕好疼！','当心热饮啊！','吓得我手一抖！','咖啡要重做了。'],
  dorm_warden: ['哎哟，腰疼！','同学，看着点路！','这也太险了！','门口还有人等我呢。'],
  shuttle_driver: ['哎哟，腿疼！','请注意行人！','刚才太悬了！','赶时间也要慢点。'],
};
const PLACES = { lake:'湖边路滑。', teaching:'刚下课，人多。', dorm21:'宿舍门口慢点。', library:'图书馆前慢点。', sports:'这儿有人跑步。', bridge:'桥上路窄。', commercial:'商街人多。', cafe:'小心咖啡。' };

export function knockLine(npc, topic, strong, repeat, rough, recent, rng) {
  const lines = CAR_KNOCK_LINES[npc.personaType] ?? CAR_KNOCK_LINES.freshman_stem;
  const place = topic.startsWith('dining') ? '饭点人多。' : PLACES[topic] ?? '';
  const prefix = rough ? ['我靠！','有病吧！','眼瞎啊！'][Math.floor(rng() * 3)] : '';
  const pool = repeat ? ['又来？！你是故意的吧！','怎么又撞我！','还来？快刹车！']
    : (strong && rng() < 0.8 ? [lines[0], lines[2]] : lines);
  const choices = pool.flatMap(s => [prefix + s, prefix + s + place]);
  const used = npc.knockLines ??= new Set();
  let fresh = choices.filter(s => !used.has(s) && !recent.includes(s));
  if (!fresh.length) fresh = choices.filter(s => !used.has(s));
  if (!fresh.length) {
    used.clear();
    fresh = choices.filter(s => s !== recent.at(-1));
  }
  const line = (fresh.length ? fresh : choices)[Math.floor(rng() * (fresh.length || choices.length))];
  used.add(line);
  recent.push(line);
  if (recent.length > 24) recent.shift();
  return line;
}

const BUMP_LINES = {
  student: ['哎呀小心点～', '哈哈没事没事，走路看路呀。', '不好意思没注意到你！', '同学赶课慢点冲～'],
  teacher: ['同学小心，慢一点走。', '没关系，校园里注意安全。', '呵呵，急着去上课呀？'],
  international: ['Oops, sorry! 没关系！', 'Careful my friend! 小心哦～', 'No worries! 哈哈没事！'],
  couple: ['哇小心撞到啦～', '没事没事，我们让一下～'],
  athlete: ['哟反应挺快！没事没事。', '注意避让跑道内圈哦！'],
  cyclist: ['叮铃铃！刹车刹住啦，小心！', '不好意思借过一下！'],
  squad: ['哎呦干饭冲太猛了哈哈！', '没事没事，让个道～'],
  barista: ['小心烫手哦，欢迎进店坐坐！'],
  warden: ['同学慢点走，进出门厅注意台阶哦。'],
  driver: ['哎呀慢点慢点，注意来往车辆！'],
};

// Round 8 (U-17)：12 类持久人设类型与每类 >=5 组 3–4 轮连贯多轮防重对话链
export const PERSONA_TYPES = Object.freeze([
  'freshman_stem',
  'senior_grad',
  'postgrad_lab',
  'professor',
  'intl_student',
  'couple_student',
  'foodie_squad',
  'athlete_runner',
  'commuter_cyclist',
  'cafe_barista',
  'dorm_warden',
  'shuttle_driver',
]);

const DORM_TAGS = ['朝晖园 11 号公寓', '鸿渐园 21A 公寓', '鸿渐园 21B 公寓', '明德园 15 号公寓', '鸿翔园 8 号公寓'];
const CANTEEN_TAGS = ['树蕙园餐厅', '滋兰苑餐厅', '采芹苑餐厅', '天行健餐厅'];

export const PERSONA_CHAINS = Object.freeze({
  freshman_stem: [
    ['同学你高数下册习题做完了吗？我昨晚被三重积分折磨到十一点。', '哈哈我也是，特别是球坐标系换元老把雅可比行列式忘掉！', '要不下午去修远二区中庭对一遍答案？那边光线好还不闷。', '行！顺手去楼下接杯热水，早点搞定还能去操场散散步。'],
    ['刚进渭水那会儿我连明远和修远都分不清，天天开着地图找教室。', '现在熟多了吧？记住南边靠湖是明远、北边四连栋是修远就行。', '对！而且走教学楼连廊能省一半路，下雨天也淋不到。'],
    ['这周的大物实验要测迈克尔逊干涉仪，听说调出干涉条纹全靠手感。', '学长教了个诀窍：先粗调找亮斑，微调千万别猛拧鼓轮。', '受教了！等会儿实验完去采芹苑犒劳自己一碗油泼面！'],
    ['你报了几个社团呀？百团大战那天南广场简直人山人海。', '我加了机器人社和摄影协会，周末经常绕明远湖练构图。', '太酷了！下回拍折廊夕阳记得叫我一起蹭镜头。'],
    ['英语四级词汇书我才背到字母 C，感觉单词每天都在自动蒸发。', '别慌，去图书馆三楼静音区背半小时，比在宿舍刷手机效率高三倍。', '说得对，这就背上书包冲去二楼找靠窗带插座的位置！'],
  ],
  senior_grad: [
    ['最近改毕业论文改得眼睛都花了，查重和格式规范真是两座大山。', '参考文献缩进和页眉奇偶页不同最磨人，多备份几个版本！', '谢啦，等答辩通过一定要穿学士服在图书馆大台阶拍张合影。', '必须的，四年渭水青春怎么也得留张最帅的定格！'],
    ['回头想想，大一第一次在树蕙园排队打饭好像还是昨天的事。', '是啊，转眼间连 1951 商业街和明远湖折廊都越修越漂亮了。', '趁离校前，我想把四大食堂每层招牌菜再打卡一遍。'],
    ['昨天刚参加完秋招面试，面试官居然也问了我在长大的课程项目。', '扎实的课设项目最加分！你准备得那么细，肯定稳拿 offer。', '借你吉言！收到录用通知请你去明远创客咖啡喝桂花拿铁。'],
    ['保研和考研的同学这段时间都在图书馆泡着，走廊里全是背书声。', '看到大家一起拼搏的样子，自己瞬间也不觉得孤单了。', '加油，咱们顶峰相见，毕业前约好绕校骑一圈 7MA！'],
    ['宿舍阳台晒着的被子带着西安秋天的阳光味，真舍不得离开渭水。', '以后常回来看看嘛，坐小白环校一圈，感觉一切都没变。', '对，等工作休年假一定再回来走走彩虹桥。'],
  ],
  postgrad_lab: [
    ['刚在机房跑完一组仿真实验，收敛曲线终于平滑下来了！', '恭喜！跑了几个小时？上次我参数没设好整晚白算。', '这次提前剪枝了，两小时出结果，待会整理成图表发给导师看。', '效率拉满，记得去食堂吃口热饭别老靠咖啡续命。'],
    ['我们课题组每周四下午都在明远创客咖啡开小型讨论会。', '窗外对着明远湖，头脑风暴确实比在封闭会议室舒服太多。', '没错，而且店里白板够大，画算法流程图一目了然。'],
    ['最近在读一篇顶会论文，里面的图神经网络时空编码挺适合做校园路网预测。', '听起来很有意思，跟咱们长安大学的智能交通方向特别契合。', '是啊，准备下周把基线代码复现出来对比一下指标。'],
    ['昨晚在实验室调试传感器到九点，出门刚好赶上小白九点末班车！', '运气真好，九点发完末班跑完这圈才回库，以后别太晚啦。', '记住了，下次超过九点我就直接扫辆 7MA 骑回公寓。'],
    ['我读{grade}，最近在准备课题组汇报，文献综述我还差最后两节收尾。', '先把创新点和技术路线图画清楚，评委老师最看重逻辑闭环。', '太有启发了，回工位就把实验对比表补齐！'],
  ],
  professor: [
    ['同学你好，这学期的专业基础课听着还顺畅吗？', '核心推导要先把假设条件列清楚，再逐步算下去。', '有卡住的地方，可以来明远楼答疑室找我。', '我周三下午在，带上你的草稿就好。'],
    ['我在渭水校区教书十几年，最欣慰的就是看到同学们课后还在热烈讨论。', '上周有个小组把课堂案例做成了实物模型。', '有机会你也多去实践基地亲眼看看。'],
    ['图书馆二楼新上架了几本英文原著，值得翻翻。', '找参考资料时，别忘了顺着文末的书目继续查。', '记住学术规范，引用数据和公式都要注明出处。'],
    ['下午的教研会刚散，顺路绕明远湖走一圈活动活动筋骨。', '湖边微风正好，折廊修整完走起来顺畅多了。', '做学问也讲究张弛有度，你也别一直闷在电脑前。'],
    ['校园里骑车人越来越多，路口拐弯一定要减速礼让行人。', '我上课稍微迟几分钟也能等，骑车可不能着急。', '安全第一，祝你这学期学业和竞赛都能收获满满！'],
  ],
  intl_student: [
    ['Hi there! Weishui campus looks stunning today! 渭水校园今天太美了！', 'Welcome! Have you walked across the Mingyuan Lake corridor yet?', 'Yes! The reflection on the lake at sunset feels like a painting. 太治愈啦！', 'Catch you later, enjoy your stroll around Chang\'an University!'],
    ['Oops, sorry! I was checking my class schedule on the phone.', 'No problem at all! Which building is your next lecture in?', 'Xiuyuan Zone 2 — good thing it is only a few minutes walk from here!', 'Have a great class! 祝你上课顺利！'],
    ['I just tried Youpo noodles at Zilanyuan canteen — spicy and amazing!', 'Haha, adding a little vinegar and garlic makes it even better!', 'Next time I want to try Roujiamo at Caiqinyuan night market too.'],
    ['My Chinese classmates taught me how to ride the shared blue bike today.', 'Awesome! Remember to park inside the marked zones near the teaching buildings.', 'Got it! Riding under the tree shade here feels so free and relaxing.'],
    ['The Rainbow Bridge lights up so brightly in the evening!', 'Right? Everyone loves taking evening photos from the bridge.', 'I already sent ten photos to my family back home — they loved it!'],
  ],
  couple_student: [
    ['走慢点嘛，你看湖面上的倒影今天像画一样。', '好呀，反正离晚自习还有半小时，咱们在折廊多吹会儿风。', '等会儿路过 1951 给咱俩买两杯热饮暖暖手吧～', '成交！顺便帮你把刚借的书装我书包里背着。'],
    ['今天早八差点双双睡过头，还好你提前十分钟疯狂敲我门。', '谁让你昨晚熬夜刷题来着，今晚必须十一点前乖乖睡觉！', '遵命！中午请你去树蕙园二楼吃你最爱的番茄炒蛋和鸡排。'],
    ['咱们把图书馆靠窗那排的打卡照存进相册吧，四季都不一样。', '春天是嫩绿树荫，秋天是满地银杏，冬天还有雪景呢。', '希望以后毕业翻开来看，每一页都是渭水的晴天。'],
    ['刚从滋兰苑吃完出来，感觉步数又破一万五了。', '正好消消食呀，晚上去彩虹桥看流光夜景刚刚好。', '那走吧，拉紧点儿别在路口被人流冲散啦～'],
    ['你猜我今天在修远楼花坛边遇见了哪只校园小猫？', '肯定是那只圆滚滚的大橘！它最喜欢蹭人裤脚要摸下巴。', '答对啦！下次带一小包猫条咱们一起去投喂它。'],
  ],
  foodie_squad: [
    ['快快快，刚打下课铃，冲树蕙园二楼还能抢到刚出锅的辣子鸡！', '收到！我负责冲去占四人桌，你们俩先去窗口排自选餐！', '分工明确，记得多打两份米饭，今天连上四节课可太饿了！', '妥妥的，吃完再去楼下买瓶冰峰解解腻！'],
    ['昨晚采芹苑一楼长安夜市的铁板鱿鱼香得我回宿舍还在回味。', '今晚继续组队二刷呗，我还想尝尝旁边的肉夹馍和凉皮。', '算我一个！顺路还能去三楼蜜雪冰城一人拎一杯柠檬水。'],
    ['天行健二楼新开的冒菜和锡纸米线你们吃过没？', '吃过！微辣锅底配宽粉和豆皮，冬天嗦一口直接复活。', '那别纠结了，今天全队转战天行健，逛完 1951 顺路开炫！'],
    ['滋兰苑一楼西侧的油泼面加勺蒜泥，简直是早八后的救命稻草。', '再配一杯楼下库迪生椰拿铁，下午三节满课都不带困的。', '你这搭配太会享受了，明儿早饭我也这么点！'],
    ['咱们宿舍干饭小分队连续打卡四大食堂一星期居然没重样！', '那是，渭水食堂从北到南几十个档口，吃一个月都能翻新花样。', '下一站目标：把每个食堂三楼的民族餐厅牛肉面全评个分！'],
  ],
  athlete_runner: [
    ['今天配速稳在四分五十秒，跑完五公里整个人神清气爽！', '太强了！操场塑胶跑道弹性真不错，跑着膝盖很舒服。', '是啊，不过跑完一定要拉伸小腿和股四头肌，不然明早下楼腿抖。', '记住了！明晚七点半老地方见，一起冲十圈！'],
    ['乾健体育馆的羽毛球场地傍晚超抢手，我提前一天卡点才抢到。', '哈哈下次缺双打搭档喊我一声，我正手高远球刚练顺。', '一言为定！顺便带两瓶运动饮料，打满两小时绝对过瘾。'],
    ['体测一千米快到了，起跑前两百米千万别被旁边带快节奏。', '对，保持匀速呼吸两步一吸两步一呼，最后两百米再冲刺。', '按这策略稳过及格线还能冲优秀，加油！'],
    ['傍晚在看台上做核心训练，抬头就是一整片金色晚霞。', '渭水的日落配合操场微风，比在健身房对着墙跑步治愈多了。', '完全同意，坚持户外打卡一个月睡眠质量都变好了！'],
    ['刚才篮球场那边连进两个三分，围观的同学喊得超燃。', '等会儿我去热热身，也上去打两组半场三对三。', '祝你手感火热，注意护好脚踝别崴到啦！'],
  ],
  commuter_cyclist: [
    ['渭水校区东西跨度这么大，有辆顺手的小蓝车或电驴太省时间了！', '没错，从 21 号公寓飙到明远楼，骑车五分钟就到教学区。', '不过早八下坡路人多，记得提前捏点刹车控好车速。', '安全第一！停完车顺手摆进白线框里也方便大家。'],
    ['刚才试了下新款电动单车，起步平顺还不晃，电量也耐用。', '下雨天记得往雨棚底下靠一靠，坐垫淋湿了骑着可难受。', '学到了，我还常备了一张小纸巾放在车兜里应急呢。'],
    ['沿着明远湖边这条林荫道慢慢蹬车，风一吹烦恼全消散了。', '春秋天树叶沙沙响的时候，简直像骑在校园风景画里。', '下课没急事的话，我也喜欢绕外环多兜一圈吹吹风。'],
    ['路口看见小白通勤车过来，咱骑车的提前靠右让一下更顺畅。', '对，小白按 07:30 到 21:00 跑外环，互相礼让大家都快。', '给文明骑行点个赞，回见啦同学！'],
    ['刚刚去东门取了个大快递，幸好车篮够宽稳稳塞进去了。', '太机智了，要是靠手抱回西区宿舍估计胳膊都酸掉。', '哈哈，校园通勤还得靠咱两个轮子的好搭档！'],
  ],
  cafe_barista: [
    ['欢迎光临 Maker Coffee 明远创客咖啡！今天想来一杯桂花拿铁还是冷萃？', '招牌拿铁用的是陕南桂花蜜，可以给你做少冰。', '好嘞，马上给你现萃双份浓缩。', '窗边带插座的位置刚好空着，做好了我叫你。'],
    ['今天新到了一批埃塞俄比亚水洗豆，手冲带着淡淡的柑橘和茉莉花香。', '先闻闻磨好的豆子，冲开了味道还会变。', '我们吧台随时续温水，欢迎大家常来头脑风暴。'],
    ['傍晚灯光亮起来以后，透过落地玻璃看折廊和湖面倒影特别出片。', '门口的新招牌和今日特调立牌也很适合合影。', '点完饮品可以顺便领一张明远湖限定书签哦。'],
    ['早上八点到十点凭校园卡点美式配可颂有早八能量套餐优惠。', '明天去明远上课前可以顺路过来带一份。', '随时恭候，祝你明天早八元气满满～'],
    ['创客区的讨论白板和充电排插都是免费给同学们开放的。', '上次有个国创团队就是在这儿敲定了答辩框架，拿了校一等奖呢！', '以后获奖了记得再来喝一杯庆祝！'],
  ],
  dorm_warden: [
    ['同学回来啦？外面起风了，进楼记得刷校园卡顺手带好门。', '刚从图书馆回来吧？先在门厅暖暖手。', '快递架上有几个刚送来的大件，要是有你的早点拎上去别压着了。', '需要小推车的话来值班台找我借。'],
    ['高峰期上下楼大家排好队别挤电梯门哦。', '低楼层可以走楼梯，还能锻炼身体。', '宿舍阳台窗户出门前记得随手关好，防突然下雨。'],
    ['晚上十一点半准时门禁，去自习室或者吃夜宵可别看漏时间啦。', '晚课结束回来骑车慢一点，别着急。', '早点休息对身体好，别老熬夜打游戏呀。'],
    ['今天一楼直饮水机刚换完滤芯，接温水泡茶泡面都特别放心。', '水壶别落在旁边啦，有人捡到会送我这儿来。', '照顾好自己，有报修或者生活小事随时来值班台找我。'],
    ['下沉广场的生活荟晚上挺热闹，买完夜宵回来垃圾记得扔分类垃圾桶哦。', '打包的汤面拿稳点，小心别烫着手。', '好孩子，快回宿舍歇着吧！'],
  ],
  shuttle_driver: [
    ['同学你好呀，小白车早上七点半准时发车，晚上九点发末班车哦。', '赶末班车记得提前到站候车。', '我们会跑完这一整圈，稳稳送到站点再收车。', '渭水这么大，常坐小白省点脚力！'],
    ['我们现在沿官方蓝色虚线逆时针跑八大站点，大地图上点一下就能看实时位置。', '看见我的车快到了，就在站台上等一下。', '候车时往站牌内侧站一点更安全。'],
    ['早八七点五十到八点二十是最忙的时候，每站都坐得满满当当。', '开过教学区我都会放慢速度，路上同学多。', '开校园公车嘛，稳当礼让行人永远是第一条规矩！'],
    ['雨雪天气路面滑，大家尽量坐小白少骑快车，平平安安去上课。', '车停稳后再上来，留心脚下台阶。', '欢迎随时按 F 刷卡上车，祝你今天一切顺利！'],
    ['从南门出发经树蕙园、朝晖园、1951 到图书馆北，一路风景可好看了。', '周末有同学专门带朋友来坐一圈，沿路介绍校园。', '欢迎常来坐咱的长大环校观光专线！'],
  ],
});

const ROLE_TO_PERSONA = Object.freeze({
  teacher: 'professor',
  international: 'intl_student',
  couple: 'couple_student',
  squad: 'foodie_squad',
  athlete: 'athlete_runner',
  cyclist: 'commuter_cyclist',
  barista: 'cafe_barista',
  warden: 'dorm_warden',
  driver: 'shuttle_driver',
});

/** 将校园时钟分钟数映射为作息阶段（严格复用 08:30–20:35 课表边界）。 */
export function resolveSchedulePhase(clockMinutes = 540) {
  const m = ((Number(clockMinutes) % 1440) + 1440) % 1440;
  if (m >= 420 && m < 510) return 'morning_commute'; // 07:00–08:30 晨间通勤/早餐
  if (m >= 510 && m < 700) return 'morning_class';   // 08:30–11:40 上午上课/自习
  if (m >= 700 && m < 810) return 'lunch_break';     // 11:40–13:30 午间食堂干饭
  if (m >= 810 && m < 1050) return 'afternoon_study';// 13:30–17:30 下午上课/实验/自习
  if (m >= 1050 && m < 1170) return 'evening_life';  // 17:30–19:30 晚饭/操场/湖边散步
  if (m >= 1170 && m <= 1235) return 'night_class';  // 19:30–20:35 晚课/晚自习
  return 'night_rest';                               // 20:35–07:00 夜间休闲/回宿舍
}

function buildScheduleForPersona(personaType, canteenTag, dormTag) {
  if (personaType === 'professor') {
    return {
      morning_commute: { zone: 'teaching', action: 'walk', label: '带教案去教学楼' },
      morning_class:   { zone: 'teaching', action: 'class', label: '授课与答疑' },
      lunch_break:     { zone: 'canteen', action: 'eat', label: `去${canteenTag}午餐` },
      afternoon_study: { zone: 'teaching', action: 'discuss', label: '教研与指导学生' },
      evening_life:    { zone: 'lake', action: 'walk', label: '湖边散步' },
      night_class:     { zone: 'teaching', action: 'class', label: '晚课答疑' },
      night_rest:      { zone: 'teaching', action: 'walk', label: '结束教研工作' },
    };
  }
  if (personaType === 'shuttle_driver') {
    return Object.fromEntries(['morning_commute', 'morning_class', 'lunch_break', 'afternoon_study',
      'evening_life', 'night_class', 'night_rest'].map(phase =>
      [phase, { zone: 'shuttle', action: 'drive', label: '校园通勤车值班' }]));
  }
  if (personaType === 'cafe_barista') {
    return {
      morning_commute: { zone: 'cafe', action: 'coffee', label: '准备开店磨豆' },
      morning_class:   { zone: 'cafe', action: 'coffee', label: '手冲早八咖啡' },
      lunch_break:     { zone: 'cafe', action: 'coffee', label: '午间制作冷萃' },
      afternoon_study: { zone: 'cafe', action: 'coffee', label: '接待创客同学' },
      evening_life:    { zone: 'cafe', action: 'coffee', label: '傍晚拉花出品' },
      night_class:     { zone: 'cafe', action: 'coffee', label: '晚间吧台值班' },
      night_rest:      { zone: 'cafe', action: 'coffee', label: '整理吧台打烊' },
    };
  }
  if (personaType === 'dorm_warden') {
    return {
      morning_commute: { zone: 'dorm', action: 'wait', label: '早间门厅值班' },
      morning_class:   { zone: 'dorm', action: 'discuss', label: '巡检公寓楼道' },
      lunch_break:     { zone: 'dorm', action: 'wait', label: '整理快递货架' },
      afternoon_study: { zone: 'dorm', action: 'wait', label: '值班台登记访客' },
      evening_life:    { zone: 'dorm', action: 'discuss', label: '提醒同学注意安全' },
      night_class:     { zone: 'dorm', action: 'wait', label: '核对晚归门禁' },
      night_rest:      { zone: 'dorm', action: 'wait', label: '夜间门厅值守' },
    };
  }
  if (personaType === 'athlete_runner') {
    return {
      morning_commute: { zone: 'sports', action: 'walk', label: '操场晨跑热身' },
      morning_class:   { zone: 'teaching', action: 'class', label: '修远区上专业课' },
      lunch_break:     { zone: 'canteen', action: 'eat', label: `去${canteenTag}补充蛋白` },
      afternoon_study: { zone: 'library', action: 'study', label: '图书馆自习复习' },
      evening_life:    { zone: 'sports', action: 'walk', label: '傍晚五公里配速跑' },
      night_class:     { zone: 'sports', action: 'walk', label: '操场夜跑拉伸' },
      night_rest:      { zone: 'dorm', action: 'walk', label: `回${dormTag}休息` },
    };
  }
  return {
    morning_commute: { zone: 'canteen', action: 'walk', label: `去${canteenTag}吃早饭赶早八` },
    morning_class:   { zone: 'teaching', action: 'class', label: '修远/明远区上课' },
    lunch_break:     { zone: 'canteen', action: 'eat', label: `去${canteenTag}干饭` },
    afternoon_study: { zone: personaType === 'postgrad_lab' ? 'library' : 'teaching', action: 'study', label: '自习与实验研讨' },
    evening_life:    { zone: personaType === 'couple_student' ? 'lake' : 'commercial', action: 'discuss', label: '湖边与 1951 散步' },
    night_class:     { zone: 'library', action: 'study', label: '晚课与图书馆刷题' },
    night_rest:      { zone: 'dorm', action: 'walk', label: `返回${dormTag}` },
  };
}

export function createNpcPersistentProfile(role, rng, index = 0, homeAnchor = null) {
  const base = getNpcProfile(role, rng, index);
  const dormTag = DORM_TAGS[(index * 3) % DORM_TAGS.length];
  const canteenTag = CANTEEN_TAGS[(index * 5) % CANTEEN_TAGS.length];
  const schedule = buildScheduleForPersona(base.personaType, canteenTag, dormTag);
  return {
    ...base,
    dormTag,
    canteenTag,
    homeAnchor: homeAnchor ? { x: homeAnchor.x, y: homeAnchor.y } : null,
    schedule,
  };
}

const SQUAD_CHAINS = [
  ['今晚吃什么呀？', '树蕙园二楼中炒部！', '我举手附议，走起！', '再带杯冰峰～'],
  ['这节课终于熬完了…', '刚才我笔记漏了两页。', '回宿舍我拍给你看！', '顺便去 1951 买面包？'],
  ['采芹苑夜市开了吗？', '早就开了，排队呢！', '冲冲冲，去晚没肉夹馍了！'],
  ['要不要去打会儿球？', '我换完鞋就来！', '体育场东门集合！'],
  ['明天早八怎么起…', '定五个闹钟轮流轰炸。', '不如早点睡喝杯牛奶。'],
  ['你看明远湖折廊那儿！', '新修的台阶好方便呀。', '走，去创客咖啡坐会儿！'],
];

function pick(list, rng, offset = 0) {
  if (!list?.length) return '';
  return list[(Math.floor(rng() * list.length) + Math.abs(offset)) % list.length];
}

const STUDENT_PERSONAS = ['freshman_stem', 'senior_grad', 'postgrad_lab'];
const UNDERGRAD_GRADES = ['大一', '大二', '大三', '大四'];
const PERSONA_GRADES = {
  freshman_stem: ['大一', '大二'],
  senior_grad: ['大四'],
  postgrad_lab: ['研一', '研二'],
  professor: ['教师'],
  cafe_barista: ['店员'],
  dorm_warden: ['宿管'],
  shuttle_driver: ['司机'],
};
const STUDENT_ACTIVITIES = {
  '大一': ['赶早八高数课', '参加社团活动', '背四级单词'],
  '大二': ['复习大物实验', '图书馆听网课', '社团招新筹备'],
  '大四': ['修改毕业设计', '改毕业论文', '准备毕业答辩', '拍校园毕业照'],
  '研一': ['参加课题组讨论', '查阅研究文献', '整理实验记录'],
  '研二': ['准备开题答辩', '撰写论文', '分析实验数据'],
};

function personaGrade(personaType, index = 0) {
  const grades = PERSONA_GRADES[personaType] ?? UNDERGRAD_GRADES;
  return grades[index % grades.length];
}

// 短档案和持久档案共用同一套身份，不能再按序号独立轮换人设、年级和学院。
export function getNpcProfile(role, rng, index = 0) {
  const college = COLLEGES[index % COLLEGES.length];
  const personaType = ROLE_TO_PERSONA[role] ?? STUDENT_PERSONAS[index % STUDENT_PERSONAS.length];
  const grade = personaGrade(personaType, index);
  const sur = CN_SURNAMES[index % CN_SURNAMES.length];
  const given = CN_GIVEN[(index * 3) % CN_GIVEN.length];
  const profile = (name, roleBadge, activity) => ({ personaType, college, grade, name, roleBadge, activity });
  switch (personaType) {
    case 'professor': return profile(`${sur}老师`, `${college} · 教师`, '授课与教研');
    case 'intl_student': {
      const p = INTL_PROFILES[index % INTL_PROFILES.length];
      return profile(p.name, `${grade} · ${p.country}`, '校园交流与学习');
    }
    case 'cafe_barista': return profile('咖啡师 · 林安', '明远创客咖啡', '手冲咖啡');
    case 'dorm_warden': return profile('宿管阿姨', '鸿渐园 21 号公寓', '门厅值班');
    case 'shuttle_driver': return profile(`${sur}师傅`, '校园通勤车司机', '驾驶校园通勤车');
    case 'couple_student': return profile(`${sur}${given}`, `${grade} · 校园情侣`, '并肩散步');
    case 'athlete_runner': return profile(`${sur}${given}`, `${grade} · 运动健将`, '操场慢跑锻炼');
    case 'commuter_cyclist': return profile(`${sur}${given}`, `${grade} · 骑行通勤`, '骑车赶课');
    case 'foodie_squad': return profile(`${sur}${given}`, `${grade} · 干饭小队`, '结伴去食堂');
    default: {
      const activities = STUDENT_ACTIVITIES[grade];
      return profile(`${sur}${given}`, `${grade} · ${college}`, activities[Math.floor(index / 3) % activities.length]);
    }
  }
}

const LUCKIN_LINES = [
  '欢迎来瑞幸咖啡！今天想试试生椰拿铁吗？',
  '喜欢果香的话，可以试试橙 C 美式。',
  '取餐台在右手边，窗边还有空位，坐一会儿吧。',
];

export function getNpcDialogue(npc, context = {}) {
  if (npc.topic === 'luckin') return LUCKIN_LINES[(npc.lineOffset ?? 0) % LUCKIN_LINES.length];
  const rng = () => ((Math.sin(((npc.lineOffset ?? 0) + 1) * 12.9898 + (npc.seed ?? 1) * 78.233) * 43758.5453) % 1 + 1) % 1;
  const { timeOfDay = 'day', weather = 'clear', clockMinutes = null } = context;

  // 维护每名 NPC 的已说台词去重集，保证多轮对话连贯且不逐字重复
  if (!npc.usedLineIds) npc.usedLineIds = new Set();
  const personaType = npc.profile?.personaType ?? ROLE_TO_PERSONA[npc.role] ?? 'freshman_stem';
  const grade = npc.profile?.grade ?? personaGrade(personaType);
  const format = line => line.replace(/\{college\}/g, npc.profile?.college || COLLEGES[0])
    .replace(/\{grade\}/g, grade);

  // 1) 专属场景身份（咖啡师/宿管/授课教授）及全部 12 类人设优先走多轮连贯对话链
  if (npc.isLecturer) {
    const line = pick(ROLE_DIALOGUES.lecture_prof, rng, npc.lineOffset ?? 0);
    npc.usedLineIds.add(`lec|${line}`);
    return format(line);
  }

  const chains = PERSONA_CHAINS[personaType];
  if (Array.isArray(chains) && chains.length > 0 && npc._interactiveTurn) {
    // 若正在一条连贯链中途，继续推进下一轮
    if (Number.isInteger(npc.activeChainIdx) && Number.isInteger(npc.activeChainStep)) {
      const activeChain = chains[npc.activeChainIdx];
      if (activeChain && npc.activeChainStep < activeChain.length) {
        const line = activeChain[npc.activeChainStep];
        const lid = `${personaType}|c${npc.activeChainIdx}|s${npc.activeChainStep}`;
        npc.usedLineIds.add(lid);
        npc.activeChainStep += 1;
        if (npc.activeChainStep >= activeChain.length) {
          npc.activeChainIdx = null;
          npc.activeChainStep = 0;
        }
        return format(line);
      }
    }

    // 挑选一条尚未完整说过的连贯链启动
    const startChainIdx = Math.abs((npc.seed ?? 0) + (npc.lineOffset ?? 0)) % chains.length;
    for (let k = 0; k < chains.length; k++) {
      const ci = (startChainIdx + k) % chains.length;
      const lid0 = `${personaType}|c${ci}|s0`;
      if (!npc.usedLineIds.has(lid0)) {
        npc.activeChainIdx = ci;
        npc.activeChainStep = 1;
        npc.usedLineIds.add(lid0);
        return format(chains[ci][0]);
      }
    }
  }

  // 2) 构造候选用语池（融合时段/天气实时感 + 角色池 + 地点主题池），优先返回未说过的台词
  const candidates = [];
  if (weather === 'rain' || weather === 'snow') {
    for (const t of TIME_LINES[weather]) candidates.push({ id: `w|${weather}|${t}`, text: t });
  }
  const effectiveTime = (timeOfDay === 'sunset' || timeOfDay === 'dusk' || timeOfDay === 'night')
    ? timeOfDay
    : (Number.isFinite(clockMinutes) && (clockMinutes >= 1200 || clockMinutes < 360) ? 'night' : null);
  if (effectiveTime && TIME_LINES[effectiveTime]) {
    for (const t of TIME_LINES[effectiveTime]) candidates.push({ id: `t|${effectiveTime}|${t}`, text: t });
  }
  const rolePool = ROLE_DIALOGUES[npc.role];
  if (rolePool) {
    for (const t of rolePool) candidates.push({ id: `r|${npc.role}|${t}`, text: t });
  }
  if (chains) {
    for (let ci = 0; ci < chains.length; ci++) {
      for (let si = 0; si < chains[ci].length; si++) {
        candidates.push({ id: `${personaType}|c${ci}|s${si}`, text: chains[ci][si] });
      }
    }
  }
  const topicPool = TOPIC_DIALOGUES[npc.topic] ?? TOPIC_DIALOGUES.general;
  // 地点话题以学生视角写成，教职工只说本职和通用时间、天气台词。
  if (UNDERGRAD_GRADES.includes(grade) || grade === '研一' || grade === '研二') {
    for (const t of topicPool) candidates.push({ id: `p|${npc.topic}|${t}`, text: t });
  }

  if (candidates.length > 0) {
    const fresh = candidates.filter(c => !npc.usedLineIds.has(c.id));
    const pool = fresh.length ? fresh : candidates;
    if (!fresh.length) npc.usedLineIds.clear();
    const chosen = pool[(Math.floor(rng() * pool.length) + Math.abs(npc.lineOffset ?? 0)) % pool.length];
    npc.usedLineIds.add(chosen.id);
    return format(chosen.text);
  }

  return format(pick(topicPool, rng, npc.lineOffset ?? 0));
}

export function getSquadChain(rng) {
  return SQUAD_CHAINS[Math.floor(rng() * SQUAD_CHAINS.length)];
}

export function getBumpLine(role, rng) {
  const pool = BUMP_LINES[role] ?? BUMP_LINES.student;
  return pool[Math.floor(rng() * pool.length)];
}

/**
 * Round 6 (R6-EX1)：覆盖自行车 / 电动车 / 小轿车 / 小白通勤车 4 类载具的 7 阶段深度沉浸抢车对话池。
 * 阶段：yell（被拽下车）→ chase（起跑追车）→ closing_in（逼近警告）→ reclaim_player（夺回并拽玩家下车）
 *      / reclaim_empty（追回空车）→ exhausted（追累蹲喘）→ giveup（放弃吐槽）
 */
export const HIJACK_DIALOGUES = Object.freeze({
  bicycle: {
    yell: [
      '哎！我刚扫码扣完一块五的{name}！你干嘛拽我！',
      '喂！别骑我单车走啊，前面车篮里还躺着我的笔记本呢！',
      '同学你怎么直接抢车啊！我马上迟到早八点名了！',
      '卧槽！我刚把车座调到最舒服的高度，你别抢啊！',
      '哎呦摔死我了！光天化日在渭水抢 7MA 啊？！',
    ],
    chase: [
      '站住！把我的{name}还给我！我还在计费呢！',
      '别往修远那边蹬了！你骑走我一会儿怎么还车落锁啊！',
      '喂！停下来！车篮里还有我刚在树蕙园买的煎饼果子！',
      '大哥你慢点蹬！我这单车链条刚修好，别给我蹬掉了！',
      '等等！你扫码了没有就骑走，扣的可是我微信余额啊！',
      '别跑！这辆 7MA 刹车有点软，拐弯慢点别撞花坛！',
    ],
    closing_in: [
      '嘿嘿追上你了！就剩两米，看你还往哪儿蹬！',
      '我摸到你后车架了！快给我乖乖停下来！',
      '早八体测一千米满分不是白练的，抓到你车尾了！',
      '别想拐弯甩掉我，再蹬两脚我就把你拽下来！',
      '小样儿腿短蹬不快吧？我马上把车抢回来！',
    ],
    reclaim_player: [
      '下来吧你！真当长大体测白跑了？这车我骑走了！',
      '哈哈抓住了吧！想白嫖我扫码的{name}，没门儿！',
      '下去自己走回鸿渐园吧！车篮里的作业本幸好还在！',
      '让你抢我早八战车！这回轮到你迈开两条腿追我咯！',
      '切，蹬得还没我跑得快！下回自己扫码去，拜拜啦您！',
    ],
    reclaim_empty: [
      '呼，总算把{name}追回来了！还好没给我扔进明远湖！',
      '哼，算你跑得快弃车了！我得赶紧骑去教室赶早八！',
      '吓死我了，车篮里的笔记本和水杯居然都还在，虚惊一场！',
      '终于抢回我的小蓝车了，下次锁车前绝不松手！',
      '切，偷骑完扔路边就跑？幸好我追得快，继续赶路！',
    ],
    exhausted: [
      '呼…呼…两条腿真追不上两个轮子…车篮里的作业千万别弄丢了…',
      '喘死了…呼…算了算了，我掏手机看看能不能远程锁车…',
      '呼…呼…早知道刚才不骑共享单车改走路了，腿都跑酸了…',
      '呼…跑不动了…大哥你骑完记得停路边，别扔明远湖里啊…',
      '呼…肺都要炸了…这块钱就当请你骑了，记得帮我把锁关上…',
    ],
    giveup: [
      '行吧行吧，回头再扫一辆 7MA 算了…',
      '算了不追了，走去教室还能赶上第二节课…',
      '唉，歇口气，反正等会单车停下会自动归位…',
      '服了，今天出门没看黄历，走着去图书馆吧…',
      '算了算了，腿都软了，明天一定练好折返跑…',
    ],
  },
  ebike: {
    yell: [
      '哎！我刚充满电的{name}！别拧电门啊！',
      '喂！我的{name}！钥匙和头盔都还没拿呢！',
      '同学别骑我电动车走啊！座桶里有我刚买的充电器！',
      '卧槽！你连人带盔一起薅下来？那是我花大半个月生活费买的！',
      '哎呀！小心电门窜出去！我的{name}刚贴完校园通行码！',
    ],
    chase: [
      '别拧满电门啊！我的{name}！限速 25 你别给我飙飞了！',
      '站住！我下午还要骑它去修远实验室交课程设计呢！',
      '喂！至少把头盔和钥匙还给我啊，没有头盔保安要拦的！',
      '你别飙那么快！满格电给我造空了晚上我推回 21 号楼啊！',
      '快停下！我座桶里还放着两本借的图书馆专业书呢！',
      '大哥行行好！这车是我从南门一路推去修的，别再摔了！',
    ],
    closing_in: [
      '拐弯减速了吧！马上追上你了，把电门给我松开！',
      '抓到后尾箱了！这回看你还怎么拧电门跑！',
      '我就知道你不敢在校内飙太快，手已经搭上车把了！',
      '站住别动！马上就能把我的{name}夺回来了！',
      '别想甩尾！就差一步，准备给我下车吧！',
    ],
    reclaim_player: [
      '给我下来！敢抢我的{name}，钥匙拔下来还想跑？',
      '哈哈追上了吧！让你尝尝被反拽下车的滋味！',
      '电门拧得挺欢啊？下去走路吧，我头盔差点让你颠飞了！',
      '幸好没跑远！这下把{name}抢回来了，顺手看看掉没掉漆！',
      '兄弟胆子挺肥啊，敢抢我刚充满电的座驾，走路回宿舍反省吧！',
    ],
    reclaim_empty: [
      '呼——总算把我的{name}追回来了！电量居然还有四格！',
      '算你识相扔下车跑了，让我检查下后视镜有没有蹭花…',
      '还好追上了，座桶里的充电器和头盔一样没少！',
      '我的宝贝{name}终于回到手里，赶紧锁好走人！',
      '虚惊一场！以后停车下脚撑第一时间就得把钥匙拔兜里！',
    ],
    exhausted: [
      '呼…呼…电门一拧根本追不上…求你别把电给我造光了…',
      '喘不动了…呼…我的{name}刚花大半个月生活费买的，别摔着啊…',
      '呼…呼…跑得肺都炸了…座桶里的实验报告千万别给我扔了…',
      '呼…追不上了…早知道刚才下车先把遥控防盗锁按了…',
      '呼…腿灌铅了一样…大哥开慢点，前面路口有减速带啊…',
    ],
    giveup: [
      '算了算了，歇会打开定位 App 看看车停哪儿去了…',
      '不追了，希望他骑一圈老老实实给我停回原处…',
      '唉，今天只能步行回宿舍充电了，明天一定买个大 U 型锁…',
      '歇口气吧，等他停稳我就去保卫处调监控找车…',
      '算了，腿抽筋了，先去滋兰苑买瓶冰水缓一缓…',
    ],
  },
  car: {
    yell: [
      '喂！你拉开车门拽我干嘛！我的{name}！',
      '哎！别动我方向盘！行车记录仪全拍得清清楚楚！',
      '同学你疯啦！这辆{name}我刚打完蜡洗完车！',
      '卧槽！你真把渭水当洛圣都了？！光天化日拉门抢车！',
      '哎呦我胳膊！快放手！这车还连着我手机蓝牙钥匙呢！',
    ],
    chase: [
      '站住！把我的{name}停下来！校内限速 30 啊！',
      '别深踩油门啊！教学楼门口学生多，千万别蹭着车漆！',
      '喂！我手机、校园卡和科研 U 盘全在中控台上呢！',
      '快靠边停车！你真当彩虹桥是秋名山赛道啊？！',
      '保卫处！有人在渭水大道抢我的{name}啦！快拦住他！',
      '别乱打方向盘！轮毂剐了路缘石修一次好几千呢！',
    ],
    closing_in: [
      '堵住了吧！这回看你还往哪儿开，我摸到门把手了！',
      '车速慢下来了！快给我打开车门滚下来！',
      '嘿，校园路窄跑不快吧？我这就把门拉开拽你出来！',
      '抓到你了！敢开我的{name}，马上让你原地交出驾驶位！',
      '别想挂倒挡！我已经冲到主驾门边了，给我下来！',
    ],
    reclaim_player: [
      '给我出来！真以为拽我一次就能把{name}开走？！',
      '下来吧你！行车记录仪全存证了，乖乖走路回宿舍！',
      '呼！可算把我的{name}抢回来了！中控台的 U 盘差点飞出去！',
      '敢在长安大学抢我车？这回让你也尝尝摔地上的滋味！',
      '车门关好上锁！下次敢碰我方向盘直接送你去保卫处喝茶！',
    ],
    reclaim_empty: [
      '谢天谢地！总算把{name}追回来了，赶紧看看车漆有没有划痕…',
      '算那小子跑得快，幸好没给我开进花坛，钥匙还在车里！',
      '呼…心脏都快跳出来了，我的{name}总算物归原主！',
      '吓死人了，居然真有人在校园里抢车，赶紧锁门回办公楼！',
      '车停这儿人跑了？行，我先开走，回去就把哨兵模式打开！',
    ],
    exhausted: [
      '呼…呼…两条腿哪追得上四个轮子…求你慢点开别蹭了{name}的车漆啊…',
      '喘死了…呼…行车记录仪已经全录下来了，你记得停回停车位啊…',
      '呼…呼…跑不动了…这可是{name}啊，千万别往花坛里开！',
      '呼…肺要炸了…车里中控台还放着我的工作资料呢！',
      '呼…跑得嗓子冒烟了…大哥开一圈过过瘾赶紧还回来吧…',
    ],
    giveup: [
      '完了完了，这回回办公楼只能靠双腿走了…',
      '算了不追了，等会儿让保卫处全校广播喊他把车开回来…',
      '歇够了，但愿我的{name}完好无损自动归位…',
      '唉，腿都跑软了，先站路边缓两分钟再打电话吧…',
      '这届同学真是精力旺盛，我先走回停车场等等看…',
    ],
  },
  shuttle: {
    yell: [
      '哎！同学不能乱开小白车啊！快把方向盘松开！',
      '喂！我是当班司机师傅！这车还要跑环校早八线呢！',
      '同学别闹！后头采芹苑站点几十号人还在等小白呢！',
      '哎呦我老腰！哪有乘客把公交司机拽下来自己开的呀！',
      '停手停手！那是学校通勤公车，没考校内驾照可不能乱开！',
    ],
    chase: [
      '快把{name}停下来！全校环线班次全乱套啦！',
      '同学别乱拐弯！调度室大屏都在叮咚响，赶紧靠边停！',
      '慢点开！那是学校公车，千万别开上草坪和台阶啊！',
      '站住！逸夫图书馆门口还有一排同学举着校园卡等坐车呢！',
      '小伙子听劝！你要想体验当司机考完试来报名，别半路抢车啊！',
      '喂！转弯记得打灯慢行！车顶空调别蹭到树枝啦！',
    ],
    closing_in: [
      '哈哈你倒车慢了吧！老师傅我追上来了，快靠边交出驾驶位！',
      '手已经搭上驾驶门了！同学玩够了没，快下来让师傅开！',
      '跑得过我这把老骨头吗？马上就能把小白车接管回来了！',
      '别想踩电门了！我就在你车门旁边，赶紧停下！',
      '抓到你了！看我今天不把小白方向盘亲手夺回来！',
    ],
    reclaim_player: [
      '同学玩够了就下去吧！小白车还得赶紧回环线拉早八同学呢！',
      '哈哈，姜还是老的辣！快下车，看师傅给你演示什么叫稳如老狗！',
      '方向盘归位！下回想坐小白排队刷卡就行，别再客串抢车啦！',
      '总算把{name}抢回来了！调度室放心，我这就回到正常环线！',
      '小伙子身手不错，不过小白车还是得老司机来掌舵，先走一步咯！',
    ],
    reclaim_empty: [
      '呼——还好同学下车停稳了！我赶紧上车回归环校路线！',
      '虚惊一场！小白车完好无损，赶紧去下一站接候车的同学们！',
      '这孩子开完停路边就跑了，算他还有点良心没撞坏，出发回线！',
      '总算追回{name}了，调度室别急，马上恢复正常发车间隔！',
      '擦擦汗坐回驾驶位，这趟班次可算是保住了！',
    ],
    exhausted: [
      '呼…呼…老腰都快跑断了…你可千万别把小白开进明远湖啊…',
      '喘不动了…呼…这下车开去哪儿我都看不见了，调度室要问责咯…',
      '呼…呼…同学过过瘾就靠边停吧，后头采芹苑还有同学等坐车呢…',
      '呼…真追不上年轻人了…开小白记得靠站停稳礼让行人啊！',
      '呼…跑得气都接不上了…你要真想当司机，好歹去站点顺路拉拉同学吧！',
    ],
    giveup: [
      '算了先喘口气，等他下车停稳小白就会自己归位回环线了…',
      '歇够了，我先给调度室打个电话报备一下临时换班…',
      '唉，这届长大学生真能折腾，我去前头站点等着接应吧…',
      '跑不动咯，希望他开着小白别忘顺路把等车同学送到图书馆…',
      '服了服了，我先在阴凉处喝口茶歇会儿…',
    ],
  },
});

export function pickHijackLine(category, stage, vehicleName, rng = Math.random, usedSet = null) {
  const bank = HIJACK_DIALOGUES[category] ?? HIJACK_DIALOGUES.bicycle;
  const list = bank[stage] ?? bank.exhausted ?? [];
  if (!list.length) return '';
  let candidates = list;
  if (usedSet && list.length > 1) {
    const fresh = list.filter(t => !usedSet.has(`${category}|${stage}|${t}`));
    if (fresh.length) candidates = fresh;
  }
  const tpl = candidates[Math.floor(rng() * candidates.length)] ?? list[0];
  if (usedSet) usedSet.add(`${category}|${stage}|${tpl}`);
  return tpl.replace(/\{name\}/g, vehicleName || '车');
}

/** Round 6 (R6-EX5)：玩家客串小白司机到站拉客/送客的同学对话。 */
export const SHUTTLE_COS_BOARD_LINES = Object.freeze([
  '哇，今天小白司机换同学来开了？去下一站带我一程！',
  '师傅开稳点呀，我还要赶去修远楼上早八呢！',
  '上车上车！这代班司机制服穿得还挺像那么回事儿～',
  '谢谢同学捎一脚！从这儿走去图书馆腿都要断了！',
  '哇还有空座！快发车吧代班司机师傅！',
  '滴——学生卡！师傅下一站记得停稳点哦～',
]);

export const SHUTTLE_COS_ALIGHT_LINES = Object.freeze([
  '谢谢代班司机同学！{stop}到了，开得挺稳呀！',
  '{stop}到站啦！给同学司机打个五星好评～',
  '拜拜师傅！比我自己蹬 7MA 轻松多了！',
  '多谢捎一程，我在{stop}下车去干饭啦！',
  '哇准点到达{stop}，辛苦代班师傅啦！',
]);

/** 统计全部独立台词总量（供单测验证 >300 条）。 */
export function countTotalDialogueLines() {
  let n = 0;
  for (const list of Object.values(TOPIC_DIALOGUES)) n += list.length;
  for (const list of Object.values(ROLE_DIALOGUES)) n += list.length;
  for (const list of Object.values(TIME_LINES)) n += list.length;
  for (const list of Object.values(BUMP_LINES)) n += list.length;
  for (const chain of SQUAD_CHAINS) n += chain.length;
  for (const chains of Object.values(PERSONA_CHAINS)) {
    for (const c of chains) n += c.length;
  }
  return n;
}
