using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Rendering;
using UnityEngine;

namespace AshenCrown.Editor
{
    public static class GraphicsAssets
    {
        public static void Prepare()
        {
            // Runtime-only terrain used to lose its Standard shader in standalone builds.
            // Resources keeps authored shaders; explicit inclusion keeps terrain dependencies.
            var settings = new SerializedObject(AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/GraphicsSettings.asset")[0]);
            var shaders = settings.FindProperty("m_AlwaysIncludedShaders");
            var instancing=settings.FindProperty("m_InstancingStripping");
            int keep=Array.FindIndex(instancing.enumNames,n=>n.Replace(" ","").Equals("KeepAll",StringComparison.OrdinalIgnoreCase));
            if(keep<0)throw new InvalidOperationException("Cannot retain runtime instancing variants in this Unity version.");
            instancing.enumValueIndex=keep;
            foreach (string name in new[] { "Nature/Terrain/Standard", "Hidden/TerrainEngine/Splatmap/Standard-AddPass", "Hidden/TerrainEngine/Splatmap/Standard-Base", "Hidden/TerrainEngine/Details/BillboardWavingDoublePass", "Hidden/TerrainEngine/Details/WavingDoublePass", "Standard" })
            {
                var shader = Shader.Find(name);
                if (!shader) throw new InvalidOperationException("Required native shader not found: " + name);
                bool included = false;
                for (int i = 0; i < shaders.arraySize; i++) if (shaders.GetArrayElementAtIndex(i).objectReferenceValue == shader) included = true;
                if (!included) { int i = shaders.arraySize; shaders.InsertArrayElementAtIndex(i); shaders.GetArrayElementAtIndex(i).objectReferenceValue = shader; }
            }
            settings.ApplyModifiedPropertiesWithoutUndo();
            foreach (var name in new[] { "grass", "earth", "rock" }) PackSurface(name);
            foreach (string file in new[] { "Cinematic", "ValleySky", "LivingFoliage", "River", "ValleyGround", "WeatheredMasonry" })
            {
                var shader = Resources.Load<Shader>("Shaders/" + file);
                if (!shader) throw new InvalidOperationException("Missing graphics shader: " + file);
                foreach(var message in ShaderUtil.GetShaderMessages(shader))Debug.Log("GRAPHICS_SHADER_DIAGNOSTIC "+file+":"+message.line+" "+message.message);
                if (ShaderUtil.ShaderHasError(shader)) throw new InvalidOperationException("Graphics shader failed validation: " + file);
            }
            AssetDatabase.SaveAssets();
            Debug.Log("ASHEN_GRAPHICS_ASSETS_OK terrain shaders retained, linear roughness packed into smoothness");
        }
        static void PackSurface(string name)
        {
            string root = "Assets/Resources/Textures/", albedoPath = root + name + "_diff.jpg", roughPath = root + name + "_rough.jpg";
            var ai = (TextureImporter)AssetImporter.GetAtPath(albedoPath);
            // Reuse deterministic packed textures when their source maps have not changed.
            string surfacePath=root+name+"_surface.png",maskPath=root+name+"_mask.png";
            DateTime newest=File.GetLastWriteTimeUtc(albedoPath)>File.GetLastWriteTimeUtc(roughPath)?File.GetLastWriteTimeUtc(albedoPath):File.GetLastWriteTimeUtc(roughPath);
            if(File.Exists(surfacePath)&&File.Exists(maskPath)&&File.GetLastWriteTimeUtc(surfacePath)>=newest&&File.GetLastWriteTimeUtc(maskPath)>=newest)return;
            var ri = (TextureImporter)AssetImporter.GetAtPath(roughPath);
            if (!ai || !ri) throw new InvalidOperationException("Missing PBR sources: " + name);
            bool wasA = ai.isReadable, wasR = ri.isReadable;
            Texture2D surface = null, mask = null;
            try
            {
                ai.isReadable = true; ai.SaveAndReimport();
                ri.isReadable = true; ri.sRGBTexture = false; ri.SaveAndReimport();
                var a = AssetDatabase.LoadAssetAtPath<Texture2D>(albedoPath);
                var r = AssetDatabase.LoadAssetAtPath<Texture2D>(roughPath);
                if (a.width != r.width || a.height != r.height) throw new InvalidOperationException("PBR texture sizes differ: " + name);
                var colors = a.GetPixels32(); var roughness = r.GetPixels32(); var masks = new Color32[colors.Length];
                for (int i = 0; i < colors.Length; i++) { byte smooth = (byte)(255 - roughness[i].r); colors[i].a = smooth; masks[i] = new Color32(0,0,0,smooth); }
                surface = new Texture2D(a.width,a.height,TextureFormat.RGBA32,false);
                mask = new Texture2D(a.width,a.height,TextureFormat.RGBA32,false,true);
                surface.SetPixels32(colors); surface.Apply(); mask.SetPixels32(masks); mask.Apply();
                File.WriteAllBytes(root + name + "_surface.png", surface.EncodeToPNG());
                File.WriteAllBytes(root + name + "_mask.png", mask.EncodeToPNG());
                AssetDatabase.ImportAsset(root + name + "_surface.png",ImportAssetOptions.ForceUpdate);
                AssetDatabase.ImportAsset(root + name + "_mask.png",ImportAssetOptions.ForceUpdate);
            }
            finally
            {
                if (surface) UnityEngine.Object.DestroyImmediate(surface);
                if (mask) UnityEngine.Object.DestroyImmediate(mask);
                ai.isReadable = wasA; ai.SaveAndReimport(); ri.isReadable = wasR; ri.SaveAndReimport();
            }
        }
    }
}
