using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace AshenCrown
{
    /// <summary>
    /// Original, metre-scale masonry and carpentry, generated without assets or colliders.
    /// House dimensions/feature positions follow ValleyWorld.BuildHouses. Other ground/p
    /// arguments are WORLD positions; geometry follows the parent's axes. Use unit-scale
    /// parents. Materials are shared, never cloned or modified. UV0 uses one repeat/metre
    /// before the supplied material's tiling. Call once per object; generated meshes belong
    /// to the caller and should be destroyed with a procedurally rebuilt world.
    /// </summary>
    public static class ArchitectureKit
    {
        // Budget is independent of input dimensions: <= 1,200 slates, 64 ridge caps.
        const int MaxCourses = 24, MaxSlates = 24;
        const float GateCrownLimit = 6.15f; // Existing lintel underside is 6.35 m.

        /// <summary>
        /// X is the roof span, Z the ridge; base Y=0, ridge Y=height. Width/depth include
        /// overhangs (pass w+.65, d+.7 as in BuildHouses). Replaces Art.Roof, not an overlay.
        /// Closed backing/gables, individually lapped slate courses, chipped leading edges,
        /// eave thickness and jointed ridge caps. All planar faces have split hard normals.
        /// Finite positive sizes are required; very large roofs use coarser courses.
        /// </summary>
        public static Mesh Roof(float width, float depth, float height, int seed)
        {
            Positive(width, nameof(width)); Positive(depth, nameof(depth)); Positive(height, nameof(height));
            // Guard pathological sizes without changing ordinary house dimensions.
            width = Mathf.Clamp(width, .5f, 64); depth = Mathf.Clamp(depth, .5f, 64);
            height = Mathf.Clamp(height, .15f, 16);
            var mesh = new Geometry();
            var random = new System.Random(seed);
            float half = width * .5f, dz = depth * .5f;
            float run = Mathf.Sqrt(half * half + height * height);
            var gable = new[] { new Vector2(-half, -.075f), new Vector2(half, -.075f),
                new Vector2(half, 0), new Vector2(0, height), new Vector2(-half, 0) };
            mesh.Prism(gable, dz, Vector3.zero, Quaternion.identity);
            // The prism supplies a solid, correctly wound roof shell, including gables.
            int rows = Mathf.Clamp(Mathf.CeilToInt(run / .24f), 1, MaxCourses);
            int columns = Mathf.Clamp(Mathf.CeilToInt(depth / .32f), 1, MaxSlates);
            float pitch = run / rows, slateWidth = depth / columns;
            for (int side = -1; side <= 1; side += 2)
            {
                Vector3 uphill = new Vector3(-side * half, height, 0) / run;
                Vector3 normal = new Vector3(side * height, half, 0) / run;
                Quaternion basis = Quaternion.LookRotation(normal, uphill);
                for (int row = 0; row < rows; row++)
                {
                    float start = row * pitch;
                    float length = Mathf.Min(pitch + Mathf.Min(.105f, pitch * .42f), run - start);
                    float stagger = (row & 1) == 0 ? 0 : .5f;
                    // Clip partial end slates rather than stretching the pattern at gables.
                    for (int column = -1; column < columns; column++)
                    {
                        float a = Mathf.Max(-dz, -dz + (column + stagger) * slateWidth);
                        float b = Mathf.Min(dz, -dz + (column + 1 + stagger) * slateWidth);
                        if (b - a < .035f) continue;
                        float gap = Mathf.Min(.014f, (b - a) * .08f);
                        float tileWidth = b - a - gap;
                        float lip = .045f + Next(random) * .012f;
                        float top = .017f;
                        float tilt = Mathf.Atan2(lip - top, length);
                        Quaternion rotation = basis * Quaternion.Euler(-tilt * Mathf.Rad2Deg, 0, 0);
                        Vector3 center = new Vector3(side * half, 0, (a + b) * .5f)
                            + uphill * (start + length * .5f) + normal * ((lip + top) * .5f);
                        float chip = Mathf.Min(.028f, Mathf.Min(tileWidth, length) * .17f)
                            * (.55f + Next(random) * .6f);
                        // Six-sided slate: two chipped lower corners, flat upper bed.
                        var outline = new[] { new Vector2(-tileWidth * .5f + chip, -length * .5f),
                            new Vector2(tileWidth * .5f - chip * .7f, -length * .5f),
                            new Vector2(tileWidth * .5f, -length * .5f + chip),
                            new Vector2(tileWidth * .5f, length * .5f),
                            new Vector2(-tileWidth * .5f, length * .5f),
                            new Vector2(-tileWidth * .5f, -length * .5f + chip * .8f) };
                        // No hidden underside per slate: backing closes the complete roof.
                        mesh.Prism(outline, .011f, center, rotation, false);
                    }
                }
            }
            int caps = Mathf.Clamp(Mathf.CeilToInt(depth / .43f), 1, 64);
            float capLength = depth / caps;
            var cap = new[] { new Vector2(-.17f, height - .045f),
                new Vector2(.17f, height - .045f), new Vector2(0, height + .12f) };
            for (int i = 0; i < caps; i++)
                mesh.Prism(cap, Mathf.Max(.015f, capLength * .5f - .008f),
                    new Vector3(0, 0, -dz + (i + .5f) * capLength), Quaternion.identity);
            return mesh.Build("Original lapped slate roof " + seed);
        }

        /// <summary>
        /// Adds dressing in house-root LOCAL coordinates; h is still in content units.
        /// Does not replace walls/windows/door or add foundations, steps, or road debris.
        /// Fits the existing four Z-face windows and the road-facing X-side door.
        /// </summary>
        public static void DressHouse(Transform root, House h, Material stone, Material timber, Material iron)
        {
            Parent(root); if (h == null) throw new ArgumentNullException(nameof(h));
            Materials(stone, timber, iron);
            float w = h.w / 20f, d = h.d / 20f, height = h.h / 20f, roofHeight = h.roofH / 20f;
            Positive(w, nameof(h.w)); Positive(d, nameof(h.d));
            Positive(height, nameof(h.h)); Positive(roofHeight, nameof(h.roofH));
            if (w > 64 || d > 64 || height > 16 || roofHeight > 16)
                throw new ArgumentOutOfRangeException(nameof(h), "House dimensions exceed the kit's metre-scale budget.");
            var batch = new Batch();
            var masonry = batch.For(stone); var wood = batch.For(timber); var metal = batch.For(iron);
            var random = new System.Random(h.id ^ (h.style * 73856093));
            int courses = Mathf.Clamp(Mathf.CeilToInt(height / .43f), 2, 18);
            float course = height / courses;
            for (int sx = -1; sx <= 1; sx += 2)
                for (int sz = -1; sz <= 1; sz += 2)
                    for (int i = 0; i < courses; i++)
                    {
                        float y = .35f + (i + .5f) * course;
                        float reach = (i & 1) == 0 ? .43f : .27f;
                        float rise = Mathf.Max(.035f, course - .022f);
                        float chip = .016f + Next(random) * .02f;
                        // Two interlocking quoin legs, mostly embedded in the wall.
                        masonry.Block(new Vector3(sx * (w * .5f - reach * .5f + .035f), y, sz * (d * .5f + .025f)),
                            new Vector3(reach, rise, .13f), Quaternion.identity, chip);
                        masonry.Block(new Vector3(sx * (w * .5f + .025f), y, sz * (d * .5f - (.7f - reach) * .5f + .035f)),
                            new Vector3(.13f, rise, .7f - reach), Quaternion.identity, chip);
                    }
            for (int side = -1; side <= 1; side += 2)
            {
                Quaternion face = Quaternion.Euler(0, side == 1 ? 0 : 180, 0);
                for (int n = -1; n <= 1; n += 2)
                {
                    Vector3 window = new Vector3(n * w * .27f, height * .6f, side * (d * .5f + .075f));
                    for (int jamb = -1; jamb <= 1; jamb += 2)
                        for (int j = 0; j < 3; j++)
                            masonry.Block(window + face * new Vector3(jamb * .50f, (j - 1) * .303f, 0),
                                new Vector3(.15f, .285f, .14f), face, .018f + Next(random) * .012f);
                    masonry.Block(window + face * new Vector3(0, .555f, .014f),
                        new Vector3(1.23f, .17f, .17f), face, .028f);
                    masonry.Block(window + face * new Vector3(0, -.565f, .032f),
                        new Vector3(1.25f, .14f, .22f), face, .024f);
                    // Open shutters hug the facade, not the glass or walking space.
                    for (int shutter = -1; shutter <= 1; shutter += 2)
                    {
                        float u = shutter * .79f;
                        for (int plank = 0; plank < 3; plank++)
                            wood.Block(window + face * new Vector3(u + (plank - 1) * .109f, 0, .080f),
                                new Vector3(.101f, .85f - Next(random) * .028f, .045f), face, .006f);
                        for (int band = -1; band <= 1; band += 2)
                        {
                            metal.Box(window + face * new Vector3(u, band * .27f, .116f),
                                new Vector3(.31f, .037f, .023f), face);
                            metal.Round(new[] { new Vector2(.018f, -.044f), new Vector2(.018f, .044f) },
                                8, window + face * new Vector3(shutter * .62f, band * .27f, .118f), face);
                            metal.Box(window + face * new Vector3(u + shutter * .095f, band * .27f, .132f),
                                new Vector3(.018f, .018f, .010f), face);
                        }
                    }
                }
                float roofY = height + .30f;
                float front = side * (d * .5f + .10f);
                wood.Block(new Vector3(0, roofY - .085f, front), new Vector3(w + .12f, .14f, .12f), face, .012f);
                for (int slope = -1; slope <= 1; slope += 2)
                    wood.Beam(new Vector3(slope * (w * .5f + .15f), roofY - .02f, front),
                        new Vector3(0, roofY + roofHeight - .08f, front), .11f, .13f);
                if (roofHeight > .35f)
                    wood.Beam(new Vector3(0, roofY, front), new Vector3(0, roofY + roofHeight - .16f, front), .105f, .115f);
                // Compact corner braces stay above the original windows.
                if (height > 2.5f)
                    for (int brace = -1; brace <= 1; brace += 2)
                        wood.Beam(new Vector3(brace * (w * .5f - .14f), roofY - .68f, front),
                            new Vector3(brace * (w * .5f - .68f), roofY - .13f, front), .075f, .075f);
            }
            // Door is on X, chosen identically to BuildHouses. Frame leaves .90 m clear.
            int doorSide = h.x < 0 ? 1 : -1;
            Quaternion doorFace = Quaternion.Euler(0, doorSide * 90, 0);
            Vector3 door = new Vector3(doorSide * (w * .5f + .095f), 1.2f, 0);
            for (int side = -1; side <= 1; side += 2)
                for (int j = 0; j < 4; j++)
                    masonry.Block(door + doorFace * new Vector3(side * .535f, -.66f + j * .44f, 0),
                        new Vector3(.17f, .421f, .16f), doorFace, .023f);
            masonry.Block(door + doorFace * new Vector3(0, .985f, .01f),
                new Vector3(1.27f, .20f, .18f), doorFace, .027f);
            masonry.Block(door + doorFace * new Vector3(0, 1.115f, -.012f),
                new Vector3(1.38f, .07f, .15f), doorFace, .016f);
            for (int band = -1; band <= 1; band += 2)
            {
                metal.Box(door + doorFace * new Vector3(-.08f, band * .56f, .012f),
                    new Vector3(.59f, .047f, .027f), doorFace);
                metal.Round(new[] { new Vector2(.024f, -.07f), new Vector2(.024f, .07f) }, 8,
                    door + doorFace * new Vector3(-.36f, band * .56f, .025f), doorFace);
                for (int rivet = 0; rivet < 3; rivet++)
                    metal.Box(door + doorFace * new Vector3(-.29f + rivet * .19f, band * .56f, .032f),
                        new Vector3(.021f, .021f, .013f), doorFace);
            }
            metal.Block(door + doorFace * new Vector3(.26f, -.08f, .02f),
                new Vector3(.08f, .15f, .018f), doorFace, .01f);
            metal.Beam(door + doorFace * new Vector3(.26f, -.12f, .055f),
                door + doorFace * new Vector3(.26f, -.04f, .055f), .025f, .025f);
            for (int side = -1; side <= 1; side += 2)
                wood.Block(new Vector3(side * (w * .5f + .095f), height + .205f, 0),
                    new Vector3(.14f, .14f, d + .22f), Quaternion.identity, .012f);
            Vector3 chimney = new Vector3(-w * .25f, height + roofHeight * .5f + 1.4f, d * .25f);
            masonry.Block(chimney, new Vector3(.70f, .13f, .75f), Quaternion.identity, .025f);
            masonry.Block(chimney - Vector3.up * .24f, new Vector3(.585f, .07f, .635f), Quaternion.identity, .012f);
            Transform dress = Child(root, "Original weathered house dressing", Vector3.zero, false);
            batch.Emit(dress);
        }

        /// <summary>
        /// Round arch across local X, passage along Z. Opening width is clamped to
        /// 4.4..8.3 m; springHeight is clamped to 1.5..(6.15-radius-ringThickness).
        /// This keeps the entire crown below the EXISTING gate lintel, and piers inside
        /// its existing side piers. Clear width exceeds 4 m through pedestrian height
        /// (2.15 m), including projecting pier bases/imposts. No collider is added.
        /// Does not remove the original gate, whose colliders remain caller-controlled.
        /// </summary>
        public static void Arch(Transform parent, Vector3 ground, float openingWidth, float springHeight,
            float depth, Material stone, Material dark)
        {
            RigidParent(parent); Position(ground); Materials(stone, dark);
            Positive(openingWidth, nameof(openingWidth)); Positive(springHeight, nameof(springHeight)); Positive(depth, nameof(depth));
            float width = Mathf.Clamp(openingWidth, 4.4f, 8.3f), r = width * .5f;
            float ring = Mathf.Clamp(r * .1f, .34f, .43f);
            float spring = Mathf.Clamp(springHeight, 1.5f, GateCrownLimit - r - ring);
            depth = Mathf.Clamp(depth, .6f, 2.1f);
            var batch = new Batch(); var rock = batch.For(stone); var mortar = batch.For(dark);
            var random = new System.Random(Seed(ground));
            int segments = Mathf.Clamp(Mathf.CeilToInt(Mathf.PI * r / .43f), 17, 31);
            if ((segments & 1) == 0) segments++;
            float step = Mathf.PI / segments, joint = .021f / (r + ring * .5f);
            Vector3 center = Vector3.up * spring;
            // Recessed continuous backing shows only in the real wedge joints.
            for (int i = 0; i < segments; i++)
            {
                float a = i * step, b = (i + 1) * step;
                mortar.Prism(Wedge(r + .008f, r + ring - .012f, a, b), depth * .5f - .055f, center, Quaternion.identity);
                float outer = r + ring - Next(random) * .017f;
                // The middle stone is broader-faced, not taller: no lintel collision.
                rock.BevelPrism(Wedge(r, outer, a + joint * .5f, b - joint * .5f),
                    depth * .5f, center, Quaternion.identity, .015f);
            }
            int courses = Mathf.Clamp(Mathf.CeilToInt(spring / .42f), 3, 14);
            float rise = spring / courses;
            for (int side = -1; side <= 1; side += 2)
            {
                float x = side * (r + ring * .5f);
                mortar.Box(new Vector3(x, spring * .5f, 0), new Vector3(ring - .018f, spring, depth - .11f), Quaternion.identity);
                for (int i = 0; i < courses; i++)
                    rock.Block(new Vector3(x, (i + .5f) * rise, 0),
                        new Vector3(ring, rise - .020f, depth), Quaternion.identity, .021f + Next(random) * .015f);
                rock.Block(new Vector3(x, .105f, 0), new Vector3(ring + .14f, .21f, depth + .14f), Quaternion.identity, .026f);
                rock.Block(new Vector3(x, spring - .085f, 0), new Vector3(ring + .12f, .17f, depth + .12f), Quaternion.identity, .022f);
                for (int face = -1; face <= 1; face += 2)
                {
                    mortar.Box(new Vector3(x, spring - .22f, face * (depth * .5f + .006f)),
                        new Vector3(ring * .66f, .027f, .015f), Quaternion.identity);
                    rock.Block(new Vector3(x, spring - .36f, face * (depth * .5f + .033f)),
                        new Vector3(ring * .51f, .17f, .075f), Quaternion.identity, .018f);
                }
            }
            batch.Emit(Child(parent, "Original jointed round arch", ground, true));
        }

        /// <summary>
        /// Round, entasis-profiled drum column in the original 1.3 x 1.3 m footprint.
        /// Height is in metres (bounded .8..12); base/capital stay within that height.
        /// Use instead of the old cube RENDERER; keep/size its existing collider yourself.
        /// The helper does not inspect, change or create any collider or light.
        /// </summary>
        public static void DressColumn(Transform parent, Vector3 ground, float height, Material stone, Material dark)
        {
            RigidParent(parent); Position(ground); Positive(height, nameof(height)); Materials(stone, dark);
            height = Mathf.Clamp(height, .8f, 12);
            var batch = new Batch(); var rock = batch.For(stone); var recess = batch.For(dark);
            var random = new System.Random(Seed(ground) ^ 1597334677);
            const int sides = 20;
            recess.Round(new[] { new Vector2(.543f, .20f), new Vector2(.543f, height - .20f) }, sides, Vector3.zero, Quaternion.identity);
            rock.Round(new[] { new Vector2(.62f, .012f), new Vector2(.645f, .055f), new Vector2(.645f, .13f),
                new Vector2(.61f, .16f), new Vector2(.61f, .205f), new Vector2(.553f, .28f) }, sides,
                Vector3.zero, Quaternion.identity, random.Next(sides));
            float bottom = .278f, top = height - .28f;
            int drums = Mathf.Clamp(Mathf.CeilToInt((top - bottom) / .46f), 1, 20);
            float pitch = (top - bottom) / drums;
            for (int i = 0; i < drums; i++)
            {
                float y = bottom + i * pitch + .007f;
                float radius = .557f + .033f * Mathf.Sin((i + .5f) / drums * Mathf.PI);
                float length = pitch - .014f, bevel = Mathf.Min(.039f, length * .2f);
                rock.Round(new[] { new Vector2(radius - .025f, 0), new Vector2(radius, bevel),
                    new Vector2(radius, length - bevel), new Vector2(radius - .028f, length) }, sides,
                    Vector3.up * y, Quaternion.identity, random.Next(sides));
            }
            rock.Round(new[] { new Vector2(.553f, height - .28f), new Vector2(.60f, height - .22f),
                new Vector2(.60f, height - .175f), new Vector2(.64f, height - .13f),
                new Vector2(.64f, height - .043f), new Vector2(.609f, height) }, sides,
                Vector3.zero, Quaternion.identity, random.Next(sides));
            recess.Round(new[] { new Vector2(.612f, .161f), new Vector2(.612f, .177f) }, sides, Vector3.zero, Quaternion.identity);
            recess.Round(new[] { new Vector2(.604f, height - .21f), new Vector2(.604f, height - .192f) }, sides, Vector3.zero, Quaternion.identity);
            batch.Emit(Child(parent, "Original chipped drum column", ground, true));
        }

        /// <summary>
        /// Low chipped cairn edging, side repairs and crown for the existing .55 x .42,
        /// 2 m waystone, scaled uniformly (.25..4). Keeps the front central rune exposed.
        /// Border is under .8*scale m radius; no lights, emission or colliders are created.
        /// </summary>
        public static void DressWaystone(Transform parent, Vector3 p, float scale, Material stone)
        {
            RigidParent(parent); Position(p); Positive(scale, nameof(scale)); Materials(stone);
            scale = Mathf.Clamp(scale, .25f, 4);
            var batch = new Batch(); var rock = batch.For(stone);
            var random = new System.Random(Seed(p) ^ 83492791);
            for (int i = 0; i < 10; i++)
            {
                float angle = i * Mathf.PI * .2f + (Next(random) - .5f) * .085f;
                float radius = .49f + Next(random) * .055f;
                Vector3 center = new Vector3(Mathf.Cos(angle) * radius, .09f + Next(random) * .05f, Mathf.Sin(angle) * radius) * scale;
                rock.Block(center, new Vector3(.29f + Next(random) * .06f, .18f + Next(random) * .08f, .23f) * scale,
                    Quaternion.Euler(Next(random) * 8 - 4, -angle * Mathf.Rad2Deg, Next(random) * 8 - 4), .032f * scale);
            }
            // Side repair stones never cross the front central inscription.
            for (int side = -1; side <= 1; side += 2)
                for (int i = 0; i < 4; i++)
                    rock.Block(new Vector3(side * .275f, .35f + i * .43f, -.025f) * scale,
                        new Vector3(.105f, .28f + Next(random) * .09f, .445f) * scale,
                        Quaternion.identity, (.02f + Next(random) * .012f) * scale);
            rock.Block(new Vector3(0, .115f, 0) * scale, new Vector3(.73f, .23f, .62f) * scale, Quaternion.identity, .046f * scale);
            rock.Block(new Vector3(0, 1.945f, -.012f) * scale, new Vector3(.66f, .14f, .54f) * scale,
                Quaternion.Euler(0, 3, 0), .037f * scale);
            batch.Emit(Child(parent, "Original waystone cairn edging", p, true));
        }

        static float Next(System.Random random) => (float)random.NextDouble();
        static int Seed(Vector3 p)
        {
            unchecked { return Mathf.RoundToInt(p.x * 37) * 73856093 ^ Mathf.RoundToInt(p.z * 37) * 19349663; }
        }
        static void Positive(float value, string name)
        {
            if (float.IsNaN(value) || float.IsInfinity(value) || value <= 0)
                throw new ArgumentOutOfRangeException(name, "A finite positive metre-scale value is required.");
        }
        static void Position(Vector3 p)
        {
            if (float.IsNaN(p.x) || float.IsNaN(p.y) || float.IsNaN(p.z)
                || float.IsInfinity(p.x) || float.IsInfinity(p.y) || float.IsInfinity(p.z))
                throw new ArgumentOutOfRangeException(nameof(p), "Position must be finite.");
        }
        static void Parent(Transform parent)
        {
            if (!parent) throw new ArgumentNullException(nameof(parent));
        }
        static void RigidParent(Transform parent)
        {
            Parent(parent);
            Vector3 s = parent.lossyScale;
            if (Mathf.Abs(s.x - 1) > .001f || Mathf.Abs(s.y - 1) > .001f || Mathf.Abs(s.z - 1) > .001f)
                throw new ArgumentException("Use a unit-world-scale parent to preserve physical architecture clearance.", nameof(parent));
        }
        static void Materials(params Material[] materials)
        {
            foreach (var material in materials)
                if (!material) throw new ArgumentNullException(nameof(materials), "Supply existing shared materials for every slot.");
        }
        static Transform Child(Transform parent, string name, Vector3 position, bool world)
        {
            Transform child = new GameObject(name).transform;
            child.SetParent(parent, false);
            if (world) child.position = position; else child.localPosition = position;
            return child;
        }
        // CCW convex outline in XY, extruded along local Z. Inner edge first at a.
        static Vector2[] Wedge(float inner, float outer, float a, float b)
        {
            return new[] { new Vector2(Mathf.Cos(a) * inner, Mathf.Sin(a) * inner),
                new Vector2(Mathf.Cos(a) * outer, Mathf.Sin(a) * outer),
                new Vector2(Mathf.Cos(b) * outer, Mathf.Sin(b) * outer),
                new Vector2(Mathf.Cos(b) * inner, Mathf.Sin(b) * inner) };
        }

        sealed class Batch
        {
            readonly Dictionary<Material, Geometry> groups = new Dictionary<Material, Geometry>();
            public Geometry For(Material material)
            {
                if (!groups.TryGetValue(material, out var geometry))
                { geometry = new Geometry(); groups.Add(material, geometry); }
                return geometry;
            }
            public void Emit(Transform parent)
            {
                foreach (var group in groups)
                {
                    Mesh mesh = group.Value.Build(parent.name + " / " + group.Key.name);
                    // One renderer per DISTINCT shared material. Art.MeshObject never
                    // creates a collider unless solid=true; no primitive objects involved.
                    Art.MeshObject(mesh.name, mesh, new[] { group.Key }, parent, Vector3.zero, false);
                }
            }
        }

        sealed class Geometry
        {
            readonly List<Vector3> vertices = new List<Vector3>();
            readonly List<Vector3> normals = new List<Vector3>();
            readonly List<Vector2> uv = new List<Vector2>();
            readonly List<int> triangles = new List<int>();

            // Face-local metric projection works on slopes, bevels and both gable ends;
            // duplicate vertices preserve hard edges instead of rounding a roof ridge.
            void Face(Vector3[] points, Vector3[] smooth = null)
            {
                Vector3 u = (points[1] - points[0]).normalized;
                Vector3 n = Vector3.Cross(points[1] - points[0], points[2] - points[0]).normalized;
                if (n.sqrMagnitude < .5f) return;
                // Chipped lathe caps/rims need their actual facet normals, rather than
                // pretending that a displaced perimeter is still one planar face.
                if (smooth == null && points.Length > 3)
                    for (int i = 3; i < points.Length; i++)
                        if (Mathf.Abs(Vector3.Dot(points[i] - points[0], n)) > .0001f)
                        {
                            for (int j = 1; j < points.Length - 1; j++)
                                Face(new[] { points[0], points[j], points[j + 1] });
                            return;
                        }
                Vector3 v = Vector3.Cross(n, u);
                int first = vertices.Count;
                for (int i = 0; i < points.Length; i++)
                {
                    vertices.Add(points[i]); normals.Add(smooth == null ? n : smooth[i]);
                    uv.Add(new Vector2(Vector3.Dot(points[i], u), Vector3.Dot(points[i], v)));
                }
                for (int i = 1; i < points.Length - 1; i++)
                { triangles.Add(first); triangles.Add(first + i); triangles.Add(first + i + 1); }
            }
            public Mesh Build(string name)
            {
                var mesh = new Mesh { name = name,
                    indexFormat = vertices.Count > 65535 ? IndexFormat.UInt32 : IndexFormat.UInt16 };
                mesh.SetVertices(vertices); mesh.SetNormals(normals); mesh.SetUVs(0, uv);
                mesh.SetTriangles(triangles, 0); mesh.RecalculateBounds(); mesh.RecalculateTangents();
                return mesh;
            }
            public void Box(Vector3 center, Vector3 size, Quaternion rotation)
            {
                var outline = new[] { new Vector2(-size.x * .5f, -size.y * .5f),
                    new Vector2(size.x * .5f, -size.y * .5f), new Vector2(size.x * .5f, size.y * .5f),
                    new Vector2(-size.x * .5f, size.y * .5f) };
                Prism(outline, size.z * .5f, center, rotation);
            }
            public void Block(Vector3 center, Vector3 size, Quaternion rotation, float chip)
            {
                float x = size.x * .5f, y = size.y * .5f;
                float cut = Mathf.Min(chip, Mathf.Min(x, y) * .42f);
                // Asymmetric corner cuts give a dressed, knocked masonry edge, not
                // random displacement/noisy silhouette on every surface.
                var outline = new[] { new Vector2(-x + cut, -y), new Vector2(x - cut * .65f, -y),
                    new Vector2(x, -y + cut * .65f), new Vector2(x, y - cut),
                    new Vector2(x - cut, y), new Vector2(-x + cut * .8f, y),
                    new Vector2(-x, y - cut * .8f), new Vector2(-x, -y + cut) };
                BevelPrism(outline, size.z * .5f, center, rotation, Mathf.Min(cut * .55f, size.z * .18f));
            }
            public void Beam(Vector3 a, Vector3 b, float width, float depth)
            {
                Vector3 direction = b - a;
                if (direction.sqrMagnitude < .0001f) return;
                Vector3 forward = Vector3.ProjectOnPlane(Vector3.forward, direction).normalized;
                if (forward.sqrMagnitude < .1f) forward = Vector3.ProjectOnPlane(Vector3.right, direction).normalized;
                Block((a + b) * .5f, new Vector3(width, direction.magnitude, depth),
                    Quaternion.LookRotation(forward, direction.normalized), Mathf.Min(width, depth) * .08f);
            }
            public void Prism(Vector2[] outline, float halfDepth, Vector3 center, Quaternion rotation, bool back = true)
            {
                int count = outline.Length;
                var front = new Vector3[count]; var rear = new Vector3[count];
                for (int i = 0; i < count; i++)
                {
                    front[i] = center + rotation * new Vector3(outline[i].x, outline[i].y, halfDepth);
                    rear[count - 1 - i] = center + rotation * new Vector3(outline[i].x, outline[i].y, -halfDepth);
                }
                Face(front); if (back) Face(rear);
                for (int i = 0; i < count; i++)
                {
                    int next = (i + 1) % count;
                    Face(new[] { rear[count - 1 - i], rear[count - 1 - next], front[next], front[i] });
                }
            }
            public void BevelPrism(Vector2[] outline, float halfDepth, Vector3 center, Quaternion rotation, float bevel)
            {
                int count = outline.Length;
                bevel = Mathf.Min(bevel, halfDepth * .45f);
                Vector2[] inset = Inset(outline, bevel);
                var outerF = new Vector3[count]; var outerB = new Vector3[count];
                var innerF = new Vector3[count]; var innerB = new Vector3[count];
                for (int i = 0; i < count; i++)
                {
                    outerF[i] = center + rotation * new Vector3(outline[i].x, outline[i].y, halfDepth - bevel);
                    outerB[i] = center + rotation * new Vector3(outline[i].x, outline[i].y, -halfDepth + bevel);
                    innerF[i] = center + rotation * new Vector3(inset[i].x, inset[i].y, halfDepth);
                    innerB[count - 1 - i] = center + rotation * new Vector3(inset[i].x, inset[i].y, -halfDepth);
                }
                Face(innerF); Face(innerB);
                for (int i = 0; i < count; i++)
                {
                    int next = (i + 1) % count;
                    Face(new[] { outerB[i], outerB[next], outerF[next], outerF[i] });
                    Face(new[] { outerF[i], outerF[next], innerF[next], innerF[i] });
                    Face(new[] { innerB[count - 1 - i], innerB[count - 1 - next], outerB[next], outerB[i] });
                }
            }
            static Vector2[] Inset(Vector2[] outline, float amount)
            {
                var result = new Vector2[outline.Length];
                // Intersect offset edge lines: unlike centroid scaling, this maintains
                // an actual metre-width bevel even on a long thin beam or a voussoir.
                for (int i = 0; i < outline.Length; i++)
                {
                    Vector2 previous = outline[(i + outline.Length - 1) % outline.Length];
                    Vector2 current = outline[i], next = outline[(i + 1) % outline.Length];
                    Vector2 a = (current - previous).normalized, b = (next - current).normalized;
                    Vector2 na = new Vector2(-a.y, a.x), nb = new Vector2(-b.y, b.x);
                    float denom = 1 + Vector2.Dot(na, nb);
                    result[i] = current + (na + nb) * (amount / Mathf.Max(.05f, denom));
                }
                return result;
            }
            // Smooth around a round drum, but split at each profile break. One local
            // edge chip is cut into the two upper profile rings; no floating rubble.
            public void Round(Vector2[] profile, int sides, Vector3 center, Quaternion rotation, int chip = -1)
            {
                var rings = new Vector3[profile.Length, sides];
                for (int j = 0; j < profile.Length; j++)
                    for (int i = 0; i < sides; i++)
                    {
                        float angle = i * Mathf.PI * 2 / sides;
                        bool chipped = chip >= 0 && (i == chip || i == (chip + 1) % sides) && j >= profile.Length - 2;
                        float radius = profile[j].x - (chipped ? Mathf.Min(.032f, profile[j].x * .075f) : 0);
                        float y = profile[j].y;
                        if (chipped && j == profile.Length - 1)
                            y -= Mathf.Min(.025f, (profile[j].y - profile[j - 1].y) * .35f);
                        rings[j, i] = center + rotation * new Vector3(Mathf.Cos(angle) * radius, y, Mathf.Sin(angle) * radius);
                    }
                for (int j = 0; j < profile.Length - 1; j++)
                {
                    Vector2 delta = profile[j + 1] - profile[j];
                    float norm = Mathf.Max(.0001f, delta.magnitude);
                    for (int i = 0; i < sides; i++)
                    {
                        int next = (i + 1) % sides;
                        float a = i * Mathf.PI * 2 / sides, b = (i + 1) * Mathf.PI * 2 / sides;
                        Vector3 na = rotation * new Vector3(Mathf.Cos(a) * delta.y / norm, -delta.x / norm, Mathf.Sin(a) * delta.y / norm);
                        Vector3 nb = rotation * new Vector3(Mathf.Cos(b) * delta.y / norm, -delta.x / norm, Mathf.Sin(b) * delta.y / norm);
                        bool damaged = chip >= 0 && j >= profile.Length - 3
                            && (i == chip || i == (chip + 1) % sides || next == chip);
                        Face(new[] { rings[j, i], rings[j + 1, i], rings[j + 1, next], rings[j, next] },
                            damaged ? null : new[] { na, na, nb, nb });
                    }
                }
                var bottom = new Vector3[sides]; var top = new Vector3[sides];
                for (int i = 0; i < sides; i++)
                { bottom[i] = rings[0, i]; top[sides - 1 - i] = rings[profile.Length - 1, i]; }
                Face(bottom);
                if (chip < 0) Face(top);
                else
                {
                    // A knocked perimeter can be slightly concave. A radial fan is
                    // valid here; a fan from a perimeter vertex can bridge the notch.
                    Vector3 capCenter = center + rotation * new Vector3(0, profile[profile.Length - 1].y, 0);
                    for (int i = 0; i < sides; i++)
                        Face(new[] { capCenter, top[i], top[(i + 1) % sides] });
                }
            }
        }
    }
}
