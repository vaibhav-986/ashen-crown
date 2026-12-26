using System;
using System.Collections.Generic;
using UnityEngine;

namespace AshenCrown
{
    // Local, original weapon geometry only. No colliders, animation, damage or attachment changes.
    public static class ArmamentFinish
    {
        const int Steel = 0, Brass = 1, Leather = 2, Wood = 3, Bore = 4;
        const int VertexLimit = 4096;
        const float Tau = Mathf.PI * 2;
        static readonly Dictionary<string, Mesh> meshes = new Dictionary<string, Mesh>();
        static Material[] finishes;
        static Texture2D woodGrain;
        public static int CachedMeshCount => meshes.Count;
        public static int CachedVertexCount { get; private set; }
        public static int CachedTriangleCount { get; private set; }

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]
        static void ResetCache()
        {
            foreach (var mesh in meshes.Values) if (mesh) UnityEngine.Object.Destroy(mesh);
            // The first three materials belong to CharacterFinish; never destroy shared character finishes.
            if (finishes != null)
                for (int i = Wood; i <= Bore; i++) if (finishes[i]) UnityEngine.Object.Destroy(finishes[i]);
            if (woodGrain) UnityEngine.Object.Destroy(woodGrain);
            meshes.Clear(); finishes = null; woodGrain = null;
            CachedVertexCount = 0; CachedTriangleCount = 0;
        }

        public static void Build(Transform root, Armament weapon)
        {
            if (!root || weapon == null) return;
            // Canonical keys keep even unknown/modded IDs bounded to the ten supported mesh recipes.
            string id;
            switch (weapon.id)
            {
                case "greatsword": case "daggers": case "greataxe": case "spear": case "censer":
                case "flintlock": case "repeater": case "blunderbuss": case "handcannon": id = weapon.id; break;
                default: id = "longsword"; break;
            }
            EnsureMaterials();
            Mesh mesh;
            if (!meshes.TryGetValue(id, out mesh) || !mesh)
            {
                var geometry = new Geometry();
                if (id == "flintlock" || id == "repeater" || id == "blunderbuss" || id == "handcannon") Gun(geometry, id);
                else if (id == "spear" || id == "censer") Staff(geometry, id == "censer");
                else if (id == "greataxe") Axe(geometry);
                else Sword(geometry, id);
                mesh = geometry.Finish(id);
                meshes[id] = mesh;
                CachedVertexCount += mesh.vertexCount;
                CachedTriangleCount += geometry.TriangleCount;
            }
            var model = new GameObject("Forged " + id);
            model.transform.SetParent(root, false); // Root pose/scale, including inverse bone scale, stays untouched.
            model.AddComponent<MeshFilter>().sharedMesh = mesh;
            model.AddComponent<MeshRenderer>().sharedMaterials = finishes;
        }

        static void EnsureMaterials()
        {
            if (finishes != null) return;
            Shader shader = Shader.Find("Standard");
            if (!shader) throw new InvalidOperationException("Armament finishes require the Built-in Standard shader.");
            finishes = new Material[5];
            finishes[Steel] = SharedFinish(shader, "Steel");
            finishes[Brass] = SharedFinish(shader, "Bronze");
            finishes[Leather] = SharedFinish(shader, "Leather");
            finishes[Wood] = new Material(shader)
            {
                name = "Armament walnut", color = new Color(.32f, .23f, .16f),
                hideFlags = HideFlags.HideAndDontSave, enableInstancing = true
            };
            finishes[Wood].SetFloat("_Metallic", 0);
            finishes[Wood].SetFloat("_Glossiness", .22f);
            finishes[Bore] = new Material(shader)
            {
                name = "Armament dark recess", color = new Color(.035f, .038f, .036f),
                hideFlags = HideFlags.HideAndDontSave, enableInstancing = true
            };
            finishes[Bore].SetFloat("_Metallic", .65f);
            finishes[Bore].SetFloat("_Glossiness", .16f);
            // One quiet, periodic longitudinal wood-grain map; not another cloth/leather texture.
            const int size = 256;
            var pixels = new Color32[size * size];
            for (int y = 0; y < size; y++)
                for (int x = 0; x < size; x++)
                {
                    float u = x / (float)size, v = y / (float)size;
                    float bend = .45f * Mathf.Sin(Tau * v * 2) + .18f * Mathf.Sin(Tau * v * 5);
                    float grain = Mathf.Sin(Tau * u * 19 + bend);
                    float fine = Mathf.Sin(Tau * u * 61 + bend * 2);
                    byte tone = (byte)Mathf.RoundToInt((.94f + .025f * grain + .012f * fine) * 255);
                    pixels[y * size + x] = new Color32(tone, tone, tone, 255);
                }
            woodGrain = new Texture2D(size, size, TextureFormat.RGBA32, true, false)
            {
                name = "Armament wood grain", hideFlags = HideFlags.HideAndDontSave,
                wrapMode = TextureWrapMode.Repeat, filterMode = FilterMode.Trilinear, anisoLevel = 8
            };
            woodGrain.SetPixels32(pixels); woodGrain.Apply(true, true);
            finishes[Wood].mainTexture = woodGrain;
            finishes[Wood].mainTextureScale = new Vector2(2, 1);
        }

