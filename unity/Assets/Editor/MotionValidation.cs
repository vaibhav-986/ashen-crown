using System;
using System.Linq;
using UnityEditor;
using UnityEngine;

namespace AshenCrown.Editor
{
    public static class MotionValidation
    {
        static int checks;
        static void Check(bool condition,string description)
        {
            if(!condition)throw new Exception("MOTION_VALIDATION_FAILED: "+description);
            checks++;Debug.Log("MOTION_CHECK "+description);
        }
        public static void PrepareClips()
        {
            foreach(var race in ValleyContent.Load().races)
            {
                var model=Resources.Load<GameObject>("Characters/"+race.id);
                var pack=Resources.Load<GameObject>("Characters/Motion/"+race.id);
                if(!model||!pack)throw new Exception("Missing motion source for "+race.id);
                string folder="Assets/Resources/Characters/MotionClips/"+race.id;
                System.IO.Directory.CreateDirectory(folder);
                var paths=model.GetComponentsInChildren<Transform>(true).Select(t=>AnimationUtility.CalculateTransformPath(t,model.transform)).ToArray();
                var sources=AssetDatabase.LoadAllAssetsAtPath(AssetDatabase.GetAssetPath(pack)).OfType<AnimationClip>().Where(c=>!c.name.StartsWith("__preview__"));
                foreach(var source in sources)
                {
                    string state=source.name.Substring(source.name.LastIndexOf('|')+1);
                    var clip=new AnimationClip { name=state,legacy=true,frameRate=source.frameRate,wrapMode=source.wrapMode };
                    foreach(var original in AnimationUtility.GetCurveBindings(source))
                    {
                        // All motion is in-place. Never copy the FBX container's
                        // constant transform onto the character/model root.
                        if(string.IsNullOrEmpty(original.path))continue;
                        var binding=original;
                        if(!paths.Contains(binding.path))
                        {
                            string suffix="/"+binding.path;
                            var candidates=paths.Where(p=>p.EndsWith(suffix,StringComparison.Ordinal)).ToArray();
                            if(candidates.Length!=1)throw new Exception("Ambiguous motion binding "+race.id+" "+binding.path);
                            binding.path=candidates[0];
                        }
                        AnimationUtility.SetEditorCurve(clip,binding,AnimationUtility.GetEditorCurve(source,original));
                    }
                    string destination=folder+"/"+state+".anim";
                    var existing=AssetDatabase.LoadAssetAtPath<AnimationClip>(destination);
                    if(existing){EditorUtility.CopySerialized(clip,existing);UnityEngine.Object.DestroyImmediate(clip);EditorUtility.SetDirty(existing);}
                    else AssetDatabase.CreateAsset(clip,destination);
                }
            }
            AssetDatabase.SaveAssets();AssetDatabase.Refresh();
        }
        public static void Run()
        {
            checks=0;
            Check(MotionRules.Frontal(Vector3.forward,Vector3.forward),"front-facing parry accepted");
            Check(!MotionRules.Frontal(Vector3.forward,Vector3.back),"rear-facing parry rejected");
            Check(!MotionRules.Frontal(Vector3.forward,Vector3.zero),"zero-length parry rejected");
            Check(!MotionRules.Frontal(Vector3.forward,Vector3.right),"side-facing parry rejected");
            var strike=new Strike { windup=.28f,active=.15f,recovery=.36f };
            Check(Mathf.Abs(MotionRules.AttackPose(0,strike))<.0001f,"attack starts at first pose");
            Check(Mathf.Abs(MotionRules.AttackPose(.28f,strike)-.60f)<.0001f,"attack impact synchronized to windup");
            Check(Mathf.Abs(MotionRules.AttackPose(.43f,strike)-.72f)<.0001f,"active window ends at follow-through");
            Check(Mathf.Abs(MotionRules.AttackPose(.79f,strike)-1)<.0001f,"recovery ends at rest pose");
            float remaining30=Mathf.Pow(1-MotionRules.Damping(10,1/30f),30),remaining60=Mathf.Pow(1-MotionRules.Damping(10,1/60f),60);
            Check(Mathf.Abs(remaining30-remaining60)<.00001f,"camera damping is frame-rate independent");
            Check(MotionRules.Damping(10,0)==0,"hit pause does not advance damping");
            Check(MotionRules.BufferAlive(.18f,.19f,1/30f),"buffer survives a recovery-ending frame boundary");
            Check(!MotionRules.BufferAlive(.18f,.25f,1/30f),"expired buffer does not linger");
            Check(!MotionRules.BufferAlive(.18f,.20f,.001f),"buffer grace is bounded to the current frame");
            string[] required={"Backstep","StrafeLeft","StrafeRight","Jump","Fall","Land","Dodge","Parry","HitReact","AttackHeavy","AttackAlt"};
            foreach(var race in ValleyContent.Load().races)
            {
                var model=Resources.Load<GameObject>("Characters/"+race.id);
                var pack=Resources.Load<GameObject>("Characters/Motion/"+race.id);
                Check(pack!=null,race.id+" motion pack exists");
                var clips=Resources.LoadAll<AnimationClip>("Characters/MotionClips/"+race.id);
                foreach(var name in required)
                {
                    var clip=clips.FirstOrDefault(c=>c.name.EndsWith(name,StringComparison.OrdinalIgnoreCase));
                    Check(clip!=null,race.id+" has "+name);
                    var bindings=AnimationUtility.GetCurveBindings(clip);
                    Check(bindings.Length>0,race.id+" "+name+" contains animated curves");
                    var missing=bindings.Where(b=>!string.IsNullOrEmpty(b.path)&&!model.transform.Find(b.path)).Select(b=>b.path).Distinct().ToArray();
                    Check(missing.Length==0,race.id+" "+name+" binds to the existing rig: "+string.Join(",",missing));
                }
            }
            Debug.Log("MOTION_VALIDATION_OK checks="+checks);
        }
    }
}
