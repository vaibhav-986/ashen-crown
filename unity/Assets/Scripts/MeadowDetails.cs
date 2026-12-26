using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace AshenCrown
{
    // Geometry-only, clustered GPU foliage: no detail GameObjects, colliders or saved state.
    public sealed class MeadowDetails : MonoBehaviour
    {
        const int GrassKinds = 3, FernKind = 3, IvoryKind = 4, BlueKind = 5, KindCount = 6;
        const int PatchSize = 16, AttemptsPerPatch = 128;

        sealed class Patch
        {
            public Bounds bounds;
            public Matrix4x4[] matrices;
            public int kind;
        }

        readonly List<Patch> patches = new List<Patch>();
        readonly Plane[] planes = new Plane[6];
        readonly Mesh[] grassMeshes = new Mesh[GrassKinds], farGrassMeshes = new Mesh[GrassKinds];
        readonly Material[] grassMaterials = new Material[GrassKinds];
        Mesh fern, farFern, blossom;
        Material fernMaterial, stemMaterial, ivoryMaterial, blueMaterial;
        Camera cachedCamera;
        CinematicRenderer cachedQuality;

        public int InstanceCount { get; private set; }

        public void Build(ValleyWorld world)
        {
            Release();
            if (!SystemInfo.supportsInstancing || !world || !world.Terrain || world.Content == null) return;
            var shader = Resources.Load<Shader>("Shaders/LivingFoliage");
            if (!shader)
            {
                Debug.LogWarning("MeadowDetails requires Shaders/LivingFoliage.", this);
                return;
            }

            grassMaterials[0] = FoliageMaterial(shader, "Meadow sage", new Color(.34f, .40f, .31f), .045f, .24f);
            grassMaterials[1] = FoliageMaterial(shader, "Meadow olive", new Color(.31f, .36f, .24f), .040f, .22f);
            grassMaterials[2] = FoliageMaterial(shader, "Meadow grey-green", new Color(.38f, .43f, .35f), .045f, .26f);
            fernMaterial = FoliageMaterial(shader, "Understory ferns", new Color(.27f, .35f, .28f), .055f, .28f);
            stemMaterial = FoliageMaterial(shader, "Wildflower green stems", new Color(.29f, .36f, .27f), .040f, .20f);
            // Identical wind/root settings keep the two flower submeshes attached in motion.
            ivoryMaterial = FoliageMaterial(shader, "Muted ivory petals", new Color(.69f, .70f, .62f), .040f, .20f);
            blueMaterial = FoliageMaterial(shader, "Mist-blue petals", new Color(.49f, .56f, .62f), .040f, .20f);
            for (int i = 0; i < GrassKinds; i++)
            {
                grassMeshes[i] = GrassClump(i, false);
                farGrassMeshes[i] = GrassClump(i, true);
            }
            fern = FernClump(false);
            farFern = FernClump(true);
            blossom = FlowerClump();

            // Reuse build-time buckets. At most 676 * 128 = 86,528 instances before exclusions.
            var buckets = new List<Matrix4x4>[KindCount];
            for (int i = 0; i < KindCount; i++) buckets[i] = new List<Matrix4x4>(AttemptsPerPatch);
            var random = new System.Random(19843);
            for (int z = -208; z < 208; z += PatchSize)
            for (int x = -208; x < 208; x += PatchSize)
            {
                for (int kind = 0; kind < KindCount; kind++) buckets[kind].Clear();
                for (int i = 0; i < AttemptsPerPatch; i++)
                {
                    Vector3 p = new Vector3(x + Unit(random) * PatchSize, 0, z + Unit(random) * PatchSize);
                    float road = world.RoadDistance(p.x, p.z);
                    if (road < .85f || world.Water(p)) continue;
                    bool blocked = false;
                    foreach (var house in world.Content.houses)
                    {
                        if (Mathf.Abs(p.x - house.x / 20) < house.w / 40 + .6f &&
                            Mathf.Abs(p.z - house.y / 20) < house.d / 40 + .6f)
                        {
                            blocked = true;
                            break;
                        }
                    }
                    if (blocked) continue;
                    float u = (p.x + ValleyWorld.Size / 2) / ValleyWorld.Size;
                    float v = (p.z + ValleyWorld.Size / 2) / ValleyWorld.Size;
                    if (world.Terrain.terrainData.GetSteepness(u, v) > 29) continue;

                    float cover = Mathf.PerlinNoise(p.x * .045f + 63, p.z * .045f + 12);
                    if (cover < .30f) continue;
                    float flecks = Mathf.PerlinNoise(p.x * .19f + 7, p.z * .19f + 41);
                    float density = Mathf.Lerp(.32f, .96f, Mathf.InverseLerp(.30f, .72f, cover)) *
                                    Mathf.Lerp(.55f, 1, flecks);
                    if (Unit(random) > density) continue;

                    float fernField = Mathf.SmoothStep(0, 1, Mathf.InverseLerp(.57f, .76f,
                        Mathf.PerlinNoise(p.x * .08f + 91, p.z * .08f + 34)));
                    float flowerField = Mathf.PerlinNoise(p.x * .10f + 19, p.z * .10f + 71);
                    float palette = Mathf.PerlinNoise(p.x * .07f + 32, p.z * .07f + 5) +
                                    (Unit(random) - .5f) * .20f;
                    int kind = palette < .43f ? 1 : palette > .62f ? 2 : 0;
                    if (road > 3.3f && Unit(random) < fernField * .10f) kind = FernKind;
                    else if (Unit(random) < (road < 4.5f ? .16f : .025f) *
                             Mathf.SmoothStep(.25f, 1, flowerField))
                        kind = Unit(random) < .70f ? IvoryKind : BlueKind;

                    p = world.OnGround(p, -.012f);
                    float spread = Mathf.Lerp(.86f, 1.10f, Unit(random));
                    // Grass tips sit .202-.446m above ground after scaling/root burial; widths stay about 1-2cm.
                    float height = Mathf.Lerp(.84f, 1.16f, Unit(random));
                    if (kind >= FernKind) height = Mathf.Lerp(.90f, 1.08f, Unit(random));
                    buckets[kind].Add(Matrix4x4.TRS(p, Quaternion.Euler(0, Unit(random) * 360, 0),
                        new Vector3(spread, height, spread)));
                }
                for (int kind = 0; kind < KindCount; kind++) Add(buckets[kind], kind);
            }
        }

        static Material FoliageMaterial(Shader shader, string name, Color color, float wind, float transmission)
        {
            var material = new Material(shader) { name = name, color = color, enableInstancing = true };
            material.SetFloat("_Grounded", 1);
            material.SetFloat("_Wind", wind);
            material.SetFloat("_Transmission", transmission);
            material.SetFloat("_Cutoff", .35f);
            return material;
        }

        void Add(List<Matrix4x4> matrices, int kind)
        {
            if (matrices.Count == 0) return;
            Mesh mesh = kind < GrassKinds ? grassMeshes[kind] : kind == FernKind ? fern : blossom;
            Bounds local = mesh.bounds;
            if (kind < GrassKinds) local.Encapsulate(farGrassMeshes[kind].bounds);
            else if (kind == FernKind) local.Encapsulate(farFern.bounds);

            // Every bucket has <=128 entries, strictly below the 1023 instancing limit.
            var instances = matrices.ToArray();
            Bounds bounds = TransformBounds(local, instances[0]);
            for (int i = 1; i < instances.Length; i++) bounds.Encapsulate(TransformBounds(local, instances[i]));
            bounds.Expand(new Vector3(.04f, .02f, .04f));
            patches.Add(new Patch { bounds = bounds, matrices = instances, kind = kind });
            InstanceCount += instances.Length;
        }

        static Bounds TransformBounds(Bounds local, Matrix4x4 matrix)
        {
            Vector3 e = local.extents;
            return new Bounds(matrix.MultiplyPoint3x4(local.center), new Vector3(
                Mathf.Abs(matrix.m00) * e.x + Mathf.Abs(matrix.m01) * e.y + Mathf.Abs(matrix.m02) * e.z,
                Mathf.Abs(matrix.m10) * e.x + Mathf.Abs(matrix.m11) * e.y + Mathf.Abs(matrix.m12) * e.z,
                Mathf.Abs(matrix.m20) * e.x + Mathf.Abs(matrix.m21) * e.y + Mathf.Abs(matrix.m22) * e.z) * 2);
        }

        void LateUpdate()
        {
            var game = AshenGame.Instance;
            if (!game || !game.Camera || !grassMaterials[0]) return;
            var view = game.Camera;
            if (cachedCamera != view)
            {
                cachedCamera = view;
                cachedQuality = view.GetComponent<CinematicRenderer>();
            }
            bool cinematic = cachedQuality && cachedQuality.Cinematic;
            float distance = cinematic ? 60 : 36;
            float detailDistance = cinematic ? 22 : 14;
            Vector3 cameraPosition = view.transform.position;
            GeometryUtility.CalculateFrustumPlanes(view, planes);
            for (int i = 0; i < patches.Count; i++)
            {
                var patch = patches[i];
                float squaredDistance = patch.bounds.SqrDistance(cameraPosition);
                if (squaredDistance > distance * distance || !GeometryUtility.TestPlanesAABB(planes, patch.bounds)) continue;
                bool lowDetail = squaredDistance > detailDistance * detailDistance;
                if (patch.kind < GrassKinds)
                    Draw(lowDetail ? farGrassMeshes[patch.kind] : grassMeshes[patch.kind], 0,
                        grassMaterials[patch.kind], patch, view);
                else if (patch.kind == FernKind)
                    Draw(lowDetail ? farFern : fern, 0, fernMaterial, patch, view);
                else
                {
                    Draw(blossom, 0, stemMaterial, patch, view);
                    Draw(blossom, 1, patch.kind == IvoryKind ? ivoryMaterial : blueMaterial, patch, view);
                }
            }
        }

        static void Draw(Mesh mesh, int submesh, Material material, Patch patch, Camera view)
        {
            Graphics.DrawMeshInstanced(mesh, submesh, material, patch.matrices, patch.matrices.Length,
                null, ShadowCastingMode.Off, true, 0, view, LightProbeUsage.Off);
        }

        static float Unit(System.Random random) => (float)random.NextDouble();

        // A tapered quadratic ribbon, with shared edges and a single tip (no broad spike triangle).
        static void Ribbon(List<Vector3> vertices, List<Vector2> uv, List<Color> colors, List<int> indices,
            Vector3 root, Vector3 control, Vector3 tip, Vector3 right, float width, int segments, float shadeHeight)
        {
            int first = vertices.Count;
            for (int segment = 0; segment <= segments; segment++)
            {
                float t = segment / (float)segments;
                Vector3 center = Curve(root, control, tip, t);
                Color shade = new Color(1, 1, 1, Mathf.Clamp01(center.y / shadeHeight));
                if (segment == segments)
                {
                    vertices.Add(center);
                    uv.Add(new Vector2(.5f, 1));
                    colors.Add(shade);
                }
                else
                {
                    Vector3 halfWidth = right * (width * .5f * Mathf.Pow(1 - t, .65f));
                    vertices.Add(center - halfWidth);
                    vertices.Add(center + halfWidth);
                    uv.Add(new Vector2(0, t));
                    uv.Add(new Vector2(1, t));
                    colors.Add(shade);
                    colors.Add(shade);
                }
                if (segment == 0) continue;
                int previous = first + (segment - 1) * 2, current = first + segment * 2;
                indices.Add(previous); indices.Add(current); indices.Add(previous + 1);
                if (segment < segments)
                {
                    indices.Add(previous + 1); indices.Add(current); indices.Add(current + 1);
                }
            }
        }

        static Vector3 Curve(Vector3 root, Vector3 control, Vector3 tip, float t)
        {
            float s = 1 - t;
            return s * s * root + 2 * s * t * control + t * t * tip;
        }

        static Mesh GrassClump(int variant, bool lowDetail)
        {
            var vertices = new List<Vector3>();
            var uv = new List<Vector2>();
            var colors = new List<Color>();
            var indices = new List<int>();
            var random = new System.Random(7319 + variant * 173);
            int blades = 16 + variant * 2;
            int segments = lowDetail ? 2 : variant == 0 ? 3 : 4;
            for (int blade = 0; blade < blades; blade++)
            {
                float angle = blade * 2.39996f + (Unit(random) - .5f) * .75f;
                Vector3 radial = new Vector3(Mathf.Cos(angle), 0, Mathf.Sin(angle));
                Vector3 right = Vector3.Cross(Vector3.up, radial);
                Vector3 root = radial * (.015f + Mathf.Sqrt(Unit(random)) * .115f);
                float height = Mathf.Lerp(.255f, .395f, Unit(random));
                float width = Mathf.Lerp(.012f, .018f, Unit(random));
                float lean = Mathf.Lerp(.045f, .135f, Unit(random));
                Vector3 tip = root + Vector3.up * height + radial * lean + right * ((Unit(random) - .5f) * .04f);
                Vector3 control = root + Vector3.up * (height * .68f) - radial * .012f;
                // Consume the same random sequence and retain every other near blade in the far mesh.
                if (lowDetail && (blade & 1) != 0) continue;
                Ribbon(vertices, uv, colors, indices, root, control, tip, right, width, segments, height);
            }
            return FinishMesh("Meadow grass " + variant + (lowDetail ? " distant" : " curved"), vertices, uv, colors, indices);
        }

        static Mesh FernClump(bool lowDetail)
        {
            var vertices = new List<Vector3>();
            var uv = new List<Vector2>();
            var colors = new List<Color>();
            var indices = new List<int>();
            var random = new System.Random(51293);
            for (int frond = 0; frond < 6; frond++)
            {
                float angle = frond * 2.39996f + Unit(random) * .35f;
                Vector3 radial = new Vector3(Mathf.Cos(angle), 0, Mathf.Sin(angle));
                Vector3 side = Vector3.Cross(Vector3.up, radial);
                float length = Mathf.Lerp(.30f, .43f, Unit(random));
                float height = Mathf.Lerp(.24f, .37f, Unit(random));
                Vector3 root = radial * .025f;
                Vector3 control = root + radial * (length * .30f) + Vector3.up * (height * 1.55f);
                Vector3 tip = root + radial * length + Vector3.up * (height * .55f);
                if (lowDetail && (frond & 1) != 0) continue;
                Ribbon(vertices, uv, colors, indices, root, control, tip, side, .008f,
                    lowDetail ? 3 : 4, height);
                for (int pair = 1; pair <= 7; pair++)
                {
                    if (lowDetail && (pair & 1) != 0) continue;
                    float t = .08f + pair * .105f;
                    float leafLength = (.055f + .065f * Mathf.Sin(t * Mathf.PI)) * (1 - t * .40f);
                    for (int sign = -1; sign <= 1; sign += 2)
                    {
                        Vector3 attachment = Curve(root, control, tip, t + (sign > 0 ? .018f : 0));
                        Vector3 direction = (side * sign + radial * .28f).normalized;
                        Vector3 leafTip = attachment + direction * leafLength - Vector3.up * .016f;
                        Vector3 leafControl = attachment + direction * (leafLength * .55f) + Vector3.up * .012f;
                        Ribbon(vertices, uv, colors, indices, attachment, leafControl, leafTip,
                            Vector3.Cross(Vector3.up, direction), .018f * (1 - t * .5f), 2, height);
                    }
                }
            }
            return FinishMesh(lowDetail ? "Fern distant fronds" : "Fern arched fronds and leaflets", vertices, uv, colors, indices);
        }

        static Mesh FlowerClump()
        {
            var vertices = new List<Vector3>();
            var uv = new List<Vector2>();
            var colors = new List<Color>();
            var stems = new List<int>();
            var petals = new List<int>();
            var random = new System.Random(81013);
            for (int stalk = 0; stalk < 4; stalk++)
            {
                float angle = stalk * 2.39996f + Unit(random) * .4f;
                Vector3 radial = new Vector3(Mathf.Cos(angle), 0, Mathf.Sin(angle));
                Vector3 right = Vector3.Cross(Vector3.up, radial);
                Vector3 root = radial * (.035f + Unit(random) * .085f);
                float height = Mathf.Lerp(.28f, .43f, Unit(random));
                Vector3 control = root + Vector3.up * (height * .60f);
                Vector3 top = root + Vector3.up * height + radial * .045f;
                Ribbon(vertices, uv, colors, stems, root, control, top, right, .005f, 3, height);
                for (int leaf = 0; leaf < 2; leaf++)
                {
                    Vector3 attachment = Curve(root, control, top, .30f + leaf * .25f);
                    Vector3 direction = right * (leaf == 0 ? -1 : 1);
                    Ribbon(vertices, uv, colors, stems, attachment, attachment + direction * .03f + Vector3.up * .022f,
                        attachment + direction * .065f + Vector3.up * .012f, radial, .017f, 2, height);
                }
                // Small green calyx; five individually cupped petals, not a solid polygon umbrella.
                int center = vertices.Count;
                Vertex(vertices, uv, colors, top, new Vector2(.5f, .5f), 1);
                for (int point = 0; point < 5; point++)
                {
                    float a = angle + point * Mathf.PI * 2 / 5;
                    Vertex(vertices, uv, colors, top + new Vector3(Mathf.Cos(a), 0, Mathf.Sin(a)) * .006f,
                        new Vector2(.5f, .5f), 1);
                    stems.Add(center); stems.Add(center + 1 + point); stems.Add(center + 1 + (point + 1) % 5);
                }
                for (int petal = 0; petal < 5; petal++)
                {
                    float a = angle + petal * Mathf.PI * 2 / 5;
                    Vector3 direction = new Vector3(Mathf.Cos(a), 0, Mathf.Sin(a));
                    Vector3 side = Vector3.Cross(Vector3.up, direction);
                    int k = vertices.Count;
                    Vertex(vertices, uv, colors, top + direction * .004f, new Vector2(.5f, 0), 1);
                    Vertex(vertices, uv, colors, top + direction * .012f - side * .0075f + Vector3.up * .006f, new Vector2(0, .4f), 1);
                    Vertex(vertices, uv, colors, top + direction * .026f + Vector3.up * .012f, new Vector2(.5f, 1), 1);
                    Vertex(vertices, uv, colors, top + direction * .012f + side * .0075f + Vector3.up * .006f, new Vector2(1, .4f), 1);
                    Vertex(vertices, uv, colors, top + direction * .015f + Vector3.up * .004f, new Vector2(.5f, .5f), 1);
                    for (int edge = 0; edge < 4; edge++)
                    {
                        petals.Add(k + 4); petals.Add(k + edge); petals.Add(k + (edge + 1) % 4);
                    }
                }
            }
            return FinishMesh("Wildflowers green stems and separate petals", vertices, uv, colors, stems, petals);
        }

        static void Vertex(List<Vector3> vertices, List<Vector2> uv, List<Color> colors,
            Vector3 position, Vector2 texcoord, float shade)
        {
            vertices.Add(position);
            uv.Add(texcoord);
            colors.Add(new Color(1, 1, 1, shade));
        }

        static Mesh FinishMesh(string name, List<Vector3> vertices, List<Vector2> uv, List<Color> colors,
            List<int> indices, List<int> petalIndices = null)
        {
            var mesh = new Mesh { name = name };
            mesh.SetVertices(vertices);
            mesh.SetUVs(0, uv);
            mesh.SetColors(colors);
            mesh.subMeshCount = petalIndices == null ? 1 : 2;
            mesh.SetTriangles(indices, 0);
            if (petalIndices != null) mesh.SetTriangles(petalIndices, 1);
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            // LivingFoliage moves vertices in world space. Include maximum sway in render/cull bounds.
            Bounds bounds = mesh.bounds;
            bounds.Expand(new Vector3(.20f, .02f, .20f));
            mesh.bounds = bounds;
            return mesh;
        }

        void Release()
        {
            patches.Clear();
            InstanceCount = 0;
            cachedCamera = null;
            cachedQuality = null;
            for (int i = 0; i < GrassKinds; i++)
            {
                if (grassMeshes[i]) Destroy(grassMeshes[i]);
                if (farGrassMeshes[i]) Destroy(farGrassMeshes[i]);
                if (grassMaterials[i]) Destroy(grassMaterials[i]);
                grassMeshes[i] = null;
                farGrassMeshes[i] = null;
                grassMaterials[i] = null;
            }
            if (fern) Destroy(fern);
            if (farFern) Destroy(farFern);
            if (blossom) Destroy(blossom);
            if (fernMaterial) Destroy(fernMaterial);
            if (stemMaterial) Destroy(stemMaterial);
            if (ivoryMaterial) Destroy(ivoryMaterial);
            if (blueMaterial) Destroy(blueMaterial);
            fern = farFern = blossom = null;
            fernMaterial = stemMaterial = ivoryMaterial = blueMaterial = null;
        }

        void OnDestroy() => Release();
    }
}
