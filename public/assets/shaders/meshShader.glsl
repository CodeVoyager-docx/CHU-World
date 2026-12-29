precision highp float;
varying vec3 world;
varying vec3 base;
varying float code;
varying float variant;
#ifdef WS_BRANCHES
  varying float crownMix;
  uniform float haveSamples;
#endif
uniform vec3 sun;
uniform sampler2D gateStone,gateShadow;
uniform sampler2D sky,dMap,woodMap,paveMap,roadMap,grassMap,stoneMap,wallMap,plasterMap,tileMap;
uniform vec2 shadowSize;
uniform vec4 shadowTransform;
uniform float shadowScale;
uniform float timeOfDay;
#ifdef WS_PANE
    uniform float clipNear;
#endif
uniform float inside;
uniform float performance;
uniform float style;
const float PI=3.14159265;

float hash(vec2 p) {
    vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    p3+=dot(p3,p3.yzx+31.13);
    return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 p) {
    vec2 ip=floor(p);vec2 f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(ip),hash(ip+vec2(1.,0.)),f.x),mix(hash(ip+vec2(0.,1.)),hash(ip+vec2(1.)),f.x),f.y);
}
vec3 cloud(vec3 ray) {
    vec2 uv=vec2(.5-atan(ray.y,ray.x)/(2.*PI),.5+asin(clamp(ray.z,-1.,1.))/PI);
    if(timeOfDay>.5&&timeOfDay<1.5){
        // A veiled low sun towards the west. The colour field is tied
        // to the horizon and also appears on the train and glazing.
        vec3 west=normalize(vec3(-1.,.025,.151));
        float v=max(.0,ray.z);
        vec2 duskUV=vec2(fract(uv.x+.091),uv.y+.038*(1.-v));
        vec3 s=texture2D(sky,duskUV).rgb;
        float nearSun=max(0.,dot(west,ray)),g=pow(nearSun,3.);
        float low=1.-smoothstep(.009,.576,v);
        float m=smoothstep(.0,.58,v);
        vec3 layer=mix(vec3(.692,.574,.531),vec3(.295,.482,.665),m);
        layer+=vec3(.276,.198,.083)*g*low;
        vec3 cloudTint=mix(vec3(.926,.771,.683),vec3(.847,.959,1.019),m);
        vec3 tint=mix(layer,s*cloudTint,.318+.267*m);
        tint+=vec3(.207,.156,.079)*pow(nearSun,9.)+vec3(.171,.173,.093)*pow(nearSun,42.);
        tint+=vec3(.179,.065,.002)*pow(1.-smoothstep(0.,.24,v),1.42)*g;
        return clamp(tint,0.,1.);
    }
    vec3 s=texture2D(sky,uv).rgb;
    if(timeOfDay>2.5){
        // Late-evening exposure for the bridge clip. Retain a small
        // glow above the Xi'an horizon and cloud detail in reflections.
        float skyfall=exp(-max(.0,ray.z)*4.2);
        s=vec3(.012,.026,.047)+s*vec3(.073,.091,.127)+vec3(.069,.075,.051)*skyfall;
    }else if(timeOfDay>1.5)s*=vec3(.514,.624,.971);
    return s;
}
float visibleShadow(vec2 uv, float z) {
    vec2 hh=texture2D(dMap,uv).rg*255.;
    float h=(hh.x+256.*hh.y)*.0078125;
    return smoothstep(-.17,.349,z-h);
}
float shade(vec3 p, vec3 n, float k){
    if(p.x< -1649.||p.x>983.||p.y< -461.||p.y>543.)return .868;
    vec3 q=p+.218*n;
    vec2 xy=(q.xy-shadowTransform.xy-q.z*shadowTransform.zw)*shadowScale;
    vec2 inv=1./shadowSize;
    float z=q.z+.137;
    // A wall at constant x/y is steep in the light's projected xy.
    // Compare each PCF tap against that tap's point on the receiver plane.
    // Comparing all four with the same height used to stamp bands on stone.
    vec2 dz=vec2(0.);
    if((k==15.||k==16.||k==17.||k==23.||k==41.||k==42.)&&abs(n.z)<.5){
        float facing=dot(n,vec3(shadowTransform.zw,1.));
        dz=-n.xy*(smoothstep(.08,.35,facing)/(shadowScale*max(.3,facing)));
    }
    if(performance<.5)return visibleShadow(xy*inv,z+dot(dz,.5-fract(xy)));
    vec2 uv=(floor(xy-.5)+.5)*inv;
    vec2 f=fract(xy-.5);
    z-=dot(dz,f);
    float a=mix(visibleShadow(uv,z),visibleShadow(uv+vec2(inv.x,0.),z+dz.x),f.x);
    float b=mix(visibleShadow(uv+vec2(0.,inv.y),z+dz.y),visibleShadow(uv+inv,z+dz.x+dz.y),f.x);
    return mix(a,b,f.y);
}
vec3 layer(vec2 uv,float k,vec3 color,float d){
    float outer=performance<.5?112.:441.;
    if(d>outer)return color;
    vec3 grain=vec3(1.);
    float strength=.226;
    if(k==11.){grain=texture2D(woodMap,uv/1.87).rgb/vec3(.631,.494,.341);strength=.41;}
    if(k==12.){grain=texture2D(paveMap,uv/3.72).rgb/vec3(.498,.455,.400);strength=.443;}
    if(k==13.){grain=texture2D(roadMap,uv/5.6).rgb/vec3(.354,.334,.334);strength=.688;}
    if(k==14.){grain=texture2D(grassMap,uv/4.2).rgb/vec3(.592,.514,.35);strength=.561;}
    if(k==15.){grain=texture2D(stoneMap,uv/2.662).rgb/vec3(.212,.219,.235);strength=.281;}
    if(k==16.){grain=texture2D(wallMap,uv/5.3).rgb/vec3(.545,.51,.431);strength=.43;}
    if(k==17.){grain=texture2D(plasterMap,uv/2.73).rgb/vec3(.69,.659,.612);strength=.281;}
    if(k==18.){grain=texture2D(tileMap,uv/2.35).rgb/vec3(.537,.427,.342);strength=.294;}
    if(k==19.){grain=texture2D(woodMap,uv*vec2(.85,.37)).rgb/vec3(.631,.494,.341);strength=.862;}
    return color*mix(vec3(1.),clamp(grain,.45,1.71),strength*(1.-smoothstep(performance<.5?72.:135.,outer,d)));
}
void main(){
    #ifdef WS_BRANCHES
        // Interleaved coverage is paired with crown.frag, including the
        // no-MSAA case. Reject absent samples before the shadow lookups.
        float transfer=1.;
        if(crownMix>0.) {
            float mask=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
            if(haveSamples>.5){
                float m=1.-smoothstep(.317,1.,crownMix);
                transfer=clamp(m+(mask-.5)*min(.219,2.*min(m,1.-m)),0.,1.);
            }else transfer=step(crownMix,mask);
            if(transfer<=.012)discard;
        }
    #endif
    vec3 delta=world-cameraPosition;
    float d=length(delta);
    vec3 ray=delta/d;
    vec3 dx=dFdx(world),dy=dFdy(world);
    vec3 n=normalize(cross(dx,dy));
    vec3 nn=abs(n);
    if(dot(ray,n)>0.)n=-n;
    vec2 uv=nn.x>nn.y&&nn.x>nn.z?world.yz:nn.y>nn.z?world.xz:world.xy;
    float k=floor(code+.5);
#ifndef WS_BASIC
    if(k==26.||k==27.) {
        vec2 t=vec2((code-k)/.235,variant);
        float s=dot(t,t);
        vec3 unit=vec3(2.*t,1.-s)/(1.+s);
        if(dot(n,unit)<0.)unit=-unit;
        n=normalize(mix(n,unit,.894));
    }
#endif
    bool pane=k>2.5&&k<6.5;
    bool clearRail=k==5.&&distance(base,vec3(181.,213.,217.)/255.)<.002;
#ifndef WS_OPAQUE
    if(clearRail && d>58.)discard;
    #ifdef WS_PANE
        if(d>=62.)discard;
    #else
        if(pane && d<62.)discard;
    #endif
#endif
    float dusk=smoothstep(1.,2.,timeOfDay);
    float amber=smoothstep(.25,1.,timeOfDay)*(1.-dusk);
    bool foliage=k==1.;
    bool northWindow=k>=35.&&k<=37.;
    bool window0=pane||k==7.||k==22.||northWindow;
    float local=inside*(1.-smoothstep(11.,39.,d));
    vec3 nlit=foliage?normalize(n+vec3(.0,.0,.91)):n;
    float ndl=max(0.,dot(nlit,sun));
    float v=shade(world,nlit,k);
    float hemiterm=.592+.131*nlit.z;
    vec3 amb=mix(vec3(.627,.686,.776),vec3(.503,.59,.775),amber);
    amb=mix(amb,vec3(.304,.382,.563),dusk);
    vec3 key=mix(vec3(1.275,1.179,1.012),vec3(1.572,.859,.446),amber);
    key=mix(key,vec3(.241,.281,.376),dusk);
    if(timeOfDay>2.5){amb=vec3(.244,.267,.279);key=vec3(.089,.104,.146);}
    vec3 light=amb*(.861+.272*nlit.z)+key*(ndl*v*.53);
    light+=vec3(.047,.04,.021)*(1.-max(0.,n.z));
    light=mix(light,vec3(.885,.854,.817)*(.955+.103*n.z)+vec3(.139,.151,.167)*max(0.,dot(n,normalize(cameraPosition-world+vec3(-.07,.36,2.61)))),local*.956);
    if(style>0.5&&style<1.5)light=mix(light,vec3(.824,.794,.756)*(1.+.104*n.z),1.-local);
    vec3 surface=base;
#ifndef WS_BASIC
    if(k==28.||k==29.)surface=vec3(.839,.858,.825);
#endif
#ifndef WS_BRANCHES
    if(k>=11.&&k<=19.)surface=layer(uv,k,surface,d);
#else
    if(k==19.)surface=layer(uv,k,surface,d);
#endif
#ifndef WS_BASIC
    if(k==34.)surface=layer(uv,13.,vec3(.405,.403,.398),d);
#endif
#ifndef WS_BASIC
    if(k==38.){
        // Small angled leaves under the real sprays that break the silhouette.
        // Integrate both scales continuously with distance.
        vec2 p=mat2(.874,-.486,.486,.874)*uv*vec2(27.,16.);
        float px=max(length(dx),length(dy));
        float a=1.-smoothstep(.009,.051,px);
        float b=1.-smoothstep(.035,.125,px);
        surface=layer(uv*2.,14.,base,d);
        if(b>0.){
            vec2 q=p+vec2(.5*mod(floor(p.y),2.),0.)+.63*vec2(noise(uv*11.14)-.5,noise(uv*13.17)-.5);
            float n0=hash(floor(q));
            vec2 delta=fract(q)-.5;
            delta.x+=delta.y*(n0-.5)*.816;
            float leaf=1.-smoothstep(.294,.636,length(delta)*(.922+n0*.316));
            float center=noise(uv*vec2(6.84,7.92));
            surface*=1.+a*((leaf-.544)*.315+(n0-.5)*.287)+b*(center-.5)*.407;
            surface+=vec3(.053,.05,.016)*a*leaf*smoothstep(.69,1.,n0);
        }
    }
    if(k==39.){
        surface=layer(uv,15.,base,d);
        float stain=noise(uv*vec2(1.7,.55))-.5;
        float joint=hash(floor(uv/vec2(1.10,.60)))-.5;
        float sheen=clamp(1.-abs(dot(n,ray)),0.,1.);
        surface*=1.+.165*stain+.061*joint+.181*sheen*sheen;
    }
#endif
#ifndef WS_BRANCHES
    if(k==24.){
        // Small vitreous tiles. Integrate thin grout over the pixel footprint
        // instead of showing a hard-edged grid with long-range moire.
        vec2 p=uv/.0978;
        vec2 fw=max(fwidth(p),vec2(.0002));
        vec2 edge=abs(fract(p-.5)-.5);
        vec2 h=clamp((.026+.5*fw-edge)/fw,0.,1.)*min(vec2(1.),.052/fw);
        h=mix(h,vec2(.039),smoothstep(.44,1.,fw));
        float seam=max(h.x,h.y);
        float micro=1.-smoothstep(.39,1.48,max(fw.x,fw.y));
        float wear=(noise(uv*vec2(3.51,.361))-.43)*.137+noise(uv*.917)*.074;
        surface*=1.025-.288*seam+.072*micro*(hash(floor(p))-.53)-wear;
        surface*=1.-.161*(1.-smoothstep(.14,1.38,world.z));
    }
    if(k==14.){
        float st=noise(world.xy*.0371);
        surface*=.746+.456*st+.092*noise(world.xy*.161);
        surface.g*=1.051;
    }
    if(k==13.||k==12.) surface*=.86+.221*noise(uv*.1271)+.049*noise(uv*2.77);
    if(k>=15.&&k<=17. && nn.z<.5 && d<250. && performance>.5){
        float strength=(1.-local)*(k==17.?.48:k==15.?.404:.78)*(1.-smoothstep(55.,250.,d));
        float streak=pow(smoothstep(.41,.942,noise(uv*vec2(6.35,.43)))*.85,2.);
        float soil=(1.-smoothstep(.1,1.28,world.z))*noise(uv*1.17);
        vec3 aged=vec3(.932+.113*noise(uv*.44)) - vec3(.203,.242,.265)*streak - vec3(.22,.26,.30)*soil;
        surface*=mix(vec3(1.),aged,strength);
    }
    if(k==10.&&d<8.)surface*=mix(.93+.123*noise(uv*195.),1.,smoothstep(4.,8.,d));
    if(k==16.&&n.z>.89&&world.z>3.)surface*=.91+.17*noise(uv*.331);
#endif
    if(foliage){
        float leaf=performance>.5&&d<131.?noise((world.xz+world.y*.217)*4.26):.57;
        surface*=vec3(.841+variant*.318,.891+variant*.138,.951+variant*.072);
        light=.825*light+.241*vec3(.945,.962,.827)*(1.-.612*dusk);
        surface*=.783+.393*leaf;
    }
    if(amber>.01){
        float back=pow(max(0.,-ray.x),3.)*amber*(1.-local);
        light*=mix(vec3(1.),vec3(.608,.688,.762),back);
        light+=vec3(1.,.622,.257)*(.39*max(0.,dot(n,normalize(vec3(-.974,.122,.093))))+.049)*amber*(1.-local);
    }
    vec3 c=surface*light;
#ifndef WS_BASIC
    // The south monument has 11 x 3 separate granite panels. Subpixel
    // seams and the recessed lettering shadow are filtered in wall space.
    if(k==43.) {
        float leafShade=.81+.29*noise((world.xz+world.y*.373)*31.);
        c=mix(vec3(.152,.243,.079),base,.222)*leafShade*light;
    }else if(k==44.) {
        float tip=.83+.19*max(0.,n.z)+.043*v;
        c=base*tip*(.886*light+vec3(.095,.101,.102));
    }else if(k==41.) {
        float s=dot(world.xy-vec2(2.514,-252.348),vec2(.99988296,-.01529940));
        vec2 plate=vec2(s,world.z-.327);
        vec2 size=vec2(2.1063,.9076);
        vec2 panel=plate/size+vec2(5.5,0.);
        vec2 fw=max(fwidth(plate),vec2(.0001));
        vec2 edge=(.5-abs(fract(panel)-.5))*size;
        vec2 joint=(1.-smoothstep(vec2(.003)-.5*fw,vec2(.003)+.5*fw,edge))*min(vec2(1.),.007/fw);
        float phase=hash(floor(panel))-.5;
        vec3 grain=texture2D(gateStone,plate/16.1).rgb-vec3(.305,.307,.309);
        vec3 mineral=vec3(.765,.732,.692)+grain*.86+.024*phase;
        float inscriptionShade=texture2D(gateShadow,vec2(.5+s/24.,world.z/3.2),1.225).r;
        float face=smoothstep(.78,.99,-n.y);
        float wash=mix(.72,1.,v)*(.9+.1*ndl);
        vec3 pale=mix(vec3(.985,1.,1.016),vec3(1.01,.946,.888),amber)*wash;
        c=mineral*mix(light,pale,.89*face*(1.-dusk));
        c+=dusk*face*vec3(.188,.135,.072);
        c*=1.-.36*max(joint.x,joint.y)*face;
        c*=1.-(.45-.17*dusk)*inscriptionShade*face;
    } else if(k==42.) {
        vec3 r=reflect(ray,n);
        float horizon=smoothstep(-.18,.185,r.z+.009);
        float gleam=.496*exp(-pow(abs(r.z-.020-.027*sin(10.5*r.x))/.038,2.));
        float skyBand=.36*exp(-pow(abs(r.z-.22)/.21,2.));
        float tone=.137+horizon*.264+gleam+skyBand+.138*noise(world.xz*1.27);
        tone+=.071*smoothstep(.023,.158,-r.x)+.148*smoothstep(.017,.16,r.x);
        vec3 gold=mix(vec3(.406,.237,.064),vec3(.959,.735,.294),min(1.,tone));
        gold+=vec3(.22,.192,.176)*max(0.,(tone-.83)*2.);
        float facing=smoothstep(.49,.98,-n.y);
        c=mix(mix(vec3(.204,.113,.038),vec3(.678,.399,.113),ndl),gold,facing);
        c*=mix(.86,1.,v)*mix(1.,.787,dusk);
        c+=vec3(.523,.421,.234)*pow(max(0.,dot(r,sun)),84.)*(1.-dusk);
    }
#endif
    float fres=pow(1.-abs(dot(ray,n)),4.);
#ifndef WS_BASIC
    if(k==25.) {
        vec2 r=vec2(noise(world.xy*vec2(14.,22.)),noise(world.xy*vec2(34.,15.)))-.5;
        vec3 u=reflect(ray,normalize(vec3(r*.081,1.)));
        vec3 glint=cloud(vec3(u.xy,max(.022,u.z)));
        float shine=.083+.67*pow(max(.0,1.-abs(u.z)),3.3);
        c=mix(c,glint,shine*(.788+.192*v));
    }else if(k==26.||k==27.) {
        // Vehicle paint and glass reflect the outdoor environment. Unlike
        // architectural windows they never acquire lit rooms after sunset.
        vec3 r=reflect(ray,n);
        float v0=clamp(abs(dot(ray,n)),0.,1.);
        float rim=pow(1.-v0,3.);
        float nearPaint=1.-smoothstep(32.,95.,d);
        vec3 env=mix(vec3(.19,.211,.20),vec3(.646,.703,.779),smoothstep(-.14,.28,r.z));
        if(nearPaint>.0){
            vec3 haze=cloud(vec3(r.xy,max(.018,r.z)));
            vec2 canopy=world.xy*.071+vec2(r.x,r.y)*3.1+vec2(r.z*.24,r.z*1.17);
            float skyline=.072+.23*noise(canopy*1.86)+.113*noise(canopy*5.21);
            vec3 shadeTree=mix(vec3(.086,.112,.127),vec3(.18,.224,.159),noise(canopy*3.2));
            vec3 lower=mix(vec3(.253,.272,.274),shadeTree,smoothstep(-.361,-.061,r.z));
            env=mix(env,mix(lower*(1.-dusk*.6),haze,smoothstep(skyline-.07,skyline+.061,r.z)),nearPaint);
        }
        float lightEdge=(.058+.15*rim)*max(.0,n.z+.18);
        float glow=pow(max(0.,dot(sun,r)),89.);
        if(k==27.) c=mix(base*light,env*vec3(.55,.671,.743),.343+rim*.389);
        else c=mix(c,env,(.067+.198*rim+lightEdge)*(.703+v*.297));
        c+=vec3(.59,.534,.432)*glow*v*nearPaint*(1.-dusk);
    }else
#endif
#ifndef WS_STATIC
    if(window0){
        vec3 reflected=reflect(ray,n);
        vec3 skyref=cloud(vec3(reflected.xy,max(.003,reflected.z)));
        float u=reflected.z;
        float id=hash(floor(vec2((world.x+world.y)*.638,world.z*.253)));
        float skyline=-.047+.154*noise(vec2(atan(reflected.y,reflected.x)*71.,.637));
        vec3 bottom=mix(vec3(.128,.183,.194),vec3(.225,.293,.275),id);
        skyref=mix(bottom,skyref,smoothstep(skyline-.038,skyline+.033,u));
        vec3 f0=mix(vec3(.207,.308,.353),clamp(base,.035,.51),k==3.?.208:.731);
        float variation=.86+.221*id;
        c=mix(f0*light,skyref*vec3(.602,.738,.83),.28+.561*fres)*variation;
        if(k==4.) c=mix(c,vec3(.116,.245,.364),.34);
        // Yifu's blue curtain wall reflects the cool sky even at low sun.
        if((k==4.||k==3.)&&abs(world.x+3.)<46.5&&world.y>78.9&&world.y<86.3){
            float stripe=sin(.531*world.x+.083*world.z)*.016;
            vec3 paneBlue=vec3(.081,.226,.396)+vec3(.105,.169,.237)*smoothstep(-.11,.43,reflected.z);
            paneBlue+=vec3(.043,.061,.067)*(id-.5)+stripe;
            // Carry the actual sky through adjacent bays. Dark floors retain a slight blue cast.
            float exposure=smoothstep(.025,.42,u);
            vec3 glazing=skyref*vec3(.43,.67,.86)*(.86+.18*id);
            float bright=smoothstep(.54,.91,skyref.r);
            glazing+=bright*vec3(.19,.13,.05);
            paneBlue=mix(paneBlue,glazing,exposure*(.76-.43*amber));
            c=mix(c,paneBlue,(.76-.14*fres)*(1.-.84*dusk));
        }
        if(k==7.||k==22.)c=mix(c,base*light,.45);
        if(k==5.)c=mix(c,skyref,.242);
        if(clearRail){
            // Guard glass catches the warm path and the cool sky. It must
            // never reuse the random room lights of the windows behind it.
            c+=dusk*vec3(.129,.081,.04)*(.48+.52*fres);
        }else if(northWindow){
            vec3 night=k==35.?vec3(.774,.909,.836):k==36.?vec3(.036,.058,.086):vec3(.317,.431,.493);
            c=mix(c,night*(.76+.299*id)+c*.098,dusk);
        }else if(dusk>.05||amber>.5){
            float lit=hash(floor(vec2((world.x+world.y)*.211,world.z*.263)));
            float axis=step(.106,fract((world.x+world.y)*.941));
            float mask=step(.578,lit)*axis;
            c=mix(c,vec3(.998,.757,.44)*(.682+.41*id),mask*(dusk*.867+amber*.22));
        }
    }else if(k==2.){
        float a=noise(world.xy*vec2(1.32,7.12))-.5;
        float b=noise(world.yx*vec2(4.811,1.56))-.5;
        vec3 N=normalize(n+vec3(.037*a,.077*b,0.));
        vec3 r=reflect(ray,N);
        vec3 skyref=cloud(r);
        c=mix(surface*light*vec3(.87,.895,.971),skyref*vec3(.848,.943,.962),.221+.618*fres);
        c+=vec3(1.,.849,.67)*pow(max(0.,dot(sun,r)),181.);
    }else
#endif
    if(k==8.)c=mix(base*1.077,vec3(1.,.857,.587),dusk*.849);
    else if(k==21.)c+=surface*(.189+.466*dusk);
    else if(k==23.){
        c=mix(c,base,.322);
        if(distance(base,vec3(230.,187.,105.)/255.)<.002){
            float shine=pow(max(0.,dot(reflect(ray,n),normalize(vec3(-.48,-.864,.155)))),19.);
            float face=smoothstep(.28,.97,abs(dot(ray,n)));
            vec3 gilt=mix(vec3(.298,.163,.034),vec3(.83,.537,.153),face);
            c=mix(c,gilt+shine*vec3(.201,.253,.253),.765-.281*dusk);
        }
    }
#ifndef WS_BASIC
    else if(k>=28.&&k<=32.){
        // Ni-yuan bridge: the coloured edge faces out, below it a warm
        // shielded lens lights the chamfer rather than the camera.
        float lit=dusk+.115*amber;
        if(k==28.)c*=1.-.54*lit;
        if(k==29.)c=mix(c,vec3(1.10,.927,.703),lit);
        if(k==30.)c+=vec3(.542,.403,.118)*lit*(.68-.32*n.z);
        if(k==31.){
            float pool=.135+.74*pow(clamp(world.z/5.27,0.,1.),2.);
            c+=vec3(1.,.756,.305)*lit*pool;
        }
        if(k==32.)c+=vec3(.133,.128,.119)*lit;
    }
    else if(k==40.)c+=dusk*vec3(.189,.047,.018)*(.687+.313*n.z);
    else if(k==34.){
        float u=abs(2.*base.r-1.);
        float band=.12+.88*exp(-base.g*base.g*5.46);
        float feet=mix(band,.448,smoothstep(.34,1.29,fwidth(base.g)));
        c+=dusk*vec3(.56,.408,.187)*feet*(.57+.43*u*u);
    }
#endif
    else if(k==9.||k==18.)c+=vec3(.071)*fres;
    if(dusk>.1&&local<.71&&world.z<1.&&style<.5){
        c+=vec3(.041,.022,.005)*smoothstep(.62,1.,noise(world.xy*.086));
        // Approximate the pool from the warm return on the road and grass.
        // Analytic falloff only on surfaces below the twelve metre corridor.
        if(world.x> -201.&&world.x< -171.&&world.y>163.&&world.y<222.&&n.z>.35){
            float y=world.y;
            float u=max(0.,y-188.);
            float across=world.x+189.-.00893*u*u;
            float extent=smoothstep(163.,169.,y)*(1.-smoothstep(215.,222.,y));
            float pool=exp(-.055*across*across)*extent;
            float spots=exp(-.076*pow(abs(y-182.72),2.))+exp(-.076*pow(abs(y-203.33),2.))+exp(-.072*pow(abs(y-169.35),2.));
            c+=dusk*vec3(.352,.248,.068)*pool*(.38+.79*spots)*(.59+surface.r);
        }
    }
    if(amber>.01){
        if(k==24.)c=mix(c,vec3(dot(c,vec3(.257,.688,.055)))*vec3(.93,.985,1.026),.51*amber);
        float rim=pow(max(0.,dot(reflect(ray,n),normalize(vec3(-1.,.121,.147)))),36.);
        if(k==9.||window0)c+=vec3(.431,.269,.143)*rim*amber;
        if(foliage)c*=mix(vec3(1.),vec3(.46,.556,.614),amber*max(0.,-ray.x));
    }
    float dist=max(0.,d-74.-max(0.,cameraPosition.z-161.)*.94);
    vec3 fog=mix(vec3(.766,.837,.912),vec3(.923,.733,.599),amber);
    fog=mix(fog,timeOfDay>2.5?vec3(.083,.121,.159):vec3(.22,.302,.501),dusk);
    float m=1.-exp(-pow(dist*(.000474+.000235*amber),1.318));
    if((k==4.||k==3.)&&abs(world.x+3.)<46.5&&world.y>78.9&&world.y<86.3)m*=.688;
    c=mix(c,fog,min(.989,m));
    // Alpha in this opaque pass is only an AO eligibility mask. Relief
    // on the sign already has its own directional, band-limited contact.
    float opacity=(k==41.||k==42.)?0.:1.;
    #ifdef WS_PANE
        // Fade reflection into a genuinely glazed opening instead of toggling
        // the quad at 14/18/85 m or for an entire camera-facing side.
        float baseOpacity=k==5.?.19:k==4.?.75:k==6.?.52:.79;
        if(!gl_FrontFacing)baseOpacity*=.45;
        baseOpacity=mix(baseOpacity,.135,.89*local);
        baseOpacity=mix(baseOpacity,.94,clamp(fres*.61,0.,.89));
        opacity=clearRail?(.079+.123*fres)*(1.-smoothstep(26.,58.,d)):mix(baseOpacity,1.,smoothstep(k==5.?13.:21.,58.,d));
        // Leave the depth of opaque objects untouched as the lens crosses a pane.
        opacity*=smoothstep(clipNear+.002,clipNear+.226,1./gl_FragCoord.w);
        if(opacity<.004)discard;
    #endif
    #ifdef WS_BRANCHES
        // Apply the same exposure and twilight white balance on detailed foliage.
        vec3 treeLight=timeOfDay<.5?vec3(.956,.954,.905):timeOfDay<1.5?vec3(1.007,.852,.754):
                   timeOfDay<2.5?vec3(.904,.905,.916):vec3(.833,.837,.866);
        if(foliage)c*=vec3(.843,.844,.851)*treeLight;
        opacity=transfer;
    #endif
    gl_FragColor=vec4(clamp(c,0.,1.15),opacity);
}
