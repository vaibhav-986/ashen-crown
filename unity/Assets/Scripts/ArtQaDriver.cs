using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using UnityEngine;
using UnityEngine.Rendering;

namespace AshenCrown
{
    // Opt-in acceptance of the real, original valley. No replacement scene, render or save writes.
    public sealed class ArtQaDriver : MonoBehaviour
    {
        const int DeadlineMilliseconds = 88000;
        static readonly string[] Races = { "human", "elf", "dwarf", "orc", "fae", "draconid" };
        static readonly string[] Clips = { "Idle", "Walk", "Jog", "Sprint", "Attack", "Backstep", "StrafeLeft", "StrafeRight", "Jump", "Fall", "Land", "Dodge", "Parry", "HitReact", "AttackHeavy", "AttackAlt" };
        static readonly string[] Shaders = { "WeatheredMasonry", "ValleyGround", "LivingFoliage", "ValleySky", "River", "Cinematic" };
        readonly object reportLock = new object();
        readonly List<string> failures = new List<string>();
        readonly List<string> warnings = new List<string>();
        readonly List<CaptureResult> captures = new List<CaptureResult>();
        readonly HashSet<Material> checkedMaterials = new HashSet<Material>();
        readonly System.Diagnostics.Stopwatch clock = new System.Diagnostics.Stopwatch();
        string output, gpu = "not initialized", stage = "installation";
        int checks, finished, runtimeErrors, materialCount;
        Timer watchdog;
        AshenGame game;
        CinematicRenderer cinematic;
        Renderer[] worldRenderers;
        bool originalQuality;

        // Earlier than AshenGame.Boot (AfterSceneLoad), including its focus/quit save handlers.
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
        static void Install()
        {
            string[] args = Environment.GetCommandLineArgs();
            if (Array.IndexOf(args, "-ashenArtQa") < 0) return;
            Application.runInBackground = true;
            string requested = Value(args, "-qaOutput");
            string path = Path.Combine(Application.temporaryCachePath, "AshenArtQA-" + Guid.NewGuid().ToString("N"));
            string setupFailure = null;
            try
            {
                if (string.IsNullOrWhiteSpace(requested)) throw new ArgumentException("Supply -qaOutput <new-dir>.");
                string candidate = Path.GetFullPath(requested);
                if (File.Exists(candidate) || (Directory.Exists(candidate) && Directory.EnumerateFileSystemEntries(candidate).Any()))
                    throw new IOException("QA output must be a new or empty directory; existing evidence is never overwritten.");
                path = candidate;
                Directory.CreateDirectory(path);
            }
            catch (Exception e)
            {
                setupFailure = e.Message;
                path = Path.Combine(Application.temporaryCachePath, "AshenArtQA-error-" + Guid.NewGuid().ToString("N"));
                try { Directory.CreateDirectory(path); } catch { /* JSON is also emitted to the player log. */ }
            }
            PilgrimageSave.UseQaDirectory(Path.Combine(path, "isolated-save"));
            var host = new GameObject("Original Valley Art QA");
            DontDestroyOnLoad(host);
            var driver = host.AddComponent<ArtQaDriver>();
            driver.output = path;
            driver.clock.Start();
            Application.logMessageReceived += driver.OnLog;
            // A worker watchdog also covers a blocked Awake/render/EndOfFrame. It touches no scene APIs.
            driver.watchdog = new Timer(driver.Timeout, null, DeadlineMilliseconds, System.Threading.Timeout.Infinite);
            driver.Check(setupFailure == null, setupFailure ?? "isolated, non-overwriting output directory");
            driver.Check(!args.Contains("-ashenQa") && !args.Contains("-ashenGraphicsQa"), "art QA runs without competing native QA drivers");
        }

        void Check(bool condition, string description)
        {
            lock (reportLock) { checks++; if (!condition) failures.Add(description); }
            Debug.Log((condition ? "ART_QA_PASS " : "ART_QA_FAIL ") + description);
        }
        void Warn(string description) { lock (reportLock) warnings.Add(description); }
        void OnLog(string message, string stack, LogType type)
        {
            if (Volatile.Read(ref finished) != 0 || (type != LogType.Error && type != LogType.Exception && type != LogType.Assert)) return;
            lock (reportLock)
            {
                runtimeErrors++;
                if (runtimeErrors <= 24) failures.Add("Unity " + type + " during " + stage + ": " + message + "\n" + stack);
            }
        }
        void Update()
        {
            // Suppress even unsolicited quit/focus/autosave paths, not just BeginPlaying.
            if (AshenGame.Instance) AshenGame.Instance.SuppressSaves = true;
        }
        void Start() { StartCoroutine(Guard(Run())); }

