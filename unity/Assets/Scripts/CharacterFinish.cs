using System;
using System.Collections.Generic;
using UnityEngine;

namespace AshenCrown
{
    // Shared, opaque Built-in Standard finishes. Never modify the imported material or mesh.
    public static class CharacterFinish
    {
        enum Finish { Steel, Bronze, Cloth, Leather, Skin, Hair, Eyes, Iris, Pupil, Horn, Lips }
        enum Detail { Steel, Cloth, Leather, Skin, Hair, Horn }
        enum Bloodline { Human, Elf, Dwarf, Orc, Fae, Draconid }

        sealed class TextureSet
        {
            public Texture2D Albedo, Normal, Surface;
        }

        struct Sample
        {
            public float Height, Tone, Smoothness, Metallic;
            public Sample(float height, float tone, float smoothness, float metallic = 0)
            {
                Height = height; Tone = tone; Smoothness = smoothness; Metallic = metallic;
            }
        }

        static readonly Dictionary<int, Material> materials = new Dictionary<int, Material>();
        static readonly Dictionary<Detail, TextureSet> textures = new Dictionary<Detail, TextureSet>();
        static Shader standard;
        static Texture2D scales;
        static bool scalesLoaded;
        const float Tau = Mathf.PI * 2;

        public static int GeneratedTextureCount { get; private set; }
        // RGBA32 including every mip; excludes imported scales, driver overhead and generation scratch.
        public static long GeneratedTextureBytes { get; private set; }

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]
        static void ResetCache()
        {
            // Also handles entering play mode with domain reload disabled.
            foreach (var material in materials.Values) if (material) UnityEngine.Object.Destroy(material);
            foreach (var set in textures.Values)
            {
                if (set.Albedo) UnityEngine.Object.Destroy(set.Albedo);
                if (set.Normal) UnityEngine.Object.Destroy(set.Normal);
                if (set.Surface) UnityEngine.Object.Destroy(set.Surface);
            }
            materials.Clear(); textures.Clear(); standard = null;
            scales = null; scalesLoaded = false;
            GeneratedTextureCount = 0; GeneratedTextureBytes = 0;
        }

        public static Material Get(Material source, string race)
        {
            if (!source) return source;
            string name = source.name.Split('.')[0].Replace(" (Instance)", "").Trim();
            Finish finish;
            if (!Enum.TryParse(name.Split('_')[0], true, out finish) || !Enum.IsDefined(typeof(Finish), finish))
                return source; // Unknown/equipment materials keep their original rendering contract.
            Bloodline bloodline;
            if (!Enum.TryParse(race, true, out bloodline) || !Enum.IsDefined(typeof(Bloodline), bloodline))
                bloodline = Bloodline.Human;
            // Named skin/cloth/hair/iris slots take precedence over the generic race argument.
            int suffix = name.IndexOf('_');
            Bloodline named;
            if (suffix >= 0 && Enum.TryParse(name.Substring(suffix + 1), true, out named) &&
                Enum.IsDefined(typeof(Bloodline), named)) bloodline = named;
            if (finish == Finish.Eyes || finish == Finish.Pupil) bloodline = Bloodline.Human;
            int key = (int)finish * 6 + (int)bloodline;
            Material cached;
            if (materials.TryGetValue(key, out cached) && cached) return cached;
            if (!standard) standard = Shader.Find("Standard");
            if (!standard) throw new InvalidOperationException("Character finishes require the Built-in Standard shader.");

            var material = new Material(standard)
            {
                name = "Character finish " + finish + " " + bloodline,
                hideFlags = HideFlags.HideAndDontSave,
                color = Tint(finish, bloodline),
                enableInstancing = true
            };
            // Standard's opaque defaults are intentional; no emission or fake ambient fill.
            material.SetFloat("_Metallic", finish == Finish.Steel || finish == Finish.Bronze ? .94f : 0);
            material.SetFloat("_Glossiness", finish == Finish.Eyes ? .50f : finish == Finish.Iris ? .43f :
                finish == Finish.Pupil ? .40f : .25f);
            material.SetFloat("_SmoothnessTextureChannel", 0); // Metallic-map alpha, NOT albedo alpha.
            material.DisableKeyword("_SMOOTHNESS_TEXTURE_ALBEDO_CHANNEL_A");

            Detail detail;
            bool microdetail = true;
            float repeat = 1, bump = 1, gloss = 1;
            switch (finish)
            {
                case Finish.Steel: case Finish.Bronze:
                    detail = Detail.Steel; repeat = 3; bump = .55f; gloss = finish == Finish.Bronze ? .85f : 1; break;
                case Finish.Cloth: detail = Detail.Cloth; repeat = 6; bump = .85f; break;
                case Finish.Leather: detail = Detail.Leather; repeat = 5; bump = .70f; break;
                case Finish.Skin: case Finish.Lips:
                    detail = Detail.Skin; repeat = 10; bump = .55f; gloss = finish == Finish.Lips ? 1.20f : 1; break;
                case Finish.Hair: detail = Detail.Hair; repeat = 4; bump = .45f; break;
                case Finish.Horn: detail = Detail.Horn; repeat = 3; bump = .70f; break;
                default: detail = Detail.Skin; microdetail = false; break;
            }
            if (microdetail)
            {
                TextureSet set = GetTextures(detail);
                material.mainTexture = set.Albedo;
                material.SetTexture("_BumpMap", set.Normal);
                material.SetTexture("_MetallicGlossMap", set.Surface);
                material.SetFloat("_BumpScale", bump);
                material.SetFloat("_GlossMapScale", gloss); // _Glossiness is ignored when the surface map is enabled.
                material.EnableKeyword("_NORMALMAP");
                material.EnableKeyword("_METALLICGLOSSMAP");
                if (finish == Finish.Skin && bloodline == Bloodline.Draconid)
                {
                    if (!scalesLoaded) { scales = Resources.Load<Texture2D>("Textures/scales"); scalesLoaded = true; }
                    if (scales) material.mainTexture = scales; // Preserve the real scale pattern, not cloth noise.
                    repeat = scales ? 5 : 10;
                    material.SetFloat("_BumpScale", .30f); // Only quiet micrograin; does not pretend to match scale edges.
                    material.SetFloat("_GlossMapScale", .90f);
                }
                // Standard applies _MainTex_ST to albedo, normal and metallic/smoothness together.
                material.mainTextureScale = Vector2.one * repeat;
            }
            materials[key] = material;
            return material;
        }

