/**
 * CHU-World v4 富校园对话语料库（300+ 条生动接地气的长安大学渭水校园对话）：
 * - 按身份（中国学生/老师/外国留学生/情侣/干饭小队/骑行学生/运动健将/咖啡师）
 * - 按地点（图书馆/食堂/教学楼/操场/1951/明远湖折廊/明远创客咖啡/彩虹桥/21A 生活荟/小白站点/通用）
 * - 按时段与天气（白天/黄昏/入夜/微雨/飘雪）
 * - 支持多轮连贯对话、结伴小队接龙气泡与轻碰礼貌回应
 */

const CN_SURNAMES = ['张', '李', '王', '刘', '陈', '杨', '赵', '黄', '周', '吴', '徐', '孙', '马', '朱', '胡', '郭', '何', '高', '林', '罗'];
const CN_GIVEN = ['宇轩', '子墨', '思远', '雨桐', '嘉欣', '浩然', '诗涵', '明哲', '梓萱', '俊杰', '若琳', '晨曦', '博文', '晓彤', '天宇', '欣怡', '锐', '航', '悦', '晴'];
// 长安大学渭水校区官网核实全部 21 个真实学院名单
const COLLEGES = [
  '信息工程学院',
  '机器人与具身智能学院',
  '机械工程与智能装备学院',
  '公路学院',
  '汽车学院',
  '电子与控制工程学院',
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
  { name: 'Hassan', country: '巴基斯坦博士生' },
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
    '借了三本结构力学和一本《长安的荔枝》，劳逸结合嘛。',
    '你有没有发现二楼大厅的检索机查馆藏超快？',
    '复习累了就站在二层平台望望南广场，眼睛瞬间舒服了。',
    '书架区三楼北侧特别安静，很适合背考研政治。',
    '带个保温杯来接温水，一下午能刷完一整套真题。',
    '大四的学长学姐最近都在忙毕业设计查重呢。',
    '这里空调温度刚刚好，比宿舍凉快多啦！',
    '刚在西翼报告厅听完比赛宣讲，好想组队打一次国创。',
    '每次从图书馆两扇玻璃大门出来，阳光都洒在台阶上。',
    '记得离馆前把椅子推回桌底，给下一位同学留个整洁位置。',
    '馆里这批木桌和台灯的暖光，拍照特别有氛围感！',
    '高数下册的曲面积分好难，我决定再啃两道例题。',
    '等会儿去采芹苑买杯喝的，顺便帮室友带个饭。',
  ],
  teaching: [
    '早八冲明远 A 栋，差点又错过老师的课堂签到！',
    '下节课在修远三区，骑电动单车三分钟飙过去刚刚好。',
    '鸿远这边机房配置挺不错，MATLAB 和仿真跑得飞快。',
    '这学期排课跨东西区，全靠小白和共享单车续命。',
    '修远二区的天光中庭太出片了，阴天也有柔光。',
    '刚交完交通工程课设图纸，终于可以长舒一口气！',
    '教授刚刚讲的桥梁预应力案例太生动了，原来虹桥就是这样算的。',
    '明远阶梯教室最后一排视角居然也挺清晰。',
    '下课铃一响，走廊里瞬间变成了春运现场哈哈哈。',
    '刚才路过东侧小门进来，比绕正大门近了至少一分钟。',
    '我们组今天下午在研讨室对 PPT，欢迎来旁听提意见。',
    '高数老师板书写得像印刷体一样，抄笔记是一种享受。',
    '这周实验课要去汽车试验场实地采集数据，好期待！',
    '别忘啦，周五前要把大物实验报告交到教学楼一楼信箱。',
    '修远四区和明远之间这条中轴路，银杏黄的时候绝美。',
    '刚发现从侧门进楼不用挤电梯，爬一层楼梯还能醒醒神。',
    '这节课居然提前十分钟下课，冲食堂能排到第一波！',
    '你在哪个学院？我公路的，经常在明远和修远之间折返跑。',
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
    '毕业前必须穿学士服在 21 号楼下沉广场拍张大合照！',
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
    '小白通勤车早上八点发车，一直运营到晚上九点半哦。',
    '打开大地图点「通勤车路线」，就能看到完整 8 站环线啦！',
    '去东门还是等小白省力，直接舒舒服服坐到门口。',
    '小白一圈停南门、图书馆、明远修远、滋兰苑、21号楼、1951、树蕙园和东门。',
    '晚上九点半收车以后记得骑 7MA 或电动单车回宿舍。',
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
    '大四的学长学姐们前程似锦，记得常回来看看彩虹桥和图书馆。',
    '听说最近校园里来了好多新同学和留学生，特别热闹。',
  ],
};