        // Unity normally loses coroutine exceptions. Flatten our nested iterators so every failure
        // produces a report and nonzero exit, and dispose their finally blocks on the way out.
        IEnumerator Guard(IEnumerator routine)
        {
            var stack = new Stack<IEnumerator>();
            stack.Push(routine);
            try
            {
                while (stack.Count > 0 && Volatile.Read(ref finished) == 0)
                {
                    object yielded = null;
                    bool advanced = false;
                    Exception error = null;
                    try { advanced = stack.Peek().MoveNext(); if (advanced) yielded = stack.Peek().Current; }
                    catch (Exception e) { error = e; }
                    if (error != null) { Check(false, "exception during " + stage + ": " + error); Finish(2); yield break; }
                    if (!advanced) { (stack.Pop() as IDisposable)?.Dispose(); continue; }
                    if (yielded is IEnumerator nested && !(yielded is CustomYieldInstruction)) { stack.Push(nested); continue; }
                    yield return yielded;
                }
            }
            finally { while (stack.Count > 0) (stack.Pop() as IDisposable)?.Dispose(); }
        }

        IEnumerator Run()
        {
            if (failures.Count > 0) { Finish(2); yield break; }
            stage = "native startup";
            while (!AshenGame.Instance) yield return null;
            game = AshenGame.Instance;
            game.SuppressSaves = true;
            gpu = SystemInfo.graphicsDeviceName;
            Check(SystemInfo.graphicsDeviceType != GraphicsDeviceType.Null && !Application.isBatchMode,
                "interactive player graphics device (do not use -batchmode or -nographics for runtime captures)");
            Check(Screen.width >= 960 && Screen.height >= 540, "capture resolution at least 960x540; 1600x900 recommended");
            Check(game.World && game.Player && game.Camera && game.CameraRig, "native game/world/player/camera initialized");
            if (failures.Count > 0) { Finish(2); yield break; }
            Check(game.Content.races.Length == 6 && Races.All(r => game.Content.races.Any(b => b.id == r)), "all six original bloodlines retained");
            Check(game.Content.houses.Length >= 15 && game.Content.waystones.Length >= 9 && game.Content.river.points.Length >= 8,
                "original settlement, sacred ring waystones and river content retained");
            foreach (string name in Shaders)
            {
                var shader = Resources.Load<Shader>("Shaders/" + name);
                Check(shader && shader.isSupported && shader.name != "Hidden/InternalErrorShader", "resource shader supported: " + name);
            }
            cinematic = game.Camera.GetComponent<CinematicRenderer>();
            Check(cinematic && cinematic.Available, "native cinematic renderer available");
            originalQuality = cinematic && cinematic.Cinematic;
            if (cinematic && !cinematic.Cinematic) cinematic.Toggle(false); // Never change PlayerPrefs.
            game.CameraRig.TestOrbit = true;
            Time.timeScale = 1;
            game.NewJourney();
            game.SelectArmament("longsword");
            game.Player.TestInput = Vector2.zero;
            game.Player.TestSprint = false;
            game.Player.TestWalk = false;
            yield return Settle(.35f);

            foreach (string race in Races)
            {
                stage = "creation " + race;
                game.SelectBloodline(race);
                // A front three-quarter view, using the app's original creation UI and camera rig.
                game.Player.transform.rotation = Quaternion.identity;
                game.CameraRig.Yaw = 160;
                game.CameraRig.Pitch = 8;
                game.CameraRig.Distance = 3.3f;
                game.CameraRig.ResetPosition();
                yield return Settle(.18f);
                Check(game.Mode == GameMode.Creation && game.Player.Race.id == race, race + " selected through native creation API");
                yield return ValidateCharacter(race);
                yield return Settle(.18f);
                Check(CharacterInFrame(game.Player.View), race + " anatomy is visible outside the creation HUD");
                yield return Capture("creation-" + race, true);
            }

            stage = "original world";
            game.SelectBloodline("human");
            game.BeginPlaying();
            foreach (var enemy in game.Enemies) if (enemy) enemy.enabled = false;
            game.Player.TestInput = Vector2.zero;
            game.Player.TestSprint = false;
            game.Player.TestWalk = false;
            game.Notify("", 0); // Remove transient notification from the image-analysis region.
            Check(game.Mode == GameMode.Playing && game.Save.race == "human", "native journey begins without saving");
            ValidateWorld();
            yield return SceneView("village", new Vector3(0, 0, 100), 180, 16, 4.8f);
            yield return SceneView("original-gate", new Vector3(0, 0, 56), 180, 7, 4.8f);
            yield return SceneView("original-ruins", new Vector3(10, 0, 20), 207, 12, 4.8f);
            yield return SceneView("woodland", new Vector3(21, 0, 135), 110, 15, 4.8f);
            yield return SceneView("river", new Vector3(-32, 0, 53), 270, 24, 4.8f);

            stage = "native locomotion";
            Position(new Vector3(0, 0, 100), 180, 16, 4.8f);
            yield return Settle(.25f);
            Vector3 start = game.Player.transform.position;
            game.Player.TestInput = Vector2.up;
            game.Player.TestWalk = true;
            yield return Settle(.6f);
            float walkSpeed = game.Player.Speed;
            Check(walkSpeed > .35f && game.Player.View.CurrentAnimation == "Locomotion", "walk drives real skinned locomotion");
            game.Player.TestWalk = false;
            yield return Settle(.6f);
            float jogSpeed = game.Player.Speed;
            Check(jogSpeed > walkSpeed * 1.15f, "jog accelerates above walk");
            game.Player.TestSprint = true;
            yield return Settle(.6f);
            Check(game.Player.Speed > jogSpeed * 1.1f && game.Player.Sprinting, "sprint drives native animation and movement");
            Check(Vector3.Distance(start, game.Player.transform.position) > 1, "movement remains functional in the original scene");
            game.Player.TestInput = Vector2.zero;
            game.Player.TestSprint = false;
            yield return Settle(.25f);
            if (cinematic) cinematic.Toggle(false);
            Check(cinematic && !cinematic.Cinematic, "balanced preset available without persisting quality");
            yield return SceneView("village-balanced", new Vector3(0, 0, 100), 180, 16, 4.8f);
            Check(captures.Count == 12, "all six creation and six original-scene/preset captures completed");
            Check(!File.Exists(PilgrimageSave.SavePath) && !File.Exists(PilgrimageSave.SavePath + ".bak"), "QA never writes pilgrimage saves");
            Check(runtimeErrors == 0, "no Unity errors, assertions or exceptions during acceptance");
            Finish(failures.Count == 0 ? 0 : 2);
        }