        static Color Tint(Finish finish, Bloodline race)
        {
            // One restrained palette: storm blue, moss, ochre, oxblood, heather and burnt umber.
            // Cloth lifts midtones in shadow instead of adding emission; all colors are authored as sRGB.
            switch (finish)
            {
                case Finish.Skin: return SkinTint(race);
                case Finish.Lips:
                    Color skin = SkinTint(race);
                    return new Color(skin.r * .74f, skin.g * .65f, skin.b * .65f);
                case Finish.Cloth:
                    switch (race)
                    {
                        case Bloodline.Elf: return new Color(.25f, .34f, .28f);
                        case Bloodline.Dwarf: return new Color(.39f, .29f, .20f);
                        case Bloodline.Orc: return new Color(.37f, .22f, .20f);
                        case Bloodline.Fae: return new Color(.32f, .27f, .40f);
                        case Bloodline.Draconid: return new Color(.39f, .30f, .21f);
                        default: return new Color(.27f, .32f, .40f);
                    }
                case Finish.Leather:
                    switch (race)
                    {
                        case Bloodline.Elf: return new Color(.20f, .23f, .18f);
                        case Bloodline.Dwarf: return new Color(.30f, .20f, .13f);
                        case Bloodline.Orc: return new Color(.24f, .18f, .15f);
                        case Bloodline.Fae: return new Color(.22f, .18f, .25f);
                        case Bloodline.Draconid: return new Color(.29f, .23f, .16f);
                        default: return new Color(.25f, .19f, .15f);
                    }
                case Finish.Steel:
                    return race == Bloodline.Elf ? new Color(.57f, .60f, .58f) :
                        race == Bloodline.Fae ? new Color(.54f, .55f, .60f) :
                        race == Bloodline.Orc ? new Color(.48f, .49f, .47f) : new Color(.54f, .56f, .58f);
                case Finish.Bronze: return new Color(.60f, .43f, .24f);
                case Finish.Horn: return race == Bloodline.Orc ? new Color(.62f, .56f, .43f) : new Color(.43f, .38f, .28f);
                case Finish.Hair:
                    switch (race)
                    {
                        case Bloodline.Elf: return new Color(.34f, .28f, .16f);
                        case Bloodline.Dwarf: return new Color(.29f, .17f, .10f);
                        case Bloodline.Orc: return new Color(.09f, .11f, .08f);
                        case Bloodline.Fae: return new Color(.20f, .17f, .27f);
                        case Bloodline.Draconid: return new Color(.17f, .22f, .18f);
                        default: return new Color(.18f, .13f, .10f);
                    }
                case Finish.Eyes: return new Color(.72f, .71f, .65f);
                case Finish.Pupil: return new Color(.009f, .010f, .009f);
                case Finish.Iris:
                    switch (race)
                    {
                        case Bloodline.Elf: return new Color(.35f, .48f, .36f);
                        case Bloodline.Fae: return new Color(.46f, .40f, .55f);
                        case Bloodline.Dwarf: return new Color(.42f, .32f, .18f);
                        case Bloodline.Orc: return new Color(.48f, .43f, .22f);
                        case Bloodline.Draconid: return new Color(.63f, .40f, .15f);
                        default: return new Color(.32f, .39f, .36f);
                    }
                default: return Color.white;
            }
        }

