import type {Cue} from '../../scenery/score';

export const score = [
  {at:0,   key:'opening',    title:'渡火', join:'cut'},
  {at:32,  key:'steps',      title:'崖下的翅膀', join:'cut'},
  {at:80,  key:'hearth',     title:'三道麦穗', join:'cut'},
  {at:134, key:'ascent',     title:'千门万户', join:'cut'},
  {at:180, key:'belfry',     title:'锈钟', join:'cut'},
  {at:226, key:'squall',     title:'逆风', join:'cut'},
  {at:270, key:'rescue',     title:'灯灭以后', join:'mist'},
  {at:318, key:'procession', title:'借一盏火', join:'cut'},
  {at:364, key:'peal',       title:'众声', join:'cut'},
  {at:414, key:'flotilla',   title:'千舟渡夜', join:'cut'},
  {at:466, key:'vigil',      title:'守望', join:'cut', preload:24},
  {at:508, key:'return',     title:'还火', join:'cut'},
  {at:558, key:'morning',    title:'破晓', join:'cut'},
] as const satisfies readonly Cue[];
