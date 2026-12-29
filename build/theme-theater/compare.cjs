// node build/theme-theater/compare.cjs <first edition> <new edition>
// Still comparisons are embedded in the HTML. Moving comparisons read from
// the two neighbouring editions, and never touch the application renderer.
const {readFileSync, writeFileSync, mkdirSync} = require('node:fs');
const {relative, resolve, join} = require('node:path');
const {execFileSync} = require('node:child_process');

// Normalized focal points keep the same detail in view on both sides of the wipe.
const shots = {
  eclipse: [
    [53.4, '绳结', '孩子俯下身，一点点松开缠在乌鸦脚上的细绳。', [0.61, 0.69]],
    [57.7, '一截红围巾', '孩子把撕下的布条递到乌鸦面前。留意指尖捏住的那道折痕。', [0.495, 0.68]],
    [104.7, '借火', '孩子托稳铜灯，面包师把引火棒探向灯芯。', [0.302, 0.659]],
    [110.8, '第一炉火', '火舌沿木柴散开，灰烬从最亮的地方升起。', [0.595, 0.59]],
    [117.5, '掌心的面粉', '炉膛被点亮之后，母女隔着火光看见彼此。', [0.354, 0.683]],
    [162, '风里的同行者', '孩子从花窗间探出头。一只脚上系着红布的乌鸦追了上来。', [0.235, 0.503]],
    [200.55, '锈住的夜莺', '铜眼睁开了一半。翅膀只抬了一下，就又垂下去了。', [0.503, 0.405]],
    [234.983333, '风暴将至', '云里有一道分叉的闪电，前景的塔身还留着暖光。', [0.255, 0.3]],
    [243.566667, '最后一股钢丝', '看钢索绽开的纤维、咬合的齿轮和雨中的铜壳。', [0.308, 0.47]],
    [257.9, '灯灭了', '铜灯滚过湿木板。孩子的手追着它，指尖掠过一缕烟。', [0.274, 0.643]],
    [295.4, '红布条', '这一次，乌鸦把灯带回孩子手边。', [0.562, 0.588]],
    [347.783333, '还热着', '孩子用双手护住灯，女孩捧着刚出炉的面包。', [0.554, 0.73]],
    [357.4, '火传到下一双手', '握杆的指节相继收紧，火把相触后，火舌各自向上卷起。', [0.706, 0.363]],
    [400.6, '一起拉', '孩子抬眼望向老人，四只手一前一后握紧钟绳。', [0.558, 0.498]],
    [408.566667, '一声应答', '夜莺终于展开翅膀。它第三次张开喙时，乌鸦停在半空回应。', [0.567, 0.459]],
    [438, '千舟渡夜', '近处的船舱、云后的小灯和远处的船队。', [0.376, 0.478]],
    [493, '它先回来了', '乌鸦脚下还留着那截红布，桥面的石纹从脚边延伸出去。', [0.36, 0.65]],
    [528.2, '还火', '火苗攀上铁灯的灯芯。两盏灯一起亮了，侧面的玻璃上还映着淡淡的火光。', [0.568, 0.556]],
    [551.666667, '认出来了', '守桥人替孩子擦掉眼泪，孩子闭着眼睛笑了。', [0.49, 0.687]],
    [589.6, '留下的东西', '两盏灯、一小块面包、几粒碎屑和一根落下的羽毛。', [0.489, 0.66]],
  ],
  eva: [
    [38.7, '海边的少年', '看发梢的风、领口的折痕和远处的灯塔。', [0.36, 0.34]],
    [46.6, '从前的画', '两只手捏着纸。手表和指节贴着画纸，远处的碎光随着海浪起伏。', [0.36, 0.56]],
    [62, '向岸飞', '海鸥掠过礁岩，身后的岛上有庭院、车和花架。', [0.71, 0.403]],
    [106.7, '列车启程', '列车穿过高架桥。顺着桥下的屋顶往远处看，城镇一直延伸到海里。', [0.688, 0.5]],
    [145, '窗里的两个人', '雨沿玻璃滑下，倒影里多了一个熟悉的人。', [0.728, 0.398]],
    [159, '父亲的手', '抬眼的少年、父亲微弯的手肘和托着纸翼的手指。', [0.566, 0.335]],
    [166.7, '两短一长', '贴上玻璃的掌心和指尖，在倒影中回应另一只手。', [0.624, 0.36]],
    [217.8, '断轨', '少年在逆风里抬手挡雨，远处那盏灯还亮着。', [0.264, 0.54]],
    [309.5, '沉没的信', '看水光里的眼睛、飘起的发梢，还有拇指和信纸的边缘。', [0.625, 0.505]],
    [410.983333, '到站', '少年下了车。灯塔前的红信箱旁，有人等他。', [0.735, 0.453]],
    [417, '等信的人', '海鸥停在信箱上。女孩朝来路望去，海风掀动她的辫梢和衣摆。', [0.455, 0.395]],
    [422.5, '抬头', '一架折纸飞机从头顶飞过，视线先于脸转过去。', [0.598, 0.28]],
    [447.8, '接住了', '指腹在折痕下承住纸翼，另一双手刚刚松开。', [0.52, 0.459]],
    [458, '看见那幅画', '嘴唇抿住，泪光浮起来，过一会儿她才笑。', [0.567, 0.448]],
    [466.1, '他教过我', '夕阳照进旧邮局。父亲用拇指和食指捏住折好的纸翼。', [0.49, 0.739]],
    [498, '学会放手', '看两只小手、风衣袖口和将要离手的纸飞机。', [0.555, 0.27]],
    [554, '远处还有人家', '潮水、日光、灯塔下的住家和脚边的邮袋。', [0.812, 0.536]],
    [556.5, '带上邮袋', '提带先被拉直，袋身才跟着离地。', [0.471, 0.386]],
    [578, '拿回帽子', '手指压住帽檐，拇指从下面托住它。', [0.714, 0.402]],
    [585.4, '回礼', '女孩把手举到发夹旁，留出笑起来的双眼。', [0.624, 0.404]],
  ]
};
const keys = Object.keys(shots);
module.exports = shots;
if (require.main === module) {
  if (!process.argv[2] || !process.argv[3]) throw Error('Pass the first and new edition directories');
  const old = resolve(process.argv[2]), dest = resolve(process.argv[3]);
  if (old === dest) throw Error('Use separate editions');
  mkdirSync(dest, {recursive:true});
  const sample = (folder, film, frame) => {
    const file = join(folder,film+'.mp4');
    const data = execFileSync('ffmpeg', [
      '-nostdin', '-v', 'error', '-ss', ((frame-.1)/60).toFixed(7), '-i', file, '-map', '0:v:0', '-frames:v','1',
      '-vf','scale=in_range=tv:out_range=full:in_color_matrix=bt709:out_color_matrix=bt601:flags=lanczos,format=yuvj444p',
      '-q:v','2', '-f','mjpeg','-'
    ],{maxBuffer:8*1024*1024});
    if (data.length < 10000) throw Error('Frame missing in '+file+' at '+frame);
    return data;
  };
  const jpeg = data => 'data:image/jpeg;base64,' + data.toString('base64');
  const films = {};
  for (const film of keys) {
    const links = [old,dest].map(folder => relative(dest,join(folder,film+'.mp4')).split('/').map(encodeURIComponent).join('/'));
    const pictures = shots[film].map(([at,title,note,focus]) => {
      const frame = Math.round(at*60);
      const before = sample(old,film,frame);
      const after = sample(dest,film,frame);
      const thumb = execFileSync('ffmpeg', ['-nostdin','-v','error','-f','mjpeg','-i','pipe:0',
        '-vf','scale=208:130:flags=lanczos','-frames:v','1','-q:v','3','-f','mjpeg','-'],{input:after});
      return {frame,title,note,focus,thumb:jpeg(thumb),a:jpeg(before),b:jpeg(after)};
    });
    films[film] = {links,pictures};
  }
  const dir = __dirname;
  const js = readFileSync(join(dir,'compare.js'),'utf8');
  const html = readFileSync(join(dir,'compare.html'),'utf8')
    .replace('/* script */', () => js.replace(/<\/script/gi,'<\\/script'))
    .replace('/* data */', () => JSON.stringify(films).replace(/</g,'\\u003c'));
  writeFileSync(join(dest,'compare.html'),html);
  console.log(join(dest,'compare.html'), Buffer.byteLength(html),'bytes');
}