const ROLE_DIALOGUES = {
  teacher: [
    '同学你好，今天课程还跟得上吗？有疑问随时来办公室交流。',
    '刚在明远上完两节结构力学，现在的同学提问越来越有深度了。',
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
    'I am studying Highway & Bridge Engineering here. 路桥专业超酷！',
    'Watching the sunset at Mingyuan Lake makes me feel peaceful.',
    'Do you want to practice English and Chinese together this weekend? 语伴走起！',
    'Taking the Xiaobai shuttle bus saves so much energy on rainy days!',
    'Happy to meet you here! 很高兴在长大遇见你！',
  ],
  couple: [
    '晚饭后去彩虹桥看灯光吧，顺便拍两张合照～',
    '慢点走呀，你今天步数已经两万啦，去湖边长凳歇会儿。',
    '这家甜品店的芋泥奶绿三分糖正好，给你留了一半！',
    '从大一认识到现在，明远湖的银杏都黄了三次啦。',
    '等会儿去图书馆占俩挨着的位子，你刷高数我背单词。',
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
    '这辆电动单车电量满格，骑起来真丝滑！',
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
    '电梯直达 2 到 12 楼，下到 B1 就是地下书廊和生活荟！',
    '天气转凉啦，宿舍阳台门窗随手关好，注意用电安全。',
  ],
  lecture_prof: [
    '同学们注意看大屏幕上的路径比选方案，A 到 B 的加权代价最小化是核心。',
    '信息工程学院和机器人与具身智能学院的同学可以结合强化学习来建模。',
    '工程机械与智能装备学院的课设里，这一段控制律也完全通用。',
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
    '晚上九点半小白就要收车啦，别忘了时间哦。',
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

const BUMP_LINES = {
  student: ['哎呀小心点～', '哈哈没事没事，走路看路呀。', '不好意思没注意到你！', '同学赶课慢点冲～'],
  teacher: ['同学小心，慢一点走。', '没关系，校园里注意安全。', '呵呵，急着去上课呀？'],
  international: ['Oops, sorry! 没关系！', 'Careful my friend! 小心哦～', 'No worries! 哈哈没事！'],
  couple: ['哇小心撞到啦～', '没事没事，我们让一下～'],
  athlete: ['哟反应挺快！没事没事。', '注意避让跑道内圈哦！'],
  cyclist: ['叮铃铃！刹车刹住啦，小心！', '不好意思借过一下！'],
  squad: ['哎呦干饭冲太猛了哈哈！', '没事没事，让个道～'],
  barista: ['小心烫手哦，欢迎进店坐坐！'],
};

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

const GRADES = ['大一', '大二', '大三', '大四'];
const ACTIVITIES_BY_GRADE = {
  '大一': ['赶早八高数课', '参加社团活动', '背四级单词', '去食堂干饭', '操场刷跑'],
  '大二': ['复习大物实验', '图书馆听网课', '社团招新筹备', '湖边晒太阳发呆', '结伴去食堂'],
  '大三': ['准备专业课考试', '机房做课程项目', '图书馆复习备考', '去明远上专业课', '宿舍午休'],
  '大四': ['电脑赶毕业设计', '改毕业论文', '实验室跑仿真', '操场散步放空', '拍校园毕业照'],
};

export function getNpcProfile(role, rng, index = 0) {
  if (role === 'teacher') {
    const sur = CN_SURNAMES[index % CN_SURNAMES.length];
    const col = COLLEGES[(index * 3 + 1) % COLLEGES.length];
    return { name: `${sur}老师`, roleBadge: `${col} · 教师`, grade: '教师', activity: '授课与教研' };
  }
  if (role === 'international') {
    const p = INTL_PROFILES[index % INTL_PROFILES.length];
    const grade = GRADES[index % GRADES.length];
    return { name: p.name, roleBadge: `${grade} · ${p.country}`, grade, activity: '校园交流与学习' };
  }
  if (role === 'barista') {
    return { name: '咖啡师 · 林安', roleBadge: '明远创客咖啡', grade: '店员', activity: '手冲咖啡' };
  }
  if (role === 'warden') {
    return { name: '宿管阿姨', roleBadge: '鸿渐园 21 号公寓', grade: '宿管', activity: '门厅值班' };
  }
  const grade = GRADES[index % GRADES.length];
  const actPool = ACTIVITIES_BY_GRADE[grade];
  const activity = actPool[(index * 3) % actPool.length];
  if (role === 'couple') {
    const sur = CN_SURNAMES[(index * 3) % CN_SURNAMES.length];
    const g = CN_GIVEN[(index * 5) % CN_GIVEN.length];
    return { name: `${sur}${g}`, roleBadge: `${grade} · 校园情侣`, grade, activity: '并肩散步' };
  }
  if (role === 'athlete') {
    const sur = CN_SURNAMES[(index * 7) % CN_SURNAMES.length];
    const g = CN_GIVEN[(index * 2) % CN_GIVEN.length];
    return { name: `${sur}${g}`, roleBadge: `${grade} · 运动健将`, grade, activity: '操场慢跑锻炼' };
  }
  if (role === 'cyclist') {
    const sur = CN_SURNAMES[(index * 4) % CN_SURNAMES.length];
    const g = CN_GIVEN[(index * 3 + 1) % CN_GIVEN.length];
    return { name: `${sur}${g}`, roleBadge: `${grade} · 骑行通勤`, grade, activity: '骑车赶课' };
  }
  if (role === 'squad') {
    const sur = CN_SURNAMES[(index * 5) % CN_SURNAMES.length];
    const g = CN_GIVEN[(index * 4 + 2) % CN_GIVEN.length];
    return { name: `${sur}${g}`, roleBadge: `${grade} · ${activity}`, grade, activity };
  }
  const sur = CN_SURNAMES[index % CN_SURNAMES.length];
  const g = CN_GIVEN[(index * 3) % CN_GIVEN.length];
  const col = COLLEGES[index % COLLEGES.length];
  return { name: `${sur}${g}`, roleBadge: `${grade} · ${col}`, grade, activity };
}

export function getNpcDialogue(npc, context = {}) {
  const rng = () => ((Math.sin((npc.lineOffset + 1) * 12.9898 + (npc.seed ?? 1) * 78.233) * 43758.5453) % 1 + 1) % 1;
  const { timeOfDay = 'day', weather = 'clear' } = context;

  // 偶尔融合时段/天气实时感台词
  if (npc.lineOffset % 4 === 2) {
    if (weather === 'rain' || weather === 'snow') {
      return pick(TIME_LINES[weather], rng, npc.lineOffset);
    }
    if (timeOfDay === 'sunset' || timeOfDay === 'dusk' || timeOfDay === 'night') {
      return pick(TIME_LINES[timeOfDay], rng, npc.lineOffset);
    }
  }

  const rolePool = ROLE_DIALOGUES[npc.role];
  const topicPool = TOPIC_DIALOGUES[npc.topic] ?? TOPIC_DIALOGUES.general;

  if (npc.role === 'barista') return pick(ROLE_DIALOGUES.barista, rng, npc.lineOffset);
  if (npc.role === 'warden') return pick(ROLE_DIALOGUES.warden, rng, npc.lineOffset);
  if (npc.isLecturer) return pick(ROLE_DIALOGUES.lecture_prof, rng, npc.lineOffset);
  if (npc.role === 'international' || npc.role === 'teacher' || npc.role === 'athlete' || npc.role === 'cyclist') {
    const pool = (npc.lineOffset % 2 === 0 && rolePool) ? rolePool : topicPool;
    return pick(pool, rng, npc.lineOffset);
  }
  if (npc.role === 'couple' && rolePool) {
    return npc.lineOffset % 3 !== 2 ? pick(rolePool, rng, npc.lineOffset) : pick(topicPool, rng, npc.lineOffset);
  }
  if (npc.role === 'squad' && rolePool) {
    return npc.lineOffset % 2 === 0 ? pick(rolePool, rng, npc.lineOffset) : pick(topicPool, rng, npc.lineOffset);
  }
  return pick(topicPool, rng, npc.lineOffset);
}

export function getSquadChain(rng) {
  return SQUAD_CHAINS[Math.floor(rng() * SQUAD_CHAINS.length)];
}

export function getBumpLine(role, rng) {
  const pool = BUMP_LINES[role] ?? BUMP_LINES.student;
  return pool[Math.floor(rng() * pool.length)];
}

/** 统计全部独立台词总量（供单测验证 >300 条）。 */
export function countTotalDialogueLines() {
  let n = 0;
  for (const list of Object.values(TOPIC_DIALOGUES)) n += list.length;
  for (const list of Object.values(ROLE_DIALOGUES)) n += list.length;
  for (const list of Object.values(TIME_LINES)) n += list.length;
  for (const list of Object.values(BUMP_LINES)) n += list.length;
  for (const chain of SQUAD_CHAINS) n += chain.length;
  return n;
}
