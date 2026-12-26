using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEngine;

namespace AshenCrown
{
    public sealed class NativeQaDriver : MonoBehaviour
    {
        readonly List<string> failures=new List<string>();
        int checks;
        string output,race;
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void Install()
        {
            var args=Environment.GetCommandLineArgs();if(!args.Contains("-ashenQa"))return;
            Application.runInBackground=true; // Automated capture must not pause when the terminal takes focus.
            string path=Value(args,"-qaOutput")??Path.Combine(Application.temporaryCachePath,"AshenMotionQA");
            // Redirect before any gameplay writes: QA never snapshots/replaces user saves.
            PilgrimageSave.UseQaDirectory(Path.Combine(path,"isolated-save"));
            new GameObject("Native QA Driver").AddComponent<NativeQaDriver>();
        }
        void Check(bool condition,string description)
        {
            checks++;if(!condition)failures.Add(description);
            Debug.Log((condition?"MOTION_QA_PASS ":"MOTION_QA_FAIL ")+description);
        }
        IEnumerator Capture(string name)
        {
            yield return new WaitForEndOfFrame();ScreenCapture.CaptureScreenshot(Path.Combine(output,race+"-"+name+".png"),1);
            yield return null;yield return null;
        }
        IEnumerator Watchdog()
        {
            yield return new WaitForSecondsRealtime(150);
            Debug.LogError("MOTION_QA_TIMEOUT");Application.Quit(3);
        }
        IEnumerator Start()
        {
            while(!AshenGame.Instance)yield return null;
            StartCoroutine(Watchdog());var game=AshenGame.Instance;game.SuppressSaves=true;
            string[] args=Environment.GetCommandLineArgs();race=Value(args,"-qaRace")??"human";
            output=Value(args,"-qaOutput")??Path.Combine(Application.temporaryCachePath,"AshenMotionQA");Directory.CreateDirectory(output);
            yield return new WaitForSecondsRealtime(.5f);
            game.NewJourney();game.SelectBloodline(race);game.SelectArmament("longsword");
            game.CameraRig.TestOrbit=true;yield return new WaitForSecondsRealtime(.5f);yield return Capture("creation");
            var player=game.Player;
            foreach(var name in new[]{"Backstep","StrafeLeft","StrafeRight","Jump","Fall","Land","Dodge","Parry","HitReact","AttackHeavy","AttackAlt"})Check(player.View.HasAnimation(name),"runtime clip "+name);
            game.BeginPlaying();player.TestInput=Vector2.zero;player.TestSprint=false;player.TestWalk=false;
            foreach(var enemy in game.Enemies)enemy.enabled=false;
            player.Teleport(game.World.OnGround(new Vector3(0,0,100),.06f));player.transform.rotation=Quaternion.Euler(0,180,0);
            game.CameraRig.Yaw=180;game.CameraRig.Pitch=16;game.CameraRig.ResetPosition();
            yield return new WaitForSeconds(.6f);yield return Capture("valley");
            Vector3 start=player.transform.position;player.TestInput=Vector2.up;
            yield return new WaitForSeconds(.8f);float jogSpeed=player.Speed;
            float moved=Vector3.Distance(start,player.transform.position);Check(moved>.8f,"jog moves through actual terrain");
            yield return Capture("jog");
            float stamina=player.Stamina;player.TestSprint=true;yield return new WaitForSeconds(.8f);
            Check(player.Speed>jogSpeed*1.15f,"sprint accelerates above jog speed");
            Check(player.Stamina<stamina-5,"sprint drains stamina");
            Check(game.Camera.fieldOfView>63,"sprint smoothly widens camera FOV");yield return Capture("sprint");
            player.TestInput=Vector2.zero;player.TestSprint=false;yield return new WaitForSeconds(.4f);
            Check(player.Speed<.15f,"braking settles without skating");
            float takeoffY=player.transform.position.y;int jumps=player.JumpCount;player.QueueAction(MotionAction.Jump);
            float peak=takeoffY;float until=Time.time+.75f;
            while(Time.time<until){peak=Mathf.Max(peak,player.transform.position.y);yield return null;}
            Check(player.JumpCount==jumps+1&&peak-takeoffY>.35f,"queued jump launches and follows gravity");
            yield return new WaitForSeconds(.45f);Check(player.Grounded,"jump lands on terrain");
            Check(player.Attack(false),"first light attack starts");int attacks=player.AttackCount;
            while(player.AttackRemaining>.12f)yield return null;
            player.QueueAction(MotionAction.LightAttack);yield return new WaitForSeconds(.27f);
            Check(player.AttackCount==attacks+1,"attack buffered in recovery starts next strike (count="+player.AttackCount+", expected="+(attacks+1)+", grounded="+player.Grounded+", remaining="+player.AttackRemaining+")");
            int oldVsync=QualitySettings.vSyncCount,oldRate=Application.targetFrameRate;
            QualitySettings.vSyncCount=0;Application.targetFrameRate=30;
            for(int attempt=0;attempt<3;attempt++)
            {
                yield return new WaitForSeconds(.6f);player.Stamina=player.MaxStamina;
                player.Attack(false);int count=player.AttackCount;
                while(player.AttackRemaining>.12f)yield return null;
                player.QueueAction(MotionAction.LightAttack);yield return new WaitForSeconds(.3f);
                Check(player.AttackCount==count+1,"30 FPS buffered chain "+(attempt+1)+" (count="+player.AttackCount+", expected="+(count+1)+")");
            }
            QualitySettings.vSyncCount=oldVsync;Application.targetFrameRate=oldRate;
            yield return new WaitForSeconds(.6f);
            Check(player.Attack(true),"heavy attack starts");Check(player.View.CurrentAnimation=="AttackHeavy","heavy attack uses its dedicated clip");
            yield return new WaitForSeconds(.18f);yield return Capture("heavy");yield return new WaitForSeconds(.8f);
            player.ResetMotion();yield return new WaitForSeconds(.15f);
            var enemyObject=new GameObject("QA sparring partner");var partner=enemyObject.AddComponent<EnemyAgent>();partner.Game=game;
            partner.Initialize("orc",game.World.OnGround(player.transform.position+player.transform.forward*1.7f,.06f),300);partner.enabled=false;game.Enemies.Add(partner);
            float health=player.Health;Check(player.Parry(),"parry starts");
            player.TakeDamage(20,partner.transform.position,partner);
            Check(Mathf.Abs(player.Health-health)<.001f&&player.ParryCount>0,"frontal parry prevents damage");
            Check(partner.Staggered,"parry staggers the attacking enemy");yield return Capture("parry");
            yield return new WaitForSeconds(.12f);float enemyHealth=partner.Health;
            Check(player.Attack(false),"counter attack starts");yield return new WaitForSeconds(.25f);
            float expected=player.Weapon.light.damage*player.Race.mods.damage*(1+game.Save.level*.04f)*1.5f;
            Check(Mathf.Abs(enemyHealth-partner.Health-expected)<.1f,"successful parry grants one 50-percent counter bonus");
            Check(game.Feedback.ImpactCount>=2,"parry and hit generate bounded impact feedback");yield return Capture("combat");
            yield return new WaitForSeconds(.5f);player.ResetMotion();yield return new WaitForSeconds(.15f);
            health=player.Health;player.Parry();player.TakeDamage(20,player.transform.position-player.transform.forward*2,partner);
            Check(player.Health<health-5,"parry does not block attacks from behind");yield return new WaitForSeconds(.4f);
            player.ResetMotion();yield return new WaitForSeconds(.15f);health=player.Health;
            Check(player.Dodge(),"grounded dodge starts");player.TakeDamage(20,partner.transform.position,partner);
            Check(Mathf.Abs(player.Health-health)<.001f,"dodge grants a bounded invulnerability window");yield return Capture("dodge");
            yield return new WaitForSeconds(.5f);health=player.Health;player.TakeDamage(20,partner.transform.position,partner);
            Check(player.Health<health-5,"damage resumes after dodge window");yield return new WaitForSeconds(.4f);
            partner.gameObject.SetActive(false);player.ResetMotion();
            var wall=GameObject.CreatePrimitive(PrimitiveType.Cube);wall.name="QA camera obstruction";
            wall.transform.position=player.transform.position+new Vector3(0,1.7f,2);wall.transform.localScale=new Vector3(5,4,.30f);
            game.CameraRig.Yaw=180;game.CameraRig.Pitch=16;game.CameraRig.Distance=4.8f;game.CameraRig.ResetPosition();
            yield return new WaitForSeconds(.4f);Check(game.CameraRig.CollisionDistance<2,"camera pulls inward before a wall");
            Destroy(wall);yield return new WaitForSeconds(.7f);Check(game.CameraRig.CollisionDistance>3,"camera eases outward after obstruction clears");
            // Round-trip uses only the explicitly isolated QA directory.
            game.Save.Write();var restored=PilgrimageSave.Load(game.Content);
            Check(restored!=null&&restored.race==race,"version-one save remains compatible");
            yield return Capture("movement");
            var report=new QaResult { race=race,checks=checks,failures=failures.ToArray(),world=game.World!=null,player=player!=null,enemyCount=game.Enemies.Count(e=>e&&e.Alive),moved=moved>.8f,movementDistance=moved,health=player.Health,position=player.transform.position,terrain=game.World.Terrain!=null,jogSpeed=jogSpeed,impacts=game.Feedback.ImpactCount };
            File.WriteAllText(Path.Combine(output,race+"-qa.json"),JsonUtility.ToJson(report,true));
            Debug.Log((failures.Count==0?"ASHEN_QA_OK ":"ASHEN_QA_FAILED ")+JsonUtility.ToJson(report));
            Application.Quit(failures.Count==0?0:2);
        }
        static string Value(string[] args,string key){int i=Array.IndexOf(args,key);return i>=0&&i+1<args.Length?args[i+1]:null;}
        [Serializable] sealed class QaResult
        {
            public string race;public int checks,impacts;public string[] failures;
            public bool world,player,moved,terrain;public int enemyCount;
            public float health,movementDistance,jogSpeed;public Vector3 position;
        }
    }
}
