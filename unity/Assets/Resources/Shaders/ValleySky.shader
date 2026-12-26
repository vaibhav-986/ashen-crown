Shader "AshenCrown/ValleySky"
{
    Properties
    {
        _Zenith ("Zenith", Color) = (.18,.23,.29,1)
        _Horizon ("Horizon", Color) = (.34,.39,.40,1)
        _CloudLight ("Cloud light", Color) = (.50,.52,.53,1)
        _CloudShadow ("Cloud shadow", Color) = (.19,.23,.28,1)
        _SunDirection ("Sun direction", Vector) = (.4,.5,.4,0)
        _Coverage ("Cloud coverage", Range(0,1)) = .80
        _BreakColor ("Muted warm breaks", Color) = (.62,.55,.43,1)
        _CloudScale ("Cloud scale", Range(.5,4)) = 2.2
        _CloudSpeed ("Cloud drift", Range(0,2)) = .65
    }
    SubShader
    {
        Tags { "Queue"="Background" "RenderType"="Background" "PreviewType"="Skybox" }
        Cull Off ZWrite Off
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "UnityCG.cginc"
            float4 _Zenith, _Horizon, _CloudLight, _CloudShadow, _SunDirection, _BreakColor;
            float _Coverage, _CloudScale, _CloudSpeed;
            struct appdata { float4 vertex : POSITION; };
            struct v2f { float4 position : SV_POSITION; float3 ray : TEXCOORD0; };
            v2f vert(appdata v)
            {
                v2f o;
                o.position = UnityObjectToClipPos(v.vertex);
                o.ray = v.vertex.xyz;
                return o;
            }
            float hash(float2 p)
            {
                p = frac(p * float2(123.34,345.45));
                p += dot(p,p + 34.345);
                return frac(p.x * p.y);
            }
            float noise(float2 p)
            {
                float2 cell = floor(p), f = frac(p);
                f = f * f * (3 - 2 * f);
                return lerp(lerp(hash(cell),hash(cell + float2(1,0)),f.x),
                            lerp(hash(cell + float2(0,1)),hash(cell + 1),f.x),f.y);
            }
            float deckNoise(float2 p)
            {
                float value = 0, amplitude = .55;
                [unroll] for (int k = 0; k < 4; k++)
                {
                    value += noise(p) * amplitude;
                    p = mul(float2x2(.8,-.6,.6,.8),p) * 2.04 + 13.7;
                    amplitude *= .48;
                }
                return saturate(value);
            }
            float veilNoise(float2 p)
            {
                return saturate(noise(p) * .57 + noise(p * 2.03 + 17.1) * .28
                                + noise(p * 4.11 + 31.7) * .15);
            }
            float4 frag(v2f i) : SV_Target
            {
                float3 ray = i.ray * rsqrt(max(dot(i.ray,i.ray),.0001));
                float3 sun = clamp(_SunDirection.xyz,-100,100);
                sun *= rsqrt(max(dot(sun,sun),.0001));
                float height = saturate(ray.y);
                float3 horizon = clamp(_Horizon.rgb,0,2);
                float3 sky = lerp(horizon,clamp(_Zenith.rgb,0,2),pow(height,.45));
                float facingSun = saturate(dot(ray,sun));
                float warmLobe = pow(facingSun,12);
                float3 warmth = clamp(_BreakColor.rgb,0,2);

                // Two broad weather sheets, not a sun icon or a painted skyline.
                // The bounded projection softens cloud detail into the horizon haze.
                float time = fmod(max(_Time.y,0),65536) * clamp(_CloudSpeed,0,2);
                float2 plane = ray.xz / (height + .18) * clamp(_CloudScale,.5,4);
                float2 drift = float2(time * .002,time * .0007);
                float2 warp = float2(noise(plane * .42 + 9.3),noise(plane * .42 - 15.7)) - .5;
                float2 lowerUV = plane + warp * .7 + drift;
                float lower = deckNoise(lowerUV);
                float upper = veilNoise(plane * .61 + float2(23.1,-11.7) - drift * .38);
                float coverage = saturate(_Coverage);
                float deck = smoothstep(.56 - coverage * .28,.78 - coverage * .30,lower);
                float veil = smoothstep(.30,.72,upper) * lerp(.18,.48,coverage);

                // Broad self-shadowing stays low contrast; warm light leaks through gaps.
                float sunward = deckNoise(lowerUV + sun.xz * .32);
                float relief = clamp((lower - sunward) * 2.2,-.25,.25);
                float light = saturate(.36 + lower * .28 + relief);
                float3 lowerColor = lerp(clamp(_CloudShadow.rgb,0,2),clamp(_CloudLight.rgb,0,2),light);
                float3 upperColor = lerp(clamp(_CloudShadow.rgb,0,2),clamp(_CloudLight.rgb,0,2),.55 + upper * .18);
                float gaps = saturate(1 - deck) * (1 - veil);
                sky += warmth * warmLobe * (.035 + gaps * .12);
                sky = lerp(sky,upperColor,veil);
                lowerColor += warmth * warmLobe * (.025 + gaps * .035);
                sky = lerp(sky,lowerColor,deck * .95);

                // Low elevations merge with the scene's grey-blue distance fog.
                float horizonFade = smoothstep(-.035,.22,ray.y);
                sky = lerp(horizon,sky,horizonFade);
                return float4(clamp(sky,0,2),1);
            }
            ENDCG
        }
    }
    Fallback Off
}