        IEnumerator Settle(float seconds)
        {
            double end = clock.Elapsed.TotalSeconds + seconds;
            int frames = 0;
            while (clock.Elapsed.TotalSeconds < end || frames < 3) { frames++; yield return null; }
        }
        void Position(Vector3 position, float yaw, float pitch, float distance)
        {
            game.Player.Teleport(game.World.OnGround(position, .06f));
            game.Player.transform.rotation = Quaternion.Euler(0, yaw, 0);
            game.CameraRig.Yaw = yaw; game.CameraRig.Pitch = pitch; game.CameraRig.Distance = distance;
            game.CameraRig.ResetPosition();
        }
        IEnumerator SceneView(string name, Vector3 position, float yaw, float pitch, float distance)
        {
            stage = name;
            Position(position, yaw, pitch, distance);
            yield return Settle(.35f);
            Check(game.Mode == GameMode.Playing && Finite(game.Camera.transform.position) && game.CameraRig.CollisionDistance > .7f,
                name + " actual gameplay camera is finite and not trapped in an obstruction");
            Check(FeatureInFrame(name), name + " original landmark/biome geometry lies in the actual camera frustum");
            yield return Capture(name, false);
        }
        bool FeatureInFrame(string name)
        {
            var planes = GeometryUtility.CalculateFrustumPlanes(game.Camera);
            bool visibleRiver = false;
            foreach (var renderer in worldRenderers)
            {
                if (!renderer || !renderer.enabled || !renderer.gameObject.activeInHierarchy || !GeometryUtility.TestPlanesAABB(planes, renderer.bounds)) continue;
                bool river = renderer.sharedMaterials.Any(m => m && m.shader && m.shader.name == "AshenCrown/River");
                if (name == "river") { visibleRiver |= river; continue; }
                if (renderer.bounds.SqrDistance(game.Camera.transform.position) > 10000 || renderer.bounds.size.magnitude > 50) continue;
                if (name.StartsWith("village", StringComparison.Ordinal))
                {
                    for (Transform t = renderer.transform; t && t != game.World.transform; t = t.parent)
                        if (t.name.StartsWith("Hearthglen house ", StringComparison.Ordinal)) return true;
                }
                else if (name == "original-gate")
                {
                    Vector3 gate = game.World.OnGround(new Vector3(0, 0, 41), 3);
                    if (renderer.bounds.SqrDistance(gate) < 49 && renderer.bounds.max.y > gate.y + 1) return true;
                }
                else if (name == "original-ruins")
                {
                    Vector3 center = renderer.bounds.center;
                    float radius = new Vector2(center.x, center.z).magnitude;
                    if (radius > 15 && radius < 46 && !river && renderer.sharedMaterials.Any(m => m && m.shader && m.shader.name == "AshenCrown/WeatheredMasonry")) return true;
                }
                else if (name == "woodland" && renderer.bounds.size.y > 3 && renderer.sharedMaterials.Any(m => m && m.shader && m.shader.name == "AshenCrown/LivingFoliage")) return true;
            }
            if (name != "river" || !visibleRiver) return false;
            // The river mesh spans the entire valley; its broad AABB alone is not evidence
            // that water is in shot. Project points on the ORIGINAL river strip as well.
            var points = game.Content.river.points;
            for (int i = 1; i < points.Length; i++) for (int sample = 0; sample <= 8; sample++)
            {
                float t = sample / 8f;
                Vector3 p = Vector3.Lerp(points[i - 1].Position, points[i].Position, t);
                p.y = ValleyWorld.Base + (27 * (1 - (i - 1 + t) / (points.Length - 1)) + 1.8f) / 20;
                Vector3 screen = game.Camera.WorldToViewportPoint(p);
                if (screen.z > .1f && screen.z < 65 && screen.x > .12f && screen.x < .94f && screen.y > .3f && screen.y < .8f) return true;
            }
            return false;
        }

