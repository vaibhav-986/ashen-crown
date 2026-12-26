using System;
using System.Collections.Generic;
using UnityEngine;

namespace AshenCrown
{
    public sealed class CharacterView : MonoBehaviour
    {
        public GameObject Model { get; private set; }
        public Transform RightHand { get; private set; }
        public float Height { get; private set; } = 1.8f;
        Animation animationPlayer;
        string current;
        float leanPitch, leanRoll;
        public string CurrentAnimation => current;
        static readonly string[] States = { "Idle", "Walk", "Jog", "Sprint", "Attack", "Backstep", "StrafeLeft", "StrafeRight", "Jump", "Fall", "Land", "Dodge", "Parry", "HitReact", "AttackHeavy", "AttackAlt" };
        readonly HashSet<string> clips = new HashSet<string>();
        public void Load(string race)
        {
            if(Model) { Model.SetActive(false); Destroy(Model); }
            var source=Resources.Load<GameObject>("Characters/"+race);
            if(!source)throw new InvalidOperationException("Missing FBX for "+race+". Rebuild the Unity character assets.");
            Model=Instantiate(source,transform);Model.name=race+" character";Model.transform.localPosition=Vector3.zero;Model.transform.localRotation=Quaternion.identity;
            animationPlayer=Model.GetComponent<Animation>();if(!animationPlayer)animationPlayer=Model.AddComponent<Animation>();
            clips.Clear();current=null;RightHand=null;
            RegisterClips("Characters/"+race);
            RegisterClips("Characters/MotionClips/"+race);
            foreach(var t in Model.GetComponentsInChildren<Transform>())if(t.name=="Hand.R")RightHand=t;
            var bounds=new Bounds(transform.position,Vector3.zero);
            foreach(var renderer in Model.GetComponentsInChildren<Renderer>())
            {
                bounds.Encapsulate(renderer.bounds);
                var materials=renderer.sharedMaterials;
                for(int i=0;i<materials.Length;i++)
                {
                    materials[i]=CharacterFinish.Get(materials[i],race);
                }
                renderer.sharedMaterials=materials;
                if(renderer is SkinnedMeshRenderer skinned)
                {
                    skinned.updateWhenOffscreen=false;
                    var local=new Bounds();bool first=true;
                    Matrix4x4 inverse=skinned.worldToLocalMatrix;
                    for(int corner=0;corner<8;corner++)
                    {
                        Vector3 world=transform.position+Vector3.up*1.1f+new Vector3((corner&1)==0?-2:2,(corner&2)==0?-2:2,(corner&4)==0?-2:2);
                        Vector3 point=inverse.MultiplyPoint3x4(world);
                        if(first){local=new Bounds(point,Vector3.zero);first=false;}else local.Encapsulate(point);
                    }
                    skinned.localBounds=local;
                }
            }
            Height=Mathf.Clamp(bounds.size.y,1.35f,2.35f);Play("Idle");
        }
        static Color MaterialColor(string name,Color fallback)
        {
            if(name.Contains("Steel"))return new Color(.37f,.40f,.43f);
            if(name.Contains("Bronze"))return new Color(.48f,.30f,.09f);
            if(name.Contains("Leather"))return new Color(.22f,.105f,.045f);
            if(name.Contains("Eyes"))return new Color(.82f,.80f,.72f);
            if(name.Contains("Pupil"))return new Color(.008f,.009f,.008f);
            if(name.Contains("Iris_draconid"))return new Color(1,.49f,.09f);
            if(name.Contains("Iris_elf"))return new Color(.35f,.68f,.51f);
            if(name.Contains("Iris"))return new Color(.30f,.43f,.32f);
            if(name.Contains("Horn"))return new Color(.32f,.25f,.14f);
            if(name.Contains("Lips"))return new Color(.31f,.16f,.14f);
            if(name.Contains("Skin_human"))return new Color(.53f,.36f,.24f);
            if(name.Contains("Skin_elf"))return new Color(.73f,.62f,.48f);
            if(name.Contains("Skin_dwarf"))return new Color(.56f,.35f,.22f);
            if(name.Contains("Skin_orc"))return new Color(.27f,.39f,.22f);
            if(name.Contains("Skin_fae"))return new Color(.55f,.45f,.66f);
            if(name.Contains("Skin_draconid"))return new Color(.22f,.39f,.32f);
            if(name.Contains("Cloth_human"))return new Color(.12f,.16f,.24f);
            if(name.Contains("Cloth_elf"))return new Color(.10f,.25f,.17f);
            if(name.Contains("Cloth_dwarf"))return new Color(.32f,.15f,.07f);
            if(name.Contains("Cloth_orc"))return new Color(.31f,.08f,.06f);
            if(name.Contains("Cloth_fae"))return new Color(.20f,.12f,.34f);
            if(name.Contains("Cloth_draconid"))return new Color(.34f,.17f,.06f);
            if(name.Contains("Hair_human"))return new Color(.13f,.07f,.04f);
            if(name.Contains("Hair_elf"))return new Color(.36f,.22f,.07f);
            if(name.Contains("Hair_dwarf"))return new Color(.23f,.08f,.025f);
            if(name.Contains("Hair_orc"))return new Color(.03f,.04f,.02f);
            if(name.Contains("Hair_fae"))return new Color(.16f,.10f,.27f);
            return fallback.maxColorComponent<.04f?new Color(.35f,.34f,.31f):fallback;
        }
        void RegisterClips(string resource)
        {
            foreach(var clip in Resources.LoadAll<AnimationClip>(resource))
            {
                if(clip.name.StartsWith("__preview__"))continue;
                foreach(var state in States)
                {
                    if(!clip.name.EndsWith(state,StringComparison.OrdinalIgnoreCase)||clips.Contains(state))continue;
                    animationPlayer.AddClip(clip,state);
                    bool loop=state=="Idle"||state=="Walk"||state=="Jog"||state=="Sprint"||state=="Backstep"||state.StartsWith("Strafe")||state=="Fall";
                    animationPlayer[state].wrapMode=loop?WrapMode.Loop:WrapMode.ClampForever;
                    clips.Add(state);
                }
            }
        }
        public void Play(string state,float speed=1,bool restart=false)
        {
            if(!animationPlayer || !clips.Contains(state))return;
            var clip=animationPlayer[state];clip.speed=speed;
            if(!restart&&current==state&&animationPlayer.IsPlaying(state))return;
            clip.time=0;animationPlayer.CrossFade(state,state=="HitReact"?.045f:.12f);current=state;
        }
        public void Action(string state,float duration)
        {
            if(!HasAnimation(state))state="Attack";
            if(!HasAnimation(state))return;
            Play(state,animationPlayer[state].length/Mathf.Max(.08f,duration),true);
        }
        // Pin an attack pose to simulation time: weapon windup and visual impact agree.
        public void ActionProgress(float progress)
        {
            if(!animationPlayer||current==null||!clips.Contains(current))return;
            animationPlayer[current].speed=0;
            animationPlayer[current].normalizedTime=Mathf.Clamp01(progress);
        }
        public void Locomotion(Vector3 localVelocity,float speedScale,bool locked,float dt)
        {
            if(!animationPlayer)return;
            float speed=localVelocity.magnitude/Mathf.Max(.1f,speedScale);
            string directional=null;
            if(locked&&speed>.25f)
            {
                if(Mathf.Abs(localVelocity.x)>Mathf.Abs(localVelocity.z)*.8f)directional=localVelocity.x<0?"StrafeLeft":"StrafeRight";
                else if(localVelocity.z<-.1f)directional="Backstep";
            }
            if(directional!=null&&HasAnimation(directional)){Play(directional,Mathf.Clamp(speed/2.2f,.3f,1.6f));return;}
            float idle=1-Mathf.Clamp01(speed/.65f), walk,jog,sprint;
            if(speed<2.5f){walk=1-idle-Mathf.InverseLerp(1.5f,2.5f,speed);jog=Mathf.InverseLerp(1.5f,2.5f,speed);sprint=0;}
            else{walk=0;sprint=Mathf.InverseLerp(3.8f,5.8f,speed);jog=1-sprint;}
            float phase=current!=null&&clips.Contains(current)?animationPlayer[current].normalizedTime%1:0;
            if(current!="Locomotion")
            {
                foreach(var state in new[]{"Idle","Walk","Jog","Sprint"})if(clips.Contains(state))animationPlayer[state].normalizedTime=phase;
                foreach(var state in clips)if(state!="Idle"&&state!="Walk"&&state!="Jog"&&state!="Sprint")animationPlayer.Blend(state,0,.10f);
            }
            Blend("Idle",idle,1);Blend("Walk",Mathf.Max(0,walk),Mathf.Clamp(speed/1.55f,.25f,1.8f));
            Blend("Jog",jog,Mathf.Clamp(speed/3.3f,.3f,1.5f));Blend("Sprint",sprint,Mathf.Clamp(speed/5.8f,.3f,1.4f));
            current="Locomotion";
        }
        void Blend(string state,float weight,float speed)
        {
            if(!clips.Contains(state))return;
            animationPlayer[state].speed=speed;animationPlayer.Blend(state,weight,.12f);
        }
        public void Lean(float pitch,float roll,float dt)
        {
            leanPitch=Mathf.Lerp(leanPitch,Mathf.Clamp(pitch,-10,12),1-Mathf.Exp(-dt*10));
            leanRoll=Mathf.Lerp(leanRoll,Mathf.Clamp(roll,-9,9),1-Mathf.Exp(-dt*10));
            if(Model)Model.transform.localRotation=Quaternion.Euler(leanPitch,0,leanRoll);
        }
        public void Freeze(bool frozen){if(animationPlayer)animationPlayer.enabled=!frozen;}
        public bool HasAnimation(string state)=>clips.Contains(state);
    }
}
