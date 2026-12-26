using UnityEngine;
using UnityEngine.Rendering;

namespace AshenCrown
{
    // Built-in pipeline: no package migration, temporal smearing or blurred gameplay UI.
    [RequireComponent(typeof(Camera))]
    public sealed class CinematicRenderer : MonoBehaviour
    {
        public bool Cinematic { get; private set; } = true;
        public bool Available => material && material.shader.isSupported;
        [Header("Filmic atmosphere")]
        [SerializeField, Range(.5f, 1.5f)] float exposure = 1f;
        [SerializeField, Range(0f, 1.2f)] float saturation = .9f;
        [SerializeField, Range(0f, .2f)] float bloomStrength = .07f;
        [SerializeField, Range(0f, .005f)] float heightFogDensity = .0015f;
        [SerializeField] float heightFogBase = 24f;
        [SerializeField, Range(.001f, .1f)] float heightFogFalloff = .045f;
        [SerializeField, Range(0f, 100f)] float heightFogStart = 24f;
        [SerializeField, Range(0f, .4f)] float heightFogMaxOpacity = .28f;
        Material material;
        Camera view;
        readonly Vector3[] frustumCorners = new Vector3[4];
        static readonly int Bloom = Shader.PropertyToID("_BloomTex");
        static readonly int Occlusion = Shader.PropertyToID("_OcclusionTex");
        static readonly int FrustumRays = Shader.PropertyToID("_FrustumRaysWS");
        static readonly int CameraPosition = Shader.PropertyToID("_CameraPositionWS");
        static readonly int CameraFar = Shader.PropertyToID("_CameraFar");
        static readonly int HeightFogColor = Shader.PropertyToID("_HeightFogColor");
        static readonly int HeightFogParams = Shader.PropertyToID("_HeightFogParams");
        static readonly int HeightFogStart = Shader.PropertyToID("_HeightFogStart");
        void Awake()
        {
            view = GetComponent<Camera>();
            view.depthTextureMode |= DepthTextureMode.Depth | DepthTextureMode.DepthNormals;
            var shader = Resources.Load<Shader>("Shaders/Cinematic");
            if (shader && shader.isSupported) material = new Material(shader) { hideFlags = HideFlags.HideAndDontSave };
            Cinematic = PlayerPrefs.GetInt("ashen.cinematic", 1) != 0;
            ApplyQuality();
        }
        public void Toggle(bool persist = true)
        {
            Cinematic = !Cinematic;
            if (persist) { PlayerPrefs.SetInt("ashen.cinematic", Cinematic ? 1 : 0); PlayerPrefs.Save(); }
            ApplyQuality();
        }
        void ApplyQuality()
        {
            QualitySettings.antiAliasing = Cinematic ? 4 : 2;
            QualitySettings.shadowDistance = Cinematic ? 125 : 75;
            QualitySettings.shadowResolution = Cinematic ? ShadowResolution.VeryHigh : ShadowResolution.High;
            QualitySettings.lodBias = Cinematic ? 1.65f : 1.1f;
            var world = AshenGame.Instance ? AshenGame.Instance.World : null;
            if (world && world.Terrain) world.Terrain.detailObjectDistance = Cinematic ? 80 : 48;
        }
        void ConfigureAtmosphere()
        {
            material.SetFloat("_Exposure", Mathf.Clamp(exposure, .5f, 1.5f));
            material.SetFloat("_Saturation", Mathf.Clamp(saturation, 0f, 1.2f));
            material.SetFloat("_BloomStrength", Mathf.Clamp(bloomStrength, 0f, .2f));
            material.SetFloat(HeightFogStart, Mathf.Clamp(heightFogStart, 0f, 100f));
            // Scene fog is already present in opaque lighting: this is a small, capped
            // height-dependent supplement, using the same color before the shared grade.
            Color color = RenderSettings.fog ? RenderSettings.fogColor : new Color(.34f, .39f, .40f);
            if (QualitySettings.activeColorSpace == ColorSpace.Linear) color = color.linear;
            material.SetVector(HeightFogColor, new Vector4(color.r, color.g, color.b, 1f));
            // Far-ray reconstruction is perspective-only; avoid incorrect orthographic haze.
            float opacity = view.orthographic ? 0f : Mathf.Clamp(heightFogMaxOpacity, 0f, .4f);
            float density = Mathf.Clamp(heightFogDensity, 0f, .005f);
            material.SetVector(HeightFogParams, new Vector4(density, Mathf.Clamp(heightFogBase, -10000f, 10000f),
                Mathf.Clamp(heightFogFalloff, .001f, .1f), opacity));
            if (opacity <= 0f || density <= 0f) return;

            float far = Mathf.Clamp(view.farClipPlane, 1f, 10000f);
            view.CalculateFrustumCorners(new Rect(0f, 0f, 1f, 1f), far, Camera.MonoOrStereoscopicEye.Mono, frustumCorners);
            Matrix4x4 rays = Matrix4x4.zero;
            for (int corner = 0; corner < 4; corner++)
            {
                Vector3 ray = view.transform.TransformVector(frustumCorners[corner]);
                rays.SetRow(corner, new Vector4(ray.x, ray.y, ray.z, 0f));
            }
            Vector3 position = view.transform.position;
            material.SetMatrix(FrustumRays, rays);
            material.SetVector(CameraPosition, new Vector4(position.x, position.y, position.z, 1f));
            material.SetFloat(CameraFar, far);
        }
        void OnRenderImage(RenderTexture source, RenderTexture destination)
        {
            if (!Available) { Graphics.Blit(source, destination); return; }
            material.SetFloat("_Cinematic", Cinematic ? 1 : 0);
            ConfigureAtmosphere();
            if (!Cinematic)
            {
                material.SetTexture(Bloom, Texture2D.blackTexture);
                material.SetTexture(Occlusion, Texture2D.whiteTexture);
                Graphics.Blit(source, destination, material, 4);
                return;
            }
            var format = SystemInfo.SupportsRenderTextureFormat(RenderTextureFormat.ARGBHalf) ? RenderTextureFormat.ARGBHalf : RenderTextureFormat.ARGB32;
            RenderTexture a = null, b = null, ao = null, softened = null;
            try
            {
                int w = Mathf.Max(1, source.width / 4), h = Mathf.Max(1, source.height / 4);
                a = RenderTexture.GetTemporary(w, h, 0, format);
                b = RenderTexture.GetTemporary(w, h, 0, format);
                ao = RenderTexture.GetTemporary(Mathf.Max(1, source.width / 2), Mathf.Max(1, source.height / 2), 0, RenderTextureFormat.ARGB32);
                softened = RenderTexture.GetTemporary(ao.width, ao.height, 0, RenderTextureFormat.ARGB32);
                a.filterMode = b.filterMode = ao.filterMode = softened.filterMode = FilterMode.Bilinear;
                material.SetFloat("_Radius", .65f);
                material.SetFloat("_ProjectionScale", view.projectionMatrix.m11);
                Graphics.Blit(source, ao, material, 0);
                Graphics.Blit(ao, softened, material, 1);
                Graphics.Blit(source, a, material, 2);
                material.SetVector("_BlurDirection", new Vector4(1f / w, 0, 0, 0));
                Graphics.Blit(a, b, material, 3);
                material.SetVector("_BlurDirection", new Vector4(0, 1f / h, 0, 0));
                Graphics.Blit(b, a, material, 3);
                material.SetTexture(Bloom, a);
                material.SetTexture(Occlusion, softened);
                Graphics.Blit(source, destination, material, 4);
            }
            finally
            {
                if (a) RenderTexture.ReleaseTemporary(a);
                if (b) RenderTexture.ReleaseTemporary(b);
                if (ao) RenderTexture.ReleaseTemporary(ao);
                if (softened) RenderTexture.ReleaseTemporary(softened);
            }
        }
        void OnDestroy() { if (material) Destroy(material); }
    }
}
