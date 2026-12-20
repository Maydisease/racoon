// Indexed dynamic cloth. Bandwidth and order of accumulation match the
// original Float32 attributes. The WebGL upload reads these arrays directly.
typedef unsigned short u16;
typedef unsigned int u32;
typedef struct {float x,y,z;} xyz;
#define EXPORT __attribute__((visibility("default")))
#define sqrt __builtin_sqrt
#define fabs __builtin_fabs
#define PI 3.141592653589793
extern double sin(double x);
extern double cos(double x);
extern double exp(double x);
extern double expm1(double x);
extern double atan2(double y,double x);
static inline double clamp(double a){return a<0?0:a>1?1:a;}
static inline double curve(double a,double b,double x){
  double t=clamp((x-a)/(b-a)); return t*t*(3-2*t);
}
static inline double mix(double x,double y,double t){return x+(y-x)*t;}
static inline double bell(double a){return exp(-a*a);}
EXPORT void normals(const xyz *restrict p,xyz *restrict n,const u16 *restrict ix,int size,int count){
  for(int k=0;k<size;k++)n[k]=(xyz){0,0,0};
  for(int i=0;i<count;i+=3){
    int a=ix[i],b=ix[i+1],c=ix[i+2];
    double x=p[b].x,y=p[b].y,z=p[b].z;
    double ax=p[a].x-x,ay=p[a].y-y,az=p[a].z-z;
    double cx=p[c].x-x,cy=p[c].y-y,cz=p[c].z-z;
    double nx=cy*az-cz*ay,ny=cz*ax-cx*az,nz=cx*ay-cy*ax;
    n[a].x+=nx;n[a].y+=ny;n[a].z+=nz;
    n[b].x+=nx;n[b].y+=ny;n[b].z+=nz;
    n[c].x+=nx;n[c].y+=ny;n[c].z+=nz;
  }
  for(int i=0;i<size;i++){
    double x=n[i].x,y=n[i].y,z=n[i].z;
    double inv=x*x+y*y+z*z;
    if(inv>0)inv=1/sqrt(inv);
    n[i]=(xyz){x*inv,y*inv,z*inv};
  }
}
// Cut the two halves once. The fine undulations, curled corners and
// weights of the printed fold are fixed in the newspaper's own coordinates.
typedef struct {
  double x,y,z,xf,yf,yl,yfl,zl,zt,yd,zd,ah,dy,lip,breath,foot,active,rest,settleY,settleZ;
  double pull,trail,ridge,spot;
} Point;
typedef struct {
  double a,u,centre,bend,corner,shoulder,relaxY,relaxZ;
} Column;
enum {W=40,H=26,S=W+1,N=S*(H+1)};
typedef struct { Point pt[N]; Column col[S]; double lastU,lastV; } Form;
static Form forms[2];
static inline int idx(int s,int i,int j){return i*S+(s<0?W-j:j);}
EXPORT void cut(int s){
  Form *form=forms+(s>0);
  form->lastU=100;
  const double hand=s<0?.436:.46;
  for(int j=0;j<=W;j++){
    double a=(double)j/W,u=s*a,centre=sin(PI*a),bend=curve(.065,.894,a);
    double shoulder=curve(.56,.99,a),corner=curve(.755,1,a),gather=bell((a-.765)*7);
    double rib=sin((5.56+.45*s)*a+s*.79)*centre,wing=sin(2*PI*a)*(.884+.116*s);
    double cross=.12*bend-.016*wing+.007*u,dc=.069+.007*a+.012*u-.008*centre-cross;
    double rise=.224*(.56*a+.44*bend),dr=.077+.069*a-rise;
    form->col[j]=(Column){a,u,centre,bend,corner,shoulder,.331*curve(.17,.9,a),(.146+.373*corner)*bend};
    for(int i=0;i<=H;i++){
      double b=(double)i/H,h=1-b,upper=h*h*h,foot=b*b*b,flap=upper+foot;
      double act=1-shoulder*(1-curve(.12,.4,fabs(b-hand))),lip=corner*flap;
      double fold=bell((b-.556-.019*(a-.5))*20),strut=s*(.021*rib-.067*lip);
      Point *q=&form->pt[idx(s,i,j)];
      q->x=.078*h+.034*sin(PI*b)+u*(2.286+.176*h)+strut;
      q->xf=-.034*h-.026*sin(PI*b)+u*(.037-.073*h)-.83*strut;
      q->y=.109+cross+h*(1.703+rise);
      q->yf=dc+h*dr;q->yl=-.53*cross-.835*h;q->yfl=-.53*dc;
      q->z=2.39-.868*a-.118*h+.032*sin(PI*b)+act*(.019*fold+.025*gather*sin(9.8*b+.5*s)+.022*centre*sin(13*a+3*b+s));
      q->zl=.18*(1-.3*a)+.056*sin(PI*b);q->zt=-h*(.99-.701*bend);
      q->yd=-(.027+.01*s)*wing*h+.033*rib*(.42+h)+.024*u*h-(.083-.051*s)*corner*upper-.027*corner*foot+.056*s*centre*upper;
      q->zd=.16*centre+.064*rib*(h+.2)-(.13-.04*s)*corner*upper+.077*lip*b;
      q->ah=a*h;q->dy=.047*flap*a;q->lip=lip;
      q->breath=act*(.013*centre+.028*lip);q->foot=centre*flap;q->active=act;
      q->rest=mix(b,hand,curve(.52,.87,a)*(1-curve(.215,.47,fabs(b-hand))));
      q->settleY=a*(.033*upper-.013*foot);
      q->settleZ=a*(.062*upper-.026*foot);
    }
  }
}
// The ridge follows the original pickup point, constant for an entire tug.
static void pickup(Form*form,int s,double gu,double gv){
  form->lastU=gu;form->lastV=gv;
  for(int j=0;j<=W;j++){
    Column c=form->col[j];
    double u=c.u,aim=u-gu,finger=1-.5*fabs(aim),weight=bell(aim*1.98);
    double anchor=1-.68*curve(.06,1,-u);
    if(finger<0)finger=0;
    for(int i=0;i<=H;i++){
      Point *q=&form->pt[idx(s,i,j)];
      double b=(double)i/H,h=1-b;
      double shift=q->rest-gv,spot=q->spot=weight*bell(shift*2.12);
      q->pull=(.268+.211*finger+.47*spot)*anchor;
      q->trail=(.29+.33*(h*h*h+b*b*b))*(1-spot)*q->active;
      q->ridge=(.21*spot+.045*bell((aim+.57*shift)*7)*bell(shift*2.2))*q->active*(1-.89*c.shoulder);
    }
  }
}
EXPORT void bend(xyz *P,int s,double firm,double L,double dx,double dy,double breath,double turn,double lift,double drop,double loose,double reach,double settle,double lagX,double lagY,double lagTilt,double lagHold,double lagSide,double lagTurn,double gu,double gv){
  Form*form=forms+(s>0);
  double swing=sin(PI*turn),opening=curve(.005,.331,turn)*(1-curve(.677,.99,turn));
  double tug=clamp(sqrt(dx*dx+dy*dy)*1.55);
  double flutter=s<0?lagSide:lagHold,tilt=L*(1.09-.09*L),relax=curve(0,.47,reach);
  double breathWeight=breath*(1-.87*firm),sideWeight=(.025-.019*firm)*breath*(1-.49*loose);
  double low=.052*lift+.545*drop+.273*sin(PI*drop);
  double droop=(1-.39*tug)*(1-.82*firm)*(1-.85*L);
  double flex=.97*lagTilt+.23*lagHold+.22*lagSide,delay=.45*lagHold+.16*lagSide+.42*lagTurn;
  double pinch=tug+.25*fabs(lagX);
  int pull=tug||lagX||lagY;
  if(pull&&(form->lastU!=gu||form->lastV!=gv))pickup(form,s,gu,gv);
  for(int j=0;j<=W;j++){
    Column c=form->col[j];
    double u=c.u,a=c.a;
    double xOff=-(.041*lift+.061*opening)*u+.415*drop*a;
    double yOff=.026*breath-.08*loose*c.bend+(.21*dx+sideWeight)*u;
    double zOff=-.052*loose*c.shoulder-.17*drop*a;
    for(int i=0;i<=H;i++){
      int n=idx(s,i,j);
      Point *q=&form->pt[n];
      double b=(double)i/H,h=1-b,f=flex*q->active;
      double x=q->x+firm*q->xf+xOff+.03*f*u;
      double y=q->y+firm*q->yf+L*(q->yl+firm*q->yfl)+droop*q->yd+yOff;
      double z=q->z+L*q->zl+tilt*q->zt+droop*q->zd+zOff;
      y+=loose*q->dy-low*q->ah-relax*c.relaxY*h-.072*opening*(.2+.8*h)+.018*swing*c.centre*(.4+h);
      z+=opening*(.257+.31*h+.045*c.centre)+.08*lift*q->ah+relax*c.relaxZ*h;
      y+=breathWeight*q->breath-.24*f*h+.26*delay*q->foot-.33*flutter*q->lip+settle*q->settleY;
      z+=-.27*f*h+.56*flutter*q->lip+(.62*delay+(.066-.056*firm)*breath)*q->foot+settle*q->settleZ;
      if(pull){
        x+=dx*q->pull+.32*lagX*q->trail;
        y+=dy*q->pull*(.47+.53*h)+.47*lagY*q->trail;
        z+=pinch*q->ridge+(.12*lagX*u+.23*lagY)*q->trail-.055*tug*(1-q->spot)-.146*tug*b*(1-c.corner);
      }
      if(y<.211){
        double height=.082+.129*curve(1.89,2.188,z)*curve(.51,.98,-x)*(1-curve(2.1,2.45,-x));
        if(y<height){double d=height-y;y=height-.049+.049*exp(-d/.049);z+=.125*d;}
      }
      P[n]=(xyz){x,y,z};
    }
  }
}
// Shared support of each stack at the desk.
EXPORT void support(const xyz *p,double *toe){
 for(int i=0;i<N;i++){
  double x=p[i].x,y=p[i].y,z=p[i].z;
  toe[i]=y>=.192&&(z<=1.894||x>=-.443)?1:curve(.084,.192,y)*(1-curve(1.894,2.19,z)*curve(.443,.94,-x));
 }
}
EXPORT void stack(const xyz *restrict p,xyz *restrict out,const double *restrict toe,const double *restrict t,double depth,double rate,double dy,double slip,double bow){
 double f=clamp(depth);
 for(int i=0;i<N;i++,t+=9){
  double folded=3*rate*t[8]+depth*t[3],dz=folded*(t[4]+bow*t[5])+f*t[6],wobble=slip*t[7];
  out[i]=(xyz){p[i].x+depth*t[0],p[i].y+(t[1]-toe[i]*t[2])*dy+.24*wobble,p[i].z+dz+(-.381*dz>wobble?-.381*dz:wobble)};
 }
}
EXPORT void outline(const xyz *restrict p,xyz *restrict out,int left){
 int k=0;
 for(int j=0;j<=W;j++)out[k++]=p[left?W-j:j];
 for(int i=1;i<=H;i++)out[k++]=p[i*S+(left?0:W)];
 for(int j=W-1;j>=0;j--)out[k++]=p[H*S+(left?W-j:j)];
}
// A lifted leaf rolls along a travelling curve. One set of integrals
// per column is shared by all strips, leaving each strip inextensible.
EXPORT void carry(xyz *P,const xyz *R,const xyz *L,double t){
 double curl=13.4-2.1*curve(.67,.99,t),ramp=exp(curl),roll=sin(PI*t);
 double a0=.85*(1-curve(.025,.26,t)),b0=.076*curve(.002,.086,t)*(1-curve(.106,.32,t));
 double c0=.015*curve(.006,.086,t)*(1-curve(.29,.49,t));
 double fall[S],along[S],crown[S],extra[S],gap[S];
 for(int j=1;j<=W;j++){
  double a=(double)j/W,s=sin(PI*a);
  fall[j]=exp(-curl*((j-.5)/W));
  along[j]=roll*a;
  crown[j]=.035*s;
  extra[j]=b0*a*a;
  gap[j]=.003*curve(0,.06,a)+.002*a+c0*s;
 }
 for(int i=0;i<=H;i++){
  double b=(double)i/H,mid=bell((b-.445)*3.62);
  int k=i*S,l=k+W;
  double x=R[k].x,y=R[k].y,z=R[k].z;
  P[k]=R[k];
  double phase=t+(a0*(mid-1)+.098*(.39-b))*t*(1-t);
  double offset=(ramp-exp(curl*phase))/expm1(curl*phase);
  for(int j=1;j<=W;j++){
   k++;l--;
   double rx=(double)R[k].x-R[k-1].x,ry=(double)R[k].y-R[k-1].y,rz=(double)R[k].z-R[k-1].z;
   double lx=(double)L[l].x-L[l+1].x,ly=(double)L[l].y-L[l+1].y,lz=(double)L[l].z-L[l+1].z;
   double ar=atan2(rz,rx),al=-PI-atan2(lz,-lx);
   double angle=mix(ar,al,1/(1+offset*fall[j]));
   double rise=along[j]*(.248+.047*(1-b)+crown[j])+extra[j]*(.74+.26*mid);
   double lift=mix(R[k].y,L[l].y,phase)+rise;
   double len2=mix(rx*rx+ry*ry+rz*rz,lx*lx+ly*ly+lz*lz,phase);
   double len=len2-(lift-y)*(lift-y),dl=sqrt(len>.22*len2?len:.22*len2);
   x+=dl*cos(angle);z+=dl*sin(angle);y=lift;
   P[k]=(xyz){x,y,z-gap[j]};
  }
 }
}
// The controls are evaluated by the same anatomical solver. Each 36-point
// ring then uses a parallel-transported section and its woven seam pattern.
EXPORT void sleeve(xyz *out,const double *rings,const double *cut,int portrait,int side,double spread,double reach){
 double xPull=side*(.16+.072*spread),yPull=.179+.096*spread-.051*reach;
 for(int i=0;i<69;i++,rings+=9){
  for(int j=0;j<36;j++,out++,cut+=5){
   double a=cut[portrait?2:0],b=cut[portrait?3:1],s=portrait?0:cut[4];
   out->x=rings[0]+rings[3]*a+rings[6]*b+s*xPull;
   out->y=rings[1]+rings[4]*a+rings[7]*b-s*yPull;
   out->z=rings[2]+rings[5]*a+rings[8]*b-.055*s;
  }
 }
}