        IEnumerator ValidateCharacter(string race)
        {
            var view = game.Player.View;
            Check(view && view.Model && view.RightHand, race + " native model and weapon socket present");
            if (!view || !view.Model) yield break;
            var skins = view.Model.GetComponentsInChildren<SkinnedMeshRenderer>(true).Where(s => s.enabled && s.gameObject.activeInHierarchy).ToArray();
            Check(skins.Length > 0, race + " skinned anatomy present");
            Check(skins.All(s => s.sharedMesh && s.sharedMesh.vertexCount > 0 && s.bones.Length > 0 && s.bones.All(b => b) && ValidBounds(s.localBounds)),
                race + " skin meshes, bones and culling bounds valid");
            Check(Finite(view.Height) && view.Height >= 1.35f && view.Height <= 2.35f, race + " camera/controller height in native range");
            var controller = game.Player.GetComponent<CharacterController>();
            Check(controller && Mathf.Abs(controller.height - view.Height) < .01f, race + " controller height follows anatomy");
            int detailed = 0;
            foreach (var material in view.Model.GetComponentsInChildren<Renderer>(true).SelectMany(r => r.sharedMaterials).Distinct())
            {
                ValidateMaterial(material);
                if (material && BoundTexture(material, "_MainTex") && BoundTexture(material, "_BumpMap")) detailed++;
            }
            Check(detailed > 0, race + " anatomy has real albedo and normal detail (generated names are unrestricted)");
            var animation = view.Model.GetComponent<Animation>();
            Check(animation != null, race + " native animation player present");
            if (skins.Length == 0 || !animation) yield break;
            var principal = skins.OrderByDescending(s => s.sharedMesh ? s.sharedMesh.vertexCount : 0).First();
            var baked = new Mesh { name = "Art QA skin sample" };
            try
            {
                Sample(animation, "Idle", .1f);
                // Preserve the imported skeleton/renderer scale while baking. The default
                // scale-ignoring overload does not produce the rendered FBX pose's units.
                principal.BakeMesh(baked, true);
                Vector3[] rest = baked.vertices;
                Bounds anatomy = new Bounds();
                bool first = true, allFinite = true;
                foreach (var skin in skins)
                {
                    skin.BakeMesh(baked, true);
                    Bounds part;
                    bool valid = VertexBounds(baked.vertices, RendererToCharacter(skin, view), out part);
                    allFinite &= valid;
                    if (!valid) continue;
                    if (first) { anatomy = part; first = false; } else anatomy.Encapsulate(part);
                }
                Check(!first && allFinite && ValidBounds(anatomy) && anatomy.size.y >= .9f && anatomy.size.y <= 3.4f && anatomy.size.x < 4 && anatomy.size.z < 4,
                    race + " baked anatomy has finite metre-scale bounds: " + anatomy.size);
                Check(Mathf.Abs(anatomy.size.y - view.Height) < 1, race + " measured anatomy agrees with camera height");
                foreach (string state in Clips)
                {
                    var clip = animation[state];
                    bool valid = view.HasAnimation(state) && clip != null && clip.clip && clip.clip.legacy && Finite(clip.length) && clip.length > .01f;
                    Check(valid, race + " registered, nonempty legacy clip " + state);
                    if (!valid) { Check(false, race + " skin sample unavailable for " + state); continue; }
                    Sample(animation, state, .57f);
                    principal.BakeMesh(baked, true);
                    Vector3[] posed = baked.vertices;
                    Matrix4x4 toCharacter = RendererToCharacter(principal, view);
                    Bounds poseBounds = new Bounds();
                    bool poseValid = posed.Length == rest.Length && VertexBounds(posed, toCharacter, out poseBounds);
                    // Transform every vertex before measuring; a scaled local AABB is not
                    // a character-space AABB when the FBX hierarchy rotates or shears it.
                    Vector3 size = poseBounds.size;
                    poseValid &= Finite(size) && size.y > .2f && size.magnitude < 8;
                    Check(poseValid, race + " finite, bounded real skin deformation for " + state);
                    if (state == "Walk" || state == "Jog" || state == "Sprint" || state == "Attack")
                    {
                        float deformation = 0;
                        for (int i = 0; i < Math.Min(rest.Length, posed.Length); i += Math.Max(1, rest.Length / 512))
                            // Transform the local displacement, not two differently moved
                            // renderer origins: a rigid root move cannot pass as skinning.
                            deformation = Mathf.Max(deformation, toCharacter.MultiplyVector(posed[i] - rest[i]).magnitude);
                        Check(deformation > .002f, race + " " + state + " deforms skinned vertices, not only a rigid root");
                    }
                    // Yield in bounded small batches; never wait for a complete clip to play.
                    yield return null;
                }
            }
            finally
            {
                Destroy(baked);
                animation.Stop();
                view.Play("Idle", 1, true);
            }
        }
        static void Sample(Animation animation, string name, float progress)
        {
            animation.Stop();
            if (animation[name] == null) return;
            animation.Play(name);
            animation[name].speed = 0;
            animation[name].normalizedTime = progress;
            animation.Sample();
            animation[name].speed = 1;
        }
        static Matrix4x4 RendererToCharacter(SkinnedMeshRenderer skin, CharacterView view)
        {
            return view.transform.worldToLocalMatrix * skin.transform.localToWorldMatrix;
        }
        static bool VertexBounds(Vector3[] vertices, Matrix4x4 toSpace, out Bounds bounds)
        {
            bounds = new Bounds();
            if (vertices.Length == 0) return false;
            for (int i = 0; i < vertices.Length; i++)
            {
                Vector3 point = toSpace.MultiplyPoint3x4(vertices[i]);
                if (!Finite(vertices[i]) || !Finite(point)) return false;
                if (i == 0) bounds = new Bounds(point, Vector3.zero); else bounds.Encapsulate(point);
            }
            return ValidBounds(bounds);
        }
        bool CharacterInFrame(CharacterView view)
        {
            if (!view || !view.Model) return false;
            var planes = GeometryUtility.CalculateFrustumPlanes(game.Camera);
            var baked = new Mesh { name = "Art QA visibility sample" };
            try
            {
                foreach (var skin in view.Model.GetComponentsInChildren<SkinnedMeshRenderer>())
                {
                    if (!skin.enabled || !skin.gameObject.activeInHierarchy || !skin.sharedMesh) continue;
                    skin.BakeMesh(baked, true);
                    // Same renderer -> character conversion as anatomy acceptance, then
                    // character -> world for camera projection. Never use localBounds:
                    // those are an independently validated culling envelope, not geometry.
                    Matrix4x4 toWorld = view.transform.localToWorldMatrix * RendererToCharacter(skin, view);
                    Bounds geometry;
                    if (!VertexBounds(baked.vertices, toWorld, out geometry) || !GeometryUtility.TestPlanesAABB(planes, geometry)) continue;
                    Vector3 p = game.Camera.WorldToScreenPoint(geometry.center);
                    if (p.z > game.Camera.nearClipPlane && p.x > 444 && p.x < Screen.width * .94f && p.y > Screen.height * .15f && p.y < Screen.height * .9f) return true;
                }
                return false;
            }
            finally { Destroy(baked); }
        }