        static Material SharedFinish(Shader shader, string type)
        {
            // A bootstrap slot is allocated only at cache initialization, never on every Equip or per frame.
            var slot = new Material(shader) { name = type, hideFlags = HideFlags.HideAndDontSave };
            try { return CharacterFinish.Get(slot, "human"); }
            finally { UnityEngine.Object.Destroy(slot); }
        }

        static void Hilt(Geometry g, float x, float guardSpan, bool knife)
        {
            float r = knife ? .013f : .019f;
            g.Lathe(new Vector3(x, 0, 0), Quaternion.identity, new[]
            {
                new Vector2(r * .85f, -.06f), new Vector2(r, -.035f),
                new Vector2(r * .95f, .12f), new Vector2(r * .80f, .16f)
            }, Leather, 12);
            g.Lathe(new Vector3(x, 0, 0), Quaternion.identity, new[]
            {
                new Vector2(r * .8f, -.1075f), new Vector2(r * 1.65f, -.095f),
                new Vector2(r * 1.90f, -.077f), new Vector2(r * .90f, -.056f)
            }, Brass, 12);
            g.Polygon(new[]
            {
                new Vector2(-guardSpan * .5f, .158f), new Vector2(-guardSpan * .45f, .151f),
                new Vector2(guardSpan * .45f, .151f), new Vector2(guardSpan * .5f, .158f),
                new Vector2(guardSpan * .48f, .175f), new Vector2(guardSpan * .20f, .187f),
                new Vector2(-guardSpan * .20f, .187f), new Vector2(-guardSpan * .48f, .175f)
            }, knife ? .013f : .022f, Brass, new Vector3(x, 0, 0), Quaternion.identity);
        }

        static void Sword(Geometry g, string id)
        {
            if (id == "daggers")
            {
                // Two stagger-free narrow knives remain one hand-bound visual and one gameplay armament.
                for (int side = -1; side <= 1; side += 2)
                {
                    float x = side * .033f;
                    Hilt(g, x, .065f, true);
                    g.Blade(new[]
                    {
                        new Vector3(x, .18f, .017f), new Vector3(x, .23f, .017f),
                        new Vector3(x + side * .004f, .42f, .012f),
                        new Vector3(x + side * .007f, .48f, .006f), new Vector3(x + side * .008f, .52f, 0)
                    }, .0055f);
                }
                return;
            }
            bool great = id == "greatsword";
            Hilt(g, 0, great ? .26f : .20f, false);
            g.Blade(great ? new[]
            {
                new Vector3(0, .18f, .0475f), new Vector3(0, .29f, .0475f),
                new Vector3(0, 1.04f, .038f), new Vector3(0, 1.20f, .020f), new Vector3(0, 1.28f, 0)
            } : new[]
            {
                new Vector3(0, .18f, .0255f), new Vector3(0, .25f, .0255f),
                new Vector3(0, .74f, .021f), new Vector3(0, .89f, .015f), new Vector3(0, .94f, 0)
            }, great ? .010f : .0065f);
        }

