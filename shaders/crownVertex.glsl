// Four real ortho views of each Cycles tree. Interpolate in elevation rather
// than selecting a row or reversing a crown when the observer turns.
attribute vec3 anchor;
attribute vec2 stretch;
attribute vec3 sampleTile;
attribute vec3 bounds;
varying vec2 localUV;
varying vec2 sheetBase;
varying vec3 place;
varying vec3 blend;
varying float tone;
varying vec2 azimuth;
uniform vec3 sheet;
uniform float nearTrees;
uniform float timeOfDay;
uniform vec4 treeResponse[72];
varying vec4 treeGrade;
void main(){
    vec3 offset=cameraPosition-bounds;
    float d=length(offset);
    float weight=nearTrees>0.?smoothstep(nearTrees*.68,nearTrees,d):1.;
    if(weight<=0.){
        gl_Position=vec4(2.,2.,2.,1.);
        return;
    }
    vec3 mid=anchor+vec3(0.,0.,5.3*stretch.y);
    vec3 aim=normalize(cameraPosition-mid+vec3(.000001,0.,0.));
    vec3 right=normalize(vec3(-aim.y,aim.x,0.)+vec3(.000001,0.,0.));
    vec3 up=cross(aim,right);
    float z=max(0.,aim.z);
    float row=z<.43837?0.:z<.809017?1.:2.;
    float phase=row<.5?smoothstep(.05234,.43837,z):row<1.5?
                smoothstep(.43837,.809017,z):smoothstep(.809017,.98481,z);
    // Keep the orientation of a particular tree invariant across the light
    // plane. The overhead row uses world north even at the orbit pole.
    localUV=uv;
    sheetBase=sampleTile.xy+vec2(0.,row*2.);
    azimuth=right.xy;
    blend=vec3(weight,phase,row);
    tone=sampleTile.z;
    treeGrade=vec4(1.,1.,1.,0.);
    // Preserve the unmodified very distant / off-campus foliage. Evaluate
    // the matched radiance once per card corner, not once per visible pixel.
    if(d<192.){
        int n=int(sampleTile.y*sheet.x+sampleTile.x+.5);
        int offsetRow=min(n,17)*4+int(row);
        vec4 grade=mix(treeResponse[offsetRow],treeResponse[offsetRow+1],phase);
        vec3 offsetLight=grade.rgb;
        // Near batches seed foliage at the mesh centre. sampleTile.z was
        // seeded at the trunk and must still define the original UV flip.
        float seed=fract(dot(bounds.xy,vec2(.303157,.258719)));
        offsetLight+=(seed-.5)*vec3(.3023,.1407,.0762)+(.5-tone)*vec3(.2552,.1391,.2143);
        if(timeOfDay<.5){
            offsetLight+=aim.x*vec3(.0492,.0442,.0368)-aim.y*vec3(.0726,.0643,.0532)+vec3(-.045,-.0471,-.0998);
        }else if(timeOfDay<1.5){
            float west=max(0.,aim.x);
            offsetLight+=aim.x*vec3(-.0677,-.0466,-.0134)-aim.y*vec3(.0815,.0445,.0217)+z*vec3(-.0797,-.0949,-.0908)+vec3(-.1238,-.0053,.075);
            offsetLight+=west*(vec3(.2615,.2974,.1757)+west*vec3(.1178,-.3129,-.299));
        }else if(timeOfDay<2.5){
            offsetLight+=aim.x*vec3(.0228,.0228,.0224)-aim.y*vec3(.0317,.0312,.0311)+z*vec3(-.0982,-.0722,-.0448)+vec3(.2082,.1313,.0882);
        }else{
            offsetLight+=aim.x*vec3(.0109,.0121,.0161)-aim.y*vec3(.0133,.0146,.021)+z*vec3(-.1399,-.113,-.071)+vec3(.4248,.2747,.1655);
        }
        float gain=1.-smoothstep(50.,192.,d);
        treeGrade=vec4(mix(vec3(1.),exp(offsetLight),gain),gain*grade.a);
    }
    place=mid+sheet.z*(position.x*right*stretch.x+position.y*up*stretch.y);
    gl_Position=projectionMatrix*viewMatrix*vec4(place,1.);
}
