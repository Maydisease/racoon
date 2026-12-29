import type {Cue} from '../../scenery/score';

export const score = [
  {at:0,   key:'opening',    title:'回信', join:'cut'},
  {at:34,  key:'letter',     title:'两短一长', join:'cut'},
  {at:78,  key:'departure',  title:'海上邮班', join:'cut'},
  {at:132, key:'carriage',   title:'窗里的人', join:'cut'},
  {at:178, key:'washout',    title:'断轨', join:'cut'},
  {at:224, key:'plunge',     title:'风暴眼', join:'cut'},
  {at:269, key:'soundings',  title:'沉没的邮局', join:'cut'},
  {at:321, key:'sorting',    title:'未寄出的信', join:'cut'},
  {at:367, key:'skyrail',    title:'云上铁道', join:'light'},
  {at:411, key:'beacon',     title:'收信人', join:'cut'},
  {at:461, key:'folds',      title:'教我折一架', join:'cut'},
  {at:507, key:'flight',     title:'空中信河', join:'cut'},
  {at:557, key:'postman',    title:'明日有信', join:'cut'},
] as const satisfies readonly Cue[];
