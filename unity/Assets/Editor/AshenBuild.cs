using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace AshenCrown.Editor
{
    public sealed class AshenAssetImporter : AssetPostprocessor
    {
        void OnPreprocessModel()
        {
            if(!assetPath.Contains("/Resources/Characters/"))return;
            var importer=(ModelImporter)assetImporter;
            importer.animationType=ModelImporterAnimationType.Legacy;
            importer.importAnimation=true;
            importer.importCameras=false;importer.importLights=false;
            importer.materialImportMode=ModelImporterMaterialImportMode.ImportStandard;
            importer.importBlendShapes=false;importer.importConstraints=false;
            importer.meshCompression=ModelImporterMeshCompression.Medium;
            importer.optimizeMeshPolygons=true;importer.optimizeMeshVertices=true;
            importer.isReadable=false;
        }
        void OnPreprocessTexture()
        {
            var importer=(TextureImporter)assetImporter;
            importer.maxTextureSize=2048;importer.textureCompression=TextureImporterCompression.CompressedHQ;importer.anisoLevel=12;importer.mipmapEnabled=true;
            importer.wrapMode=TextureWrapMode.Repeat;
            if(assetPath.Contains("_nor_gl")){importer.textureType=TextureImporterType.NormalMap;importer.flipGreenChannel=false;}
            if(assetPath.Contains("_rough")||assetPath.Contains("_mask"))importer.sRGBTexture=false;
            if(assetPath.Contains("_surface"))importer.alphaSource=TextureImporterAlphaSource.FromInput;
            if(assetPath.EndsWith("grass_blades.png")){importer.alphaIsTransparency=true;importer.mipmapEnabled=true;importer.isReadable=true;}
        }
    }
    public static class AshenBuild
    {
        const string ScenePath="Assets/Scenes/AshenCrown.unity";
        [MenuItem("Ashen Crown/Build Windows")]
        public static void ValidateAndBuild()
        {
            Directory.CreateDirectory("Assets/Scenes");
            if(!File.Exists(ScenePath))
            {
                var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
                EditorSceneManager.SaveScene(scene,ScenePath);
                EditorSceneManager.CloseScene(scene,true);
            }
            EditorBuildSettings.scenes=new[]{new EditorBuildSettingsScene(ScenePath,true)};
            PlayerSettings.productName="Ashen Crown · The Unbroken Dawn";
            PlayerSettings.companyName="Ashen Crown Local";
            PlayerSettings.defaultScreenWidth=1600;PlayerSettings.defaultScreenHeight=900;
            PlayerSettings.fullScreenMode=FullScreenMode.Windowed;
            PlayerSettings.resizableWindow=true;PlayerSettings.runInBackground=false;
            PlayerSettings.colorSpace=ColorSpace.Linear;
            PlayerSettings.SetScriptingBackend(NamedBuildTarget.Standalone,ScriptingImplementation.Mono2x);
            PlayerSettings.allowUnsafeCode=false;
            PlayerSettings.usePlayerLog=true;
            EnsureImportSettings();
            GraphicsAssets.Prepare();
            ArtValidation.Run();
            ValidateAssets();
            MotionValidation.PrepareClips();
            MotionValidation.Run();
            string root=Directory.GetParent(Application.dataPath).Parent.FullName;
            var args=Environment.GetCommandLineArgs();int outputArg=Array.IndexOf(args,"-ashenBuildOutput");
            string build=outputArg>=0&&outputArg+1<args.Length?Path.GetFullPath(args[outputArg+1]):Path.Combine(root,"Builds","AshenCrownAtmospheric","AshenCrown.exe");
            Directory.CreateDirectory(Path.GetDirectoryName(build));
            var report=BuildPipeline.BuildPlayer(new BuildPlayerOptions { scenes=new[]{ScenePath},locationPathName=build,target=BuildTarget.StandaloneWindows64,options=BuildOptions.None });
            var summary=report.summary;
            Debug.Log($"ASHEN_BUILD_RESULT {summary.result} errors={summary.totalErrors} warnings={summary.totalWarnings} size={summary.totalSize} output={build}");
            if(summary.result!=BuildResult.Succeeded)throw new Exception("Ashen Crown Windows build failed: "+summary.result);
        }
        public static void ValidateOnly()
        {
            ValidateAssets();
            Debug.Log("ASHEN_VALIDATION_OK");
        }
        static void EnsureImportSettings()
        {
            const string grass="Assets/Resources/Textures/grass_blades.png";
            var importer=AssetImporter.GetAtPath(grass) as TextureImporter;
            if(importer && !importer.isReadable)
            {
                importer.isReadable=true;importer.alphaIsTransparency=true;importer.mipmapEnabled=true;
                importer.SaveAndReimport();
            }
        }
        static void ValidateAssets()
        {
            var content=ValleyContent.Load();
            if(content.races?.Length!=6)throw new Exception("Expected six bloodlines");
            if(content.weapons?.Length<10)throw new Exception("Expected ten weapons");
            if(content.houses?.Length<15||content.waystones?.Length<9)throw new Exception("Valley content export is incomplete");
            foreach(var race in content.races)
            {
                var model=Resources.Load<GameObject>("Characters/"+race.id);
                if(!model)throw new Exception("Missing character model: "+race.id);
                if(model.GetComponentsInChildren<SkinnedMeshRenderer>(true).Length==0)throw new Exception(race.id+" has no skinned anatomy");
                var clips=AssetDatabase.LoadAllAssetsAtPath(AssetDatabase.GetAssetPath(model)).OfType<AnimationClip>().Where(c=>!c.name.StartsWith("__preview__")).ToArray();
                if(clips.Length<5)throw new Exception(race.id+" has only "+clips.Length+" animation clips");
                Debug.Log($"CHARACTER_VALIDATED {race.id} meshes={model.GetComponentsInChildren<Renderer>(true).Length} clips={string.Join(",",clips.Select(c=>c.name))}");
            }
            foreach(var texture in new[]{"grass_diff","grass_nor_gl","earth_diff","rock_diff","fabric","scales","grass_blades"})if(!Resources.Load<Texture2D>("Textures/"+texture))throw new Exception("Missing texture: "+texture);
        }
    }
}
