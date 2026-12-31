precision highp float;
varying vec2 localUV;
varying vec2 sheetBase;
varying vec3 place;
varying vec3 blend;
varying float tone;
varying vec4 treeGrade;
varying vec2 azimuth;
uniform vec3 sheet;
uniform sampler2D crowns;
uniform float timeOfDay;
uniform float haveSamples;
uniform sampler2D dMap;
uniform vec2 shadowSize;
uniform vec4 shadowTransform;
uniform float shadowScale;
vec2 sheetUV(vec2 xy,float row){
    vec2 coord=vec2(tone>.5?xy.x:1.-xy.x,xy.y);
    return (sheetBase+vec2(0.,row)+clamp(coord,vec2(.006),vec2(.994)))/sheet.xy;
}
void main(){
    float mask=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
    if(haveSamples<.5&&blend.x<1.&&mask>=blend.x)discard;
    float d=length(place-cameraPosition);
    vec4 texel=texture2D(crowns,sheetUV(localUV,0.));
    if(blend.y>.0){
        vec2 nextUV=localUV;
        float inside=1.;
        if(blend.z>1.5){
            nextUV=mat2(azimuth.x,azimuth.y,-azimuth.y,azimuth.x)*(localUV-.5)+.5;
            inside=1.-smoothstep(.487,.5,max(abs(nextUV.x-.5),abs(nextUV.y-.5)));
        }
        texel=mix(texel,texture2D(crowns,sheetUV(nextUV,2.))*inside,blend.y);
    }
    float edge=mix(.319,.197,smoothstep(46.,251.,d));
    float coverage=smoothstep(edge-.135,edge+.135,texel.a);
    if(haveSamples<.5){
        if(coverage<=.468)discard;
        coverage=1.;
    }else{
        // The near and far coverage ramps overlap gradually without a
        // full-density plateau. Spread the four hardware sample thresholds.
        float transfer=smoothstep(0.,.683,blend.x);
        coverage*=clamp(transfer+(.5-mask)*min(.219,2.*min(transfer,1.-transfer)),0.,1.);
        if(coverage<=.012)discard;
    }
    vec3 c=texel.rgb/max(.001,texel.a);
    c=(c*vec3(.936+.311*tone,.989+.166*tone,.976+.279*tone))+vec3(.031,.043,.018);
    float dusk=smoothstep(1.,2.,timeOfDay);
    float amber=smoothstep(.25,1.,timeOfDay)*(1.-dusk);
    c*=mix(mix(vec3(.98,1.,1.),vec3(1.153,.824,.69),amber),vec3(.32,.394,.534),dusk);
    float westLight=amber*max(0.,normalize(cameraPosition-place).x);
    c*=mix(vec3(1.),vec3(.217,.426,.572),westLight);
    // Keep the campus shadow field on the distant crowns as well.
    vec2 xy=(place.xy-shadowTransform.xy-place.z*shadowTransform.zw)*shadowScale;
    vec2 tap=clamp(xy/shadowSize,vec2(0.),vec2(1.));
    vec2 hh=texture2D(dMap,tap).rg*255.;
    float delta=(hh.x+256.*hh.y)*.0078125-place.z;
    if(min(tap.x,tap.y)>.0&&max(tap.x,tap.y)<1.)c*=1.-.25*smoothstep(2.4,7.6,delta);
    float dist=max(0.,d-74.-max(0.,cameraPosition.z-161.)*.94);
    vec3 fog=mix(vec3(.766,.837,.912),vec3(.923,.733,.599),amber);
    if(timeOfDay>2.5)c*=vec3(.62,.603,.49);
    // Light grey bark (including limewashed bases) shares these cards
    // with foliage, but does not share its strong chlorophyll correction.
    if(treeGrade.w>0.){
        float neutrality=texel.b/max(.001,max(texel.r,texel.g));
        float bark=smoothstep(.58,.78,neutrality);
        vec3 gain=mix(treeGrade.rgb,vec3(1.),bark);
        // Leave specular leaf tips room on the shoulder of the response.
        vec3 graded=c*gain;
        c=mix(graded,min(graded,.354+.538*graded),treeGrade.w);
    }else c*=treeGrade.rgb;
    fog=mix(fog,timeOfDay>2.5?vec3(.083,.121,.159):vec3(.22,.302,.501),dusk);
    float m=1.-exp(-pow(dist*(.000474+.000235*amber),1.318));
    c=mix(c,fog,min(.989,m));
    gl_FragColor=vec4(c,coverage);
}
