import {ink,Pen,pigment} from '../../hearth/brush';
import type {Base} from './performance';

const edge='#37131c', leather='#532423';

function lining(p:Pen,g:Base):void {
  const {hip,lean,kneel,light,wind,t}=g;
  const hem=-hip[1]-82+35*kneel;
  const sweep=wind*(53-20*kneel)+9*Math.cos(t*3.57);
  const side=-124-sweep;
  const brass=pigment('#91533c','#e29651',light);
  const shift=-.05*lean;
  p.begin(...hip,1,shift);
  p.fill([-66,-59,-104,33,side,hem-18,side+14,hem-20,side+50,hem+8,side+75,hem,
    -36,hem+11,-24,hem-16,-3,hem+3,16,hem-4,39,hem-39,54,hem-48,71,-8,70,-52],
    p.grad(side,-30,44,6,'#2c131f','#411924','#311422','#120b13','#2d1420'),ink,3.08);
  p.fill([-69,-37,-52,25,-49,hem*.34,-75,hem*.41,-70,hem*.61,side+44,hem-4,
    side+27,hem-17,-119,hem*.49],'#120c17');
  p.fill([-49,-3,-15,41,-37,hem*.68,-26,hem*.57,-39,hem-4,-56,hem*.79,-42,hem*.45],'#100b17');
  p.fill([27,-27,47,3,40,hem*.42,24,hem*.6,17,hem-24,0,hem-3,19,hem*.53],'#5a2627');
  p.line([-60,-11,-72,31,-83,hem*.42,side+35,hem-25],'#73332b',2.24);
  p.line([4,-14,21,12,16,hem*.39,-7,hem-12],ink,2.43);
  p.line([side+7,hem-28,side+52,hem-4,side+69,hem-12,-37,hem-6,-31,hem-25],brass,1.13);
  p.line([64,4,56,hem*.53,16,hem-9,-2,hem-5],brass,1.48);
  p.comb([side+65,hem-14],[-52,hem-12],[19,-17],19,'#1a0b17ba');
  p.end();
}

export function coat(p:Pen,g:Base):void {
  const {light,hip,lean}=g;
  const gold=pigment('#b26a44','#ffc470',light);
  const copper=pigment('#6d342b','#b05d32',light);
  lining(p,g);
  p.begin(...hip,1,lean);
  const body='M-84-102L-99-177Q-99-222-60-245L-28-257 24-248 67-238Q99-209 95-166L80-129 77-93 73-35 87 10Q64 29 10 29L-62 9-88-9-75-33Z';
  p.shape(body,p.grad(-86,-213,72,-165,'#441e27','#271420','#3c1d2a','#251523','#58302a','#2c1b24'),ink,3.05);
  p.clip(body);p.weave(-2,-93,1.68,-.04);p.end();
  p.shape('M-91-220L-11-188 5-156 33-142 22-116-42-126-79-144Z','#100b169a');
  p.shape('M-64-128L-21-133 43-112 67-149 65-98 19-75-79-83Z','#130d168f');
  p.shape('M-65-13L-35-84 9-39 26 9 58 4 13 27Z','#1c0d17ad');
  p.stroke('M-35-219L15-192 21-164 47-149 80-178M46-146Q57-104 51-65M6-146L-39-163M-22-157L-52-137M-62-125L-15-121M-44-107L-12-96 5-99M18-91L45-106M21-78L46-91M46-96L76-133M23 19L62 11 73-5',ink,2.22);
  p.stroke('M-31-216L13-191M19-155L47-144 73-173M50-134L54-112M46-100L74-133M72-85L69-74M78-23L82 5 60 17',copper,1.63);
  p.stroke('M76-223Q97-194 91-173L84-145M85-157L79-132M75-121L71-85M71-28L75-12',gold,1.65);
  p.comb([-53,-180],[-2,-151],[12,-14],16,'#160b13b6');
  p.comb([0,-113],[31,-94],[-11,-9],12,'#100b14c7');
  // Oilskin belting. Two buckles and an empty hook where the lamp hung.
  p.shape('M-84-82L-40-72 12-66 57-69 76-72 77-39Q38-28-15-37L-86-47Z',
    p.wash(-83,-31,copper,leather,'#2d131b'),ink,2.67);
  p.stroke('M-80-77L-34-68 9-63 43-64 73-69M-82-50L-38-42 3-37 48-36 74-43',copper,1.77);
  p.stroke('M-71-75L-57-72M25-63L41-63M62-65L74-68',gold,1.01);
  for(let i=-2;i<4;i++) p.oval(18*i-22,-53+4*i,2.27,2.04,ink,copper,.72);
  p.shape('M29-68L68-71 70-37 32-35Z',leather,ink,7.58);
  p.stroke('M29-68L68-71 70-37 32-35Z',copper,4.49);
  p.stroke('M30-67L66-70M34-38L55-40M47-53L71-54',gold,1.37);
  p.shape('M-37-65L-16-69-13-34-34-29Z',leather,ink,2.27);
  p.oval(-26,-48,4.27,4.5,copper,ink,1.56);
  p.oval(-26,-49,2.36,1.35,gold);
  p.stroke('M-25-33C-59-14-5 22-10-19',ink,9.23);
  p.stroke('M-25-33C-59-14-5 22-10-19',copper,5.01);
  p.stroke('M-29-26Q-39-14-26-6M-13-7Q-9-10-10-17',gold,1.61);
  // The leather strap lays diagonally across the thick wool.
  p.shape('M-54-232Q-19-134 48-72L75-78Q5-157-21-246Z',
    p.grad(-13,-196,34,-115,'#6c392f','#331823','#542625'),ink,2.61);
  p.stroke('M-46-227Q-12-137 52-75M-22-236Q8-149 69-79',copper,1.29);
  p.shape('M5-134L33-158 57-125 30-104Z',leather,ink,6.28);
  p.stroke('M5-134L33-158 57-125 30-104Z',copper,3.74);
  p.stroke('M8-135L32-156M19-122L30-107M31-132L42-141',gold,1.41);
  p.end();
}