        void ValidateWorld()
        {
            var world = game.World;
            Check(world.Terrain && world.SurfaceMaterial && world.GroundPatches == 256, "original terrain collision and 256 PBR ground patches retained");
            Check(world.Terrain && world.Terrain.terrainData.terrainLayers.Length >= 3 && world.Terrain.terrainData.terrainLayers.All(l => l && l.diffuseTexture && l.normalMapTexture),
                "terrain layers retain albedo and normal textures");
            Check(world.SurfaceMaterial && world.SurfaceMaterial.shader && world.SurfaceMaterial.shader.name == "AshenCrown/ValleyGround",
                "original ValleyGround surface shader bound");
            foreach (string slot in new[] { "_Control", "_Grass", "_Earth", "_Rock", "_GrassNormal", "_EarthNormal", "_RockNormal" })
                Check(BoundTexture(world.SurfaceMaterial, slot), "ground texture binding " + slot);
            Check(RenderSettings.skybox && RenderSettings.skybox.shader && RenderSettings.skybox.shader.name == "AshenCrown/ValleySky", "original ValleySky skybox retained");
            ValidateMaterial(RenderSettings.skybox);
            Check(game.Camera.allowHDR, "native gameplay camera retains HDR");
            var meadow = world.GetComponent<MeadowDetails>();
            Check(meadow && meadow.InstanceCount > 1000, "original instanced meadow retained");
            var renderers = world.GetComponentsInChildren<Renderer>(true);
            worldRenderers = renderers;
            Check(renderers.Length > 300 && renderers.All(r => ValidBounds(r.bounds)), "whole-scene renderers have finite, nonempty bounds");
            var materials = renderers.SelectMany(r => r.sharedMaterials).Distinct().ToArray();
            foreach (var material in materials) ValidateMaterial(material);
            foreach (string shader in new[] { "WeatheredMasonry", "LivingFoliage", "River" })
                Check(materials.Any(m => m && m.shader && m.shader.name == "AshenCrown/" + shader), "original world binds shared " + shader + " shader");
            Check(world.GetComponentsInChildren<Transform>(true).Count(t => t.name.StartsWith("Hearthglen house ", StringComparison.Ordinal)) == game.Content.houses.Length,
                "all original Hearthglen house roots retained");
            Check(world.GetComponentsInChildren<Transform>(true).Any(t => t.name == "Ashen Gate pier") && world.GetComponentsInChildren<Transform>(true).Any(t => t.name == "Gate lintel"),
                "original Ashen Gate retained, rather than a replacement QA landmark");
            Check(world.GetComponentsInChildren<LODGroup>().Length > 100, "original woodland tree LODs retained");
        }

