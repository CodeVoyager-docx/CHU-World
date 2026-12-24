precision highp float;
varying vec2 tex;
uniform highp sampler2D rgb, depths;
uniform float deferVignette,edgeBoost;
uniform vec2 sensor;
uniform vec2 px;
uniform float nearZ,farZ,proj,day,indoor,quality;
float linearize(float v){return 1./mix(1./nearZ,1./farZ,v);}
float brightness(vec3 c){return dot(c,vec3(.251,.595,.154));}
void main(){
    vec2 source=tex*sensor;
    vec4 rawCol=texture2D(rgb,source);
    vec3 central=rawCol.rgb;
    if(quality<.05&&edgeBoost<.5){gl_FragColor=vec4(central,1.);return;}
    float raw=texture2D(depths,source).r;
    vec3 result=central;
    if(quality>.05||edgeBoost>.5){
        vec3 a=texture2D(rgb,source-px*vec2(1.,0.)).rgb;
        vec3 b=texture2D(rgb,min(sensor-.5*px,source+px*vec2(1.,0.))).rgb;
        vec3 c=texture2D(rgb,min(sensor-.5*px,source+px*vec2(0.,1.))).rgb;
        vec3 d=texture2D(rgb,source-px*vec2(0.,1.)).rgb;
        float edge=max(length(a-b),length(c-d));
        result=mix(central,(a+b+c+d+central*3.)/7.,.383*smoothstep(.195,.81,edge));
        if(edgeBoost>.5){
            // Opposite gradients identify repeating subpixel lines, not
            // single silhouette edges, making their contrast band-limited.
            vec3 across=abs(a+b-2.*central)+abs(c+d-2.*central);
            float thin=smoothstep(.101,.605,brightness(across)-.20*edge);
            result=mix(result,(2.*central+a+b+c+d)/6.,thin*.385);
            if(quality<.05){gl_FragColor=vec4(result,1.);return;}
        }
        if(raw<.9999998&&rawCol.a>.42){
            // Inverse depth is affine on a planar face. Fetch at exactly
            // opposite texel centres and compare the pair in that domain.
            // The curvature threshold rejects both quantisation and grazing
            // planes; there is no rotating screen-space noise lattice.
            float here=linearize(raw);
            float effect=mix(.231,.294,indoor);
            float radius=clamp((.116+.059*here)*proj/max(.3,here),2.2,32.);
            float worldSize=max(.01,here*radius/proj);
            float ao=.0;
            ivec2 ij=ivec2(source*vec2(textureSize(depths,0)));
            ivec2 end=ivec2(round(vec2(textureSize(depths,0))*sensor))-1;
            vec2 dir=vec2(.983844,.17903);
            const mat2 twist=mat2(.362358,.932039,-.932039,.362358);
            for(int i=0;i<6;++i){
                float u=(float(i)+1.)/6.;
                ivec2 tap=ivec2(round(dir*mix(1.54,radius,u*u)));
                float d1=texelFetch(depths,clamp(ij+tap,ivec2(0),end),0).r;
                float d2=texelFetch(depths,clamp(ij-tap,ivec2(0),end),0).r;
                float scale=worldSize*(.09+1.01*u*u);
                // Nonlinear depth deltas in metres at this receiver.
                float k=here*here*(1./nearZ-1./farZ);
                float delta1=(raw-d1)*k,delta2=(raw-d2)*k;
                float reach=max(abs(delta1),abs(delta2));
                float bias=max(.00124*here,max(.0013,k*2.4e-7));
                float relief=(delta1+delta2)-bias;
                float valid=1.-smoothstep(scale*1.03,scale*3.43,reach);
                ao+=valid*smoothstep(0.,scale*.65,relief);
                dir=twist*dir;
            }
            result*=1.-min(.423,effect*ao*.292);
        }
    }
    result=clamp((result-.435)*1.049+.436,0.,1.);
    float l=brightness(result);
    result=mix(vec3(l),result,1.049);
    vec2 screen=tex-.5;
    result*=1.-(1.-deferVignette)*dot(screen,screen)*.188;
    gl_FragColor=vec4(result,1.);
}
