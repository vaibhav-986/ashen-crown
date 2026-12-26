Shader "AshenCrown/WeatheredMasonry"
{
    Properties
    {
        _Color ("Stone pigment", Color) = (.62,.61,.56,1)
        _MainTex ("Weathered surface", 2D) = "white" {}
        _BumpMap ("Normal", 2D) = "bump" {}
        _Mask ("Smoothness", 2D) = "black" {}
        _Masonry ("Mortar courses", Range(0,1)) = 1
        _Relief ("Surface relief", Range(0,1)) = .5
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        CGPROGRAM
        #pragma surface surf Standard fullforwardshadows addshadow
        #pragma target 3.0
        #pragma multi_compile_instancing
        sampler2D _MainTex,_BumpMap,_Mask;
        float4 _Color;
        float _Masonry,_Relief;
        struct Input { float3 worldPos; INTERNAL_DATA };
        float hash(float2 p){return frac(sin(dot(p,float2(127.1,311.7)))*43758.5453);}
        float3 SafeUnit(float3 v){return v*rsqrt(max(dot(v,v),1e-8));}
        void surf(Input IN,inout SurfaceOutputStandard o)
        {
            float3 tangent=WorldNormalVector(IN,float3(1,0,0));
            float3 bitangent=WorldNormalVector(IN,float3(0,1,0));
            float3 rawNormal=WorldNormalVector(IN,float3(0,0,1));
            float3 normal=dot(rawNormal,rawNormal)>1e-8?SafeUnit(rawNormal):float3(0,1,0);
            float3 derivativeNormal=cross(ddx(IN.worldPos),ddy(IN.worldPos));
            float3 face=dot(derivativeNormal,derivativeNormal)>1e-8?abs(SafeUnit(derivativeNormal)):abs(normal);
            bool top=face.y>.65, side=!top&&face.x>face.z;
            float2 uv=top?IN.worldPos.xz:(side?IN.worldPos.zy:IN.worldPos.xy);
            float row=floor(uv.y/.42);float2 cell=float2(uv.x/.86+fmod(abs(row),2)*.5,uv.y/.42);
            float2 edge=frac(cell);float joint=1-smoothstep(.015,.043,min(min(edge.x,1-edge.x),min(edge.y,1-edge.y)));
            float4 tex=tex2D(_MainTex,uv*.62);
            float luma=dot(tex.rgb,float3(.2126,.7152,.0722));
            float variation=.86+.22*hash(floor(cell));
            float3 stone=lerp(luma.xxx,tex.rgb,.48)*_Color.rgb*lerp(1,variation,_Masonry);
            float weather=.5+.5*sin(IN.worldPos.x*.53+sin(IN.worldPos.z*.4)*3+IN.worldPos.y*.8);
            float damp=(1-smoothstep(20.15,22.3,IN.worldPos.y))*weather;
            stone=lerp(stone,stone*float3(.66,.76,.65),damp*.35);
            o.Albedo=stone*lerp(1,.65,joint*_Masonry);
            float3 bump=UnpackNormal(tex2D(_BumpMap,uv*.62));bump.xy*=_Relief;bump.z=sqrt(max(.0001,1-dot(bump.xy,bump.xy)));
            float3 u=side?float3(0,0,1):float3(1,0,0);
            float3 v=top?float3(0,0,1):float3(0,1,0);
            u=SafeUnit(u-normal*dot(u,normal));v=SafeUnit(v-normal*dot(v,normal));
            float3 world=SafeUnit(normal*bump.z+u*bump.x+v*bump.y);
            // Exact inverse of the interpolated TBN, not its normalized transpose.
            float determinant=dot(tangent,cross(bitangent,rawNormal));
            float denominator=(determinant<0?-1:1)*max(abs(determinant),1e-8);
            float3 local=float3(dot(world,cross(bitangent,rawNormal)),dot(world,cross(rawNormal,tangent)),dot(world,cross(tangent,bitangent)))/denominator;
            o.Normal=abs(determinant)>1e-8?SafeUnit(local):float3(0,0,1);
            o.Smoothness=tex2D(_Mask,uv*.62).a*.35+damp*.06;
            o.Metallic=0;o.Occlusion=lerp(1,.85,joint*_Masonry);o.Alpha=1;
        }
        ENDCG
    }
    Fallback "Diffuse"
}
