using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace AshenCrown
{
    public sealed class ValleyWorld : MonoBehaviour
    {
        public Terrain Terrain { get; private set; }
        public ValleyContent Content { get; private set; }
        public Material SurfaceMaterial { get; private set; }
        public int GroundPatches { get; private set; }
        public const float Size = 640, Base = 20;
        readonly List<Vector3> clearings = new List<Vector3>();
        Transform architecture, nature;
        public float Ground(Vector3 p) => Terrain ? Terrain.SampleHeight(p) + Terrain.transform.position.y : Height(p.x,p.z);
        public Vector3 OnGround(Vector3 p, float lift = 0) { p.y = Ground(p) + lift; return p; }
        public float RoadDistance(float x,float z)
        {
            float d=1000;var p=new Vector2(x,z);
            foreach(var road in Content.mapRoads) for(int i=1;i<road.pts.Length;i++)
            {
                Vector2 a=new Vector2(road.pts[i-1].x,road.pts[i-1].y)/20,b=new Vector2(road.pts[i].x,road.pts[i].y)/20;
                Vector2 v=b-a;float t=Mathf.Clamp01(Vector2.Dot(p-a,v)/Mathf.Max(.001f,v.sqrMagnitude));
                d=Mathf.Min(d,Vector2.Distance(p,a+v*t)-road.width/40);
            }
            foreach(var h in Content.houses)
            {
                if(Mathf.Abs(z-h.y/20)<.6f && Mathf.Abs(x)<Mathf.Abs(h.x/20)) d=Mathf.Min(d,-.1f);
            }
            return d;
        }
        public void RiverAt(float x,float z,out float distance,out float level)
        {
            Vector2 p=new Vector2(x,z);distance=10000;level=Base;
            var points=Content.river.points;
            for(int i=1;i<points.Length;i++)
            {
                Vector2 a=new Vector2(points[i-1].x,points[i-1].y)/20,b=new Vector2(points[i].x,points[i].y)/20;
                Vector2 v=b-a;float t=Mathf.Clamp01(Vector2.Dot(p-a,v)/v.sqrMagnitude);float d=Vector2.Distance(p,a+t*v);
                if(d<distance){distance=d;level=Base+(27*(1-(i-1+t)/(points.Length-1))+1.8f)/20;}
            }
        }
        public bool Water(Vector3 p)
        {
            RiverAt(p.x,p.z,out float d,out _);if(d<2.9f)return true;
            foreach(var l in Content.lakes) if(new Vector2((p.x-l.x/20)/(l.rx/20),(p.z-l.y/20)/(l.ry/20)).magnitude<1.05f)return true;
            return false;
        }
        float Height(float x,float z)
        {
            float n=Mathf.PerlinNoise(x*.014f+61,z*.014f+17),fine=Mathf.PerlinNoise(x*.07f+91,z*.07f+24);
            float distance=new Vector2(x,z).magnitude;
            float h=Base+(n-.4f)*9+(fine-.5f)*.7f;
            // Keep the recognizable village and sacred ring walkable, without a flat whole world.
            float arena=1-Mathf.SmoothStep(0,1,Mathf.InverseLerp(43,69,distance));
            h=Mathf.Lerp(h,Base+(fine-.5f)*.15f,arena);
            float village=(1-Mathf.SmoothStep(0,1,Mathf.InverseLerp(32,58,Mathf.Abs(x)))) * Mathf.SmoothStep(0,1,Mathf.InverseLerp(32,52,z)) * (1-Mathf.SmoothStep(0,1,Mathf.InverseLerp(126,150,z)));
            h=Mathf.Lerp(h,Base+(fine-.5f)*.35f,village);
            // Ridged foothills and mountains form a continuous horizon, not cone props.
            float mountain=Mathf.SmoothStep(0,1,Mathf.InverseLerp(207,298,distance));
            float ridge=1-Mathf.Abs(Mathf.PerlinNoise(x*.0085f+101,z*.0085f+71)*2-1);
            float detailRidge=1-Mathf.Abs(Mathf.PerlinNoise(x*.023f+34,z*.023f+88)*2-1);
            h+=mountain*(14+ridge*ridge*43+detailRidge*8)+mountain*(fine-.5f)*3;
            RiverAt(x,z,out float rd,out float level);
            if(rd<6.5f) h=Mathf.Lerp(level-.7f+Mathf.SmoothStep(0,1,Mathf.InverseLerp(1.9f,4.7f,rd))*1.1f,h,Mathf.SmoothStep(0,1,Mathf.InverseLerp(3.9f,6.5f,rd)));
            foreach(var l in Content.lakes)
            {
                float q=new Vector2((x-l.x/20)/(l.rx/20),(z-l.y/20)/(l.ry/20)).magnitude;
                if(q<1.3f)h=Mathf.Lerp(Base+l.level/20-.8f+Mathf.SmoothStep(0,1,Mathf.InverseLerp(.65f,1.12f,q)),h,Mathf.SmoothStep(0,1,Mathf.InverseLerp(1.03f,1.3f,q)));
            }
            return h;
        }
        public void Build(ValleyContent content)
        {
            Content=content;
            architecture=new GameObject("Hearthglen & ancient masonry").transform;architecture.SetParent(transform);
            nature=new GameObject("Woodland, boulders & shore").transform;nature.SetParent(transform);
            foreach(var npc in content.npcs)clearings.Add(npc.Position);
            foreach(var stone in content.waystones)clearings.Add(stone.Position);
            foreach(var camp in content.camps)clearings.Add(camp.Position);
            clearings.Add(content.villageStart.Position);clearings.Add(content.guide.Position);clearings.Add(content.monolith.Position);
            BuildTerrain();BuildWater();BuildHouses();BuildRing();BuildNature();BuildLighting();
            gameObject.AddComponent<MeadowDetails>().Build(this);
            gameObject.AddComponent<LandscapeDress>().Build(this);
        }
        void BuildTerrain()
        {
            const int res=1025,alpha=1024;
            var data=new TerrainData { name="The Verdant Reach · Ultra",heightmapResolution=res,alphamapResolution=alpha,size=new Vector3(Size,120,Size),baseMapResolution=2048 };
            var heights=new float[res,res];
            for(int z=0;z<res;z++)for(int x=0;x<res;x++)heights[z,x]=Height(x/(float)(res-1)*Size-Size/2,z/(float)(res-1)*Size-Size/2)/120;
            data.SetHeights(0,0,heights);
            var layers=new TerrainLayer[3];string[] names={"grass","earth","rock"};
            for(int i=0;i<3;i++)layers[i]=new TerrainLayer { name=names[i]+" · 2K PBR",diffuseTexture=Resources.Load<Texture2D>("Textures/"+names[i]+"_surface")??Resources.Load<Texture2D>("Textures/"+names[i]+"_diff"),normalMapTexture=Resources.Load<Texture2D>("Textures/"+names[i]+"_nor_gl"),tileSize=Vector2.one*(i==2?5:3.5f),normalScale=i==2?1.15f:.95f,smoothness=i==2?.24f:.10f,metallic=0 };
            data.terrainLayers=layers;
            var splat=new float[alpha,alpha,3];
            for(int z=0;z<alpha;z++)for(int x=0;x<alpha;x++)
            {
                float u=x/(float)(alpha-1),v=z/(float)(alpha-1),wx=u*Size-Size/2,wz=v*Size-Size/2;
                float slope=data.GetSteepness(u,v),rock=Mathf.SmoothStep(0,1,Mathf.InverseLerp(21,45,slope));
                float road=1-Mathf.SmoothStep(0,1,Mathf.InverseLerp(-.2f,1.3f,RoadDistance(wx,wz)));
                RiverAt(wx,wz,out float d,out _);float shore=1-Mathf.SmoothStep(0,1,Mathf.InverseLerp(3,6,d));
                float earth=Mathf.Max(road,shore)* (1-rock);
                splat[z,x,0]=1-rock-earth;splat[z,x,1]=earth;splat[z,x,2]=rock;
            }
            data.SetAlphamaps(0,0,splat);
            var obj=Terrain.CreateTerrainGameObject(data);obj.name="Sculpted valley terrain";obj.transform.SetParent(transform);obj.transform.position=new Vector3(-Size/2,0,-Size/2);
            Terrain=obj.GetComponent<Terrain>();Terrain.drawInstanced=true;Terrain.heightmapPixelError=2;Terrain.basemapDistance=420;Terrain.shadowCastingMode=ShadowCastingMode.On;
            var terrainShader=Shader.Find("Nature/Terrain/Standard");
            if(!terrainShader || !terrainShader.isSupported)throw new System.InvalidOperationException("The native terrain shader is missing from the build.");
            Terrain.materialTemplate=new Material(terrainShader) { name="Valley physically lit terrain" };
            var grass=Resources.Load<Texture2D>("Textures/grass_blades");
            if(grass)
            {
                const int detail=512;
                data.SetDetailResolution(detail,16);data.detailPrototypes=new[]{new DetailPrototype { prototypeTexture=grass,renderMode=DetailRenderMode.GrassBillboard,minWidth=.48f,maxWidth=.82f,minHeight=.25f,maxHeight=.58f,healthyColor=new Color(.48f,.61f,.30f),dryColor=new Color(.55f,.52f,.29f),noiseSpread=.19f }};
                var density=new int[detail,detail];
                for(int z=0;z<detail;z++)for(int x=0;x<detail;x++)
                {
                    float u=x/(float)(detail-1),v=z/(float)(detail-1),wx=u*Size-Size/2,wz=v*Size-Size/2;
                    if(RoadDistance(wx,wz)>1 && !Water(new Vector3(wx,0,wz)) && data.GetSteepness(u,v)<31 && Mathf.PerlinNoise(wx*.11f+51,wz*.11f+23)>.27f)density[z,x]=4;
                }
                data.SetDetailLayer(0,0,0,density);Terrain.detailObjectDistance=115;Terrain.detailObjectDensity=1;
            }
            BuildGroundSurface(data,heights,splat);
        }
        void BuildGroundSurface(TerrainData data,float[,] heights,float[,,] splat)
        {
            // Keep Unity Terrain's exact collision/heightfield, but render explicit PBR patches.
            // This avoids the stripped/incorrect runtime terrain instancing path in this editor.
            Terrain.drawHeightmap=false;Terrain.drawTreesAndFoliage=false;
            var shader=Resources.Load<Shader>("Shaders/ValleyGround");
            SurfaceMaterial=new Material(shader) { name="Valley PBR ground",enableInstancing=true };
            int alpha=splat.GetLength(0);var blend=new Texture2D(alpha,alpha,TextureFormat.RGBA32,true,true) { name="Valley terrain blend",wrapMode=TextureWrapMode.Clamp };
            var pixels=new Color32[alpha*alpha];
            for(int z=0;z<alpha;z++)for(int x=0;x<alpha;x++)pixels[z*alpha+x]=new Color(splat[z,x,0],splat[z,x,1],splat[z,x,2],1);
            blend.SetPixels32(pixels);blend.Apply(true,true);SurfaceMaterial.SetTexture("_Control",blend);
            string[] names={"grass","earth","rock"},slots={"_Grass","_Earth","_Rock"};
            for(int i=0;i<3;i++)
            {
                SurfaceMaterial.SetTexture(slots[i],Resources.Load<Texture2D>("Textures/"+names[i]+"_surface")??Resources.Load<Texture2D>("Textures/"+names[i]+"_diff"));
                SurfaceMaterial.SetTexture(slots[i]+"Normal",Resources.Load<Texture2D>("Textures/"+names[i]+"_nor_gl"));
            }
            var root=new GameObject("Physically lit valley ground patches").transform;root.SetParent(transform,false);
            const int patches=16,steps=32;int sourceSteps=heights.GetLength(0)-1;
            for(int cz=0;cz<patches;cz++)for(int cx=0;cx<patches;cx++)
            {
                var vertices=new Vector3[(steps+1)*(steps+1)];var uv=new Vector2[vertices.Length];var normals=new Vector3[vertices.Length];var tangents=new Vector4[vertices.Length];
                var triangles=new int[steps*steps*6];int t=0;
                Vector3 origin=new Vector3(cx*Size/patches-Size/2,0,cz*Size/patches-Size/2);
                for(int z=0;z<=steps;z++)for(int x=0;x<=steps;x++)
                {
                    float u=(cx+x/(float)steps)/patches,v=(cz+z/(float)steps)/patches;
                    int k=z*(steps+1)+x,hx=Mathf.RoundToInt(u*sourceSteps),hz=Mathf.RoundToInt(v*sourceSteps);
                    vertices[k]=new Vector3(x*Size/patches/steps,heights[hz,hx]*data.size.y,z*Size/patches/steps);uv[k]=new Vector2(u,v);
                    normals[k]=data.GetInterpolatedNormal(u,v);Vector3 tangent=Vector3.ProjectOnPlane(Vector3.right,normals[k]).normalized;tangents[k]=new Vector4(tangent.x,tangent.y,tangent.z,-1);
                    if(x<steps&&z<steps){triangles[t++]=k;triangles[t++]=k+steps+1;triangles[t++]=k+1;triangles[t++]=k+1;triangles[t++]=k+steps+1;triangles[t++]=k+steps+2;}
                }
                var mesh=new Mesh { name="Ground patch "+cx+","+cz,vertices=vertices,uv=uv,normals=normals,tangents=tangents,triangles=triangles };
                mesh.RecalculateBounds();Art.MeshObject(mesh.name,mesh,new[]{SurfaceMaterial},root,origin);mesh.UploadMeshData(true);GroundPatches++;
            }
        }
        void BuildWater()
        {
            var shader=Shader.Find("AshenCrown/River");
            var material=shader?new Material(shader):Art.Material("Water",new Color(.17f,.32f,.34f),.85f);
            var vertices=new List<Vector3>();var uv=new List<Vector2>();var tris=new List<int>();
            var points=Content.river.points;
            for(int i=0;i<points.Length;i++)
            {
                Vector3 p=points[i].Position;Vector3 d=(points[Mathf.Min(i+1,points.Length-1)].Position-points[Mathf.Max(0,i-1)].Position).normalized;
                Vector3 side=Vector3.Cross(Vector3.up,d)*2.85f;p.y=Base+(27*(1-i/(float)(points.Length-1))+1.8f)/20;
                vertices.Add(p-side);vertices.Add(p+side);uv.Add(new Vector2(0,i*5));uv.Add(new Vector2(1,i*5));
                if(i>0){int k=i*2;tris.AddRange(new[]{k-2,k,k-1,k-1,k,k+1});}
            }
            var mesh=new Mesh {name="Willowrun river surface"};mesh.SetVertices(vertices);mesh.SetUVs(0,uv);mesh.SetTriangles(tris,0);mesh.RecalculateNormals();
            Art.MeshObject("The Willowrun",mesh,new[]{material},transform,Vector3.zero);
            foreach(var lake in Content.lakes)
            {
                var lv=new List<Vector3>{Vector3.zero};var lt=new List<int>();var lu=new List<Vector2>{new Vector2(.5f,.5f)};
                for(int i=0;i<=96;i++){float a=i/96f*Mathf.PI*2;lv.Add(new Vector3(Mathf.Sin(a)*lake.rx/20,0,Mathf.Cos(a)*lake.ry/20));lu.Add(new Vector2(Mathf.Sin(a),Mathf.Cos(a))*8);if(i>0)lt.AddRange(new[]{0,i,i+1});}
                var lm=new Mesh {name=lake.name};lm.SetVertices(lv);lm.SetUVs(0,lu);lm.SetTriangles(lt,0);lm.RecalculateNormals();
                Vector3 pos=lake.Position;pos.y=Base+lake.level/20;Art.MeshObject(lake.name,lm,new[]{material},transform,pos);
            }
            var wood=EnvironmentFinish.Wood("Bridge oak",new Color(.42f,.36f,.28f));
            foreach(var b in Content.bridges)
            {
                var root=new GameObject("Stone-footed bridge").transform;root.SetParent(architecture);root.position=b.Position+Vector3.up*(Base+b.level/20+.12f);root.rotation=Quaternion.Euler(0,-b.angle*Mathf.Rad2Deg,0);
                float length=b.w/20,width=b.d/20;
                Art.Box("Bridge deck",Vector3.zero,new Vector3(length,.23f,width),wood,root);
                for(float x=-length/2;x<length/2;x+=.28f)Art.Box("Deck plank",new Vector3(x,.13f,0),new Vector3(.255f,.025f,width),wood,root,false);
                for(int s=-1;s<=1;s+=2)
                {
                    Art.Box("Handrail",new Vector3(0,.94f,s*width*.47f),new Vector3(length,.09f,.09f),wood,root);
                    for(float x=-length/2+.15f;x<length/2;x+=1.2f)Art.Box("Railing post",new Vector3(x,.5f,s*width*.47f),new Vector3(.12f,1.1f,.12f),wood,root);
                }
            }
        }
        void BuildHouses()
        {
            var timber=EnvironmentFinish.Wood("Weathered structural oak",new Color(.34f,.30f,.25f));
            var stone=EnvironmentFinish.Stone("Village limestone",new Color(.70f,.68f,.62f));
            var glass=Art.Material("Deep glass",new Color(.15f,.19f,.18f),.55f);
            var iron=Art.Material("Weathered iron fittings",new Color(.35f,.36f,.34f),.32f,.80f);
            var hedge=Art.Material("Village hedges",new Color(.18f,.34f,.12f),.08f);
            var flowers=new[]{Art.Material("Golden flowers",new Color(.88f,.64f,.16f)),Art.Material("Heather",new Color(.52f,.31f,.62f)),Art.Material("Rose campion",new Color(.78f,.31f,.39f))};
            foreach(var h in Content.houses)
            {
                float w=h.w/20,d=h.d/20,height=h.h/20;
                var root=new GameObject("Hearthglen house "+h.id).transform;root.SetParent(architecture);root.position=OnGround(h.Position,-.12f);
                var wall=EnvironmentFinish.Stone("Limewash "+h.style,Color.Lerp(Art.Hex(h.wallColor),new Color(.76f,.73f,.67f),.80f),0);
                var roof=EnvironmentFinish.Slate("Roof slate "+h.style,new Color(.32f,.35f,.36f));
                Art.Box("Stone footing",new Vector3(0,.24f,0),new Vector3(w+.25f,.55f,d+.25f),stone,root);
                Art.Box("Limewashed walls",new Vector3(0,height/2+.35f,0),new Vector3(w,height,d),wall,root);
                Art.MeshObject("Jointed slate roof",ArchitectureKit.Roof(w+.65f,d+.7f,h.roofH/20,h.id),new[]{roof},root,Vector3.up*(height+.30f));
                ArchitectureKit.DressHouse(root,h,stone,timber,iron);
                for(int s=-1;s<=1;s+=2)
                {
                    for(int t=-1;t<=1;t+=2)Art.Box("Corner timber",new Vector3(s*w/2,height/2+.35f,t*d/2),new Vector3(.13f,height+.1f,.13f),timber,root);
                    Art.Box("Cross beam",new Vector3(0,height*.65f,s*(d/2+.02f)),new Vector3(w,.13f,.1f),timber,root,false);
                    for(int n=-1;n<=1;n+=2)
                    {
                        Vector3 p=new Vector3(n*w*.27f,height*.6f,s*(d/2+.065f));
                        Art.Box("Window frame",p,new Vector3(.83f,.96f,.10f),timber,root,false);
                        Art.Box("Recessed glass",p+new Vector3(0,0,s*.06f),new Vector3(.65f,.79f,.025f),glass,root,false);
                        Art.Box("Window mullion",p+new Vector3(0,0,s*.085f),new Vector3(.055f,.8f,.03f),timber,root,false);
                    }
                }
                int side=h.x<0?1:-1;
                Art.Box("Oak door",new Vector3(side*(w/2+.03f),1.2f,0),new Vector3(.09f,1.75f,.88f),timber,root,false);
                Art.Box("Threshold",new Vector3(side*(w/2+.3f),.16f,0),new Vector3(.6f,.30f,1.3f),stone,root);
                Art.Box("Chimney",new Vector3(-w*.25f,height+h.roofH/40+.6f,d*.25f),new Vector3(.55f,1.6f,.6f),stone,root);
                // Kitchen gardens and modest rear fences break up the broad road and
                // give every home a lived-in edge without blocking the main path.
                float rear=-side*(w/2+.7f);
                for(int garden=0;garden<3;garden++)
                {
                    float z=-d*.32f+garden*d*.32f;
                    Art.Sphere("Clipped garden shrub",new Vector3(rear,.34f,z),new Vector3(.62f,.68f,.62f),hedge,root);
                    for(int bloom=0;bloom<4;bloom++)Art.Sphere("Garden bloom",new Vector3(rear+side*(.18f+.1f*bloom),.46f,z-.22f+bloom*.14f),Vector3.one*.10f,flowers[(h.id+garden+bloom)%flowers.Length],root);
                }
                if(h.id%3==0)
                {
                    float fenceX=-side*(w/2+1.42f);
                    Art.Box("Rear garden rail",new Vector3(fenceX,.50f,0),new Vector3(.09f,.09f,d+1.5f),timber,root,false);
                    Art.Box("Rear garden rail",new Vector3(fenceX,.88f,0),new Vector3(.09f,.09f,d+1.5f),timber,root,false);
                    for(float post=-d/2-.6f;post<=d/2+.6f;post+=1.25f)Art.Box("Fence post",new Vector3(fenceX,.52f,post),new Vector3(.13f,1.04f,.13f),timber,root);
                }
            }
            // Shared village details make Hearthglen read as a settlement rather
            // than a set of isolated boxes.
            var well=new GameObject("Hearthglen well").transform;well.SetParent(architecture);well.position=OnGround(new Vector3(-3.2f,0,97));
            Art.Box("Well stone base",new Vector3(0,.45f,0),new Vector3(2.3f,.9f,2.3f),stone,well);
            Art.Box("Well beam",new Vector3(0,2.25f,0),new Vector3(2.8f,.14f,.18f),timber,well,false);
            for(int s=-1;s<=1;s+=2)Art.Box("Well post",new Vector3(s*1.1f,1.35f,0),new Vector3(.16f,2.7f,.16f),timber,well);
            var cart=new GameObject("Ashwright handcart").transform;cart.SetParent(architecture);cart.position=OnGround(new Vector3(7.5f,0,95));cart.rotation=Quaternion.Euler(0,-22,0);
            Art.Box("Cart bed",new Vector3(0,.72f,0),new Vector3(2.2f,.18f,1.25f),timber,cart);
            Art.Box("Cart shaft",new Vector3(0,.62f,1.55f),new Vector3(.10f,.10f,2.8f),timber,cart,false);
            for(int s=-1;s<=1;s+=2)Art.Sphere("Iron-rimmed wheel",new Vector3(s*1.15f,.55f,0),new Vector3(.13f,.58f,.58f),Art.Material("Cart iron",new Color(.16f,.17f,.16f),.3f,.6f),cart);
        }
        void BuildRing()
        {
            var stone=EnvironmentFinish.Stone("Ancient limestone",new Color(.65f,.66f,.61f));
            var dark=EnvironmentFinish.Stone("Basalt",new Color(.36f,.38f,.37f),0);
            for(int i=0;i<64;i++)
            {
                float a=i*Mathf.PI*2/64;Vector3 p=new Vector3(Mathf.Sin(a)*41,0,Mathf.Cos(a)*41);
                if(p.z>0 && Mathf.Abs(p.x)<5.5f)continue;
                p=OnGround(p);float h=2.5f+.65f*Mathf.PerlinNoise(i*.4f,15);
                var obj=Art.Box("Ruined ring wall",p+Vector3.up*h/2,new Vector3(4.25f,h,1.25f),stone,architecture);obj.transform.rotation=Quaternion.Euler(0,a*Mathf.Rad2Deg,0);
            }
            foreach(int side in new[]{-1,1})
            {
                Vector3 p=OnGround(new Vector3(side*5.7f,0,41));Art.Box("Ashen Gate pier",p+Vector3.up*3.6f,new Vector3(1.7f,7.2f,2.1f),stone,architecture);
                Art.Box("Gate capstone",p+Vector3.up*7.2f,new Vector3(2.2f,.4f,2.5f),dark,architecture);
            }
            Art.Box("Gate lintel",OnGround(new Vector3(0,0,41))+Vector3.up*6.7f,new Vector3(10.3f,.7f,1.7f),stone,architecture);
            ArchitectureKit.Arch(architecture,OnGround(new Vector3(0,0,41)),8.3f,2.0f,2.1f,stone,dark);
            for(int i=0;i<6;i++)
            {
                float a=i*Mathf.PI/3;Vector3 p=OnGround(new Vector3(Mathf.Sin(a)*28,0,Mathf.Cos(a)*28));
                float columnHeight=i%2==0?2.2f:4.4f;
                var collision=Art.Box("Broken column collision",p+Vector3.up*columnHeight/2,new Vector3(1.3f,columnHeight,1.3f),stone,architecture);
                collision.GetComponent<Renderer>().enabled=false;
                ArchitectureKit.DressColumn(architecture,p,columnHeight,stone,dark);
            }
            foreach(var w in Content.waystones)MakeWaystone(w.Position,w.name);
            MakeWaystone(Content.monolith.Position,"Monolith of names",2);
            var platform=Art.Box("Godflame dais",OnGround(Vector3.zero)+Vector3.up*.1f,new Vector3(6,.2f,6),dark,architecture);
            var flame=Art.Sphere("The Godflame",OnGround(Vector3.zero)+Vector3.up*1.35f,new Vector3(.36f,.8f,.36f),Art.Glow("Amber flame",new Color(1,.44f,.11f)),architecture);
            var light=flame.AddComponent<Light>();light.color=new Color(1,.53f,.25f);light.range=8;light.intensity=2;
        }
        void MakeWaystone(Vector3 p,string name,float scale=1)
        {
            p=OnGround(p);var rock=EnvironmentFinish.Stone("Cairn stone",new Color(.47f,.50f,.46f),.25f);
            Art.Box(name,p+Vector3.up*1.0f*scale,new Vector3(.55f,2,.42f)*scale,rock,architecture);
            Art.Box("Inlaid rune",p+new Vector3(0,1.28f*scale,.216f*scale),new Vector3(.06f,.48f,.01f)*scale,Art.Glow("Waystone rune",new Color(.53f,.73f,.70f)),architecture,false);
            ArchitectureKit.DressWaystone(architecture,p,scale,rock);
        }
        void BuildNature()
        {
            var random=new System.Random(81221);float Next()=>(float)random.NextDouble();
            var bark=EnvironmentFinish.Wood("Ash bark",new Color(.34f,.33f,.29f),true);
            var foliageShader=Resources.Load<Shader>("Shaders/LivingFoliage");
            var leaves=new Material(foliageShader) { name="Sunlit ash foliage",color=new Color(.48f,.55f,.35f),enableInstancing=true };
            var needles=new Material(foliageShader) { name="Highland pine foliage",color=new Color(.35f,.46f,.38f),enableInstancing=true };
            leaves.mainTexture=EnvironmentFinish.Leaves(false);needles.mainTexture=EnvironmentFinish.Leaves(true);
            leaves.SetFloat("_Cutoff",.18f);needles.SetFloat("_Cutoff",.16f);
            leaves.SetFloat("_AlphaCoverage",0);needles.SetFloat("_AlphaCoverage",0);
            needles.SetFloat("_Wind",.15f);needles.SetFloat("_Transmission",.18f);
            var farLeaves=new Material(leaves){name="Distant ash foliage"};var farNeedles=new Material(needles){name="Distant pine foliage"};
            farLeaves.SetFloat("_Cutoff",.12f);farNeedles.SetFloat("_Cutoff",.12f);
            farLeaves.SetFloat("_AlphaCoverage",0);farNeedles.SetFloat("_AlphaCoverage",0);
            var rockMaterial=EnvironmentFinish.Stone("Moss-stained boulders",new Color(.66f,.69f,.63f),0);
            var trees=new Mesh[4];var distant=new Mesh[4];var rocks=new Mesh[4];
            for(int i=0;i<4;i++){trees[i]=Art.Tree(510+i,i>1);distant[i]=Art.Tree(510+i,i>1,true);rocks[i]=Art.Rock(30+i);}
            for(int i=0;i<1300;i++)
            {
                Vector3 p=new Vector3((Next()-.5f)*490,0,(Next()-.5f)*490);
                float radius=new Vector2(p.x,p.z).magnitude;
                if(radius<46 || radius>240 || RoadDistance(p.x,p.z)<2.4f || Water(p))continue;
                bool blocked=false;
                foreach(var h in Content.houses)if(Mathf.Abs(p.x-h.x/20)<h.w/40+2.5f && Mathf.Abs(p.z-h.y/20)<h.d/40+2.5f){blocked=true;break;}
                if(blocked || clearings.Exists(c=>new Vector2(c.x-p.x,c.z-p.z).sqrMagnitude<20))continue;
                p=OnGround(p);bool tree=Next()>.20f;
                if(tree)
                {
                    int index=p.z<-90?2+random.Next(2):random.Next(2);
                    var root=new GameObject(index>1?"Highland pine":"Valley ash").transform;root.SetParent(nature);root.position=p;root.localScale=Vector3.one*(.62f+Next()*.55f);root.rotation=Quaternion.Euler(0,Next()*360,0);
                    Material[] materials={bark,index>1?needles:leaves};
                    var close=Art.MeshObject("Branch & leaf geometry",trees[index],materials,root,Vector3.zero);
                    var far=Art.MeshObject("Distant crown",distant[index],new[]{bark,index>1?farNeedles:farLeaves},root,Vector3.zero);
                    var closeRenderer=close.GetComponent<Renderer>();var farRenderer=far.GetComponent<Renderer>();closeRenderer.receiveShadows=true;farRenderer.receiveShadows=true;farRenderer.shadowCastingMode=ShadowCastingMode.On;
                    var lod=root.gameObject.AddComponent<LODGroup>();lod.fadeMode=LODFadeMode.CrossFade;lod.animateCrossFading=true;
                    lod.SetLODs(new[]{new LOD(.12f,new[]{closeRenderer}),new LOD(.008f,new[]{farRenderer})});lod.RecalculateBounds();
                    var collider=root.gameObject.AddComponent<CapsuleCollider>();collider.radius=.22f;collider.height=4;collider.center=Vector3.up*2;
                }
                else
                {
                    var obj=Art.MeshObject("Weathered boulder",rocks[i%4],new[]{rockMaterial},nature,p+Vector3.up*.25f,true);
                    obj.transform.localScale=new Vector3(.9f+Next()*2.6f,.7f+Next()*2.2f,.8f+Next()*2);obj.transform.rotation=Quaternion.Euler(Next()*14,Next()*360,Next()*12);
                }
            }
        }
        void BuildLighting()
        {
            RenderSettings.ambientMode=AmbientMode.Trilight;RenderSettings.ambientSkyColor=new Color(.49f,.54f,.55f);RenderSettings.ambientEquatorColor=new Color(.37f,.41f,.38f);RenderSettings.ambientGroundColor=new Color(.20f,.22f,.19f);RenderSettings.ambientIntensity=1;
            RenderSettings.fog=true;RenderSettings.fogMode=FogMode.ExponentialSquared;RenderSettings.fogDensity=.0019f;RenderSettings.fogColor=new Color(.43f,.48f,.48f);
            var sun=new GameObject("Sun through the ash clouds").AddComponent<Light>();sun.transform.SetParent(transform);sun.type=LightType.Directional;sun.transform.rotation=Quaternion.Euler(32,-48,0);sun.color=new Color(1,.93f,.81f);sun.intensity=.86f;sun.shadows=LightShadows.Soft;sun.shadowCustomResolution=2048;sun.shadowBias=.018f;sun.shadowNormalBias=.10f;RenderSettings.sun=sun;
            var skyShader=Resources.Load<Shader>("Shaders/ValleySky");
            if(skyShader){var sky=new Material(skyShader);sky.SetVector("_SunDirection",-sun.transform.forward);RenderSettings.skybox=sky;}
            var fill=new GameObject("Cool valley skylight").AddComponent<Light>();fill.transform.SetParent(transform);fill.type=LightType.Directional;fill.transform.rotation=Quaternion.Euler(52,148,0);fill.color=new Color(.61f,.74f,.94f);fill.intensity=.18f;fill.shadows=LightShadows.None;
            QualitySettings.shadowDistance=185;QualitySettings.shadows=ShadowQuality.All;QualitySettings.shadowResolution=ShadowResolution.VeryHigh;QualitySettings.shadowProjection=ShadowProjection.StableFit;QualitySettings.shadowCascades=4;QualitySettings.shadowCascade4Split=new Vector3(.06f,.20f,.48f);QualitySettings.antiAliasing=8;QualitySettings.lodBias=2.25f;QualitySettings.maximumLODLevel=0;QualitySettings.anisotropicFiltering=AnisotropicFiltering.ForceEnable;QualitySettings.softParticles=true;QualitySettings.realtimeReflectionProbes=true;QualitySettings.globalTextureMipmapLimit=0;
            void MakeProbe(string name,Vector3 position,Vector3 size)
            {
                var probe=new GameObject(name).AddComponent<ReflectionProbe>();probe.transform.SetParent(transform);probe.transform.position=OnGround(position,3);probe.mode=ReflectionProbeMode.Realtime;probe.refreshMode=ReflectionProbeRefreshMode.ViaScripting;probe.timeSlicingMode=ReflectionProbeTimeSlicingMode.IndividualFaces;probe.resolution=256;probe.size=size;probe.clearFlags=ReflectionProbeClearFlags.Skybox;probe.cullingMask=~0;probe.intensity=1.08f;probe.boxProjection=true;probe.RenderProbe();
            }
            MakeProbe("Hearthglen reflection probe",Content.villageStart.Position,new Vector3(150,70,165));
            MakeProbe("Ashen Ring reflection probe",Vector3.zero,new Vector3(115,65,115));
            MakeProbe("Willowrun reflection probe",new Vector3(-60,0,35),new Vector3(180,55,190));
            DynamicGI.UpdateEnvironment();
        }
    }
}
