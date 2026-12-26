/* Verdant Reach 3D dressing: living trees, water, bridges, flowers and
   local grass. Shared/instanced geometry keeps the new forests affordable. */
(function(AC){
  'use strict';
  const V={trees:[],water:[],clouds:[],grassCell:'',scene:null,mat:null,
    configure(scene,material){this.scene=scene;this.mat=material;this.T=window.THREE;},
    tree(scale=1,species='oak'){
      const T=this.T,m=this.mat,g=new T.Group(),H=(species==='pine'?120:105)*scale;
      g.name='Living '+species;g.userData.verdantTree=true;
      if(!this.leafGeo)this.leafGeo=new T.IcosahedronGeometry(1,1);
      if(!this.coneGeo)this.coneGeo=new T.ConeGeometry(1,1,9);
      if(!this.leafMat)this.leafMat=m('#ffffff',{surface:'leaf',repeat:[2,2],roughness:.88});
      if(!this.barks)this.barks={};
      if(!this.barks[species])this.barks[species]=m(species==='birch'?'#d4dfcd':'#795033',{surface:'wood',repeat:[1,3],roughness:.9});
      const bark=this.barks[species];
      const trunk=new T.Mesh(new T.CylinderGeometry(1.8*scale,4.5*scale,H*.68,10),bark);
      trunk.position.y=H*.34;trunk.castShadow=trunk.receiveShadow=true;g.add(trunk);
      const crown=new T.Group();crown.position.y=H*.58;g.add(crown);
      const palettes={oak:['#477f36','#5c9b42','#76ab4d','#3f743b'],birch:['#90b968','#a9ca7e','#6f9e50'],willow:['#69a464','#86b77a','#4e8b61'],blossom:['#e4acbb','#eebdc8','#d69cae','#cee0b1'],autumn:['#d6a03b','#d17939','#e4bf58','#b58d36'],pine:['#315f45','#3e7753','#54875d']};
      const colors=palettes[species]||palettes.oak,n=species==='pine'?5:10;
      const canopy=new T.InstancedMesh(species==='pine'?this.coneGeo:this.leafGeo,this.leafMat,n);
      canopy.castShadow=canopy.receiveShadow=true;canopy.frustumCulled=false;
      const matrix=new T.Matrix4(),q=new T.Quaternion(),p=new T.Vector3(),s=new T.Vector3();
      for(let i=0;i<n;i++){
        if(species==='pine'){p.set(0,i*H*.08,0);s.set((29-i*3.6)*scale,39*scale,(29-i*3.6)*scale);}
        else{const a=i/7*Math.PI*2,r=(i<7?17:5)*scale;p.set(Math.cos(a)*r,(i<7?8:27+(i-7)*6)*scale,Math.sin(a)*r);s.set((species==='birch'?13:22)*scale,(species==='willow'?20:16)*scale,(species==='birch'?13:20)*scale);}
        matrix.compose(p,q,s);canopy.setMatrixAt(i,matrix);canopy.setColorAt(i,new T.Color(colors[i%colors.length]));
      }
      canopy.instanceMatrix.needsUpdate=true;if(canopy.instanceColor)canopy.instanceColor.needsUpdate=true;crown.add(canopy);
      // Branches support the crown, rather than a floating sphere of leaves.
      const branchGeo=new T.CylinderGeometry(.6*scale,1.4*scale,1,7);
      const branches=new T.InstancedMesh(branchGeo,bark,4);
      for(let i=0;i<4;i++){
        const a=i*Math.PI/2+.3,start=new T.Vector3(0,H*.45,0),end=new T.Vector3(Math.cos(a)*18*scale,H*.78,Math.sin(a)*18*scale),dir=end.clone().sub(start);
        q.setFromUnitVectors(new T.Vector3(0,1,0),dir.clone().normalize());matrix.compose(start.add(end).multiplyScalar(.5),q,new T.Vector3(1,dir.length(),1));branches.setMatrixAt(i,matrix);
      }
      branches.castShadow=true;g.add(branches);
      this.trees.push({root:g,crown,phase:this.trees.length*.73});return g;
    },
    waterMaterial(){
      if(this.waterMat)return this.waterMat;
      const T=this.T,c=document.createElement('canvas');c.width=c.height=64;const ctx=c.getContext('2d'),img=ctx.createImageData(64,64);
      for(let y=0;y<64;y++)for(let x=0;x<64;x++){const i=(y*64+x)*4;img.data[i]=128+Math.sin(x*.65+y*.23)*20;img.data[i+1]=128+Math.cos(y*.55-x*.18)*20;img.data[i+2]=248;img.data[i+3]=255;}
      ctx.putImageData(img,0,0);const normal=new T.CanvasTexture(c);normal.wrapS=normal.wrapT=T.RepeatWrapping;normal.repeat.set(5,5);
      this.normal=normal;this.waterMat=this.mat('#54aabf',{roughness:.2,metalness:.16,transparent:true,opacity:.86,depthWrite:false,envMap:true,envMapIntensity:.6,side:T.DoubleSide});
      this.waterMat.normalMap=normal;this.waterMat.normalScale=new T.Vector2(.32,.32);return this.waterMat;
    },
    build(scene){
      const T=this.T,W=AC.World,mat=this.waterMaterial();
      const pos=[],uv=[],indices=[];let row=0;
      for(let i=0;i<W.river.points.length-1;i++){
        const a=W.river.points[i],b=W.river.points[i+1],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz),n=Math.ceil(len/35),nx=-dz/len,nz=dx/len;
        for(let j=0;j<=n;j++){
          const f=j/n,x=a[0]+dx*f,z=a[1]+dz*f,r=W.riverAt(x,z);
          for(const side of [-1,1]){const px=x+nx*r.halfWidth*side,pz=z+nz*r.halfWidth*side;pos.push(px,r.level+.12,pz);uv.push(px/700,pz/700);}
          if(j>0){const k=row*2;indices.push(k-2,k,k-1,k-1,k,k+1);}row++;
        }
      }
      const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(indices);geo.computeVertexNormals();
      const river=new T.Mesh(geo,mat);river.name='Willowrun River';river.renderOrder=2;scene.add(river);this.water.push(river);
      for(const lake of W.lakes){const g=new T.CircleGeometry(1,80);g.rotateX(-Math.PI/2);const mesh=new T.Mesh(g,mat);mesh.scale.set(lake.rx,1,lake.ry);mesh.position.set(lake.x,lake.level+.12,lake.y);mesh.name=lake.name;mesh.renderOrder=2;scene.add(mesh);this.water.push(mesh);}
      for(const b of W.bridges)this.bridge(b);
      this.flowers();this.makeGrass();this.makeClouds();
    },
    bridge(b){
      const T=this.T,g=new T.Group(),wood=this.mat('#b48c5b',{surface:'wood',repeat:[2,1],roughness:.8});
      g.name=b.id;g.position.set(b.x,b.level,b.y);g.rotation.y=-b.angle;
      const count=Math.ceil(b.w/7),planks=new T.InstancedMesh(new T.BoxGeometry(b.w/count-.4,2.4,b.d),wood,count),matrix=new T.Matrix4();
      for(let i=0;i<count;i++){matrix.makeTranslation(-b.w/2+(i+.5)*b.w/count,-1.1,0);planks.setMatrixAt(i,matrix);}planks.castShadow=planks.receiveShadow=true;g.add(planks);
      const posts=new T.InstancedMesh(new T.BoxGeometry(3,18,3),wood,12);
      for(let i=0;i<12;i++){matrix.makeTranslation(-b.w/2+(i%6)*b.w/5,8,(i<6?-1:1)*(b.d/2-1));posts.setMatrixAt(i,matrix);}posts.castShadow=true;g.add(posts);
      for(const side of [-1,1]){const rail=new T.Mesh(new T.BoxGeometry(b.w+6,3,3),wood);rail.position.set(0,15,side*(b.d/2-1));rail.castShadow=true;g.add(rail);}
      this.scene.add(g);
    },
    flowers(){
      const T=this.T,W=AC.World,points=[];
      for(const bed of W.flowerBeds)for(let i=0;i<14;i++){const a=i*2.399,r=Math.sqrt((i+1)/14)*bed.r;points.push({x:bed.x+Math.cos(a)*r,y:bed.y+Math.sin(a)*r,color:bed.color});}
      for(const p of W.regionProps.filter(p=>p.type==='flower'))for(let i=0;i<5;i++)points.push({x:p.x+Math.cos(i*2.4)*7,y:p.y+Math.sin(i*2.4)*7,color:['#d2cb62','#ad9ad4','#eee7c9'][i%3]});
      const positions=[];
      for(let i=0;i<5;i++){const a=i*Math.PI*2/5,c=Math.cos(a),s=Math.sin(a);positions.push(c*.25,0,s*.25,c*1.5-s*.55,.08,s*1.5+c*.55,c*1.5+s*.55,.08,s*1.5-c*.55);}
      const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));geo.computeVertexNormals();
      const blooms=new T.InstancedMesh(geo,this.mat('#ffffff',{roughness:.85,side:T.DoubleSide}),points.length);
      const stems=new T.InstancedMesh(new T.CylinderGeometry(.12,.18,3,4),this.mat('#4f873d',{roughness:1}),points.length),matrix=new T.Matrix4();
      points.forEach((p,i)=>{const y=W.terrainHeight(p.x,p.y);matrix.makeTranslation(p.x,y+3,p.y);blooms.setMatrixAt(i,matrix);blooms.setColorAt(i,new T.Color(p.color));matrix.makeTranslation(p.x,y+1.5,p.y);stems.setMatrixAt(i,matrix);});
      blooms.name='Wildflowers';blooms.frustumCulled=false;stems.frustumCulled=false;this.scene.add(blooms,stems);
    },
    makeGrass(){
      const T=this.T,points=[];
      for(let i=0;i<3;i++){const a=i*Math.PI/3,c=Math.cos(a),s=Math.sin(a);points.push(-.6*c,0,-.6*s,.6*c,0,.6*s,.1*c,1,.1*s);}
      const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(points,3));geo.computeVertexNormals();
      this.grass=new T.InstancedMesh(geo,this.mat('#64a448',{roughness:1,side:T.DoubleSide}),1000);this.grass.frustumCulled=false;this.grass.instanceMatrix.setUsage(T.DynamicDrawUsage);this.scene.add(this.grass);
    },
    makeClouds(){
      const T=this.T,c=document.createElement('canvas');c.width=256;c.height=128;const ctx=c.getContext('2d');
      for(let i=0;i<8;i++){const x=45+i*23,y=62+Math.sin(i*1.7)*13,r=24+i%3*8,g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,'rgba(255,255,255,.6)');g.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);}
      const texture=new T.CanvasTexture(c);
      for(let i=0;i<12;i++){const a=i/12*Math.PI*2,s=new T.Sprite(new T.SpriteMaterial({map:texture,color:'#f4fbff',transparent:true,opacity:.6,depthWrite:false,fog:true}));s.position.set(Math.cos(a)*2600,440+i%3*100,Math.sin(a)*2600);s.scale.set(850+i%4*120,250,1);this.scene.add(s);this.clouds.push({sprite:s,x:s.position.x});}
    },
    update(game,dt,time){
      const p=game.player,reduced=AC.Options.values.reducedMotion;
      if(this.normal&&!reduced){this.normal.offset.x=time*.012;this.normal.offset.y=time*.007;}
      for(const t of this.trees){t.root.visible=!p||Math.hypot(t.root.position.x-p.x,t.root.position.z-p.y)<2400;t.crown.rotation.z=reduced?0:Math.sin(time*.8+t.phase)*.012;}
      for(const c of this.clouds){c.sprite.material.opacity=.55*AC.Weather.daylight();if(!reduced)c.sprite.position.x=c.x+Math.sin(time*.02)*80;}
      if(!p||!this.grass)return;
      const key=Math.floor(p.x/140)+':'+Math.floor(p.y/140);
      if(key===this.grassCell)return;this.grassCell=key;
      const T=this.T,W=AC.World,matrix=new T.Matrix4(),q=new T.Quaternion(),pos=new T.Vector3(),scale=new T.Vector3(),color=new T.Color();
      for(let i=0;i<1000;i++){
        const a=i*2.399,r=45+Math.sqrt((i+.5)/1000)*460,x=p.x+Math.cos(a)*r,y=p.y+Math.sin(a)*r;
        const blocked=W.pathDistance(x,y)<35||W.waterAt(x,y)||W.hitsSolid(x,y,2);
        pos.set(x,W.terrainHeight(x,y),y);q.setFromAxisAngle(new T.Vector3(0,1,0),i*.77);scale.set(2.5,4+i%5,2.5);if(blocked)scale.setScalar(0);
        matrix.compose(pos,q,scale);this.grass.setMatrixAt(i,matrix);color.set(i%3?'#609847':'#8eb851');this.grass.setColorAt(i,color);
      }
      this.grass.instanceMatrix.needsUpdate=true;if(this.grass.instanceColor)this.grass.instanceColor.needsUpdate=true;
    },
  };
  AC.Verdant=V;
})(window.AC);