        static void Axe(Geometry g)
        {
            g.Lathe(Vector3.zero, Quaternion.identity, new[]
            {
                new Vector2(.017f, -.1075f), new Vector2(.023f, -.07f),
                new Vector2(.020f, .92f), new Vector2(.018f, 1.28f)
            }, Wood, 12);
            g.Lathe(Vector3.zero, Quaternion.identity, new[]
            {
                new Vector2(.021f, -.06f), new Vector2(.023f, .04f), new Vector2(.021f, .16f)
            }, Leather, 12);
            g.Lathe(Vector3.zero, Quaternion.identity, new[]
            {
                new Vector2(.024f, .96f), new Vector2(.030f, 1.0f),
                new Vector2(.029f, 1.16f), new Vector2(.023f, 1.19f)
            }, Steel, 12);
            // Convex swept edge, thick socket cheek and a visibly beveled cutting perimeter.
            g.Polygon(new[]
            {
                new Vector2(-.06f, 1.01f), new Vector2(-.035f, .98f),
                new Vector2(.16f, .96f), new Vector2(.27f, 1.005f),
                new Vector2(.28f, 1.11f), new Vector2(.24f, 1.225f),
                new Vector2(.12f, 1.24f), new Vector2(-.06f, 1.18f)
            }, .0225f, Steel, Vector3.zero, Quaternion.identity);
            g.Ring(Vector3.zero, Quaternion.identity, 1.245f, .023f, .010f, Brass, 12);
        }

        static void Staff(Geometry g, bool censer)
        {
            g.Lathe(Vector3.zero, Quaternion.identity, new[]
            {
                new Vector2(.013f, -.70f), new Vector2(.0175f, -.66f),
                new Vector2(.017f, .86f), new Vector2(.015f, 1.0f)
            }, Wood, 12);
            g.Lathe(Vector3.zero, Quaternion.identity, new[]
            {
                new Vector2(.019f, -.055f), new Vector2(.020f, .08f), new Vector2(.019f, .22f)
            }, Leather, 12);
            g.Ring(Vector3.zero, Quaternion.identity, -.675f, .019f, .015f, Brass, 12);
            if (!censer)
            {
                g.Lathe(Vector3.zero, Quaternion.identity, new[]
                {
                    new Vector2(.020f, .82f), new Vector2(.024f, .85f), new Vector2(.017f, .92f)
                }, Steel, 12);
                g.Blade(new[]
                {
                    new Vector3(0, .845f, .011f), new Vector3(0, .91f, .0325f),
                    new Vector3(0, 1.10f, .015f), new Vector3(0, 1.195f, 0)
                }, .009f);
                return;
            }
            // An open eight-rib ritual cage, not another spear, with no dynamic chain or added simulation.
            g.Lathe(Vector3.zero, Quaternion.identity, new[]
            {
                new Vector2(.008f, .955f), new Vector2(.040f, .98f),
                new Vector2(.045f, 1.045f), new Vector2(.009f, 1.098f)
            }, Bore, 16);
            for (int i = 0; i < 8; i++)
            {
                float a = i * Tau / 8;
                var radial = new Vector3(Mathf.Cos(a), 0, Mathf.Sin(a));
                g.Curve(new[]
                {
                    radial * .028f + Vector3.up * .94f, radial * .062f + Vector3.up * .975f,
                    radial * .069f + Vector3.up * 1.04f, radial * .038f + Vector3.up * 1.115f
                }, .0035f, Brass, 6, false);
            }
            g.Ring(Vector3.zero, Quaternion.identity, .97f, .064f, .008f, Brass, 16);
            g.Ring(Vector3.zero, Quaternion.identity, 1.105f, .043f, .008f, Brass, 16);
            g.Blade(new[]
            {
                new Vector3(0, 1.10f, .020f), new Vector3(0, 1.15f, .014f), new Vector3(0, 1.195f, 0)
            }, .008f, Brass);
        }