        static Color SkinTint(Bloodline race)
        {
            switch (race)
            {
                case Bloodline.Elf: return new Color(.70f, .61f, .49f);
                case Bloodline.Dwarf: return new Color(.59f, .41f, .29f);
                case Bloodline.Orc: return new Color(.36f, .43f, .29f);
                case Bloodline.Fae: return new Color(.58f, .51f, .65f);
                case Bloodline.Draconid: return new Color(.32f, .43f, .36f);
                default: return new Color(.59f, .44f, .33f);
            }
        }

        static TextureSet GetTextures(Detail detail)
        {
            TextureSet cached;
            if (textures.TryGetValue(detail, out cached)) return cached;
            int size = detail == Detail.Steel ? 512 : 256;
            int count = size * size;
            var height = new float[count];
            var albedo = new Color32[count];
            var normal = new Color32[count];
            var surface = new Color32[count];
            for (int y = 0; y < size; y++)
                for (int x = 0; x < size; x++)
                {
                    int i = y * size + x;
                    Sample sample = Evaluate(detail, x / (float)size, y / (float)size);
                    height[i] = sample.Height;
                    byte tone = Byte(sample.Tone);
                    albedo[i] = new Color32(tone, tone, tone, 255);
                    surface[i] = new Color32(Byte(sample.Metallic), 0, 0, Byte(sample.Smoothness));
                }
            int mask = size - 1;
            for (int y = 0; y < size; y++)
                for (int x = 0; x < size; x++)
                {
                    // Wrapped central differences in UV units: both texture and derivatives are periodic.
                    float dx = (height[y * size + ((x + 1) & mask)] - height[y * size + ((x - 1) & mask)]) * size * .5f;
                    float dy = (height[((y + 1) & mask) * size + x] - height[((y - 1) & mask) * size + x]) * size * .5f;
                    Vector3 n = new Vector3(-dx, -dy, 1).normalized;
                    // Desktop Built-in UnpackNormal: AG (DXT5nm) or RGorAG, NOT plain RGB.
                    // RGorAG multiplies R*A: R=1 leaves encoded X in A; G holds encoded Y.
                    // Uncompressed linear RGBA32 keeps these channels intact; no importer is involved.
                    normal[y * size + x] = new Color32(255, Byte(n.y * .5f + .5f), 255, Byte(n.x * .5f + .5f));
                }
            var set = new TextureSet
            {
                Albedo = MakeTexture(detail + " tone", size, false, albedo),
                Normal = MakeTexture(detail + " normal AG", size, true, normal),
                Surface = MakeTexture(detail + " metallic smoothness", size, true, surface)
            };
            textures[detail] = set;
            GeneratedTextureCount += 3;
            for (int mip = size; mip > 0; mip >>= 1) GeneratedTextureBytes += (long)mip * mip * 4 * 3;
            return set;
        }

        static Texture2D MakeTexture(string name, int size, bool linear, Color32[] pixels)
        {
            var texture = new Texture2D(size, size, TextureFormat.RGBA32, true, linear)
            {
                name = "Character " + name,
                hideFlags = HideFlags.HideAndDontSave,
                wrapMode = TextureWrapMode.Repeat,
                filterMode = FilterMode.Trilinear,
                anisoLevel = 8
            };
            texture.SetPixels32(pixels);
            texture.Apply(true, true); // Full mip chain; release the retained CPU texture copy.
            return texture;
        }

