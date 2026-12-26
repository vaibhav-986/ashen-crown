Shader "AshenCrown/LivingFoliage"
{
    Properties
    {
        _Color ("Leaf color", Color) = (.29,.43,.13,1)
        _MainTex ("Albedo", 2D) = "white" {}
        _Wind ("Wind strength", Range(0,1)) = .32
        _Transmission ("Light transmission", Range(0,1)) = .32
        _Grounded ("Rooted grass", Float) = 0
        _Cutoff ("Leaf cutout", Range(0,1)) = .35
        _AlphaCoverage ("MSAA leaf coverage", Float) = 1
    }
    SubShader
    {
        Tags { "Queue"="AlphaTest" "RenderType"="TransparentCutout" }
        Cull Off AlphaToMask [_AlphaCoverage]
        CGINCLUDE
        #include "UnityCG.cginc"
        #include "Lighting.cginc"
        #include "AutoLight.cginc"
        sampler2D _MainTex;
        float4 _MainTex_ST, _Color;
        float _Wind, _Transmission, _Grounded, _Cutoff;
        struct foliageVertex
        {
            float4 vertex : POSITION;
            float3 normal : NORMAL;
            float2 texcoord : TEXCOORD0;
            float4 color : COLOR;
            UNITY_VERTEX_INPUT_INSTANCE_ID
        };
        float4 WindPosition(float4 vertex)
        {
            float3 world=mul(unity_ObjectToWorld,vertex).xyz;
            float phase=world.x*.31+world.z*.22+_Time.y*1.45;
            float root=lerp(saturate(vertex.y*.15),saturate(vertex.y*2),_Grounded);
            float sway=(sin(phase)+sin(phase*.57+1.7)*.4)*_Wind*root;
            vertex.xyz+=mul((float3x3)unity_WorldToObject,float3(sway,0,sway*.46));
            return vertex;
        }
        ENDCG
        Pass
        {
            Tags { "LightMode"="ForwardBase" }
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #pragma multi_compile_fwdbase
            #pragma multi_compile_fog
            #pragma multi_compile_instancing
            #pragma multi_compile _ LOD_FADE_CROSSFADE
            struct v2f
            {
                float4 pos : SV_POSITION;
                float2 uv : TEXCOORD0;
                float3 world : TEXCOORD1;
                float3 normal : TEXCOORD2;
                float4 color : COLOR;
                SHADOW_COORDS(3)
                UNITY_FOG_COORDS(4)
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };
            v2f vert(foliageVertex v)
            {
                UNITY_SETUP_INSTANCE_ID(v);
                v2f o;UNITY_TRANSFER_INSTANCE_ID(v,o);v.vertex=WindPosition(v.vertex);
                o.pos=UnityObjectToClipPos(v.vertex);o.world=mul(unity_ObjectToWorld,v.vertex).xyz;
                o.normal=UnityObjectToWorldNormal(v.normal);o.uv=TRANSFORM_TEX(v.texcoord,_MainTex);o.color=v.color;
                TRANSFER_SHADOW(o);UNITY_TRANSFER_FOG(o,o.pos);return o;
            }
            float4 frag(v2f i, float facing : VFACE) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(i);
                #ifdef LOD_FADE_CROSSFADE
                    UnityApplyDitherCrossFade(i.pos.xy);
                #endif
                float4 leaf=tex2D(_MainTex,i.uv);clip(leaf.a-_Cutoff);
                float3 n=normalize(i.normal)*(facing>=0?1:-1);
                float3 lightDirection=normalize(_WorldSpaceLightPos0.xyz);
                float diffuse=saturate(dot(n,lightDirection));
                float back=pow(saturate(dot(-n,lightDirection)),2)*_Transmission;
                float shadow=SHADOW_ATTENUATION(i);
                float variation=.90+.14*sin(i.world.x*.73+i.world.z*.37);
                float tip=lerp(1,lerp(.60,1.1,i.color.a),_Grounded);
                float3 albedo=leaf.rgb*_Color.rgb*variation*tip;
                float3 ambient=lerp(ShadeSH9(float4(n,1)),ShadeSH9(float4(0,1,0,1)),.30);
                float3 color=albedo*(ambient+_LightColor0.rgb*(diffuse+back)*shadow);
                UNITY_APPLY_FOG(i.fogCoord,color);return float4(color,leaf.a);
            }
            ENDCG
        }
        Pass
        {
            Tags { "LightMode"="ShadowCaster" }
            ZWrite On ZTest LEqual AlphaToMask Off
            CGPROGRAM
            #pragma vertex vertShadow
            #pragma fragment fragShadow
            #pragma target 3.0
            #pragma multi_compile_shadowcaster
            #pragma multi_compile_instancing
            #pragma multi_compile _ LOD_FADE_CROSSFADE
            struct shadowOutput { V2F_SHADOW_CASTER; float2 uv : TEXCOORD1; };
            shadowOutput vertShadow(foliageVertex v)
            {
                UNITY_SETUP_INSTANCE_ID(v);shadowOutput o;
                v.vertex=WindPosition(v.vertex);o.uv=TRANSFORM_TEX(v.texcoord,_MainTex);TRANSFER_SHADOW_CASTER_NORMALOFFSET(o);return o;
            }
            float4 fragShadow(shadowOutput i) : SV_Target
            {
                #ifdef LOD_FADE_CROSSFADE
                    UnityApplyDitherCrossFade(i.pos.xy);
                #endif
                clip(tex2D(_MainTex,i.uv).a-_Cutoff);SHADOW_CASTER_FRAGMENT(i)
            }
            ENDCG
        }
    }
    Fallback "Diffuse"
}