        static void Gun(Geometry g, string id)
        {
            bool cannon = id == "handcannon", bell = id == "blunderbuss", repeater = id == "repeater";
            float length = cannon ? .42f : .30f;
            float back = -length * .10f; // Same original barrel endpoints: -.03..+.27, or -.042..+.378.
            float radius = cannon ? .032f : .026f;
            float muzzle = bell ? .042f : radius;
            int metal = bell || repeater ? Brass : Steel;
            Quaternion alongZ = Quaternion.Euler(90, 0, 0);
            var origin = new Vector3(0, .18f, back);
            g.Lathe(origin, alongZ, new[]
            {
                new Vector2(radius * 1.05f, 0), new Vector2(radius, .02f),
                new Vector2(radius * .92f, length * .72f), new Vector2(muzzle, length - .007f),
                new Vector2(muzzle, length), new Vector2(muzzle * .68f, length),
                new Vector2(muzzle * .62f, length - .055f)
            }, metal, 18, true, false);
            g.Disc(origin + Vector3.forward * (length - .055f), alongZ, muzzle * .62f, Bore, 18, true);
            g.Ring(origin, alongZ, .035f, radius * 1.14f, .014f, Brass, 18);
            if (cannon) g.Ring(origin, alongZ, length * .72f, radius * 1.10f, .013f, Brass, 18);
            g.Lathe(new Vector3(0, .07f, 0), Quaternion.Euler(10, 0, 0), new[]
            {
                new Vector2(.020f, -.09f), new Vector2(.032f, -.074f),
                new Vector2(.030f, .050f), new Vector2(.026f, .09f)
            }, Wood, 16);
            g.Lathe(new Vector3(0, .135f, back), alongZ, new[]
            {
                new Vector2(.018f, 0), new Vector2(.025f, .04f),
                new Vector2(.022f, length * .55f), new Vector2(.009f, length * .70f)
            }, Wood, 12);
            // Slim side lock/receiver in the YZ plane, with a beveled outline rather than a box.
            g.Polygon(new[]
            {
                new Vector2(-.035f, .13f), new Vector2(.045f, .13f), new Vector2(.058f, .151f),
                new Vector2(.048f, .194f), new Vector2(-.027f, .20f), new Vector2(-.045f, .172f)
            }, .007f, Brass, new Vector3(.034f, 0, 0), Quaternion.Euler(0, 90, 0));
            var guard = new Vector3[16];
            for (int i = 0; i < guard.Length; i++)
            {
                float a = i * Tau / guard.Length;
                guard[i] = new Vector3(0, .094f + .034f * Mathf.Cos(a), .057f + .038f * Mathf.Sin(a));
            }
            g.Curve(guard, .003f, Brass, 6, true);
            g.Curve(new[]
            {
                new Vector3(0, .138f, .021f), new Vector3(0, .116f, .031f),
                new Vector3(0, .088f, .045f)
            }, .004f, Steel, 6, false);
            if (repeater)
            {
                g.Lathe(new Vector3(0, .14f, back + .06f), alongZ, new[]
                {
                    new Vector2(.011f, 0), new Vector2(.012f, length * .62f)
                }, Steel, 12);
                g.Curve(new[]
                {
                    new Vector3(.036f, .177f, -.012f), new Vector3(.059f, .177f, -.012f),
                    new Vector3(.062f, .158f, -.012f)
                }, .005f, Steel, 8, false);
            }
            else if (!cannon)
                g.Curve(new[]
                {
                    new Vector3(.036f, .18f, -.022f), new Vector3(.038f, .222f, -.027f),
                    new Vector3(.038f, .226f, -.009f), new Vector3(.038f, .207f, .002f)
                }, .005f, Steel, 6, false);
        }

        sealed class Geometry
        {
            readonly List<Vector3> vertices = new List<Vector3>();
            readonly List<Vector3> normals = new List<Vector3>();
            readonly List<Vector2> uv = new List<Vector2>();
            readonly List<int>[] indices = { new List<int>(), new List<int>(), new List<int>(), new List<int>(), new List<int>() };
            public int TriangleCount { get; private set; }

