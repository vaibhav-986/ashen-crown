Shader "AshenCrown/River"
{
    Properties
    {
        _Color ("Deep water", Color) = (.045,.11,.085,1)
        _Shallow ("Shallow water", Color) = (.16,.22,.18,1)
        _Glossiness ("Smoothness", Range(0,1)) = .92
    }
    SubShader
    {
        Tags { "Queue"="Transparent-20" "RenderType"="Transparent" }
        GrabPass { "_AshenWaterScene" }
        Pass
        {
            Tags { "LightMode"="ForwardBase" }
            ZWrite Off Cull Off
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #pragma multi_compile_fwdbase
            #pragma multi_compile_fog
            #include "UnityCG.cginc"
            #include "Lighting.cginc"
            #include "AutoLight.cginc"

            sampler2D _AshenWaterScene;
            float4 _AshenWaterScene_TexelSize;
            UNITY_DECLARE_DEPTH_TEXTURE(_CameraDepthTexture);
            float4 _Color, _Shallow;
            float _Glossiness;

            struct v2f
            {
                float4 pos : SV_POSITION;
                float3 world : TEXCOORD0;
                float4 grab : TEXCOORD1;
                float4 screen : TEXCOORD2;
                SHADOW_COORDS(3)
                UNITY_FOG_COORDS(4)
            };

            v2f vert(appdata_base v)
            {
                v2f o;
                // Animate shading only: retain the mesh's physical water level.
                o.world = mul(unity_ObjectToWorld, v.vertex).xyz;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.grab = ComputeGrabScreenPos(o.pos);
                o.screen = ComputeScreenPos(o.pos);
                // Store linear surface eye depth, never clip-space depth.
                o.screen.z = -UnityObjectToViewPos(v.vertex).z;
                // TRANSFER_SHADOW expects v.vertex and the initialized o.pos.
                TRANSFER_SHADOW(o);
                UNITY_TRANSFER_FOG(o, o.pos);
                return o;
            }

            float3 SafeNormalize(float3 direction)
            {
                return direction * rsqrt(max(dot(direction, direction), 1e-6));
            }

            float SceneEyeDepth(float2 uv)
            {
                float rawDepth = SAMPLE_DEPTH_TEXTURE(_CameraDepthTexture, uv);
                float perspectiveDepth = LinearEyeDepth(rawDepth);
                #if defined(UNITY_REVERSED_Z)
                    rawDepth = 1.0 - rawDepth;
                #endif
                float orthographicDepth = lerp(_ProjectionParams.y, _ProjectionParams.z, rawDepth);
                return lerp(perspectiveDepth, orthographicDepth, unity_OrthoParams.w);
            }

            float4 frag(v2f i) : SV_Target
            {
                float2 screenTexel = rcp(max(_ScreenParams.xy, float2(1.0, 1.0)));
                float2 grabTexel = max(abs(_AshenWaterScene_TexelSize.xy), screenTexel);
                float2 depthUV = clamp(i.screen.xy * rcp(max(i.screen.w, 1e-4)),
                                      screenTexel * .5, 1.0 - screenTexel * .5);
                float2 grabUV = i.grab.xy * rcp(max(i.grab.w, 1e-4));
                float surfaceDepth = max(i.screen.z, 1e-4);
                float sceneDepth = SceneEyeDepth(depthUV);
                float eyeSeparation = max(sceneDepth - surfaceDepth, 0.0);

                float3 eye = SafeNormalize(lerp(_WorldSpaceCameraPos - i.world,
                                               UNITY_MATRIX_V[2].xyz, unity_OrthoParams.w));
                float rayEyeScale = rcp(max(abs(mul((float3x3)UNITY_MATRIX_V, eye).z), .1));
                float opticalDepth = eyeSeparation * rayEyeScale;
                // Vertical column depth keeps shoreline effects thin at oblique views.
                float columnDepth = opticalDepth * abs(eye.y);

                const float2 flow = float2(.8944272, .4472136);
                const float2 across = float2(-.4472136, .8944272);
                float2 p = float2(dot(i.world.xz, flow), dot(i.world.xz, across));
                float time = _Time.y;
                float phase0 = dot(p, float2(.65, 1.1)) - time * .42;
                float phase1 = dot(p, float2(1.8, -4.7)) - time * 1.1 + .18 * sin(phase0);
                float phase2 = dot(p, float2(5.1, 12.5)) - time * 2.15 + .12 * sin(phase1);
                // Suppress subpixel ripples instead of turning them into distant sparkle.
                float3 footprint = float3(fwidth(phase0), fwidth(phase1), fwidth(phase2));
                float3 waves = cos(float3(phase0, phase1, phase2)) / (1.0 + footprint * footprint);
                float2 slope = flow * dot(waves, float3(.003, .002, .0015))
                             + across * dot(waves, float3(.005, -.009, .006));
                float3 normal = SafeNormalize(float3(-slope.x, 1.0, -slope.y));

                float shoreFade = smoothstep(.015, .3, columnDepth);
                float3 viewRipple = mul((float3x3)UNITY_MATRIX_V, normal - float3(0.0, 1.0, 0.0));
                float2 offset = viewRipple.xy * float2(UNITY_MATRIX_P._m00, UNITY_MATRIX_P._m11)
                              * (.22 * shoreFade / max(surfaceDepth, 1.0));
                float offsetPixels = max(abs(offset.x) / screenTexel.x, abs(offset.y) / screenTexel.y);
                offset *= min(1.0, 1.5 / max(offsetPixels, 1e-4));
                float2 depthOffset = float2(offset.x, offset.y * _ProjectionParams.x);
                float2 grabOffset = offset;
                #if UNITY_UV_STARTS_AT_TOP
                    grabOffset.y = -grabOffset.y;
                #endif
                // Depth and GrabPass have independent Y conventions. Reject foreground pulls.
                float2 refractedDepthUV = clamp(depthUV + depthOffset,
                                               screenTexel * .5, 1.0 - screenTexel * .5);
                float refractedDepth = SceneEyeDepth(refractedDepthUV);
                float refractionValid = smoothstep(.005, .06, refractedDepth - surfaceDepth);
                float2 refractedGrabUV=clamp(grabUV + grabOffset,
                                           grabTexel * .5, 1.0 - grabTexel * .5);
                // Blend two validated endpoints; never sample an untested intermediate offset.
                float3 background=lerp(tex2D(_AshenWaterScene,grabUV).rgb,
                                       tex2D(_AshenWaterScene,refractedGrabUV).rgb,refractionValid);
                opticalDepth = max(lerp(sceneDepth, refractedDepth, refractionValid) - surfaceDepth, 0.0)
                             * rayEyeScale;

                // Weak shallow extinction preserves the bed; deeper water absorbs to muted green.
                float clarity = lerp(.25, 1.0, smoothstep(.12, 1.5, columnDepth));
                float3 transmission = exp(-opticalDepth * clarity * float3(.22, .12, .16));
                float3 waterTint = lerp(_Shallow.rgb, _Color.rgb, saturate(columnDepth * .4));
                float fresnel = .045 + .82 * pow(1.0 - saturate(dot(eye, normal)), 3.0);
                float smoothness = saturate(_Glossiness);
                float roughness = 1.0 - smoothness;
                float probeMip = roughness * (1.7 - .7 * roughness) * 6.0;
                float3 reflected = DecodeHDR(UNITY_SAMPLE_TEXCUBE_LOD(unity_SpecCube0,
                                              reflect(-eye, normal), probeMip), unity_SpecCube0_HDR);

                float3 lightDirection = SafeNormalize(UnityWorldSpaceLightDir(i.world));
                float3 halfDirection = SafeNormalize(eye + lightDirection);
                float shadow = SHADOW_ATTENUATION(i);
                float glint = pow(saturate(dot(normal, halfDirection)), lerp(360.0, 1200.0, smoothness))
                            * .22 * (.4 + .6 * fresnel) * saturate(dot(normal, lightDirection))
                            * shadow * (1.0 - _WorldSpaceLightPos0.w);

                float shore = smoothstep(0.0, .012, columnDepth) * (1.0 - smoothstep(.02, .11, columnDepth));
                float foamPattern = .5 + .5 * sin(p.y * 18.0 - time * .8)
                                           * sin(p.x * 8.0 + p.y * 3.0 - time * .6);
                float foam = shore * smoothstep(.55, .85, foamPattern) * .16;
                float3 throughWeight = transmission * (1.0 - fresnel) * (1.0 - foam);
                float3 surfaceColor = (waterTint * (1.0 - transmission) * (1.0 - fresnel)
                                     + reflected * fresnel + _LightColor0.rgb * glint) * (1.0 - foam)
                                     + float3(.62, .66, .61) * foam;
                // The grabbed background is already fogged; fog only the surface contribution.
                UNITY_APPLY_FOG_COLOR(i.fogCoord, surfaceColor, float4(unity_FogColor.rgb * (1.0 - throughWeight), 1.0));
                return float4(background * throughWeight + surfaceColor, 1.0);
            }
            ENDCG
        }
    }
    Fallback "Transparent/Diffuse"
}
