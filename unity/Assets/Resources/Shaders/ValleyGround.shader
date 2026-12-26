Shader "AshenCrown/ValleyGround"
{
    Properties
    {
        _Control ("Terrain blend", 2D) = "red" {}
        _Grass ("Grass PBR", 2D) = "white" {}
        _Earth ("Earth PBR", 2D) = "white" {}
        _Rock ("Rock PBR", 2D) = "white" {}
        _GrassNormal ("Grass normal", 2D) = "bump" {}
        _EarthNormal ("Earth normal", 2D) = "bump" {}
        _RockNormal ("Rock normal", 2D) = "bump" {}
        _GrassTint ("Muted grass pigment", Color) = (0.78,0.88,0.80,1)
        _EarthTint ("Muted earth pigment", Color) = (0.88,0.83,0.78,1)
        _RockTint ("Weathered stone pigment", Color) = (0.78,0.82,0.84,1)
        _GrassSaturation ("Grass saturation", Range(0,1)) = 0.28
        _EarthSaturation ("Earth saturation", Range(0,1)) = 0.50
        _GroundTileSize ("Grass / earth tile size (m)", Float) = 3.5
        _RockTileSize ("Rock tile size (m)", Float) = 5
        _MacroSize ("Macro variation size (m)", Float) = 42
        _MacroStrength ("Macro variation strength", Range(0,0.2)) = 0.08
        _TransitionStrength ("Grass / dirt edge breakup", Range(0,1)) = 0.60
        _GroundNormalStrength ("Grass / earth normal strength", Range(0,1)) = 0.70
        _RockNormalStrength ("Triplanar rock normal strength", Range(0,1)) = 0.80
        _SmoothnessScale ("Packed smoothness scale", Range(0,1)) = 0.45
        _UplandRange ("Upland pigment range (world Y)", Vector) = (38,82,0,0)
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        LOD 300
        CGPROGRAM
        #pragma surface surf Standard fullforwardshadows addshadow
        #pragma target 3.0
        #pragma multi_compile_instancing
        sampler2D _Control,_Grass,_Earth,_Rock,_GrassNormal,_EarthNormal,_RockNormal;
        half4 _GrassTint,_EarthTint,_RockTint;
        half _GrassSaturation,_EarthSaturation,_MacroStrength,_TransitionStrength;
        half _GroundNormalStrength,_RockNormalStrength,_SmoothnessScale;
        float _GroundTileSize,_RockTileSize,_MacroSize;
        float4 _UplandRange;

        struct Input
        {
            float2 uv_Control;
            float3 worldPos;
            float3 worldNormal;
            // Required by WorldNormalVector when surf also writes o.Normal.
            INTERNAL_DATA
        };

        float CellHash(float2 cell)
        {
            float3 p=frac(float3(cell.x,cell.y,cell.x)*0.1031);
            p+=dot(p,p.yzx+33.33);
            return frac((p.x+p.y)*p.z);
        }

        float MacroField(float2 position)
        {
            float2 cell=floor(position),f=frac(position);
            f=f*f*(3.0-2.0*f);
            return lerp(lerp(CellHash(cell),CellHash(cell+float2(1,0)),f.x),
                        lerp(CellHash(cell+float2(0,1)),CellHash(cell+float2(1,1)),f.x),f.y);
        }

        half3 Pigment(half3 color,half3 tint,half saturation)
        {
            half luminance=dot(color,half3(0.2126,0.7152,0.0722));
            return lerp(luminance.xxx,color,saturation)*tint;
        }

        float3 ScaledNormal(half4 packed,half strength)
        {
            float3 normal=UnpackNormal(packed);
            normal.xy*=strength;
            normal.z=sqrt(max(0.0001,1.0-dot(normal.xy,normal.xy)));
            return normal;
        }

        void surf(Input IN,inout SurfaceOutputStandard o)
        {
            // Keep the authored control orientation and normalization unchanged.
            float3 weights=tex2D(_Control,IN.uv_Control).rgb;
            weights/=max(.001,weights.x+weights.y+weights.z);

            // Read the unperturbed, smooth mesh normal, not the sampled bump normal.
            float3 rawNormal=WorldNormalVector(IN,float3(0,0,1));
            float3 geometricNormal=rawNormal*rsqrt(max(dot(rawNormal,rawNormal),.00000001));
            float3 worldTangent=WorldNormalVector(IN,float3(1,0,0));
            float3 worldBitangent=WorldNormalVector(IN,float3(0,1,0));
            float3 projection=abs(geometricNormal);
            projection*=projection;
            projection*=projection;
            projection/=max(0.0001,projection.x+projection.y+projection.z);
            float3 axisSign=float3(geometricNormal.x<0?-1:1,
                                   geometricNormal.y<0?-1:1,
                                   geometricNormal.z<0?-1:1);

            float2 ground=IN.worldPos.xz/max(0.01,_GroundTileSize);
            float3 stone=IN.worldPos/max(0.01,_RockTileSize);
            float2 stoneX=stone.zy*float2(axisSign.x,1);
            float2 stoneY=stone.xz*float2(axisSign.y,1);
            float2 stoneZ=stone.xy*float2(-axisSign.z,1);
            half4 grass=tex2D(_Grass,ground),earth=tex2D(_Earth,ground);
            // Sample RGB and packed smoothness on the same three cliff projections.
            half4 rock=tex2D(_Rock,stoneX)*projection.x
                      +tex2D(_Rock,stoneY)*projection.y
                      +tex2D(_Rock,stoneZ)*projection.z;

            // Two inexpensive, low-frequency fields mask repetition without UV warping
            // or additional texture fetches. Height also varies pigment on cliff faces.
            float2 macroPosition=(IN.worldPos.xz+IN.worldPos.y*float2(0.37,-0.23))
                                 /max(0.01,_MacroSize);
            float broad=MacroField(macroPosition);
            float patch=MacroField(macroPosition*2.31+float2(19.7,-8.4));
            float macro=broad*0.7+patch*0.3;

            // Texture-driven moss fringes only redistribute the grass/earth pair.
            // The transfer vanishes at pure layers; rock coverage and total stay fixed.
            float groundWeight=weights.x+weights.y;
            float vegetation=saturate((grass.g-grass.b)*6.0+(patch-0.5)*0.3);
            float transfer=weights.x*weights.y/max(0.0001,groundWeight)
                           *(vegetation*2.0-1.0)*saturate(_TransitionStrength);
            weights.x+=transfer;
            weights.y-=transfer;

            half3 grassColor=Pigment(grass.rgb,_GrassTint.rgb,_GrassSaturation);
            half3 earthColor=Pigment(earth.rgb,_EarthTint.rgb,_EarthSaturation);
            half3 rockColor=Pigment(rock.rgb,_RockTint.rgb,0.40);
            float upland=smoothstep(_UplandRange.x,max(_UplandRange.x+0.01,_UplandRange.y),IN.worldPos.y);
            // Higher hills become slightly stonier/cooler, never snow-white or emissive.
            grassColor=lerp(grassColor,Pigment(grass.rgb,_RockTint.rgb,0.10),upland*0.18);
            earthColor*=lerp(1.0,0.95,upland);
            rockColor*=lerp(half3(1,1,1),half3(0.91,0.95,0.98),upland);
            grassColor*=1.0+(macro-0.5)*2.0*_MacroStrength;
            earthColor*=1.0+(macro-0.5)*1.4*_MacroStrength;
            rockColor*=1.0+(broad-0.5)*1.2*_MacroStrength;
            o.Albedo=grassColor*weights.x+earthColor*weights.y+rockColor*weights.z;

            float3 normalX=ScaledNormal(tex2D(_RockNormal,stoneX),_RockNormalStrength);
            float3 normalY=ScaledNormal(tex2D(_RockNormal,stoneY),_RockNormalStrength);
            float3 normalZ=ScaledNormal(tex2D(_RockNormal,stoneZ),_RockNormalStrength);
            normalX.x*=axisSign.x;
            normalY.x*=axisSign.y;
            normalZ.x*=-axisSign.z;
            // Whiteout reorientation: flat maps reproduce the geometric normal on
            // every axis, rather than pulling the lighting toward projection planes.
            float3 rockWorldX=float3(geometricNormal.x*normalX.z,
                                    geometricNormal.y+normalX.y,geometricNormal.z+normalX.x);
            float3 rockWorldY=float3(geometricNormal.x+normalY.x,
                                    geometricNormal.y*normalY.z,geometricNormal.z+normalY.y);
            float3 rockWorldZ=float3(geometricNormal.x+normalZ.x,
                                    geometricNormal.y+normalZ.y,geometricNormal.z*normalZ.z);
            float3 rockWorld=normalize(rockWorldX*projection.x+rockWorldY*projection.y+rockWorldZ*projection.z);
            float determinant=dot(worldTangent,cross(worldBitangent,rawNormal));
            float denominator=(determinant<0?-1:1)*max(abs(determinant),.00000001);
            float3 rockTangent=float3(dot(rockWorld,cross(worldBitangent,rawNormal)),
                                     dot(rockWorld,cross(rawNormal,worldTangent)),
                                     dot(rockWorld,cross(worldTangent,worldBitangent)))/denominator;
            rockTangent=abs(determinant)>.00000001?normalize(rockTangent):float3(0,0,1);
            float3 grassNormal=ScaledNormal(tex2D(_GrassNormal,ground),_GroundNormalStrength);
            float3 earthNormal=ScaledNormal(tex2D(_EarthNormal,ground),_GroundNormalStrength);
            // Black/empty control texels retain the old black albedo, but no NaN normal.
            float3 blendedNormal=grassNormal*weights.x+earthNormal*weights.y+rockTangent*weights.z;
            o.Normal=normalize(blendedNormal+float3(0,0,0.0001));
            o.Metallic=0;
            o.Smoothness=saturate((grass.a*weights.x+earth.a*weights.y+rock.a*weights.z)*_SmoothnessScale);
            o.Occlusion=1;
            o.Alpha=1;
        }
        ENDCG
    }
    Fallback "Diffuse"
}