            void Vertex(Vector3 p, Vector3 normal, Vector2 texcoord)
            {
                if (vertices.Count >= VertexLimit) throw new InvalidOperationException("Armament mesh exceeded its fixed vertex budget.");
                vertices.Add(p); normals.Add(normal); uv.Add(texcoord);
            }
            void Triangle(Vector3 a, Vector3 b, Vector3 c, int material, Vector2 ua, Vector2 ub, Vector2 uc)
            {
                Vector3 n = Vector3.Cross(b - a, c - a).normalized;
                int first = vertices.Count;
                Vertex(a, n, ua); Vertex(b, n, ub); Vertex(c, n, uc);
                indices[material].Add(first); indices[material].Add(first + 1); indices[material].Add(first + 2);
                TriangleCount++;
            }
            void Quad(Vector3 a, Vector3 b, Vector3 c, Vector3 d, int material, Vector2 ua, Vector2 ub, Vector2 uc, Vector2 ud)
            {
                Vector3 n = Vector3.Cross(b - a, c - a).normalized;
                int first = vertices.Count;
                Vertex(a, n, ua); Vertex(b, n, ub); Vertex(c, n, uc); Vertex(d, n, ud);
                var triangles = indices[material];
                triangles.Add(first); triangles.Add(first + 1); triangles.Add(first + 2);
                triangles.Add(first); triangles.Add(first + 2); triangles.Add(first + 3);
                TriangleCount += 2;
            }
            static Vector2 CircleUV(float a) { return new Vector2(.5f + .5f * Mathf.Cos(a), .5f + .5f * Mathf.Sin(a)); }
            static Vector3 Point(Vector3 origin, Quaternion rotation, float r, float y, float a)
            {
                return origin + rotation * new Vector3(r * Mathf.Cos(a), y, r * Mathf.Sin(a));
            }
            public void Disc(Vector3 center, Quaternion rotation, float r, int material, int sides, bool top)
            {
                for (int i = 0; i < sides; i++)
                {
                    float a = i * Tau / sides, b = (i + 1) * Tau / sides;
                    Vector3 p = Point(center, rotation, r, 0, a), q = Point(center, rotation, r, 0, b);
                    if (top) Triangle(center, q, p, material, Vector2.one * .5f, CircleUV(b), CircleUV(a));
                    else Triangle(center, p, q, material, Vector2.one * .5f, CircleUV(a), CircleUV(b));
                }
            }
            public void Lathe(Vector3 origin, Quaternion rotation, Vector2[] profile, int material, int sides,
                bool bottom = true, bool top = true)
            {
                for (int row = 0; row < profile.Length - 1; row++)
                    for (int i = 0; i < sides; i++)
                    {
                        float a = i * Tau / sides, b = (i + 1) * Tau / sides;
                        Vector2 low = profile[row], high = profile[row + 1];
                        float u0 = i / (float)sides, u1 = (i + 1) / (float)sides;
                        float v0 = row / (float)(profile.Length - 1), v1 = (row + 1) / (float)(profile.Length - 1);
                        Quad(Point(origin, rotation, low.x, low.y, a), Point(origin, rotation, high.x, high.y, a),
                            Point(origin, rotation, high.x, high.y, b), Point(origin, rotation, low.x, low.y, b),
                            material, new Vector2(u0, v0), new Vector2(u0, v1), new Vector2(u1, v1), new Vector2(u1, v0));
                    }
                if (bottom) Disc(origin + rotation * (Vector3.up * profile[0].y), rotation, profile[0].x, material, sides, false);
                if (top) Disc(origin + rotation * (Vector3.up * profile[profile.Length - 1].y), rotation,
                    profile[profile.Length - 1].x, material, sides, true);
            }
            public void Ring(Vector3 origin, Quaternion rotation, float y, float radius, float width, int material, int sides)
            {
                float half = width * .5f;
                Lathe(origin, rotation, new[]
                {
                    new Vector2(radius, y - half), new Vector2(radius, y + half),
                    new Vector2(radius - width * .3f, y + half), new Vector2(radius - width * .3f, y - half),
                    new Vector2(radius, y - half)
                }, material, sides, false, false);
            }