        static Sample Evaluate(Detail detail, float u, float v)
        {
            uint seed = (uint)detail * 7919u + 137u;
            float broad = Noise(u, v, 4, seed);
            float grain = Noise(u, v, 24, seed + 1u);
            float fine = Noise(u, v, 64, seed + 2u);
            switch (detail)
            {
                case Detail.Steel:
                    float brush = Mathf.Sin(Tau * v * 180 + .7f * Mathf.Sin(Tau * u * 3));
                    float scratch = Mathf.Pow(Mathf.Max(0, Mathf.Sin(Tau * v * 47 + .4f * Mathf.Sin(Tau * u * 2))), 24) *
                        Mathf.SmoothStep(0, 1, Mathf.Clamp01((Noise(u, v, 12, seed + 3u) - .52f) * 5));
                    float tarnish = Mathf.SmoothStep(0, 1, Mathf.Clamp01((broad - .54f) * 2.5f));
                    return new Sample(.00032f * brush - .00045f * scratch + .00009f * (grain - .5f),
                        .95f - .09f * tarnish + .018f * brush + .025f * scratch,
                        .48f + .12f * grain - .17f * tarnish - .08f * scratch, .96f - .20f * tarnish);
                case Detail.Cloth:
                    float warp = Mathf.Sin(Tau * u * 32), weft = Mathf.Sin(Tau * v * 32);
                    float over = Mathf.Sin(Tau * u * 16) * Mathf.Sin(Tau * v * 16);
                    return new Sample(.00065f * (warp + weft) * .5f + .00018f * over,
                        .94f + .024f * (warp + weft) + .025f * (broad - .5f), .12f + .065f * grain);
                case Detail.Leather:
                    // Rounded, irregular grain valleys and quiet pores, never a reused fabric weave.
                    float valley = Mathf.Pow(Mathf.Clamp01(1 - Mathf.Abs(grain - .5f) * 12), 3);
                    float burnish = Mathf.SmoothStep(0, 1, Mathf.Clamp01((broad - .40f) * 3));
                    return new Sample(.00065f * (grain - .5f) - .00035f * valley + .00008f * (fine - .5f),
                        .93f + .05f * (grain - .5f) + .025f * burnish, .22f + .12f * burnish - .045f * valley);
                case Detail.Skin:
                    float pore = Mathf.Pow(Mathf.Clamp01((.40f - fine) / .40f), 3);
                    return new Sample(-.00016f * pore + .000025f * (grain - .5f),
                        .975f + .015f * (grain - .5f), .23f + .05f * broad - .035f * pore);
                case Detail.Hair:
                    float strand = Mathf.Sin(Tau * u * 96 + .4f * Mathf.Sin(Tau * v * 2));
                    return new Sample(.00030f * strand + .00006f * (grain - .5f),
                        .93f + .045f * strand + .02f * (broad - .5f), .23f + .065f * grain);
                case Detail.Horn:
                    float stria = Mathf.Sin(Tau * u * 64 + .35f * Mathf.Sin(Tau * v * 3));
                    float ring = Mathf.Pow(.5f + .5f * Mathf.Sin(Tau * v * 10), 6);
                    return new Sample(.00045f * stria - .00055f * ring + .00008f * (grain - .5f),
                        .94f + .022f * stria - .045f * ring + .025f * (broad - .5f), .26f + .085f * grain - .04f * ring);
                default: return new Sample(0, 1, .2f);
            }
        }

        // Deterministic tileable value noise; never touches UnityEngine.Random / gameplay RNG state.
        static float Noise(float u, float v, int cells, uint seed)
        {
            float x = u * cells, y = v * cells;
            int ix = Mathf.FloorToInt(x), iy = Mathf.FloorToInt(y);
            float tx = x - ix, ty = y - iy;
            tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
            int x0 = Wrap(ix, cells), x1 = Wrap(ix + 1, cells);
            int y0 = Wrap(iy, cells), y1 = Wrap(iy + 1, cells);
            return Mathf.Lerp(Mathf.Lerp(Hash(x0, y0, seed), Hash(x1, y0, seed), tx),
                Mathf.Lerp(Hash(x0, y1, seed), Hash(x1, y1, seed), tx), ty);
        }

        static int Wrap(int value, int period) { return (value % period + period) % period; }
        static float Hash(int x, int y, uint seed)
        {
            unchecked
            {
                uint h = (uint)x * 374761393u + (uint)y * 668265263u + seed * 2246822519u;
                h = (h ^ (h >> 13)) * 1274126177u;
                h ^= h >> 16;
                return (h & 0x00ffffffu) / 16777215f;
            }
        }
        static byte Byte(float value) { return (byte)Mathf.RoundToInt(Mathf.Clamp01(value) * 255); }
    }
}
