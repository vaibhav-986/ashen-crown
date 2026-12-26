using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace AshenCrown
{
    public static class Art
    {
        static readonly Dictionary<string, Material> cache = new Dictionary<string, Material>();
        public static Material Material(string name, Color color, float smoothness = .22f, float metal = 0)
        {
            if (cache.TryGetValue(name, out var material) && material) return material;
            material = new Material(Shader.Find("Standard")) { name = name, color = color, enableInstancing = true };
            material.SetFloat("_Glossiness", smoothness); material.SetFloat("_Metallic", metal);
            cache[name] = material; return material;
        }
        public static Material Surface(string name, Color color, string texture, float tile = 1)
        {
            var m = Material(name, color);
            var albedo = Resources.Load<Texture2D>("Textures/" + texture + "_diff");
            var normal = Resources.Load<Texture2D>("Textures/" + texture + "_nor_gl");
            if (albedo) { m.mainTexture = albedo; m.mainTextureScale = Vector2.one * tile; }
            if (normal) { m.SetTexture("_BumpMap", normal); m.EnableKeyword("_NORMALMAP"); m.SetTextureScale("_BumpMap", Vector2.one * tile); }
            var mask = Resources.Load<Texture2D>("Textures/" + texture + "_mask");
            if (mask) { m.SetTexture("_MetallicGlossMap", mask); m.SetTextureScale("_MetallicGlossMap", Vector2.one * tile); m.EnableKeyword("_METALLICGLOSSMAP"); m.SetFloat("_GlossMapScale", .55f); }
            return m;
        }
        public static Color Hex(string text) => ColorUtility.TryParseHtmlString(text, out var c) ? c : Color.gray;
        public static GameObject MeshObject(string name, Mesh mesh, Material[] materials, Transform parent, Vector3 position, bool solid = false)
        {
            var obj = new GameObject(name); obj.transform.SetParent(parent, false); obj.transform.localPosition = position;
            obj.AddComponent<MeshFilter>().sharedMesh = mesh;
            var renderer = obj.AddComponent<MeshRenderer>(); renderer.sharedMaterials = materials;
            if (solid) obj.AddComponent<MeshCollider>().sharedMesh = mesh;
            return obj;
        }
        public static GameObject Box(string name, Vector3 position, Vector3 scale, Material material, Transform parent, bool solid = true)
        {
            var obj = GameObject.CreatePrimitive(PrimitiveType.Cube); obj.name = name;
            obj.transform.SetParent(parent, false); obj.transform.localPosition = position; obj.transform.localScale = scale;
            obj.GetComponent<Renderer>().sharedMaterial = material;
            if (!solid) UnityEngine.Object.Destroy(obj.GetComponent<Collider>());
            return obj;
        }
        public static GameObject Sphere(string name, Vector3 position, Vector3 scale, Material material, Transform parent)
        {
            var obj = GameObject.CreatePrimitive(PrimitiveType.Sphere); obj.name = name;
            obj.transform.SetParent(parent, false); obj.transform.localPosition = position; obj.transform.localScale = scale;
            obj.GetComponent<Renderer>().sharedMaterial = material; UnityEngine.Object.Destroy(obj.GetComponent<Collider>()); return obj;
        }
        public static Material Glow(string name, Color color)
        {
            var m = Material(name, color, .5f, .25f); m.EnableKeyword("_EMISSION"); m.SetColor("_EmissionColor", color * 2); return m;
        }
        public static Mesh Rock(int seed)
        {
            const int rings = 12, sides = 20;
            var v = new List<Vector3>(); var uv = new List<Vector2>(); var t = new List<int>();
            for (int j = 0; j <= rings; j++) for (int i = 0; i <= sides; i++)
            {
                float p = j * Mathf.PI / rings, a = i * Mathf.PI * 2 / sides;
                Vector3 n = new Vector3(Mathf.Sin(p) * Mathf.Cos(a), Mathf.Cos(p), Mathf.Sin(p) * Mathf.Sin(a));
                float r = .85f + .24f * Mathf.PerlinNoise(n.x * 3 + seed, n.z * 3 + n.y * 2 + 15);
                v.Add(new Vector3(n.x * r, n.y * r * .8f, n.z * r)); uv.Add(new Vector2(i / (float)sides, j / (float)rings));
                if (j < rings && i < sides) { int k = j * (sides + 1) + i; t.AddRange(new[] { k, k + sides + 1, k + 1, k + 1, k + sides + 1, k + sides + 2 }); }
            }
            var mesh = new Mesh { name = "Weathered rock " + seed }; mesh.SetVertices(v); mesh.SetUVs(0, uv); mesh.SetTriangles(t, 0); mesh.RecalculateNormals(); mesh.RecalculateBounds(); mesh.RecalculateTangents(); return mesh;
        }
        public static Mesh Roof(float width, float depth, float height)
        {
            var v = new[] { new Vector3(-width/2,0,-depth/2),new Vector3(width/2,0,-depth/2),new Vector3(0,height,-depth/2),new Vector3(-width/2,0,depth/2),new Vector3(width/2,0,depth/2),new Vector3(0,height,depth/2) };
            var m = new Mesh { name = "Pitched roof" }; m.vertices = v;
            m.triangles = new[] {0,2,1,3,4,5,0,3,5,0,5,2,1,2,5,1,5,4,0,1,4,0,4,3};
            m.uv = new[] {Vector2.zero,Vector2.right,Vector2.one,Vector2.up,Vector2.one,Vector2.right};m.RecalculateNormals();m.RecalculateBounds(); return m;
        }
        public static Mesh Tree(int seed, bool pine, bool distant = false)
        {
            var random = new System.Random(seed); float Next() => (float)random.NextDouble();
            const float tau = Mathf.PI * 2;
            float height = (pine ? 10f : 8f) + Next() * 4f;
            float bearing = Next() * tau, bend = .30f + Next() * .65f;
            float radius = (pine ? .23f : .24f) + Next() * (pine ? .055f : .07f);
            Vector3 Direction(float angle) => new Vector3(Mathf.Cos(angle), 0, Mathf.Sin(angle));
            Vector3 lean = Direction(bearing) * bend * (pine ? .65f : 1f);
            Vector3 trunkA = Vector3.zero, trunkB = lean + Vector3.up * height;
            Vector3 trunkC = lean * .10f + Direction(bearing + 1.3f) * .12f + Vector3.up * (height * .32f);
            Vector3 trunkD = lean * .72f - Direction(bearing + 1.3f) * .16f + Vector3.up * (height * .73f);
            int branchCount = pine ? 28 : 22;
            // Worst close mesh: 14,591 vertices / 9,900 triangles. Far: at most 2,187 / 1,260.
            var vertices = new List<Vector3>(distant ? 2200 : 14600);
            var normals = new List<Vector3>(vertices.Capacity);
            var uv = new List<Vector2>(vertices.Capacity);
            var wood = new List<int>(distant ? 900 : 14000);
            var leaves = new List<int>(distant ? 3000 : 16200);
            Vector3 Point(Vector3 a, Vector3 c, Vector3 d, Vector3 b, float t)
            {
                float s = 1 - t;
                return s * s * s * a + 3 * s * s * t * c + 3 * s * t * t * d + t * t * t * b;
            }
            Vector3 Tangent(Vector3 a, Vector3 c, Vector3 d, Vector3 b, float t)
            {
                float s = 1 - t;
                return 3 * s * s * (c - a) + 6 * s * t * (d - c) + 3 * t * t * (b - d);
            }
            void Tube(Vector3 a, Vector3 c, Vector3 d, Vector3 b, float root, float tip,
                int segments, int sides, float flatten = 1, bool trunk = false)
            {
                int first = vertices.Count, stride = sides + 1;
                Vector3 previousRight = Vector3.zero, previousPoint = a;
                float length = 0;
                for (int j = 0; j <= segments; j++)
                {
                    float t = j / (float)segments;
                    Vector3 p = Point(a, c, d, b, t), derivative = Tangent(a, c, d, b, t);
                    Vector3 axis = derivative.normalized;
                    Vector3 right = Vector3.ProjectOnPlane(previousRight, axis);
                    if (right.sqrMagnitude < .01f)
                        right = Vector3.Cross(axis, Mathf.Abs(axis.y) > .9f ? Vector3.forward : Vector3.up);
                    right.Normalize(); previousRight = right;
                    Vector3 across = Vector3.Cross(axis, right);
                    length += Vector3.Distance(previousPoint, p); previousPoint = p;
                    float flare = trunk && !distant ? .90f * Mathf.Exp(-t * 25) : 0;
                    float r = Mathf.Lerp(root, tip, Mathf.Pow(t, 1.2f)) + root * flare;
                    float slope = ((tip - root) * 1.2f * Mathf.Pow(t, .2f) - root * flare * 25)
                        / Mathf.Max(.001f, derivative.magnitude);
                    for (int i = 0; i <= sides; i++)
                    {
                        float angle = (i == sides ? 0 : i * tau / sides);
                        float x = Mathf.Cos(angle), y = Mathf.Sin(angle);
                        float lobe = trunk ? 1 + .10f * Mathf.Cos(angle * 5 + bearing) * Mathf.Exp(-t * 18) : 1;
                        vertices.Add(p + (right * x + across * (y * flatten)) * (r * lobe));
                        normals.Add((right * x + across * (y / flatten) - axis * slope).normalized);
                        uv.Add(new Vector2(i / (float)sides, length * (trunk ? .45f : 1.5f)));
                        if (j == segments || i == sides) continue;
                        int k = first + j * stride + i;
                        wood.Add(k); wood.Add(k + 1); wood.Add(k + stride);
                        wood.Add(k + 1); wood.Add(k + stride + 1); wood.Add(k + stride);
                    }
                }
            }
            void Card(Vector3 basePoint, Vector3 along, Vector3 right, float width, float length)
            {
                // One full 0..1 rectangle per compound-leaf/needle cluster. The shader is two-sided.
                Vector3 center = basePoint + along * (length * .43f);
                Vector3 x = right * (width * .5f), y = along * (length * .5f);
                Vector3 normal = Vector3.Cross(right, along).normalized;
                int k = vertices.Count;
                vertices.Add(center - x - y); vertices.Add(center + x - y);
                vertices.Add(center + x + y); vertices.Add(center - x + y);
                normals.Add(normal); normals.Add(normal); normals.Add(normal); normals.Add(normal);
                uv.Add(Vector2.zero); uv.Add(Vector2.right); uv.Add(Vector2.one); uv.Add(Vector2.up);
                leaves.Add(k); leaves.Add(k + 1); leaves.Add(k + 2);
                leaves.Add(k); leaves.Add(k + 2); leaves.Add(k + 3);
            }
            Tube(trunkA, trunkC, trunkD, trunkB, radius, .008f, distant ? 6 : 12, distant ? 5 : 10, 1, true);
            if (!distant)
            {
                // Low, flattened buttresses merge into the flared trunk and sink their toes into soil.
                var roots = new System.Random(unchecked(seed ^ 0x5f356495));
                float RootNext() => (float)roots.NextDouble();
                int rootCount = roots.Next(5, 8);
                for (int i = 0; i < rootCount; i++)
                {
                    Vector3 outward = Direction(bearing + i * tau / rootCount + (RootNext() - .5f) * .45f);
                    float reach = .75f + RootNext() * .45f;
                    Vector3 a = outward * (radius * .40f) + Vector3.up * .28f;
                    Vector3 b = outward * reach - Vector3.up * .065f;
                    Vector3 c = a + outward * .23f - Vector3.up * .12f;
                    Vector3 d = outward * (reach * .72f) + Vector3.up * .035f;
                    Tube(a, c, d, b, radius * (.75f + RootNext() * .15f), .015f, 3, 6, .65f);
                }
            }
            for (int i = 0; i < branchCount; i++)
            {
                float f = i / (float)(branchCount - 1);
                // Irregular pine whorls versus spreading, alternate ash scaffold limbs.
                float tier = (i / 4) / 6f;
                float angle = pine ? bearing + (i % 4) * tau / 4 + (i / 4) * 1.73f
                    : bearing + i * 2.39996f;
                angle += (Next() - .5f) * .65f;
                float t = (pine ? .23f + tier * .70f : .38f + f * .50f) + (Next() - .5f) * .025f;
                float reach = pine ? .18f + Mathf.Pow(1 - f, .85f) * (2.4f + Next() * .6f)
                    : (1.8f + Mathf.Sin(f * Mathf.PI) * 1.15f) * (.82f + Next() * .30f);
                reach *= .88f + .12f * Mathf.Cos(angle - bearing);
                if (i % 9 == 3) reach *= .68f;
                Vector3 outward = Direction(angle), side = Direction(angle + Mathf.PI * .5f);
                float crooked = (Next() - .5f) * .65f;
                float rise = pine ? -.12f + Next() * .30f : height * (.17f - f * .11f) + .18f;
                Vector3 a = Point(trunkA, trunkC, trunkD, trunkB, t);
                Vector3 b = a + outward * reach + side * crooked + Vector3.up * rise;
                Vector3 c = a + outward * (reach * .28f) + side * (crooked * .2f)
                    + Vector3.up * (pine ? -.24f : rise * .22f);
                Vector3 d = a + outward * (reach * .73f) + side * crooked
                    + Vector3.up * (pine ? -.22f : rise * .65f);
                bool visible = !distant || i % 2 == 0 || i == branchCount - 1;
                if (visible)
                    Tube(a, c, d, b, (pine ? .072f : .105f) * (1 - f * .73f), .007f,
                        distant ? 2 : 4, distant ? 4 : 6);
                for (int j = 0; j < 6; j++)
                {
                    float attachment = .28f + j * .125f + (Next() - .5f) * .04f;
                    float sign = j % 2 == 0 ? -1 : 1;
                    Vector3 p = Point(a, c, d, b, attachment);
                    Vector3 twigAxis = Direction(angle + sign * (.55f + Next() * .55f));
                    float extension = (pine ? .55f : .70f) + Next() * .40f;
                    float lift = pine ? .08f + Next() * .15f : .25f + Next() * .30f;
                    Vector3 end = p + twigAxis * extension + Vector3.up * lift;
                    end.y = Mathf.Min(end.y, height - .25f);
                    Vector3 pc = p + outward * (extension * .27f) + Vector3.up * (pine ? -.06f : .12f);
                    Vector3 pd = Vector3.Lerp(p, end, .73f) + side * (sign * .10f);
                    // Consume scaffold randomness even for omitted limbs, keeping both LODs aligned.
                    if (!visible || (distant && (j == 1 || j == 4))) continue;
                    if (!distant) Tube(p, pc, pd, end, pine ? .018f : .022f, .0025f, 2, 4);
                    var foliage = new System.Random(unchecked(seed * 486187739 + i * 16777619 + j * 374761393));
                    float LeafNext() => (float)foliage.NextDouble();
                    int clusterCount = pine ? 16 : 18;
                    for (int l = 0; l < clusterCount; l++)
                    {
                        float at = .12f + (l + LeafNext() * .75f) / clusterCount * .80f;
                        Vector3 axis = Tangent(p, pc, pd, end, at).normalized;
                        Vector3 lateral = Vector3.Cross(axis, Vector3.up).normalized * (l % 2 == 0 ? -1 : 1);
                        Vector3 along = (axis * (pine ? .60f : .38f) + lateral * .78f
                            + Vector3.up * (pine ? .05f : .18f + LeafNext() * .12f)).normalized;
                        Vector3 right = Vector3.Cross(along, Vector3.up).normalized;
                        right = Quaternion.AngleAxis((LeafNext() - .5f) * 105f, along) * right;
                        Vector3 basePoint = Point(p, pc, pd, end, at) + lateral * (.04f + LeafNext() * .07f);
                        float scale = .88f + LeafNext() * .24f;
                        // Reduced cards retain projected crown coverage at distance.
                        if (!distant || l % 4 == 0 || l % 4 == 3)
                        {
                            float coverage=distant?1.65f:1;
                            Card(basePoint, along, right, .35f * scale * coverage, .60f * scale * coverage);
                        }
                    }
                }
            }
            var mesh = new Mesh { name = (pine ? "Highland pine " : "Valley ash ") + seed,
                indexFormat = IndexFormat.UInt16 };
            mesh.SetVertices(vertices); mesh.SetNormals(normals); mesh.SetUVs(0, uv);
            mesh.subMeshCount = 2; mesh.SetTriangles(wood, 0); mesh.SetTriangles(leaves, 1);
            mesh.RecalculateBounds();
            // Horizontal wind margin also covers the scene's smallest tree scale (.62).
            Bounds bounds = mesh.bounds; bounds.Expand(new Vector3(1.6f, 0, 1.6f)); mesh.bounds = bounds;
            mesh.RecalculateTangents(); return mesh;
        }
    }
}
