Shader "Hidden/AshenCrown/Cinematic"
{
    Properties
    {
        _MainTex ("Scene", 2D) = "white" {}
        _BloomTex ("Bloom", 2D) = "black" {}
        _OcclusionTex ("Occlusion", 2D) = "white" {}
    }
    SubShader
    {
        Cull Off ZWrite Off ZTest Always
        CGINCLUDE
        #include "UnityCG.cginc"
        sampler2D _MainTex, _BloomTex, _OcclusionTex, _CameraDepthNormalsTexture;
        UNITY_DECLARE_DEPTH_TEXTURE(_CameraDepthTexture);
        float4 _MainTex_TexelSize, _BlurDirection;
        float _Radius, _ProjectionScale, _Exposure, _Cinematic, _Saturation, _BloomStrength;
        float4x4 _FrustumRaysWS;
        float4 _CameraPositionWS, _HeightFogColor;
        // Density, world-space base height, height falloff, maximum extra opacity.
        float4 _HeightFogParams;
        float _HeightFogStart, _CameraFar;

        float3 BoundedColor(float3 c)
        {
            // Comparisons also reject NaNs before bloom or grading can spread them.
            if (!all(c >= -65504) || !all(c <= 65504)) return 0;
            return clamp(c,0,16);
        }
        float2 SceneDepthUV(float2 uv)
        {
            // With D3D MSAA the resolved scene can be upside down relative to depth.
            // AO is generated in depth UV space; bloom stays in scene UV space.
            #if UNITY_UV_STARTS_AT_TOP
                if (_MainTex_TexelSize.y < 0) uv.y = 1 - uv.y;
            #endif
            return saturate(uv);
        }
        float EyeDepth(float2 uv, out float3 normal)
        {
            float depth;
            DecodeDepthNormal(tex2D(_CameraDepthNormalsTexture,saturate(uv)),depth,normal);
            if (!(depth >= 0 && depth <= 1))
            {
                normal = float3(0,0,1);
                return _ProjectionParams.z;
            }
            if (!all(normal >= -1) || !all(normal <= 1)) normal = float3(0,0,1);
            return depth * _ProjectionParams.z;
        }
        float4 AmbientOcclusion(v2f_img i) : SV_Target
        {
            float3 normal;
            float z = EyeDepth(i.uv,normal);
            if (z > 110 || z < .1) return 1;
            float2 radius = min(.035,clamp(_Radius,0,1.5) * clamp(_ProjectionScale,.01,8) / max(z,1))
                            * float2(_ScreenParams.y / max(_ScreenParams.x,1),1);
            float occ = 0;
            // Symmetric deterministic taps: no temporal noise or rotating pattern.
            const float2 taps[8] = { float2(1,0), float2(-1,0), float2(0,1), float2(0,-1), float2(.707,.707), float2(-.707,.707), float2(.707,-.707), float2(-.707,-.707) };
            [unroll] for (int k = 0; k < 8; k++)
            {
                float3 n;
                float sampleZ = EyeDepth(i.uv + taps[k] * radius,n);
                // Compensate for tilted planes without unbounded near-grazing offsets.
                float tangent = clamp(dot(normal.xy,taps[k]) * clamp(_Radius,0,1.5) / max(.25,abs(normal.z)),-2.6,2.6);
                float delta = z + tangent - sampleZ;
                occ += smoothstep(.035,.18,delta) * (1 - smoothstep(.45,1.3,delta));
            }
            float fade = 1 - smoothstep(40,110,z);
            return clamp(1 - occ * .065 * fade,.48,1);
        }
        float4 Bilateral(v2f_img i) : SV_Target
        {
            float3 n;
            float z = EyeDepth(i.uv,n);
            float center = tex2D(_MainTex,i.uv).r;
            center = (center >= .48 && center <= 1.05) ? center : 1;
            float total = center * 2, weight = 2;
            [unroll] for (int y = -1; y <= 1; y++) [unroll] for (int x = -1; x <= 1; x++)
            {
                if (x == 0 && y == 0) continue;
                float2 uv = saturate(i.uv + float2(x,y) * abs(_MainTex_TexelSize.xy));
                float3 other;
                float dz = EyeDepth(uv,other);
                float delta = abs(z - dz);
                float w = delta < .125 ? 1 - delta * 8 : 0;
                float sampleAO = tex2D(_MainTex,uv).r;
                sampleAO = (sampleAO >= .48 && sampleAO <= 1.05) ? sampleAO : 1;
                total += sampleAO * w;
                weight += w;
            }
            return clamp(total / max(weight,2),.48,1);
        }
        float4 BloomPrefilter(v2f_img i) : SV_Target
        {
            float3 c = 0;
            [unroll] for (int y = -1; y <= 1; y += 2) [unroll] for (int x = -1; x <= 1; x += 2)
                c += BoundedColor(tex2D(_MainTex,saturate(i.uv + float2(x,y) * abs(_MainTex_TexelSize.xy))).rgb) * .25;
            float brightness = max(c.r,max(c.g,c.b));
            float soft = saturate((brightness - .95) / .65);
            return float4(c * soft * soft / max(brightness,.001),1);
        }
        float4 Blur(v2f_img i) : SV_Target
        {
            float2 stepUV = clamp(_BlurDirection.xy,-.25,.25);
            float3 c = BoundedColor(tex2D(_MainTex,i.uv).rgb) * .227027;
            c += (BoundedColor(tex2D(_MainTex,saturate(i.uv + stepUV * 1.384615)).rgb)
                + BoundedColor(tex2D(_MainTex,saturate(i.uv - stepUV * 1.384615)).rgb)) * .316216;
            c += (BoundedColor(tex2D(_MainTex,saturate(i.uv + stepUV * 3.230769)).rgb)
                + BoundedColor(tex2D(_MainTex,saturate(i.uv - stepUV * 3.230769)).rgb)) * .070270;
            return float4(clamp(c,0,16),1);
        }
        float HeightFogOpacity(float2 viewportUV, float2 depthUV)
        {
            if (!(_HeightFogParams.x > 0 && _HeightFogParams.w > 0)) return 0;
            float rawDepth = SAMPLE_DEPTH_TEXTURE(_CameraDepthTexture,depthUV);
            if (!(rawDepth >= 0 && rawDepth <= 1)) return 0;
            float depth01 = Linear01Depth(rawDepth);
            // Clear depth is sky on both normal and reversed-Z devices: do not fog clouds again.
            if (!(depth01 > 0 && depth01 < .9999)) return 0;

            // CalculateFrustumCorners order: bottom-left, top-left, top-right, bottom-right.
            // Texture flipping changes the depth lookup, not the viewport ray direction.
            float3 bottomRay = lerp(_FrustumRaysWS[0].xyz,_FrustumRaysWS[3].xyz,viewportUV.x);
            float3 topRay = lerp(_FrustumRaysWS[1].xyz,_FrustumRaysWS[2].xyz,viewportUV.x);
            float3 farRay = lerp(bottomRay,topRay,viewportUV.y);
            if (!all(farRay > -100000) || !all(farRay < 100000)) return 0;
            float farDistance = max(_CameraFar,1);
            float eyeDepth = clamp(LinearEyeDepth(rawDepth),0,farDistance);
            float3 offset = clamp(farRay * (eyeDepth / farDistance),-10000,10000);
            float distance = sqrt(max(dot(offset,offset),.0001));
            float start = clamp(_HeightFogStart,0,100);
            float pathLength = max(distance - start,0);
            if (pathLength <= 0) return 0;
            float3 worldPosition = _CameraPositionWS.xyz + offset;
            float3 startPosition = _CameraPositionWS.xyz + offset * saturate(start / distance);
            float h0 = clamp(startPosition.y - _HeightFogParams.y,-10000,10000);
            float h1 = clamp(worldPosition.y - _HeightFogParams.y,-10000,10000);
            float falloff = clamp(_HeightFogParams.z,.001,.1);

            // Analytic density integral: constant below the base, exponential above it.
            // Positive bounded exponents and a horizontal-ray limit avoid 0/0 and overflow.
            float a = clamp(max(h0,0) * falloff,0,16);
            float b = clamp(max(h1,0) * falloff,0,16);
            float span = abs(b - a);
            float aboveAverage;
            if (span < .01) aboveAverage = exp(-.5 * (a + b));
            else aboveAverage = exp(-min(a,b)) * (1 - exp(-span)) / max(span,.001);
            float aboveFraction = saturate(max(max(h0,h1),0) / max(abs(h1 - h0),.001));
            float averageDensity = saturate(lerp(1,aboveAverage,aboveFraction));
            float opticalDepth = clamp(pathLength * clamp(_HeightFogParams.x,0,.005) * averageDensity,0,8);
            float fog = (1 - exp(-opticalDepth)) * smoothstep(start,start + 18,distance);
            return min(saturate(fog),clamp(_HeightFogParams.w,0,.4));
        }
        float4 Composite(v2f_img i) : SV_Target
        {
            float3 c = BoundedColor(tex2D(_MainTex,i.uv).rgb);
            float2 texel = abs(_MainTex_TexelSize.xy);
            float3 neighbours = (BoundedColor(tex2D(_MainTex,saturate(i.uv + float2(texel.x,0))).rgb)
                               + BoundedColor(tex2D(_MainTex,saturate(i.uv - float2(texel.x,0))).rgb)
                               + BoundedColor(tex2D(_MainTex,saturate(i.uv + float2(0,texel.y))).rgb)
                               + BoundedColor(tex2D(_MainTex,saturate(i.uv - float2(0,texel.y))).rgb)) * .25;
            c += clamp(c - neighbours,-.08,.08) * .10;
            float2 depthUV = SceneDepthUV(i.uv);
            float ao = tex2D(_OcclusionTex,depthUV).r;
            ao = (ao >= .48 && ao <= 1.05) ? ao : 1;
            c *= lerp(1,ao,saturate(_Cinematic));
            float3 glow = tex2D(_BloomTex,i.uv).rgb;
            if (!all(glow >= 0) || !all(glow < 32)) glow = 0;
            c += min(glow,16) * clamp(_BloomStrength,0,.2) * saturate(_Cinematic);
            // This inexpensive haze and grade also run in Balanced; IMGUI is drawn later.
            c = lerp(c,clamp(_HeightFogColor.rgb,0,2),HeightFogOpacity(i.uv,depthUV));
            c = clamp(c * clamp(_Exposure,.5,1.5),0,16);
            // Gentle filmic shoulder preserves cloud detail and sunlit masonry.
            c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14);
            float luma = dot(c,float3(.2126,.7152,.0722));
            c = lerp(luma.xxx,c,clamp(_Saturation,0,1.2));
            c *= lerp(float3(.985,1,1.012),float3(1.015,1.005,.985),smoothstep(.18,.75,luma));
            float2 edge = (i.uv - .5) * float2(1,.85);
            c *= 1 - smoothstep(.12,.5,dot(edge,edge)) * .065;
            return float4(saturate(c),1);
        }
        ENDCG
        Pass { CGPROGRAM
            #pragma vertex vert_img
            #pragma fragment AmbientOcclusion
            #pragma target 3.0
        ENDCG }
        Pass { CGPROGRAM
            #pragma vertex vert_img
            #pragma fragment Bilateral
            #pragma target 3.0
        ENDCG }
        Pass { CGPROGRAM
            #pragma vertex vert_img
            #pragma fragment BloomPrefilter
            #pragma target 3.0
        ENDCG }
        Pass { CGPROGRAM
            #pragma vertex vert_img
            #pragma fragment Blur
            #pragma target 3.0
        ENDCG }
        Pass { CGPROGRAM
            #pragma vertex vert_img
            #pragma fragment Composite
            #pragma target 3.0
        ENDCG }
    }
    Fallback Off
}