        void ValidateMaterial(Material material)
        {
            if (!material) { Check(false, "renderer has a missing material slot"); return; }
            if (!checkedMaterials.Add(material)) return;
            materialCount++;
            var shader = material.shader;
            string label = material.name + " [" + (shader ? shader.name : "missing shader") + "]";
            Check(shader && shader.isSupported && shader.name != "Hidden/InternalErrorShader" && material.passCount > 0, "supported material " + label);
            bool sane = true;
            foreach (string property in new[] { "_Color", "_BaseColor" })
                if (material.HasProperty(property)) { Color color = material.GetColor(property); sane &= Finite(color.r) && Finite(color.g) && Finite(color.b) && Finite(color.a); }
            foreach (string property in new[] { "_BumpScale", "_Glossiness", "_GlossMapScale", "_Metallic", "_Smoothness", "_Wind", "_Transmission", "_Relief", "_Masonry" })
                if (material.HasProperty(property)) sane &= Finite(material.GetFloat(property));
            foreach (string property in material.GetTexturePropertyNames())
            {
                Texture texture = material.GetTexture(property);
                if (texture) sane &= texture.width > 0 && texture.height > 0;
                sane &= Finite(material.GetTextureScale(property)) && Finite(material.GetTextureOffset(property));
            }
            Check(sane, "finite texture/tint binding or procedural/solid fallback " + label);
            bool normalBound = BoundTexture(material, "_BumpMap");
            bool standard = shader && (shader.name == "Standard" || shader.name == "Standard (Specular setup)");
            Check(!standard || (normalBound == material.IsKeywordEnabled("_NORMALMAP")), "normal texture/variant contract " + label);
            if (shader && shader.name == "AshenCrown/WeatheredMasonry")
                Check(BoundTexture(material, "_MainTex") && normalBound && BoundTexture(material, "_Mask"), "masonry albedo/normal/surface bindings " + label);
            else if (material.HasProperty("_MainTex") && !BoundTexture(material, "_MainTex"))
                Warn("Solid or procedural albedo fallback accepted: " + label);
        }
        static bool BoundTexture(Material m, string property)
        {
            return m && m.HasProperty(property) && m.GetTexture(property) && m.GetTexture(property).width > 1 && m.GetTexture(property).height > 1;
        }

