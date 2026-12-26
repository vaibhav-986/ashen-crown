using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace AshenCrown.Editor
{
    // Read-only acceptance. Run after the parent prepares/imports the other art agents' work.
    // No scene creation, asset reimport, material generation, build or graphics device required.
    public static class ArtValidation
    {
        static readonly string[] RequiredShaders = { "WeatheredMasonry", "ValleyGround", "LivingFoliage", "ValleySky", "River", "Cinematic" };
        static readonly List<string> failures = new List<string>();
        static readonly List<string> warnings = new List<string>();
        static int checks, meshPairs, shaderCount;

        public static void Run()
        {
            checks = meshPairs = shaderCount = 0;
            failures.Clear(); warnings.Clear();
            string output = null;
            try
            {
                string requested = Value(Environment.GetCommandLineArgs(), "-qaOutput");
                if (!string.IsNullOrWhiteSpace(requested))
                {
                    string candidate = Path.GetFullPath(requested);
                    if (File.Exists(candidate) || (Directory.Exists(candidate) && Directory.EnumerateFileSystemEntries(candidate).Any()))
                        throw new IOException("ArtValidation -qaOutput must be new or empty; existing evidence is never overwritten.");
                    Directory.CreateDirectory(candidate);
                    output = candidate;
                }
                ValidateShaders();
                // Original world tree seeds: both species and both LODs. No new world required.
                for (int seed = 510; seed <= 513; seed++)
                    foreach (bool distant in new[] { false, true })
                    {
                        int capturedSeed = seed;
                        bool pine = seed > 511, capturedDistant = distant;
                        MeshPair("tree " + seed + (distant ? " distant" : " close"), () => Art.Tree(capturedSeed, pine, capturedDistant),
                            bounds => bounds.size.y > 3 && bounds.size.y < 20 && bounds.size.x > 1 && bounds.size.x < 20 && bounds.size.z > 1 && bounds.size.z < 20);
                    }
                for (int seed = 30; seed <= 33; seed++)
                {
                    int captured = seed;
                    MeshPair("rock " + seed, () => Art.Rock(captured), bounds => bounds.size.magnitude > 1 && bounds.size.magnitude < 6);
                }
                ValidateRoofIfReady();
            }
            catch (Exception e) { Check(false, "validator exception: " + e); }
            var report = new Report { passed = failures.Count == 0, checks = checks, meshPairs = meshPairs, resourceShaders = shaderCount,
                failures = failures.ToArray(), warnings = warnings.ToArray(), graphicsSupportDeferred = SystemInfo.graphicsDeviceType == GraphicsDeviceType.Null };
            string json = JsonUtility.ToJson(report, true);
            if (output != null)
            {
                try { File.WriteAllText(Path.Combine(output, "art-validation.json"), json); }
                catch (Exception e)
                {
                    Check(false, "cannot write art-validation.json: " + e.Message);
                    report.passed = false; report.checks = checks; report.failures = failures.ToArray();
                    json = JsonUtility.ToJson(report, true);
                }
            }
            Debug.Log((report.passed ? "ASHEN_ART_VALIDATION_OK " : "ASHEN_ART_VALIDATION_FAILED ") + json);
            // Throw rather than EditorApplication.Exit: this method can be integrated in a build
            // pipeline. Unity -batchmode -executeMethod turns the exception into a nonzero exit.
            if (!report.passed) throw new InvalidOperationException("Art acceptance failed (" + failures.Count + " failures): " + string.Join("; ", failures));
        }

        static void Check(bool condition, string description)
        {
            checks++;
            if (!condition) failures.Add(description);
            Debug.Log((condition ? "ART_VALIDATION_PASS " : "ART_VALIDATION_FAIL ") + description);
        }
        static void ValidateShaders()
        {
            string[] paths = AssetDatabase.FindAssets("t:Shader", new[] { "Assets/Resources" }).Select(AssetDatabase.GUIDToAssetPath).OrderBy(p => p, StringComparer.Ordinal).ToArray();
            foreach (string name in RequiredShaders)
            {
                string path = "Assets/Resources/Shaders/" + name + ".shader";
                var shader = AssetDatabase.LoadAssetAtPath<Shader>(path);
                Check(shader != null && shader.name != "Hidden/InternalErrorShader", "required resource shader imported: " + name);
            }
            bool graphics = SystemInfo.graphicsDeviceType != GraphicsDeviceType.Null;
            if (!graphics) warnings.Add("Shader.isSupported and compiled GPU variants require the runtime -ashenArtQa pass; -nographics validates import diagnostics only.");
            foreach (string path in paths)
            {
                var shader = AssetDatabase.LoadAssetAtPath<Shader>(path);
                shaderCount++;
                if (!shader) { Check(false, "cannot load resource shader: " + path); continue; }
                var messages = ShaderUtil.GetShaderMessages(shader);
                // Do not ask Shader.isSupported on NullGfx: false there is not an import error.
                string[] errors = messages.Where(m => m.severity.ToString() == "Error").Select(m => m.message + " (" + m.file + ":" + m.line + ")").ToArray();
                Check(errors.Length == 0, "no shader import errors: " + path + (errors.Length == 0 ? "" : "\n" + string.Join("\n", errors)));
                foreach (var message in messages.Where(m => m.severity.ToString() == "Warning")) warnings.Add(path + ": " + message.message);
                if (graphics) Check(shader.isSupported, "resource shader supported on editor device: " + shader.name);
            }
        }

        // Reflection makes this optional validator independent of an in-flight ArchitectureKit.cs.
        // The kit's public signature, if present, is tested exactly; no silent alternative roof API.
        static void ValidateRoofIfReady()
        {
            Type kit = typeof(Art).Assembly.GetType("AshenCrown.ArchitectureKit", false);
            if (kit == null) { warnings.Add("ArchitectureKit is not available yet; optional roof validation deferred."); return; }
            MethodInfo roof = kit.GetMethod("Roof", BindingFlags.Public | BindingFlags.Static, null,
                new[] { typeof(float), typeof(float), typeof(float), typeof(int) }, null);
            if (roof == null) { warnings.Add("ArchitectureKit.Roof is not available yet; optional roof validation deferred."); return; }
            Check(roof.ReturnType == typeof(Mesh), "ArchitectureKit.Roof(float width, float depth, float height, int seed) returns Mesh");
            if (roof.ReturnType != typeof(Mesh)) return;
            RoofPair(roof, 5.65f, 6.7f, 1.8f, 541);
            RoofPair(roof, 8.65f, 12.7f, 3, 22);
            RoofPair(roof, .5f, .5f, .15f, 0);
        }
        static void RoofPair(MethodInfo roof, float width, float depth, float height, int seed)
        {
            MeshPair("roof " + seed, () => (Mesh)roof.Invoke(null, new object[] { width, depth, height, seed }), bounds =>
                Mathf.Abs(bounds.size.x - width) < .6f && Mathf.Abs(bounds.size.z - depth) < .4f &&
                bounds.min.y >= -.3f && bounds.max.y >= height && bounds.max.y < height + .4f);
        }

        // Each successful pair contributes exactly eight checks. Compare the complete arrays,
        // including topology, rather than a lossy bounds-only checksum or randomized sampling.
        static void MeshPair(string name, Func<Mesh> generate, Func<Bounds, bool> expectedBounds)
        {
            Mesh a = null, b = null;
            try
            {
                a = generate(); b = generate(); meshPairs++;
                Check(a && b && a.isReadable && b.isReadable && a.vertexCount > 0 && b.vertexCount > 0, name + " produces two readable, nonempty meshes");
                if (!a || !b || !a.isReadable || !b.isReadable || a.vertexCount == 0 || b.vertexCount == 0) return;
                Vector3[] vertices = a.vertices, otherVertices = b.vertices, normals = a.normals, otherNormals = b.normals;
                Vector2[] uv = a.uv, otherUv = b.uv;
                Check(vertices.All(Finite), name + " all vertices finite");
                Check(normals.Length == vertices.Length && normals.All(Finite), name + " complete, finite normals");
                Check(uv.Length == vertices.Length && uv.All(Finite), name + " complete, finite UV0");
                Bounds bounds = a.bounds;
                bool contains = ValidBounds(bounds) && expectedBounds(bounds);
                // A tiny tolerance accommodates floating point RecalculateBounds roundoff.
                Vector3 min = bounds.min - Vector3.one * .0001f, max = bounds.max + Vector3.one * .0001f;
                contains &= vertices.All(v => v.x >= min.x && v.x <= max.x && v.y >= min.y && v.y <= max.y && v.z >= min.z && v.z <= max.z);
                Check(contains, name + " finite, metre-scale bounds contain every vertex");
                bool topology = a.subMeshCount > 0;
                bool deterministicTopology = a.subMeshCount == b.subMeshCount;
                for (int sub = 0; sub < a.subMeshCount; sub++)
                {
                    int[] triangles = a.GetTriangles(sub);
                    topology &= triangles.Length > 0 && triangles.Length % 3 == 0 && triangles.All(i => i >= 0 && i < vertices.Length);
                    deterministicTopology &= sub < b.subMeshCount && triangles.SequenceEqual(b.GetTriangles(sub));
                }
                Check(topology, name + " nonempty triangle submeshes with valid indices");
                Check(Equal(vertices, otherVertices) && Equal(normals, otherNormals) && Equal(uv, otherUv) && deterministicTopology,
                    name + " identical seed reproduces every vertex/normal/UV/index");
                Check(bounds.center.Equals(b.bounds.center) && bounds.size.Equals(b.bounds.size), name + " deterministic mesh bounds");
            }
            catch (Exception e)
            {
                var invocation = e as TargetInvocationException;
                Check(false, name + " generation/inspection failed: " + (invocation?.InnerException ?? e));
            }
            finally
            {
                if (a) UnityEngine.Object.DestroyImmediate(a);
                if (b && b != a) UnityEngine.Object.DestroyImmediate(b);
            }
        }
        static bool Equal(Vector3[] a, Vector3[] b)
        {
            if (a.Length != b.Length) return false;
            for (int i = 0; i < a.Length; i++) if (!a[i].Equals(b[i])) return false;
            return true;
        }
        static bool Equal(Vector2[] a, Vector2[] b)
        {
            if (a.Length != b.Length) return false;
            for (int i = 0; i < a.Length; i++) if (!a[i].Equals(b[i])) return false;
            return true;
        }
        static bool Finite(float n) { return !float.IsNaN(n) && !float.IsInfinity(n); }
        static bool Finite(Vector2 v) { return Finite(v.x) && Finite(v.y); }
        static bool Finite(Vector3 v) { return Finite(v.x) && Finite(v.y) && Finite(v.z); }
        static bool ValidBounds(Bounds b) { return Finite(b.center) && Finite(b.size) && b.size.x >= 0 && b.size.y >= 0 && b.size.z >= 0 && b.size.sqrMagnitude > .000001f; }
        static string Value(string[] args, string key) { int i = Array.IndexOf(args, key); return i >= 0 && i + 1 < args.Length && !args[i + 1].StartsWith("-") ? args[i + 1] : null; }
        [Serializable] sealed class Report
        {
            public bool passed, graphicsSupportDeferred;
            public int checks, meshPairs, resourceShaders;
            public string[] failures, warnings;
        }
    }
}
