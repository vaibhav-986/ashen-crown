using System.Collections.Generic;
using UnityEngine;

namespace AshenCrown
{
    // Original material study: weathered limestone, oak, slate and leaflets. No downloaded art.
    public static class EnvironmentFinish
    {
        static readonly Dictionary<string,Material> materials=new Dictionary<string,Material>();
        static readonly Dictionary<string,Texture2D> textures=new Dictionary<string,Texture2D>();
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]
        static void Reset()
        {
            foreach(var material in materials.Values)if(material)Object.Destroy(material);
            foreach(var texture in textures.Values)if(texture)Object.Destroy(texture);
            materials.Clear();textures.Clear();
        }
        public static Material Stone(string name,Color color,float masonry=1)
        {
            if(materials.TryGetValue(name,out var m))return m;
            var shader=Resources.Load<Shader>("Shaders/WeatheredMasonry");
            m=new Material(shader){name=name,color=color,enableInstancing=true};
            m.SetTexture("_MainTex",Resources.Load<Texture2D>("Textures/rock_diff"));
            m.SetTexture("_BumpMap",Resources.Load<Texture2D>("Textures/rock_nor_gl"));
            m.SetTexture("_Mask",Resources.Load<Texture2D>("Textures/rock_mask"));
            m.SetFloat("_Masonry",masonry);m.SetFloat("_Relief",masonry>.5f?.62f:.22f);
            materials[name]=m;return m;
        }
        public static Material Wood(string name,Color color,bool bark=false)
        {
            if(materials.TryGetValue(name,out var m))return m;
            string key=bark?"bark":"oak";
            m=new Material(Shader.Find("Standard")){name=name,color=color,enableInstancing=true};
            m.mainTexture=Surface(key,false);m.SetTexture("_BumpMap",Surface(key,true));m.SetFloat("_BumpScale",bark?.65f:.38f);m.EnableKeyword("_NORMALMAP");m.SetFloat("_Glossiness",.16f);
            materials[name]=m;return m;
        }
        public static Material Slate(string name,Color color)
        {
            if(materials.TryGetValue(name,out var m))return m;
            m=Art.Surface(name,color,"rock",1.3f);m.SetFloat("_BumpScale",.35f);m.SetFloat("_GlossMapScale",.28f);materials[name]=m;return m;
        }
        static float Height(string type,float u,float v)
        {
            float broad=Mathf.PerlinNoise(u*8+29,v*3+11),fine=Mathf.PerlinNoise(u*65+8,v*12+7);
            if(type=="bark")return .48f+.18f*Mathf.Sin(u*80+broad*9)+.16f*fine+.12f*Mathf.PerlinNoise(u*22,v*18);
            float grain=Mathf.Sin(u*155+Mathf.PerlinNoise(u*5,v*5)*13);
            return .5f+.08f*grain+.09f*fine+.12f*broad;
        }
        static Texture2D Surface(string type,bool normal)
        {
            string key=type+(normal?" normal":" albedo");if(textures.TryGetValue(key,out var found))return found;
            const int size=256;var pixels=new Color[size*size];
            for(int y=0;y<size;y++)for(int x=0;x<size;x++)
            {
                float u=x/(float)size,v=y/(float)size,h=Height(type,u,v);
                if(normal)
                {
                    float dx=(Height(type,u+1f/size,v)-Height(type,u-1f/size,v))*1.8f;
                    float dy=(Height(type,u,v+1f/size)-Height(type,u,v-1f/size))*1.8f;
                    var n=new Vector3(-dx,-dy,1).normalized;pixels[y*size+x]=new Color(1,n.y*.5f+.5f,1,n.x*.5f+.5f);
                }
                else { float c=Mathf.Lerp(.48f,1.05f,Mathf.Clamp01(h));pixels[y*size+x]=new Color(c,c*.96f,c*.88f,1); }
            }
            var texture=new Texture2D(size,size,TextureFormat.RGBA32,true,normal){name="Original "+key,wrapMode=TextureWrapMode.Repeat,anisoLevel=8};texture.SetPixels(pixels);texture.Apply(true,true);textures[key]=texture;return texture;
        }
        public static Texture2D Leaves(bool pine)
        {
            string key=pine?"pine leaflet cluster":"ash leaflet cluster";if(textures.TryGetValue(key,out var found))return found;
            const int size=256;var pixels=new Color[size*size];
            for(int y=0;y<size;y++)for(int x=0;x<size;x++)
            {
                float u=(x+.5f)/size,v=(y+.5f)/size;
                float stemX=.5f+.025f*Mathf.Sin(v*5);
                float alpha=(Mathf.Abs(u-stemX)<.008f&&v>.06f&&v<.95f)?1:0,shade=.70f;
                int pairs=pine?13:5;
                for(int j=0;j<pairs;j++)for(int side=-1;side<=1;side+=2)
                {
                    float cy=.14f+j*(.70f/(pairs-1));float cx=stemX+side*(pine?.15f:.19f);
                    float dx=u-cx,dy=v-cy;float angle=side*(pine?.35f:.60f);
                    float a=Mathf.Cos(angle)*dx+Mathf.Sin(angle)*dy,b=-Mathf.Sin(angle)*dx+Mathf.Cos(angle)*dy;
                    float width=pine?.017f:.065f,length=pine?.21f:.18f;
                    float ellipse=(a*a)/(length*length)+(b*b)/(width*width);
                    float edge=1-Mathf.SmoothStep(.83f,1.03f,ellipse);
                    if(edge>alpha)
                    {
                        alpha=edge;float vein=1-Mathf.SmoothStep(.002f,.008f,Mathf.Abs(b));
                        shade=.69f+.24f*(1-Mathf.Clamp01(ellipse))+.05f*vein+.035f*Mathf.Sin(a*180);
                    }
                }
                if(!pine)
                {
                    for(int row=0;row<5;row++)for(int col=0;col<5;col++)
                    {
                        float cx=.14f+col*.175f+.018f*Mathf.Sin(row*3+col),cy=.13f+row*.18f+.02f*Mathf.Cos(col*2+row);
                        float angle=(row*5+col)*2.39996f;
                        float dx=u-cx,dy=v-cy;
                        float a=Mathf.Cos(angle)*dx+Mathf.Sin(angle)*dy,b=-Mathf.Sin(angle)*dx+Mathf.Cos(angle)*dy;
                        float ellipse=a*a/(.10f*.10f)+b*b/(.041f*.041f);
                        float edge=1-Mathf.SmoothStep(.80f,1.04f,ellipse);
                        if(edge>alpha){alpha=edge;shade=.67f+.21f*(1-Mathf.Clamp01(ellipse))+.025f*Mathf.Sin(a*150);}
                    }
                }
                float top=Vector2.Distance(new Vector2(u,v),new Vector2(.50f,.88f));if(top<.065f){alpha=Mathf.Max(alpha,1-Mathf.SmoothStep(.055f,.07f,top));shade=.83f;}
                pixels[y*size+x]=new Color(shade*.96f,shade,shade*.88f,alpha);
            }
            var texture=new Texture2D(size,size,TextureFormat.RGBA32,true){name="Original "+key,wrapMode=TextureWrapMode.Clamp,anisoLevel=4,mipMapBias=-.3f};texture.SetPixels(pixels);texture.Apply(true,true);textures[key]=texture;return texture;
        }
    }
}