        IEnumerator Capture(string name, bool creation)
        {
            // Read the final framebuffer, including the native post-processing, only after rendering.
            yield return new WaitForEndOfFrame();
            var frame = new Texture2D(Screen.width, Screen.height, TextureFormat.RGB24, false);
            try
            {
                frame.ReadPixels(new Rect(0, 0, Screen.width, Screen.height), 0, 0, false);
                frame.Apply(false, false);
                Color32[] pixels = frame.GetPixels32();
                int samples = 0, black = 0, magenta = 0;
                int[] histogram = new int[256];
                double sum = 0, squares = 0;
                int stride = Mathf.Max(4, Math.Min(Screen.width, Screen.height) / 120);
                // HUD-free interior, expressed in framebuffer coordinates (bottom-left origin).
                int x0 = creation ? 444 : Mathf.RoundToInt(Screen.width * .12f);
                int x1 = Mathf.RoundToInt(Screen.width * .94f);
                int y0 = Mathf.RoundToInt(Screen.height * .16f), y1 = Mathf.RoundToInt(Screen.height * .80f);
                int[] cellCount = new int[48], cellBlack = new int[48], cellMagenta = new int[48];
                for (int y = y0; y < y1; y += stride) for (int x = x0; x < x1; x += stride)
                {
                    float top = Screen.height - 1 - y;
                    // Exclude actual HUD panels, objective, interaction text and notification.
                    if (!creation && (top < 140 || (x > Screen.width / 2f - 255 && x < Screen.width / 2f + 255 && top >= Screen.height * .72f && top < Screen.height * .72f + 48))) continue;
                    Color32 c = pixels[y * Screen.width + x];
                    double luma = (.2126 * c.r + .7152 * c.g + .0722 * c.b) / 255;
                    sum += luma; squares += luma * luma; samples++;
                    histogram[Mathf.Clamp((int)(luma * 255), 0, 255)]++;
                    int cell = Math.Min(5, (y - y0) * 6 / Math.Max(1, y1 - y0)) * 8 + Math.Min(7, (x - x0) * 8 / Math.Max(1, x1 - x0));
                    cellCount[cell]++;
                    if (c.r <= 2 && c.g <= 2 && c.b <= 2) { black++; cellBlack[cell]++; }
                    if (c.r >= 180 && c.b >= 180 && c.g <= 60) { magenta++; cellMagenta[cell]++; }
                }
                double mean = samples > 0 ? sum / samples : 0;
                double variance = samples > 0 ? squares / samples - mean * mean : 0;
                float blackFraction = samples > 0 ? black / (float)samples : 1;
                float magentaFraction = samples > 0 ? magenta / (float)samples : 1;
                float blackRegion = 0, magentaRegion = 0;
                for (int i = 0; i < cellCount.Length; i++)
                {
                    if (cellCount[i] < 30 || cellCount[i] < samples * .012f) continue;
                    blackRegion = Mathf.Max(blackRegion, cellBlack[i] / (float)cellCount[i]);
                    magentaRegion = Mathf.Max(magentaRegion, cellMagenta[i] / (float)cellCount[i]);
                }
                float range = Percentile(histogram, samples, .95f) - Percentile(histogram, samples, .05f);
                Check(samples >= 300 && variance > .00018 && range > .035f, name + " nonblank HUD-free rendered image (variance=" + variance.ToString("F6") + ")");
                // Intentionally tolerate deep dark-fantasy shadows and isolated black pupils.
                Check(blackFraction < .48f && blackRegion < .97f, name + " no excessive pure-black scene/region (fraction=" + blackFraction.ToString("F3") + ")");
                Check(magentaFraction < .012f && magentaRegion < .30f, name + " no missing-shader magenta scene/region (fraction=" + magentaFraction.ToString("F3") + ")");
                byte[] png = frame.EncodeToPNG();
                string file = Path.Combine(output, name + ".png");
                File.WriteAllBytes(file, png);
                Check(png != null && png.Length > 2048 && new FileInfo(file).Length == png.Length, name + " real framebuffer PNG written");
                lock (reportLock) captures.Add(new CaptureResult { name = name, file = name + ".png", width = Screen.width, height = Screen.height, samples = samples,
                    mean = mean, variance = variance, luminanceRange = range, blackFraction = blackFraction, magentaFraction = magentaFraction,
                    largestBlackCell = blackRegion, largestMagentaCell = magentaRegion, hudFreeRect = new Rect(x0, y0, x1 - x0, y1 - y0),
                    playerPosition = game.Player.transform.position, cameraPosition = game.Camera.transform.position, cinematic = cinematic && cinematic.Cinematic });
            }
            finally { Destroy(frame); }
            yield return null;
        }
        static float Percentile(int[] histogram, int count, float fraction)
        {
            int total = 0, target = Mathf.CeilToInt(count * fraction);
            for (int i = 0; i < histogram.Length; i++) { total += histogram[i]; if (total >= target) return i / 255f; }
            return 0;
        }

