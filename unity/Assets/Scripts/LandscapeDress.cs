using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace AshenCrown
{
    /// <summary>
    /// Original, low weathered debris; deliberately no landmarks, foliage, lights or physics.
    /// Call Build after ValleyWorld.Build. Only this component's generated meshes/root are owned.
    /// Five shared finishes in a fixed 3 x 3 spatial grid: <=45 single-material renderers,
    /// no shadow-caster draws, <=140,000 triangles, <=1,800 accepted detail sites.
    /// Counts are actual emitted geometry, not attempts. No gameplay RNG or save data is used.
    /// </summary>
    [DisallowMultipleComponent]
    public sealed class LandscapeDress : MonoBehaviour
    {
        public const int MaxTriangles = 140000, MaxDetails = 1800, MaxBatches = 45;
        const int GridSize = 3, FinishCount = 5, FeatureReserve = 1024;
        const float ChunkSize = 144, Extent = GridSize * ChunkSize * .5f, OccupancyCell = 4;
        const int Bark = 0, Oak = 1, Stone = 2, Slate = 3, Moss = 4;

        public int DetailCount { get; private set; }
        public int BranchCount { get; private set; }
        public int ShardCount { get; private set; }
        public int CobbleCount { get; private set; }
        public int MossPatchCount { get; private set; }
        public int VillageDetailCount { get; private set; }
        public int TriangleCount { get; private set; }
        public int BatchCount { get; private set; }
        public int ChunkCount { get; private set; }
        public int MaterialCount { get; private set; }

        struct Footprint { public Vector2 center; public float radius; }
        struct Clearing { public Vector2 center; public float radius; }
        struct Site
        {
            public Vector3 ground;
            public Quaternion rotation;
            public int chunk;
            public Vector3 Point(Vector3 local) => ground + rotation * local;
        }

        readonly List<Mesh> meshes = new List<Mesh>();
        readonly List<Clearing> clearings = new List<Clearing>();
        readonly Dictionary<Vector2Int, List<Footprint>> occupied = new Dictionary<Vector2Int, List<Footprint>>();
        Geometry[,] geometry;
        Transform dressRoot;
        ValleyWorld valley;

        /// <summary>
        /// Explicit, repeatable opt-in; rebuilding replaces only the previous dressing.
        /// The built world's coordinates and terrain are authoritative; use a unit-scale world.
        /// </summary>
        public void Build(ValleyWorld world)
        {
            if (!world) throw new ArgumentNullException(nameof(world));
            if (world.Content == null || !world.Terrain || !world.Terrain.terrainData)
                throw new InvalidOperationException("Build the ValleyWorld terrain/content before LandscapeDress.");
            Vector3 scale = world.transform.lossyScale;
            if ((scale - Vector3.one).sqrMagnitude > .000001f)
                throw new ArgumentException("Landscape dressing requires a unit-world-scale ValleyWorld.", nameof(world));

            Release();
            valley = world;
            geometry = new Geometry[GridSize * GridSize, FinishCount];
            AddClearings(world.Content);
            // Local RNG only: independent of gameplay RNG, frame timing, physics and save state.
            var random = new System.Random(673109);
            DressVillage(random);
            DressRoadEdges(random);
            Scatter(random);
            Emit();
            geometry = null;
            occupied.Clear(); clearings.Clear(); valley = null;
        }

        void AddClearings(ValleyContent content)
        {
            void Add(Point p, float radius)
            {
                if (p != null) clearings.Add(new Clearing { center = new Vector2(p.x / 20f, p.y / 20f), radius = radius });
            }
            Add(content.villageStart, 5); Add(content.guide, 5); Add(content.monolith, 7);
            Add(content.godflame, 8); Add(content.portal, 8);
            if (content.npcs != null) foreach (var p in content.npcs) Add(p, 5);
            if (content.waystones != null) foreach (var p in content.waystones) Add(p, 5.2f);
            // Enemies can chase 22 m from home. Keep their complete combat space clear.
            if (content.camps != null) foreach (var p in content.camps) Add(p, 24);
            if (content.hollowSpawns != null) foreach (var p in content.hollowSpawns) Add(p, 24);
            if (content.fieldBosses != null) foreach (var p in content.fieldBosses) Add(p, 24);
            // Existing shared village props, including shafts and well approaches.
            clearings.Add(new Clearing { center = new Vector2(-3.2f, 97), radius = 3 });
            clearings.Add(new Clearing { center = new Vector2(7.5f, 95), radius = 3.8f });
        }

        bool HasBudget => DetailCount < MaxDetails && TriangleCount <= MaxTriangles - FeatureReserve;
        static float Next(System.Random random) => (float)random.NextDouble();
        static Vector2 Flat(Vector3 p) => new Vector2(p.x, p.z);
        static Vector2Int Cell(Vector2 p) => new Vector2Int(Mathf.FloorToInt(p.x / OccupancyCell), Mathf.FloorToInt(p.y / OccupancyCell));

        bool TrySite(Vector3 p, float radius, float roadMargin, System.Random random, out Site site)
        {
            site = default(Site);
            if (!HasBudget || Mathf.Abs(p.x) + radius >= Extent || Mathf.Abs(p.z) + radius >= Extent) return false;
            // Leave the entire ring, gate piers and central arena untouched, not just their centers.
            if (Flat(p).magnitude < 50 + radius || valley.RoadDistance(p.x, p.z) < radius + roadMargin) return false;
            foreach (var c in clearings)
                if ((Flat(p) - c.center).sqrMagnitude < (radius + c.radius) * (radius + c.radius)) return false;

            var content = valley.Content;
            if (content.houses != null) foreach (var h in content.houses)
            {
                if (h == null) continue;
                float x = h.x / 20f, z = h.y / 20f;
                // Includes rear hedges/rails, eaves, thresholds and a generous door approach.
                if (Mathf.Abs(p.x - x) < h.w / 40f + 2.25f + radius
                    && Mathf.Abs(p.z - z) < h.d / 40f + 1.5f + radius) return false;
                // RoadDistance's house spur is discontinuous: test its FULL swept rectangle,
                // so even a long branch cannot overhang a thin house-to-main-road connector.
                if (Mathf.Abs(p.z - z) < .95f + radius && p.x > Mathf.Min(0, x) - radius - .6f
                    && p.x < Mathf.Max(0, x) + radius + .6f) return false;
            }
            if (content.bridges != null) foreach (var b in content.bridges)
            {
                if (b == null) continue;
                Vector3 local = Quaternion.Euler(0, b.angle * Mathf.Rad2Deg, 0) * (p - b.Position);
                if (Mathf.Abs(local.x) < b.w / 40f + radius + 2
                    && Mathf.Abs(local.z) < b.d / 40f + radius + 2) return false;
            }
            valley.RiverAt(p.x, p.z, out float riverDistance, out _);
            if (riverDistance < 6.8f + radius || valley.Water(p)) return false;
            if (content.lakes != null) foreach (var lake in content.lakes)
            {
                if (lake == null) continue;
                float rx = lake.rx / 20f, rz = lake.ry / 20f;
                if (rx <= 0 || rz <= 0) continue;
                float q = new Vector2((p.x - lake.x / 20f) / rx, (p.z - lake.y / 20f) / rz).magnitude;
                // min-axis scaled distance is a conservative lower bound on ellipse clearance.
                if ((q - 1) * Mathf.Min(rx, rz) < radius + 1.8f) return false;
            }

            Vector2 flat = Flat(p); Vector2Int cell = Cell(flat);
            // Largest motif radius is 1.9 m; +/-2 cells includes every possible overlap.
            for (int z = -2; z <= 2; z++) for (int x = -2; x <= 2; x++)
                if (occupied.TryGetValue(cell + new Vector2Int(x, z), out var sites))
                    foreach (var other in sites)
                        if ((flat - other.center).sqrMagnitude < Mathf.Pow(radius + other.radius + .18f, 2)) return false;

            Terrain terrain = valley.Terrain;
            Vector3 tp = terrain.transform.position; Vector3 size = terrain.terrainData.size;
            float u = (p.x - tp.x) / size.x, v = (p.z - tp.z) / size.z;
            if (u < 0 || v < 0 || u > 1 || v > 1 || terrain.terrainData.GetSteepness(u, v) > 24) return false;
            Vector3 normal = terrain.transform.TransformDirection(terrain.terrainData.GetInterpolatedNormal(u, v)).normalized;
            if (normal.y < .85f) return false;
            p = valley.OnGround(p, -.015f);
            if (float.IsNaN(p.y) || float.IsInfinity(p.y)) return false;
            // Reject abrupt terrain breaks. Motifs sit in the local tangent plane; neither
            // a log's ends nor a tray should float above a bank or cut deeply into a slope.
            for (int i = 0; i < 8; i++)
            {
                float angle = i * Mathf.PI * .25f;
                Vector3 offset = new Vector3(Mathf.Cos(angle) * radius, 0, Mathf.Sin(angle) * radius);
                float planeHeight = p.y + .015f - (normal.x * offset.x + normal.z * offset.z) / normal.y;
                if (Mathf.Abs(valley.Ground(p + offset) - planeHeight) > .12f) return false;
            }
            int cx = Mathf.FloorToInt((p.x + Extent) / ChunkSize), cz = Mathf.FloorToInt((p.z + Extent) / ChunkSize);
            site = new Site { ground = p, chunk = cz * GridSize + cx,
                rotation = Quaternion.FromToRotation(Vector3.up, normal) * Quaternion.Euler(0, Next(random) * 360, 0) };
            if (!occupied.TryGetValue(cell, out var list)) { list = new List<Footprint>(); occupied.Add(cell, list); }
            list.Add(new Footprint { center = flat, radius = radius });
            DetailCount++;
            return true;
        }

        void DressVillage(System.Random random)
        {
            if (valley.Content.houses == null) return;
            foreach (var h in valley.Content.houses)
            {
                if (h == null) continue;
                // Detached rear-corner details, outside the existing garden/fence footprint.
                // Not wall overlays; no altered house hierarchy, thresholds or signs.
                for (int side = -1; side <= 1 && VillageDetailCount < 24; side += 2)
                {
                    float rear = h.x < 0 ? -1 : 1;
                    Vector3 p = h.Position + new Vector3(rear * (h.w / 40f + 3.35f), 0, side * (h.d / 40f + 2.55f));
                    if (!TrySite(p, 1.05f, 1.15f, random, out var site)) continue;
                    site.rotation *= Quaternion.Euler(0, -15, 0);
                    if ((h.id + (side > 0 ? 1 : 0)) % 2 == 0)
                    {
                        Box(site, Oak, new Vector3(-.37f, .075f, 0), new Vector3(.10f, .15f, .78f));
                        Box(site, Oak, new Vector3(.37f, .075f, 0), new Vector3(.10f, .15f, .78f));
                        // A small, uneven three/two/one firewood stack, under .65 m tall.
                        for (int row = 0; row < 3; row++) for (int log = 0; log < 3 - row; log++)
                        {
                            float z = (log - (2 - row) * .5f) * .24f;
                            float y = .17f + row * .17f;
                            Wood(site, new Vector3(-.48f + Next(random) * .06f, y, z),
                                new Vector3(.48f - Next(random) * .09f, y + .012f, z), .105f, .085f, random);
                            BranchCount++;
                        }
                    }
                    else
                    {
                        // An empty, partly broken slatted drying tray; no collectible contents.
                        for (int plank = 0; plank < 4; plank++)
                            Box(site, Oak, new Vector3((plank - 1.5f) * .18f, .095f, 0),
                                new Vector3(.16f, .055f, .61f - Next(random) * .09f));
                        for (int end = -1; end <= 1; end += 2)
                        {
                            Box(site, Oak, new Vector3(0, .19f, end * .33f), new Vector3(.79f, .20f, .06f));
                            Box(site, Oak, new Vector3(end * .37f, .17f, 0), new Vector3(.055f, .16f, end < 0 ? .56f : .37f));
                        }
                        for (int chip = 0; chip < 2; chip++)
                            Shard(site, Slate, new Vector3(.48f + chip * .15f, 0, -.19f + chip * .21f),
                                new Vector3(.19f, .045f, .23f), random, chip == 0);
                    }
                    VillageDetailCount++;
                }
            }
        }

        void DressRoadEdges(System.Random random)
        {
            if (valley.Content.mapRoads == null) return;
            foreach (var road in valley.Content.mapRoads)
            {
                if (road == null || road.pts == null) continue;
                for (int segment = 1; segment < road.pts.Length && CobbleCount < 320 && HasBudget; segment++)
                {
                    if (road.pts[segment - 1] == null || road.pts[segment] == null) continue;
                    Vector3 a = road.pts[segment - 1].Position, b = road.pts[segment].Position;
                    Vector3 direction = b - a; float length = direction.magnitude;
                    if (length < .01f) continue;
                    direction /= length; Vector3 verge = Vector3.Cross(Vector3.up, direction);
                    // Sparse, broken edging rather than a new paved strip. Sampling is bounded
                    // even if content has unusually long segments; shared spurs do not stack.
                    int samples = Mathf.Min(96, Mathf.CeilToInt(length / 4.8f));
                    for (int i = 0; i < samples && CobbleCount < 320 && HasBudget; i++)
                    {
                        if (Next(random) > .55f) continue;
                        float side = Next(random) < .5f ? -1 : 1;
                        Vector3 p = Vector3.Lerp(a, b, (i + .2f + Next(random) * .6f) / samples)
                            + verge * side * (road.width / 40f + .95f + Next(random) * .55f);
                        if (!TrySite(p, .36f, .55f, random, out var site)) continue;
                        site.rotation = site.rotation * Quaternion.Euler(0, 12, 0);
                        Shard(site, Stone, Vector3.zero, new Vector3(.34f + Next(random) * .15f, .10f + Next(random) * .035f, .28f), random, Next(random) < .22f);
                        CobbleCount++;
                    }
                }
            }
        }

        void Scatter(System.Random random)
        {
            // Stratified attempts avoid a dense center or a single giant combined mesh.
            for (int z = 0; z < GridSize; z++) for (int x = 0; x < GridSize; x++)
                for (int i = 0; i < 192 && HasBudget; i++)
                {
                    Vector3 p = new Vector3(-Extent + (x + Next(random)) * ChunkSize, 0,
                        -Extent + (z + Next(random)) * ChunkSize);
                    float kind = Next(random);
                    bool wood = kind < .40f, log = kind < .15f;
                    float radius = wood ? (log ? 1.9f : 1.05f) : .98f;
                    if (!TrySite(p, radius, wood ? 1.35f : .95f, random, out var site)) continue;
                    if (wood)
                    {
                        float length = log ? 1.7f + Next(random) * .85f : .68f + Next(random) * .55f;
                        float thickness = log ? .105f + Next(random) * .055f : .035f + Next(random) * .025f;
                        Vector3 a = new Vector3(-length * .5f, thickness * .8f, -.035f);
                        Vector3 b = new Vector3(length * .5f, thickness * .85f, .055f);
                        Wood(site, a, b, thickness, thickness * .64f, random, log);
                        Vector3 knot = Vector3.Lerp(a, b, .37f + Next(random) * .2f);
                        Wood(site, knot, knot + new Vector3(.18f, log ? .055f : .025f, log ? .45f : .25f),
                            thickness * .43f, thickness * .13f, random);
                        BranchCount++;
                        // Thin broken splinter, never a planted sapling or fern silhouette.
                        Box(site, Oak, b + new Vector3(-.06f, .018f, -.025f), new Vector3(.19f, .022f, thickness * .65f));
                    }
                    else
                    {
                        int count = 2 + random.Next(3);
                        for (int chip = 0; chip < count; chip++)
                        {
                            float angle = Next(random) * Mathf.PI * 2;
                            float spread = Next(random) * .49f;
                            Vector3 offset = new Vector3(Mathf.Cos(angle) * spread, 0, Mathf.Sin(angle) * spread);
                            float width = .16f + Next(random) * .33f;
                            bool dark = kind > .74f;
                            Shard(site, dark ? Slate : Stone, offset, new Vector3(width,
                                dark ? .035f + Next(random) * .055f : .075f + Next(random) * .13f, width * (.65f + Next(random) * .4f)),
                                random, Next(random) < .48f);
                        }
                        if (kind > .9f)
                            Crust(site, new Vector3(-.42f, .02f, .38f), new Vector2(.18f, .13f), random);
                    }
                }
        }

        Geometry For(Site site, int finish)
        {
            var result = geometry[site.chunk, finish];
            if (result != null) return result;
            int x = site.chunk % GridSize, z = site.chunk / GridSize;
            Vector3 origin = new Vector3(-Extent + (x + .5f) * ChunkSize, 0, -Extent + (z + .5f) * ChunkSize);
            result = new Geometry(this, origin);
            geometry[site.chunk, finish] = result;
            return result;
        }

        void Box(Site site, int finish, Vector3 center, Vector3 size)
        {
            var g = For(site, finish); Vector3 h = size * .5f;
            var v = new Vector3[8];
            for (int i = 0; i < 8; i++)
                v[i] = site.Point(center + new Vector3((i & 1) == 0 ? -h.x : h.x,
                    (i & 2) == 0 ? -h.y : h.y, (i & 4) == 0 ? -h.z : h.z));
            g.Quad(v[0], v[4], v[6], v[2]); g.Quad(v[1], v[3], v[7], v[5]);
            g.Quad(v[0], v[1], v[5], v[4]); g.Quad(v[2], v[6], v[7], v[3]);
            g.Quad(v[0], v[2], v[3], v[1]); g.Quad(v[4], v[5], v[7], v[6]);
        }

        void Wood(Site site, Vector3 a, Vector3 b, float radius, float tip, System.Random random, bool mossy = false)
        {
            const int sides = 8, rings = 3;
            Vector3 axis = (b - a).normalized;
            Vector3 right = Vector3.Cross(axis, Vector3.up).normalized;
            Vector3 up = Vector3.Cross(right, axis).normalized;
            var v = new Vector3[rings, sides];
            float length = Vector3.Distance(a, b);
            var rough = new float[sides];
            for (int i = 0; i < sides; i++) rough[i] = .85f + Next(random) * .15f;
            for (int ring = 0; ring < rings; ring++) for (int i = 0; i < sides; i++)
            {
                float f = ring / (float)(rings - 1), angle = i * Mathf.PI * 2 / sides;
                float r = Mathf.Lerp(radius, tip, f) * rough[i];
                Vector3 center = Vector3.Lerp(a, b, f);
                if (ring == 1) center += up * radius * .10f;
                // Fractured end grain: a restrained uneven edge, not a clean cylinder cap.
                center += axis * (ring == 0 ? -1 : ring == rings - 1 ? 1 : 0) * Next(random) * radius * .24f;
                v[ring, i] = site.Point(center + (right * Mathf.Cos(angle) + up * Mathf.Sin(angle)) * r);
            }
            var bark = For(site, Bark); var grain = For(site, Oak);
            for (int ring = 0; ring < rings - 1; ring++) for (int i = 0; i < sides; i++)
            {
                int next = (i + 1) % sides;
                float u0 = i / (float)sides, u1 = (i + 1f) / sides;
                float v0 = ring * length / (rings - 1), v1 = (ring + 1) * length / (rings - 1);
                bark.Quad(v[ring, i], v[ring + 1, i], v[ring + 1, next], v[ring, next],
                    new Vector2(u0, v0), new Vector2(u0, v1), new Vector2(u1, v1), new Vector2(u1, v0));
                Vector3 normal = Vector3.Cross(v[ring + 1, i] - v[ring, i], v[ring + 1, next] - v[ring, i]).normalized;
                if (mossy && Vector3.Dot(normal, site.rotation * Vector3.up) > .65f)
                {
                    // Follow actual upper bark facets, including the taper and irregular rim.
                    MossFacet(site, v[ring, i], v[ring + 1, i], v[ring + 1, next]);
                    MossFacet(site, v[ring, i], v[ring + 1, next], v[ring, next]);
                }
            }
            if (mossy) MossPatchCount++;
            for (int i = 0; i < sides; i++)
            {
                int next = (i + 1) % sides;
                grain.Triangle(site.Point(a), v[0, i], v[0, next]);
                grain.Triangle(site.Point(b), v[rings - 1, next], v[rings - 1, i]);
            }
        }

        void Shard(Site site, int finish, Vector3 center, Vector3 size, System.Random random, bool mossy)
        {
            const int sides = 6;
            var v = new Vector3[3, sides];
            float yaw = Next(random) * Mathf.PI * 2;
            for (int i = 0; i < sides; i++)
            {
                float angle = yaw + i * Mathf.PI * 2 / sides, rough = .86f + Next(random) * .14f;
                for (int ring = 0; ring < 3; ring++)
                {
                    float inset = ring == 1 ? 1 : ring == 0 ? .73f : .78f;
                    float y = ring == 0 ? -.018f : ring == 1 ? size.y * .27f : size.y * (.84f + Next(random) * .12f);
                    v[ring, i] = site.Point(center + new Vector3(Mathf.Cos(angle) * size.x * .5f * rough * inset,
                        y, Mathf.Sin(angle) * size.z * .5f * rough * inset));
                }
            }
            var g = For(site, finish);
            Vector3 top = site.Point(center + Vector3.up * size.y), bottom = site.Point(center - Vector3.up * .018f);
            for (int i = 0; i < sides; i++)
            {
                int next = (i + 1) % sides;
                for (int ring = 0; ring < 2; ring++) g.Quad(v[ring, i], v[ring + 1, i], v[ring + 1, next], v[ring, next]);
                g.Triangle(bottom, v[0, i], v[0, next]);
                g.Triangle(top, v[2, next], v[2, i]);
                if (mossy && i % 3 != 0)
                {
                    // Inset copies of real top facets hug the stone, without alpha cards,
                    // z-fighting, wind bounds, shaders, or a duplicate foliage silhouette.
                    MossFacet(site, top, v[2, next], v[2, i]);
                }
            }
            ShardCount++;
            if (mossy) MossPatchCount++;
        }

        void MossFacet(Site site, Vector3 a, Vector3 b, Vector3 c)
        {
            Vector3 centroid = (a + b + c) / 3;
            Vector3 lift = Vector3.Cross(b - a, c - a).normalized * .004f;
            For(site, Moss).Triangle(Vector3.Lerp(centroid, a, .78f) + lift,
                Vector3.Lerp(centroid, b, .78f) + lift, Vector3.Lerp(centroid, c, .78f) + lift);
        }

        void Crust(Site site, Vector3 center, Vector2 size, System.Random random)
        {
            const int sides = 7;
            var g = For(site, Moss); var v = new Vector3[sides];
            for (int i = 0; i < sides; i++)
            {
                float a = i * Mathf.PI * 2 / sides, r = .78f + Next(random) * .20f;
                v[i] = site.Point(center + new Vector3(Mathf.Cos(a) * size.x * r, -.008f, Mathf.Sin(a) * size.y * r));
            }
            Vector3 top = site.Point(center + Vector3.up * .009f);
            for (int i = 0; i < sides; i++) g.Triangle(top, v[(i + 1) % sides], v[i]);
            MossPatchCount++;
        }

        void Emit()
        {
            Material[] finishes = {
                EnvironmentFinish.Wood("Landscape / fissured fallen bark", new Color(.32f, .28f, .22f), true),
                EnvironmentFinish.Wood("Landscape / pale broken oak", new Color(.48f, .40f, .29f)),
                EnvironmentFinish.Stone("Landscape / worn loose aggregate", new Color(.52f, .53f, .47f), 0),
                EnvironmentFinish.Slate("Landscape / scattered cold slate", new Color(.30f, .34f, .34f)),
                EnvironmentFinish.Stone("Landscape / low moss crust", new Color(.22f, .30f, .16f), 0)
            };
            dressRoot = new GameObject("Original weathered landscape dressing").transform;
            dressRoot.SetParent(valley.transform, false);
            dressRoot.SetPositionAndRotation(Vector3.zero, Quaternion.identity);
            dressRoot.gameObject.SetActive(isActiveAndEnabled);
            var used = new bool[FinishCount];
            for (int chunk = 0; chunk < GridSize * GridSize; chunk++)
            {
                Transform parent = null;
                for (int finish = 0; finish < FinishCount; finish++)
                {
                    var g = geometry[chunk, finish];
                    if (g == null || g.TriangleCount == 0) continue;
                    if (!parent)
                    {
                        parent = new GameObject("Debris chunk " + chunk % GridSize + "," + chunk / GridSize).transform;
                        parent.SetParent(dressRoot, false); parent.localPosition = g.origin;
                        ChunkCount++;
                    }
                    Mesh mesh = g.Build("Debris " + chunk + " / " + finishes[finish].name);
                    meshes.Add(mesh);
                    // Directly concatenated, per-material mesh pieces: no temporary primitive
                    // renderers/colliders, no material instances, no whole-valley mesh bounds.
                    var obj = Art.MeshObject(mesh.name, mesh, new[] { finishes[finish] }, parent, Vector3.zero, false);
                    var renderer = obj.GetComponent<MeshRenderer>();
                    renderer.shadowCastingMode = ShadowCastingMode.Off;
                    renderer.receiveShadows = true;
                    renderer.lightProbeUsage = LightProbeUsage.Off;
                    renderer.reflectionProbeUsage = ReflectionProbeUsage.Off;
                    renderer.motionVectorGenerationMode = MotionVectorGenerationMode.ForceNoMotion;
                    // Native per-renderer frustum/occlusion culling uses the actual padded
                    // mesh bounds. Geometry is entirely static; no per-frame script is needed.
                    mesh.UploadMeshData(true);
                    BatchCount++; used[finish] = true;
                }
            }
            for (int i = 0; i < used.Length; i++) if (used[i]) MaterialCount++;
        }

        void OnEnable() { if (dressRoot) dressRoot.gameObject.SetActive(true); }
        void OnDisable() { if (dressRoot) dressRoot.gameObject.SetActive(false); }
        void OnDestroy() { Release(); }
        static void Dispose(UnityEngine.Object obj)
        {
            if (!obj) return;
            if (Application.isPlaying) UnityEngine.Object.Destroy(obj); else UnityEngine.Object.DestroyImmediate(obj);
        }
        void Release()
        {
            if (dressRoot) { dressRoot.gameObject.SetActive(false); Dispose(dressRoot.gameObject); }
            dressRoot = null;
            foreach (var mesh in meshes) Dispose(mesh);
            meshes.Clear(); occupied.Clear(); clearings.Clear(); geometry = null; valley = null;
            DetailCount = BranchCount = ShardCount = CobbleCount = MossPatchCount = VillageDetailCount = 0;
            TriangleCount = BatchCount = ChunkCount = MaterialCount = 0;
            // EnvironmentFinish owns its shared cache; never destroy or mutate its materials.
        }

        sealed class Geometry
        {
            readonly LandscapeDress owner;
            public readonly Vector3 origin;
            readonly List<Vector3> vertices = new List<Vector3>();
            readonly List<Vector3> normals = new List<Vector3>();
            readonly List<Vector2> uv = new List<Vector2>();
            readonly List<int> indices = new List<int>();
            public int TriangleCount => indices.Count / 3;
            public Geometry(LandscapeDress owner, Vector3 origin) { this.owner = owner; this.origin = origin; }
            public void Triangle(Vector3 a, Vector3 b, Vector3 c)
            {
                Vector3 u = (b - a).normalized, n = Vector3.Cross(b - a, c - a).normalized;
                Vector3 v = Vector3.Cross(n, u);
                Triangle(a, b, c, new Vector2(0, 0), new Vector2((b - a).magnitude, 0),
                    new Vector2(Vector3.Dot(c - a, u), Vector3.Dot(c - a, v)));
            }
            void Triangle(Vector3 a, Vector3 b, Vector3 c, Vector2 ua, Vector2 ub, Vector2 uc)
            {
                Vector3 cross = Vector3.Cross(b - a, c - a);
                if (cross.sqrMagnitude < .000000000001f) return;
                // Features reserve 1,024 triangles before admission (largest uses <512).
                // This last guard keeps the hard budget true if a motif is extended later.
                if (owner.TriangleCount >= MaxTriangles) return;
                Vector3 n = cross.normalized; int first = vertices.Count;
                vertices.Add(a - origin); vertices.Add(b - origin); vertices.Add(c - origin);
                normals.Add(n); normals.Add(n); normals.Add(n);
                uv.Add(ua); uv.Add(ub); uv.Add(uc);
                indices.Add(first); indices.Add(first + 1); indices.Add(first + 2);
                owner.TriangleCount++;
            }
            public void Quad(Vector3 a, Vector3 b, Vector3 c, Vector3 d)
            {
                Triangle(a, b, c); Triangle(a, c, d);
            }
            public void Quad(Vector3 a, Vector3 b, Vector3 c, Vector3 d, Vector2 ua, Vector2 ub, Vector2 uc, Vector2 ud)
            {
                Triangle(a, b, c, ua, ub, uc); Triangle(a, c, d, ua, uc, ud);
            }
            public Mesh Build(string name)
            {
                var mesh = new Mesh { name = name, indexFormat = vertices.Count > 65535 ? IndexFormat.UInt32 : IndexFormat.UInt16 };
                mesh.SetVertices(vertices); mesh.SetNormals(normals); mesh.SetUVs(0, uv); mesh.SetTriangles(indices, 0);
                mesh.RecalculateTangents(); mesh.RecalculateBounds();
                Bounds bounds = mesh.bounds; bounds.Expand(.08f); mesh.bounds = bounds;
                return mesh;
            }
        }
    }
}