            static Vector3 BladePoint(Vector3 section, float depth, int i)
            {
                // Six-sided section: flat faces bounded by genuine angled edge bevels.
                float w = section.z;
                switch (i)
                {
                    case 0: return new Vector3(section.x + w, section.y, 0);
                    case 1: return new Vector3(section.x + w * .68f, section.y, depth);
                    case 2: return new Vector3(section.x - w * .68f, section.y, depth);
                    case 3: return new Vector3(section.x - w, section.y, 0);
                    case 4: return new Vector3(section.x - w * .68f, section.y, -depth);
                    default: return new Vector3(section.x + w * .68f, section.y, -depth);
                }
            }
            public void Blade(Vector3[] sections, float depth, int material = Steel)
            {
                for (int row = 0; row < sections.Length - 1; row++)
                    for (int i = 0; i < 6; i++)
                    {
                        int j = (i + 1) % 6;
                        Vector3 a = BladePoint(sections[row], depth, i), d = BladePoint(sections[row], depth, j);
                        float v0 = row / (float)(sections.Length - 1), v1 = (row + 1) / (float)(sections.Length - 1);
                        if (sections[row + 1].z == 0)
                            Triangle(a, new Vector3(sections[row + 1].x, sections[row + 1].y, 0), d, material,
                                new Vector2(i / 6f, v0), new Vector2((i + .5f) / 6f, v1), new Vector2((i + 1) / 6f, v0));
                        else Quad(a, BladePoint(sections[row + 1], depth, i), BladePoint(sections[row + 1], depth, j), d,
                            material, new Vector2(i / 6f, v0), new Vector2(i / 6f, v1), new Vector2((i + 1) / 6f, v1), new Vector2((i + 1) / 6f, v0));
                    }
                Vector3 center = new Vector3(sections[0].x, sections[0].y, 0);
                for (int i = 0; i < 6; i++)
                    Triangle(center, BladePoint(sections[0], depth, i), BladePoint(sections[0], depth, (i + 1) % 6),
                        material, Vector2.one * .5f, CircleUV(i * Tau / 6), CircleUV((i + 1) * Tau / 6));
            }

            public void Polygon(Vector2[] outline, float depth, int material, Vector3 origin, Quaternion rotation)
            {
                // Recipes supply convex CCW outlines; inset front/back faces provide an original forged bevel.
                Vector2 center = Vector2.zero, min = outline[0], max = outline[0];
                foreach (var p in outline) { center += p; min = Vector2.Min(min, p); max = Vector2.Max(max, p); }
                center /= outline.Length;
                for (int i = 0; i < outline.Length; i++)
                {
                    Vector2 p = outline[i], q = outline[(i + 1) % outline.Length];
                    Vector2 innerP = Vector2.Lerp(center, p, .80f), innerQ = Vector2.Lerp(center, q, .80f);
                    Vector2 up = PolyUV(p, min, max), uq = PolyUV(q, min, max);
                    Vector2 ip = PolyUV(innerP, min, max), iq = PolyUV(innerQ, min, max), uc = PolyUV(center, min, max);
                    for (int sign = -1; sign <= 1; sign += 2)
                    {
                        Vector3 a = PolyPoint(p, sign * depth * .12f, origin, rotation);
                        Vector3 b = PolyPoint(q, sign * depth * .12f, origin, rotation);
                        Vector3 c = PolyPoint(innerQ, sign * depth, origin, rotation);
                        Vector3 d = PolyPoint(innerP, sign * depth, origin, rotation);
                        Vector3 mid = PolyPoint(center, sign * depth, origin, rotation);
                        if (sign > 0)
                        { Quad(a, b, c, d, material, up, uq, iq, ip); Triangle(mid, d, c, material, uc, ip, iq); }
                        else
                        { Quad(b, a, d, c, material, uq, up, ip, iq); Triangle(mid, c, d, material, uc, iq, ip); }
                    }
                    Quad(PolyPoint(p, depth * .12f, origin, rotation), PolyPoint(p, -depth * .12f, origin, rotation),
                        PolyPoint(q, -depth * .12f, origin, rotation), PolyPoint(q, depth * .12f, origin, rotation),
                        material, Vector2.zero, Vector2.up, Vector2.one, Vector2.right);
                }
            }
            static Vector3 PolyPoint(Vector2 p, float z, Vector3 origin, Quaternion rotation)
            { return origin + rotation * new Vector3(p.x, p.y, z); }
            static Vector2 PolyUV(Vector2 p, Vector2 min, Vector2 max)
            { return new Vector2((p.x - min.x) / Mathf.Max(.0001f, max.x - min.x), (p.y - min.y) / Mathf.Max(.0001f, max.y - min.y)); }