        void Finish(int exitCode)
        {
            if (Interlocked.CompareExchange(ref finished, 1, 0) != 0) return;
            watchdog?.Dispose();
            Application.logMessageReceived -= OnLog;
            if (game) game.SuppressSaves = true;
            if (cinematic && originalQuality != cinematic.Cinematic) cinematic.Toggle(false);
            Report report;
            lock (reportLock) report = MakeReport(exitCode);
            string json = JsonUtility.ToJson(report, true);
            try { File.WriteAllText(Path.Combine(output, "art-qa.json"), json); }
            catch (Exception e) { exitCode = 2; report.failures = report.failures.Concat(new[] { "Cannot write art-qa.json: " + e.Message }).ToArray(); report.exitCode = exitCode; report.passed = false; json = JsonUtility.ToJson(report, true); }
            Debug.Log((exitCode == 0 ? "ASHEN_ART_QA_OK " : "ASHEN_ART_QA_FAILED ") + json);
            Application.Quit(exitCode);
        }
        void Timeout(object unused)
        {
            if (Interlocked.CompareExchange(ref finished, 1, 0) != 0) return;
            // JsonUtility.ToJson supports background threads; this DTO contains no Unity objects.
            Report report;
            lock (reportLock)
            {
                checks++;
                failures.Add("Realtime watchdog exceeded 88 seconds during " + stage);
                report = MakeReport(3);
            }
            string json = JsonUtility.ToJson(report, true);
            try { File.WriteAllText(Path.Combine(output, "art-qa.json"), json); } catch { }
            Console.Error.WriteLine("ASHEN_ART_QA_TIMEOUT " + json);
            Environment.Exit(3); // Works even if Unity's main/render thread is blocked.
        }
        Report MakeReport(int exitCode)
        {
            return new Report { passed = exitCode == 0 && failures.Count == 0, exitCode = exitCode, checks = checks, failures = failures.ToArray(), warnings = warnings.ToArray(),
                captures = captures.ToArray(), captureCount = captures.Count, materials = materialCount, runtimeErrors = runtimeErrors, gpu = gpu, output = output,
                elapsedSeconds = clock.Elapsed.TotalSeconds, deadlineSeconds = DeadlineMilliseconds / 1000, stage = stage };
        }
        void OnApplicationQuit()
        {
            if (Volatile.Read(ref finished) != 0) return;
            Check(false, "player quit before art acceptance completed");
            Finish(2);
            Environment.Exit(2);
        }
        void OnDestroy() { Application.logMessageReceived -= OnLog; watchdog?.Dispose(); }
        static string Value(string[] args, string key) { int i = Array.IndexOf(args, key); return i >= 0 && i + 1 < args.Length && !args[i + 1].StartsWith("-") ? args[i + 1] : null; }
        static bool Finite(float n) { return !float.IsNaN(n) && !float.IsInfinity(n); }
        static bool Finite(Vector2 v) { return Finite(v.x) && Finite(v.y); }
        static bool Finite(Vector3 v) { return Finite(v.x) && Finite(v.y) && Finite(v.z); }
        static bool ValidBounds(Bounds b) { return Finite(b.center) && Finite(b.size) && b.size.x >= 0 && b.size.y >= 0 && b.size.z >= 0 && b.size.sqrMagnitude > .000001f; }
        [Serializable] sealed class Report
        {
            public bool passed;
            public int exitCode, checks, captureCount, materials, runtimeErrors, deadlineSeconds;
            public string gpu, output, stage;
            public double elapsedSeconds;
            public string[] failures, warnings;
            public CaptureResult[] captures;
        }
        [Serializable] sealed class CaptureResult
        {
            public string name, file;
            public int width, height, samples;
            public double mean, variance;
            public float luminanceRange, blackFraction, magentaFraction, largestBlackCell, largestMagentaCell;
            public Rect hudFreeRect;
            public Vector3 playerPosition, cameraPosition;
            public bool cinematic;
        }
    }
}
