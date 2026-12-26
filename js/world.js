/* Verdant Reach — a new seeded landscape. Logical landmark IDs remain
   stable so old characters/quests survive a physical-world replacement. */
(function(AC){
  'use strict';
  const U=AC.U,TAU=U.TAU,REGIONS=AC.DATA.REGIONS;
  const REVISION=2,NAME='The Verdant Reach';
  const RADIUS=800,WORLD_RADIUS=4600,WALL_R=818,WALL_THICKNESS=26,OUTSKIRT_SPAN=9600,TERRAIN_AMP=55;
  const GATE={angle:Math.PI/2,x:0,y:WALL_R,halfWidth:88};
  const monolith={x:0,y:-650,r:38},godflame={x:0,y:0,r:26},start={x:0,y:-430},guide={x:105,y:-465,r:16};
  const road={x:0,y:1700,width:120,from:790,to:2520};
  function roadX(y){return 75*Math.sin(U.clamp((y-900)/500,0,Math.PI));}
  const villageStart={x:45,y:2220},portal={x:0,y:892,r:56};
  function seededRandom(seed){let s=seed>>>0;return()=>{s=(s+0x6D2B79F5)>>>0;let t=Math.imul(s^(s>>>15),1|s);t^=t+Math.imul(t^(t>>>7),61|t);return((t^(t>>>14))>>>0)/4294967296;};}
  const rng=seededRandom(0x6A7DE2);
  const pillars=Array.from({length:6},(_,i)=>{const a=.55+i*TAU/6;return{x:Math.cos(a)*560,y:Math.sin(a)*560,r:27,height:65+i%3*15,broken:i%2===0};});
  const camps=[{id:0,x:470,y:-125,hounds:[[540,-180]]},{id:1,x:-420,y:-185,hounds:[[-490,-240]]},{id:2,x:135,y:480,hounds:[[210,540]]}];
  const hollowSpawns=[[250,-260],[-260,-320],[300,160],[-235,235],[450,350],[-470,370]];
  const fieldBosses=[
    {id:'mirewarden',kind:'mirewarden',name:'The Mire Warden',x:-1580,y:1200,denX:-1550,denY:1100,roam:430,accent:'#70aa61',region:'cinderfen',intro:'The green reeds bend beneath an ancient watch.'},
    {id:'bonereader',kind:'bonereader',name:'The Bone Reader',x:-1630,y:-1080,denX:-1450,denY:-1100,roam:450,accent:'#ddcda4',region:'bonefields',intro:'Among the bluebells, the old names are still being counted.'},
    {id:'cindersaint',kind:'cindersaint',name:'The Cinder Saint',x:970,y:-3490,denX:900,denY:-3450,roam:420,accent:'#e4a060',region:'emberpeak',intro:'One candle still burns beneath the mountain pines.'},
    {id:'voidwalker',kind:'voidwalker',name:'The Hollow Silence',x:-3110,y:1510,denX:-3100,denY:1550,roam:500,accent:'#bd93c6',region:'far_silence',intro:'Autumn leaves settle around the keeper of the quiet.'},
  ];
  const river={name:'The Willowrun',width:100,points:[[-1900,-3220],[-2190,-2600],[-1640,-1940],[-1190,-1230],[-1080,-600],[-1160,100],[-1000,820],[-540,1370],[160,1580],[820,1480],[1670,1300]]};
  const lakes=[{name:'Lake Azure',x:1790,y:1320,rx:370,ry:295,level:1.8},{name:'Mirrorwater Pond',x:2330,y:-750,rx:175,ry:125,level:7.5}];
  function riverAt(x,y){
    let best={d:Infinity,t:0,x:0,y:0,angle:0};
    for(let i=0;i<river.points.length-1;i++){
      const a=river.points[i],b=river.points[i+1],dx=b[0]-a[0],dy=b[1]-a[1];
      const q=U.clamp(((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy),0,1),px=a[0]+dx*q,py=a[1]+dy*q,d=Math.hypot(x-px,y-py);
      if(d<best.d)best={d,t:(i+q)/(river.points.length-1),x:px,y:py,angle:Math.atan2(dy,dx)};
    }
    best.level=27*(1-best.t)+1.8;best.halfWidth=river.width*.5+Math.sin(best.t*16)*8;
    return best;
  }
  const bridges=[
    {id:'bridge-north',x:-1190,y:-1230,angle:Math.atan2(630,110)+Math.PI/2,w:158,d:50},
    {id:'bridge-west',x:-1050,y:600,angle:Math.atan2(720,160)+Math.PI/2,w:156,d:54},
    {id:'bridge-village',x:72,y:1554,angle:Math.atan2(210,700)+Math.PI/2,w:170,d:54},
  ];
  bridges.forEach(b=>{b.level=riverAt(b.x,b.y).level+2.4;});
  function onBridge(x,y){for(const b of bridges){const dx=x-b.x,dy=y-b.y,c=Math.cos(b.angle),s=Math.sin(b.angle);if(Math.abs(dx*c+dy*s)<b.w*.5&&Math.abs(-dx*s+dy*c)<b.d*.5)return b;}return null;}
  function waterAt(x,y){
    if(onBridge(x,y))return null;
    for(const l of lakes){const q=Math.hypot((x-l.x)/l.rx,(y-l.y)/l.ry);if(q<.98)return{level:l.level,depth:5,kind:'lake'};}
    const r=riverAt(x,y);return r.d<r.halfWidth?{level:r.level,depth:5,kind:'river'}:null;
  }
  const housePalette=[
    {wall:'#e4d3a8',roof:'#b95c40'},{wall:'#b6d5d8',roof:'#396b88'},
    {wall:'#d2c5ae',roof:'#648851'},{wall:'#dfb9ad',roof:'#746183'},
    {wall:'#c2d49f',roof:'#a7603e'},{wall:'#dce3df',roof:'#4c7590'},
  ];
  const houses=[
    [-265,1160,96,76,52], [290,1230,94,78,56],[-390,1260,104,80,60],[-235,1350,92,80,50],
    [420,1375,106,82,62],[245,1690,92,76,52],[-400,1630,108,84,58],[-250,1740,100,78,56],
    [420,1800,96,78,54],[245,1860,96,78,58],[-370,1910,112,88,60],[-250,2030,96,80,54],
    [255,2110,92,74,52],[430,2210,100,80,58],[-445,2240,104,84,60],[-235,2320,94,76,52],
    [255,2400,100,78,58],[-620,1800,140,104,88],[610,1690,124,100,82],
  ].map((v,i)=>({x:v[0],y:v[1],w:v[2],d:v[3],h:v[4],id:i,style:i%6,lit:i%3!==1,roofH:Math.round(v[4]*.5),wallColor:housePalette[i%6].wall,roofColor:housePalette[i%6].roof}));
  const npcs=[
    {id:'smith',name:'The Ashwright',title:'Keeper of the Forge',x:-175,y:1540,r:16,accent:'#d29a55',cloak:'#68412e',gift:{type:'weapon',id:'flintlock'},greet:'Green shoots grow through the old forge stones.',give:'Keep your blade. Take some thunder too.',after:'There is more than one answer to a road.'},
    {id:'alchemist',name:'Sister Malva',title:'Tear-Brewer',x:170,y:2070,r:15,accent:'#81b36e',cloak:'#396f53',gift:{type:'flask',amount:1},greet:'The valley is green again. Some promises outlive a crown.',give:'A fourth vial, brewed from the gardens of Hearthglen.',after:'Rest at a waystone. Let the valley remember you.'},
    {id:'pilgrim',name:'Old Rennick',title:'Pilgrim, Three Times Over',x:-150,y:2190,r:15,accent:'#d3ac63',cloak:'#596380',gift:{type:'runes',amount:350},greet:'A road beneath living trees. I never thought I would see it.',give:'Take the runes. Bring back a story.',after:'The three Sentinels still hold their forgotten vigils.'},
    {id:'hermit',name:'The Veiled Hermit',title:'Keeper of a Broken Vigil',x:550,y:1460,r:15,accent:'#a48cd8',cloak:'#605375',gift:{type:'fragment',amount:1},greet:'The woods have kept the names we lost.',give:'This fragment remembers a promise.',after:'Gather the six memories along the living roads.'},
  ];
  const waystones=REGIONS.map((r,i)=>{
    let x=r.x+Math.cos(i*1.7)*r.r*.27,y=r.y+Math.sin(i*1.7)*r.r*.24;
    if(r.id==='road'){x=120;y=1650;}if(r.id==='hollowmere'){x=1280;y=1160;}if(r.id==='wraithmoor'){x=2180;y=-1230;}
    return{id:'waystone_'+r.id,kind:'waystone',solid:false,x:Math.round(x),y:Math.round(y),regionId:r.id,name:['The Hearthstone','The Reedwatch','Azure Cairn','The Bellflower Stone','The Green Watch','The Silver Marker','The Bridgekeeper','Highwatch Cairn','The Amber Stone'][i],regionName:r.name,accent:r.tint,h:84,r:15,index:i};
  });
  const MERCHANTS=[
    {id:'m_smith',x:-170,y:1770,name:'The Ashwright',title:'Stall of Iron',accent:'#d29a55',stock:'armour',region:'road'},
    {id:'m_alchemist',x:195,y:2270,name:'Sister Malva',title:'Garden Remedies',accent:'#8fce8a',stock:'potions',region:'road'},
    {id:'m_scout',x:-240,y:-690,name:'Old Thore',title:'The Garden Stall',accent:'#d98a4a',stock:'supplies',region:'bonefields'},
    {id:'m_lore',x:535,y:-665,name:'The Lore Keeper',title:'Stall of Names',accent:'#a48cd8',stock:'boons',region:'bonefields'},
    {id:'m_ember',x:1120,y:-2980,name:'The Harbinger',title:'Highland Remedies',accent:'#c98f56',stock:'potions',region:'emberpeak'},
    {id:'m_wind',x:-1680,y:1510,name:'The Windcaller',title:'Reedwater Provisions',accent:'#9db7c8',stock:'supplies',region:'cinderfen'},
    {id:'m_hollow',x:1360,y:1630,name:'The Forgotten',title:'The Lakeside Stall',accent:'#61bad2',stock:'armour',region:'hollowmere'},
    {id:'m_thorn',x:770,y:-1830,name:'The Thorn Keeper',title:'Greenwood Rites',accent:'#79ba6b',stock:'boons',region:'thornwood'},
    {id:'m_bone',x:-1750,y:-860,name:'The Bone-Seller',title:'Bellflower Supplies',accent:'#b9a974',stock:'supplies',region:'bonefields'},
    {id:'m_sunken',x:-2510,y:-1930,name:'The Wayfarer',title:'Bridgekeeper Trade',accent:'#9bbca0',stock:'armour',region:'sunkenroad'},
    {id:'m_silence',x:-2850,y:1720,name:'The Quiet One',title:'Amberwood Rites',accent:'#dfad5e',stock:'boons',region:'far_silence'},
  ].map(m=>({...m,greeting:'The living roads bring pilgrims and stories. What do you need?'}));
  const mapRoads=[];
  const main=[];for(let y=2520;y>=790;y-=60)main.push([roadX(y),y]);main.push([0,700],[0,300],[0,0]);mapRoads.push({width:120,pts:main});
  const routes=[
    ['cinderfen',[[-1050,600],[-1180,920]]],['hollowmere',[[550,1750],[1050,1490]]],
    ['bonefields',[[-1050,600],[-1190,-1230]]],['thornwood',[[1040,400],[1190,-750],[650,-1550]]],
    ['wraithmoor',[[1100,300],[1650,-530]]],['sunkenroad',[[-1050,600],[-1190,-1230],[-2070,-1740]]],
    ['emberpeak',[[1050,200],[1200,-1350],[1030,-2520]]],['far_silence',[[-1050,600],[-1920,1190],[-2610,1600]]],
  ];
  for(const [id,via]of routes){const r=REGIONS.find(r=>r.id===id);mapRoads.push({width:50,pts:[[0,950],...via,[r.x,r.y]]});}
  for(const b of bridges)mapRoads.push({width:42,pts:[[b.x-Math.cos(b.angle)*180,b.y-Math.sin(b.angle)*180],[b.x,b.y],[b.x+Math.cos(b.angle)*180,b.y+Math.sin(b.angle)*180]]});
  function segmentDistance(x,y,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],q=U.clamp(((x-a[0])*dx+(y-a[1])*dy)/Math.max(1,dx*dx+dy*dy),0,1);return Math.hypot(x-a[0]-q*dx,y-a[1]-q*dy);}
  function pathDistance(x,y){let d=Infinity;for(const p of mapRoads)for(let i=1;i<p.pts.length;i++)d=Math.min(d,segmentDistance(x,y,p.pts[i-1],p.pts[i]));return d;}
  const props=[{type:'well',x:-65,y:1940,r:22,solid:true},{type:'cart',x:160,y:1910,r:16,rot:.35,solid:true},{type:'barrel',x:-155,y:1775,r:7,solid:true},{type:'crate',x:260,y:2270,r:9,solid:true}];
  for(let y=1100,i=0;y<2500;y+=190,i++)props.push({type:'lamp',x:roadX(y)+(i%2?77:-77),y,r:5,solid:true});
  const flowerBeds=houses.map((h,i)=>({x:h.x+(h.x<0?1:-1)*(h.w*.5+22),y:h.y-25,r:18,color:['#e6c85d','#c598d9','#f49ea1','#eeeece'][i%4]}));
  function clearLandmark(x,y,margin=80){
    if(U.dist(x,y,villageStart.x,villageStart.y)<100)return true;
    if(houses.some(h=>Math.abs(x-h.x)<h.w/2+margin&&Math.abs(y-h.y)<h.d/2+margin))return true;
    return [...npcs,...waystones,...MERCHANTS,...fieldBosses,...fieldBosses.map(b=>({x:b.denX,y:b.denY})),guide,monolith,...camps].some(p=>U.dist(x,y,p.x,p.y)<margin+45);
  }
  for(let i=0;i<60;i++){
    const x=(rng()<.5?-1:1)*(160+rng()*640),y=1120+rng()*1450;
    if(clearLandmark(x,y,55)||pathDistance(x,y)<78||waterAt(x,y))continue;
    props.push({type:'tree',x,y,r:8,scale:1+rng()*.65,solid:true,species:i%4===0?'blossom':'oak'});
  }
  const regionProps=[];
  for(const region of REGIONS){
    const count=region.biome==='forest'||region.biome==='autumn'?120:75;
    for(let i=0;i<count;i++){
      const a=rng()*TAU,d=Math.sqrt(rng())*region.r,x=region.x+Math.cos(a)*d,y=region.y+Math.sin(a)*d;
      if(Math.hypot(x,y)>WORLD_RADIUS-180||Math.hypot(x,y)<950||clearLandmark(x,y,120)||pathDistance(x,y)<55||waterAt(x,y))continue;
      const roll=rng();let type=roll<.55?'tree':roll<.7?'flower':'rock';
      if(region.biome==='water'||region.biome==='marsh')type=roll<.45?'reed':roll<.7?'tree':'flower';
      if(region.biome==='meadow')type=roll<.18?'tree':roll<.85?'flower':'rock';
      if(region.biome==='alpine')type=roll<.6?'tree':'rock';
      regionProps.push({type,x:Math.round(x),y:Math.round(y),r:type==='tree'?8:5,scale:.9+rng()*.9,solid:type==='tree',regionId:region.id,species:region.species||'oak',color:region.tint});
    }
  }
  // Living trees inside the garden, with a broad clear fighting/quest area.
  for(let i=0;i<28;i++){
    const a=rng()*TAU,d=620+rng()*130,x=Math.cos(a)*d,y=Math.sin(a)*d;
    if(clearLandmark(x,y,85)||Math.abs(x)<120||U.dist(x,y,godflame.x,godflame.y)<260)continue;
    props.push({type:'tree',x,y,r:8,scale:.85+rng()*.5,solid:true,species:i%5===0?'blossom':'oak'});
  }
  const gateTowers=[{x:-102,y:WALL_R,r:24,h:120},{x:102,y:WALL_R,r:24,h:120}];
  const portalStones=[{x:-58,y:portal.y,r:13,h:100},{x:58,y:portal.y,r:13,h:100}];
  const decor=Array.from({length:25},()=>{const a=rng()*TAU,r=280+rng()*440;return{x:Math.cos(a)*r,y:Math.sin(a)*r,r:3+rng()*5,a};});
  const colliders=[...pillars,...gateTowers,...portalStones,...npcs,...props.filter(p=>p.solid),...regionProps.filter(p=>p.solid),...waystones.map(w=>({...w,r:13})),monolith].map(p=>({x:p.x,y:p.y,r:p.r}));
  const boxes=houses.map(h=>({x:h.x,y:h.y,hw:h.w/2,hh:h.d/2,house:h.id}));
  const mountains=[];for(let belt=0;belt<3;belt++)for(let i=0;i<34;i++){
    const a=i/34*TAU+(rng()-.5)*.12,r=4900+belt*700+rng()*350;
    if(Math.sin(a)>.6&&belt===0)continue;
    mountains.push({x:Math.cos(a)*r,y:Math.sin(a)*r,r:240+rng()*300,h:260+belt*170+rng()*180,cap:.32+belt*.08,rot:rng()*TAU,tilt:(rng()-.5)*.04,shade:rng()});
  }
  function regionAt(x,y){let best=null,d=Infinity;for(const r of REGIONS){const v=U.dist(x,y,r.x,r.y);if(v<r.r&&v<d){best=r;d=v;}}return best;}
  function terrainRaw(x,y){
    let h=(Math.sin(x*.0019+y*.00065)*.8+Math.cos(y*.0022-x*.00045)*.65+Math.sin(x*.006-y*.004)*.18)*TERRAIN_AMP;
    const north=U.clamp((-y-1700)/2100,0,1);h+=north*north*130;
    h+=Math.sin(x*.012+y*.009)*3.5;
    return h;
  }
  function terrainHeight(x,y){
    const d=Math.hypot(x,y),arena=U.smooth(U.clamp((d-900)/650,0,1));
    const inX=1-U.clamp((Math.abs(x)-820)/360,0,1),inY=U.clamp((y-560)/440,0,1)*U.clamp((2860-y)/440,0,1);
    let h=terrainRaw(x,y)*Math.min(arena,1-U.smooth(inX*inY));
    if(d<900)return h;
    const b=onBridge(x,y);if(b)return b.level;
    const r=riverAt(x,y),bank=r.halfWidth+70;
    if(r.d<bank){const t=U.clamp(r.d/r.halfWidth,0,1),channel=r.level-5+U.smooth(t)*8;h=U.lerp(channel,h,U.smooth(U.clamp((r.d-r.halfWidth)/70,0,1)));}
    for(const l of lakes){const q=Math.hypot((x-l.x)/l.rx,(y-l.y)/l.ry);if(q<1.25){const basin=l.level-5+U.smooth(U.clamp((q-.65)/.4,0,1))*9;h=U.lerp(basin,h,U.smooth(U.clamp((q-1.05)/.2,0,1)));}}
    return h;
  }
  function nearestWaystone(x,y){let best=null,d=Infinity;for(const w of waystones){const v=U.dist(x,y,w.x,w.y);if(v<d){d=v;best=w;}}return best?{waystone:best,dist:d}:null;}
  function resolveWall(x,y,radius){
    const d=Math.hypot(x,y),inner=WALL_R-WALL_THICKNESS/2-radius,outer=WALL_R+WALL_THICKNESS/2+radius;
    if(d<=inner||d>=outer)return null;
    if(Math.abs(U.angleDiff(Math.atan2(y,x),GATE.angle))*d<GATE.halfWidth)return null;
    const k=(d<WALL_R?inner:outer)/Math.max(.001,d);return{x:x*k,y:y*k};
  }
  function resolveBox(x,y,r,b){
    const nx=U.clamp(x,b.x-b.hw,b.x+b.hw),ny=U.clamp(y,b.y-b.hh,b.y+b.hh),dx=x-nx,dy=y-ny,d=Math.hypot(dx,dy);
    if(d>=r)return null;if(d>.0001)return{x:x+dx*(r-d)/d,y:y+dy*(r-d)/d};
    const faces=[x-(b.x-b.hw),b.x+b.hw-x,y-(b.y-b.hh),b.y+b.hh-y],m=Math.min(...faces);
    return m===faces[0]?{x:b.x-b.hw-r,y}:m===faces[1]?{x:b.x+b.hw+r,y}:m===faces[2]?{x,y:b.y-b.hh-r}:{x,y:b.y+b.hh+r};
  }
  function resolveCircle(x,y,radius){
    const d=Math.hypot(x,y),limit=WORLD_RADIUS-radius;if(d>limit){x=x/d*limit;y=y/d*limit;}
    for(let pass=0;pass<3;pass++){
      const wall=resolveWall(x,y,radius);if(wall){x=wall.x;y=wall.y;}
      for(const c of colliders){const dx=x-c.x,dy=y-c.y,r=c.r+radius,d=Math.hypot(dx,dy);if(d<r){if(d<.0001){x=c.x+r;y=c.y;}else{x=c.x+dx/d*r;y=c.y+dy/d*r;}}}
      for(const b of boxes){const v=resolveBox(x,y,radius,b);if(v){x=v.x;y=v.y;}}
    }return{x,y};
  }
  function hitsSolid(x,y,r){if(Math.hypot(x,y)>WORLD_RADIUS-r||resolveWall(x,y,r))return true;return colliders.some(c=>U.dist(x,y,c.x,c.y)<c.r+r)||boxes.some(b=>resolveBox(x,y,r,b));}
  function insideArena(x,y,margin=0){return Math.hypot(x,y)<=RADIUS-margin;}
  let texture=null,outskirts=null;
  function drawWater(g,px,py,k,palette){
    const colors=palette||{water:'#438fa5',light:'#6cbece',shore:'#acd4a0',road:'#b68d59'};
    g.lineCap='round';g.lineJoin='round';
    g.beginPath();river.points.forEach((p,i)=>i?g.lineTo(px(p[0]),py(p[1])):g.moveTo(px(p[0]),py(p[1])));
    g.strokeStyle=colors.shore;g.lineWidth=(river.width+75)*k;g.stroke();
    g.strokeStyle=colors.water;g.lineWidth=river.width*k;g.stroke();
    g.strokeStyle=colors.light;g.lineWidth=river.width*.55*k;g.stroke();
    for(const l of lakes){g.beginPath();g.ellipse(px(l.x),py(l.y),l.rx*k,l.ry*k,0,0,TAU);g.fillStyle=colors.water;g.fill();g.strokeStyle=colors.shore;g.lineWidth=12*k;g.stroke();}
    for(const b of bridges){g.save();g.translate(px(b.x),py(b.y));g.rotate(b.angle);g.fillStyle=colors.road;g.fillRect(-b.w*k/2,-b.d*k/2,b.w*k,b.d*k);g.restore();}
  }
  function buildOutskirtsTexture(){
    if(outskirts)return outskirts;
    const c=document.createElement('canvas');c.width=c.height=4096;const g=c.getContext('2d'),k=4096/OUTSKIRT_SPAN,px=x=>(x+OUTSKIRT_SPAN/2)*k,py=y=>(y+OUTSKIRT_SPAN/2)*k;
    const rand=seededRandom(0xFEA7);g.fillStyle='#61984f';g.fillRect(0,0,4096,4096);
    for(let i=0;i<380;i++){const x=rand()*4096,y=rand()*4096,r=80+rand()*440,grad=g.createRadialGradient(x,y,0,x,y,r);grad.addColorStop(0,i%2?'rgba(45,101,64,.34)':'rgba(174,194,86,.30)');grad.addColorStop(1,'rgba(100,150,60,0)');g.fillStyle=grad;g.beginPath();g.arc(x,y,r,0,TAU);g.fill();}
    for(const region of REGIONS){const x=px(region.x),y=py(region.y),r=region.r*k,grad=g.createRadialGradient(x,y,r*.2,x,y,r);grad.addColorStop(0,region.tint);grad.addColorStop(1,'rgba(80,140,60,0)');g.fillStyle=grad;g.beginPath();g.arc(x,y,r,0,TAU);g.fill();}
    for(const p of mapRoads){g.beginPath();p.pts.forEach((v,i)=>i?g.lineTo(px(v[0]),py(v[1])):g.moveTo(px(v[0]),py(v[1])));g.lineWidth=p.width*k;g.lineJoin=g.lineCap='round';g.strokeStyle=p.width>80?'#b3aa87':'#a8a17c';g.stroke();}
    for(const h of houses){const x=roadX(h.y),door=h.x+(h.x<0?1:-1)*(h.w/2);g.beginPath();g.moveTo(px(x),py(h.y));g.lineTo(px(door),py(h.y));g.lineWidth=15*k;g.strokeStyle='#b0aa85';g.stroke();}
    drawWater(g,px,py,k);
    for(const w of waystones){g.fillStyle='#9caa83';g.beginPath();g.arc(px(w.x),py(w.y),35*k,0,TAU);g.fill();}
    for(let i=0;i<35000;i++){const x=rand()*4096,y=rand()*4096;g.fillStyle=i%3?'rgba(38,94,47,.12)':'rgba(201,211,113,.17)';g.fillRect(x,y,.7+rand()*1.3,.7+rand()*1.6);}
    outskirts=c;return c;
  }
  function buildTexture(){
    if(texture)return texture;const size=(RADIUS+120)*2,c=document.createElement('canvas');c.width=c.height=size;const g=c.getContext('2d'),cx=size/2,rand=seededRandom(0x6A7DE);
    g.fillStyle='#5a964b';g.fillRect(0,0,size,size);
    for(let i=0;i<130;i++){const a=rand()*TAU,r=Math.sqrt(rand())*800,x=cx+Math.cos(a)*r,y=cx+Math.sin(a)*r,grad=g.createRadialGradient(x,y,0,x,y,100+rand()*100);grad.addColorStop(0,i%2?'rgba(167,191,100,.30)':'rgba(42,107,65,.32)');grad.addColorStop(1,'rgba(70,140,70,0)');g.fillStyle=grad;g.beginPath();g.arc(x,y,180,0,TAU);g.fill();}
    g.lineCap='round';g.strokeStyle='#a7aaa0';g.lineWidth=32;
    const paths=[[[0,780],[0,300],[0,0]],[[0,0],[0,-650]],...camps.map(p=>[[0,0],[p.x,p.y]])];
    for(const p of paths){g.beginPath();p.forEach((v,i)=>i?g.lineTo(cx+v[0],cx+v[1]):g.moveTo(cx+v[0],cx+v[1]));g.stroke();}
    g.fillStyle='#9fa999';g.beginPath();g.arc(cx,cx,100,0,TAU);g.fill();
    g.strokeStyle='#c2b673';g.lineWidth=4;for(const r of [110,180]){g.beginPath();g.arc(cx,cx,r,0,TAU);g.stroke();}
    for(let i=0;i<6500;i++){const a=rand()*TAU,r=Math.sqrt(rand())*790;g.fillStyle=i%2?'rgba(31,91,45,.18)':'rgba(230,226,146,.20)';g.fillRect(cx+Math.cos(a)*r,cx+Math.sin(a)*r,1.5,2);}
    texture=c;return c;
  }
  AC.World={REVISION,NAME,RADIUS,WORLD_RADIUS,WALL_R,WALL_THICKNESS,GATE,monolith,godflame,start,guide,portal,villageStart,road,roadX,
    pillars,camps,hollowSpawns,fieldBosses,npcs,houses,props,housePalette,flowerBeds,gateTowers,portalStones,waystones,MERCHANTS,regionProps,REGIONS,mapRoads,
    river,lakes,bridges,riverAt,waterAt,onBridge,pathDistance,drawWater,regionAt,nearestWaystone,terrainHeight,TERRAIN_AMP,mountains,decor,colliders,boxes,
    resolveCircle,hitsSolid,insideArena,buildTexture,buildOutskirtsTexture,OUTSKIRT_SPAN,textureSize:()=>(RADIUS+120)*2};
})(window.AC);