            public void Curve(Vector3[] points, float radius, int material, int sides, bool closed)
            {
                var rings = new Vector3[points.Length * sides];
                // These bounded recipes use planar curves. One plane normal prevents frame flips at bends.
                Vector3 firstDirection = (points[1] - points[0]).normalized;
                Vector3 reference = Vector3.Cross(firstDirection, points[points.Length - 1] - points[0]).normalized;
                if (reference.sqrMagnitude < .0001f)
                    reference = Vector3.Cross(firstDirection, Mathf.Abs(Vector3.Dot(firstDirection, Vector3.up)) > .95f ?
                        Vector3.right : Vector3.up).normalized;
                for (int row = 0; row < points.Length; row++)
                {
                    int prev = closed ? (row - 1 + points.Length) % points.Length : Mathf.Max(0, row - 1);
                    int next = closed ? (row + 1) % points.Length : Mathf.Min(points.Length - 1, row + 1);
                    Vector3 tangent = (points[next] - points[prev]).normalized;
                    Vector3 side = Vector3.Cross(tangent, reference).normalized, up = Vector3.Cross(side, tangent).normalized;
                    for (int i = 0; i < sides; i++)
                    {
                        float a = i * Tau / sides;
                        rings[row * sides + i] = points[row] + radius * (side * Mathf.Cos(a) + up * Mathf.Sin(a));
                    }
                }
                int segments = closed ? points.Length : points.Length - 1;
                for (int row = 0; row < segments; row++)
                    for (int i = 0; i < sides; i++)
                    {
                        int next = (row + 1) % points.Length, j = (i + 1) % sides;
                        float u0 = i / (float)sides, u1 = (i + 1) / (float)sides;
                        float v0 = row / (float)segments, v1 = (row + 1) / (float)segments;
                        Quad(rings[row * sides + i], rings[next * sides + i], rings[next * sides + j], rings[row * sides + j],
                            material, new Vector2(u0, v0), new Vector2(u0, v1), new Vector2(u1, v1), new Vector2(u1, v0));
                    }
                if (!closed)
                    for (int i = 0; i < sides; i++)
                    {
                        int j = (i + 1) % sides, end = (points.Length - 1) * sides;
                        Triangle(points[0], rings[i], rings[j], material, Vector2.one * .5f, CircleUV(i * Tau / sides), CircleUV(j * Tau / sides));
                        Triangle(points[points.Length - 1], rings[end + j], rings[end + i], material,
                            Vector2.one * .5f, CircleUV(j * Tau / sides), CircleUV(i * Tau / sides));
                    }
            }

            public Mesh Finish(string id)
            {
                var mesh = new Mesh { name = "Original " + id, hideFlags = HideFlags.HideAndDontSave };
                mesh.SetVertices(vertices); mesh.SetNormals(normals); mesh.SetUVs(0, uv);
                mesh.subMeshCount = indices.Length;
                for (int i = 0; i < indices.Length; i++) mesh.SetTriangles(indices[i], i, false);
                mesh.RecalculateBounds(); mesh.RecalculateTangents();
                mesh.UploadMeshData(true); // One immutable GPU mesh per ID, not one mesh/material allocation per Equip.
                return mesh;
            }
        }
    }
}