// A hover only needs a yes/no. Project each row of the live sheet across
// the pointer ray, then test only cells straddling both projected axes.
// The orthographic eye stays outside the entire spread. Grabs still use
// Three's nearest hit and barycentric UV for all overlapping pages.
typedef struct {double x,y;} xy;
static inline int inside(xy a,xy b,xy c){
  double x=a.x*b.y-a.y*b.x,y=b.x*c.y-b.y*c.x,z=c.x*a.y-c.y*a.x;
  return (x>=0&&y>=0&&z>=0&&x+y+z>0)||(x<=0&&y<=0&&z<=0&&x+y+z<0);
}
EXPORT int overPaper(const xyz *p,double x,double y,double z,double dx,double dy,double dz){
  xy row[S];
  // Use whichever of the two horizontal axes is least parallel to the ray.
  int along=fabs(dx)>fabs(dz);
  double u=along?dz/dx:dx/dz, v=along?dy/dx:dy/dz;
  for(int i=0;i<=H;i++){
    xy a={0,0},b={0,0};
    for(int j=0;j<=W;j++,p++){
      double depth=along?p->x-x:p->z-z;
      xy c=i?row[j]:(xy){0,0};
      xy d={(along?p->z-z:p->x-x)-depth*u,p->y-y-depth*v};
      if(i&&j&&!((a.x>0&&b.x>0&&c.x>0&&d.x>0)||
         (a.x<0&&b.x<0&&c.x<0&&d.x<0)||(a.y>0&&b.y>0&&c.y>0&&d.y>0)||
         (a.y<0&&b.y<0&&c.y<0&&d.y<0))){
        if(inside(a,b,c)||inside(b,d,c))return 1;
      }
      row[j]=d;a=c;b=d;
    }
  }
  return 0;
}
