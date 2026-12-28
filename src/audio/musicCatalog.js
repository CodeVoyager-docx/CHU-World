// 按实测响度平衡曲间音量，留下切歌时的峰值余量。
export const TRACKS = [
  ['晨露小径', 'day study', -22.34],
  ['早八咖啡', 'cafe day', -20.55],
  ['树影穿堂', 'day indoor', -21.27],
  ['湖畔来信', 'lake day swim', -24.03],
  ['向云端', 'flight day', -22.33],
  ['窗边自习', 'study indoor', -21.38],
  ['清雨落水', 'rain swim lake', -21.17],
  ['单车铃响', 'ride sports', -22.78],
  ['街角小店', 'market cafe', -20.67],
  ['橘色晚霞', 'sunset ride', -21.05],
  ['下课以后', 'sunset dusk', -21.18],
  ['毕业那天', 'dusk event flight', -20.7],
  ['路灯与星光', 'night rain', -21.47],
  ['初雪落在书页', 'snow study', -21.25],
  ['熄灯之前', 'night dorm snow', -21.51],
].map(([title, tags, lufs], i) => {
  const id = 'campus-' + String(i + 1).padStart(2, '0');
  return {
    id,
    title,
    file: id + '.mp3',
    tags: tags.split(' '),
    gain: 10 ** ((-22 - lufs) / 20),
    artist: 'CHU-World',
    credit: title + ' · CHU-World / OpenAI Sound',
    source: 'OpenAI Sound 原创生成',
    license: '项目原创配乐，未另行指定独立许可',
  };
});