export function collar(p:Pen,g:Base):void {
  const {hip,lean,light}=g;
  const copper=pigment('#8b422f','#c5723f',light);
  const gold=pigment('#c77f50','#ffd577',light);
  p.begin(...hip,1,lean);
  const edgeLight=p.grad(-98,-262,91,-202,'#652128','#331120','#602024','#922e1f');
  p.shape('M-104-243L-72-251-67-265-18-252 43-243 67-248 76-230 90-220 77-185 49-166 14-178-39-191-77-214Z',
    edgeLight,ink,3.24);
  p.stroke('M-71-245Q-32-224 1-225Q31-216 54-216L73-226M-51-209L-20-214Q36-194 65-215M-64-237L-11-221M-3-196L27-194 48-204',edge,2.47);
  p.stroke('M-63-253L-38-242 5-233M33-224L60-227 66-238M73-225L81-218M67-192L50-174',copper,1.57);
  p.shape('M-118-226Q-74-211-29-210L24-200 47-183 77-202 89-225 95-202 88-186 54-149Q-14-166-50-180L-99-193Z',
    p.grad(-102,-200,85,-167,'#28131f','#58232a','#20111c','#65312b'),ink,2.75);
  p.stroke('M-86-213L-54-206 1-200 29-191M58-163L82-185 91-204M-16-176L30-164',copper,1.7);
  p.comb([-57,-194],[-12,-187],[-12,-12],22,'#1a0b15ba');
  p.begin(37,-180,1,.09);
  p.oval(0,0,22,21,ink,ink,2.72);
  p.oval(0,0,20,19,p.grad(-12,-17,12,16,gold,copper,'#3c1c21'),ink,1.86);
  p.oval(0,0,15.8,14.84,'#4d2224',ink,1.3);
  p.oval(0,0,10.88,10.5,'#30151c',copper,1.51);
  p.stroke('M-4-10Q10-13 11 0Q11 9 2 11M-17-8Q-14-18 1-18M15 8L12 12',gold,1.36);
  for(let i=0;i<12;i++) {
    p.begin(0,0,1,i*Math.PI/6);
    p.line([0,-13.82,0,-12.4],gold,1.32);
    p.end();
  }
  p.end();
  p.end();
}
