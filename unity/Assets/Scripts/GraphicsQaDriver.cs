using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.Rendering;

namespace AshenCrown
{
    public sealed class GraphicsQaDriver : MonoBehaviour
    {
        readonly List<string> failures=new List<string>();
        string output;
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void Install()
        {
            var args=Environment.GetCommandLineArgs();if(!args.Contains("-ashenGraphicsQa"))return;
            Application.runInBackground=true;
            string path=Value(args,"-qaOutput")??Path.Combine(Application.temporaryCachePath,"AshenGraphicsQA");
            PilgrimageSave.UseQaDirectory(Path.Combine(path,"isolated-save"));
            new GameObject("Native Graphics QA").AddComponent<GraphicsQaDriver>();
        }
        void Check(bool condition,string message){if(!condition)failures.Add(message);Debug.Log((condition?"GRAPHICS_QA_PASS ":"GRAPHICS_QA_FAIL ")+message);}
        IEnumerator Watchdog(){yield return new WaitForSecondsRealtime(180);Debug.LogError("GRAPHICS_QA_TIMEOUT");Application.Quit(3);}
        IEnumerator Capture(string name)
        {
            // Pause only the simulation, not rendering. Clouds, HDR and lighting remain real.
            for(int i=0;i<35;i++)yield return null;
            yield return new WaitForEndOfFrame();
            var frame=new Texture2D(Screen.width,Screen.height,TextureFormat.RGB24,false);
            try
            {
                frame.ReadPixels(new Rect(0,0,Screen.width,Screen.height),0,0);frame.Apply();
                double sum=0,squares=0;int count=0;
                for(int y=Screen.height/5;y<Screen.height*7/10;y+=12)for(int x=Screen.width/5;x<Screen.width*4/5;x+=12)
                {
                    Color c=frame.GetPixel(x,y);double l=.2126*c.r+.7152*c.g+.0722*c.b;sum+=l;squares+=l*l;count++;
                }
                double variance=squares/count-(sum/count)*(sum/count);
                Check(variance>.002,"nonblank rendered scene "+name+" (variance="+variance.ToString("F5")+")");
                File.WriteAllBytes(Path.Combine(output,name+".png"),frame.EncodeToPNG());
            }
            finally { Destroy(frame); }
            yield return null;
        }
        IEnumerator Start()
        {
            StartCoroutine(Watchdog());while(!AshenGame.Instance)yield return null;
            output=Value(Environment.GetCommandLineArgs(),"-qaOutput")??Path.Combine(Application.temporaryCachePath,"AshenGraphicsQA");Directory.CreateDirectory(output);
            var game=AshenGame.Instance;game.SuppressSaves=true;game.NewJourney();game.SelectBloodline("human");game.CameraRig.TestOrbit=true;
            var cinematic=game.Camera.GetComponent<CinematicRenderer>();
            Check(cinematic&&cinematic.Available,"cinematic shader present and supported");
            bool originalQuality=cinematic&&cinematic.Cinematic;
            if(cinematic&&!cinematic.Cinematic)cinematic.Toggle(false);
            yield return Capture("character");
            game.BeginPlaying();var player=game.Player;player.TestInput=Vector2.zero;player.TestWalk=false;player.TestSprint=false;
            foreach(var enemy in game.Enemies)enemy.enabled=false;
            Check(game.World.SurfaceMaterial&&game.World.SurfaceMaterial.shader.name=="AshenCrown/ValleyGround"&&game.World.GroundPatches==256,"physically lit terrain surface and 256 ground patches loaded");
            Check(game.World.Terrain.terrainData.terrainLayers.All(l=>l.diffuseTexture&&l.normalMapTexture),"all terrain albedo and normal textures loaded");
            Check(RenderSettings.skybox&&RenderSettings.skybox.shader.name=="AshenCrown/ValleySky","cloud sky loaded");
            Check(game.World.GetComponent<MeadowDetails>().InstanceCount>1000,"instanced meadow detail generated");
            Check(game.Camera.allowHDR,"HDR gameplay camera enabled");
            player.Teleport(game.World.OnGround(new Vector3(0,0,100),.06f));game.CameraRig.Yaw=180;game.CameraRig.Pitch=16;game.CameraRig.Distance=4.8f;game.CameraRig.ResetPosition();
            yield return Capture("village");
            player.Teleport(game.World.OnGround(new Vector3(-32,0,53),.06f));game.CameraRig.Yaw=270;game.CameraRig.Pitch=24;game.CameraRig.ResetPosition();
            yield return Capture("river");
            player.Teleport(game.World.OnGround(new Vector3(21,0,135),.06f));game.CameraRig.Yaw=110;game.CameraRig.Pitch=15;game.CameraRig.ResetPosition();
            yield return Capture("woodland");
            player.Teleport(game.World.OnGround(new Vector3(10,0,20),.06f));game.CameraRig.Yaw=207;game.CameraRig.Pitch=12;game.CameraRig.ResetPosition();
            yield return Capture("ashen-ring");
            float movedFrom=player.transform.position.z;player.TestInput=Vector2.up;
            yield return new WaitForSecondsRealtime(.8f);player.TestInput=Vector2.zero;
            Check(Mathf.Abs(player.transform.position.z-movedFrom)>.25f,"actual gameplay movement remains functional");
            if(cinematic)cinematic.Toggle(false);yield return Capture("balanced");
            Check(cinematic&&!cinematic.Cinematic,"lighter graphics preset available");
            if(cinematic&&originalQuality!=cinematic.Cinematic)cinematic.Toggle(false);
            File.WriteAllText(Path.Combine(output,"graphics-qa.json"),JsonUtility.ToJson(new Report { failures=failures.ToArray(),gpu=SystemInfo.graphicsDeviceName,width=Screen.width,height=Screen.height,instances=game.World.GetComponent<MeadowDetails>().InstanceCount },true));
            Debug.Log(failures.Count==0?"ASHEN_GRAPHICS_QA_OK":"ASHEN_GRAPHICS_QA_FAILED");Application.Quit(failures.Count==0?0:2);
        }
        static string Value(string[] args,string key){int i=Array.IndexOf(args,key);return i>=0&&i+1<args.Length?args[i+1]:null;}
        [Serializable] sealed class Report { public string[] failures;public string gpu;public int width,height,instances; }
    }
}
