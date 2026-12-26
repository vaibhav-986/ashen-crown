using UnityEngine;

namespace AshenCrown
{
    // One bounded particle system + short synthesized sounds; no downloaded assets.
    public sealed class CombatFeedback : MonoBehaviour
    {
        public bool HitPauseActive=>Time.unscaledTime<freezeUntil;
        public int ImpactCount { get; private set; }
        float freezeUntil;
        ParticleSystem sparks;
        AudioSource movementAudio,combatAudio;
        AudioClip step,land,slash,heavySlash,impact,parry,dodge;
        Material sparkMaterial;
        public AshenGame Game;
        void Awake()
        {
            movementAudio=gameObject.AddComponent<AudioSource>();movementAudio.playOnAwake=false;movementAudio.volume=.20f;
            combatAudio=gameObject.AddComponent<AudioSource>();combatAudio.playOnAwake=false;combatAudio.volume=.32f;
            step=Sound("Boot on earth",.065f,105,.70f);land=Sound("Landing",.12f,72,.75f);
            slash=Sound("Blade whoosh",.16f,330,.85f);heavySlash=Sound("Heavy blade",.24f,170,.88f);
            impact=Sound("Steel impact",.11f,520,.55f);parry=Sound("Parry ring",.31f,1450,.12f);dodge=Sound("Dodge cloth",.13f,160,.90f);
            var obj=new GameObject("Combat sparks · bounded pool");obj.transform.SetParent(transform,false);sparks=obj.AddComponent<ParticleSystem>();
            var main=sparks.main;main.loop=false;main.playOnAwake=false;main.maxParticles=128;main.simulationSpace=ParticleSystemSimulationSpace.World;main.gravityModifier=.7f;
            var emission=sparks.emission;emission.enabled=false;
            var shape=sparks.shape;shape.enabled=false;
            var color=sparks.colorOverLifetime;color.enabled=true;
            var gradient=new Gradient();gradient.SetKeys(new[]{new GradientColorKey(Color.white,0),new GradientColorKey(new Color(1,.49f,.13f),1)},new[]{new GradientAlphaKey(1,0),new GradientAlphaKey(0,1)});color.color=gradient;
            var renderer=sparks.GetComponent<ParticleSystemRenderer>();renderer.renderMode=ParticleSystemRenderMode.Stretch;renderer.lengthScale=2;renderer.velocityScale=.08f;
            sparkMaterial=new Material(Shader.Find("Sprites/Default"));renderer.sharedMaterial=sparkMaterial;
            sparks.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);
        }
        static AudioClip Sound(string name,float duration,float frequency,float noise)
        {
            const int rate=22050;var data=new float[Mathf.CeilToInt(duration*rate)];var random=new System.Random(name.Length*7919+(int)frequency);
            float smoothNoise=0;
            for(int i=0;i<data.Length;i++)
            {
                float t=i/(float)rate,envelope=Mathf.Pow(1-i/(float)data.Length,2)*Mathf.Min(1,t/.005f);
                smoothNoise=Mathf.Lerp(smoothNoise,(float)random.NextDouble()*2-1,.36f);
                data[i]=(Mathf.Sin(t*frequency*Mathf.PI*2)*(1-noise)+smoothNoise*noise)*envelope*.5f;
            }
            var clip=AudioClip.Create(name,data.Length,1,rate,false);clip.SetData(data,0);return clip;
        }
        public void Footstep(bool landing)
        {
            movementAudio.pitch=Random.Range(.93f,1.08f);movementAudio.PlayOneShot(landing?land:step,landing?.9f:.55f);
        }
        public void Swing(bool heavy,bool ranged){combatAudio.pitch=ranged?1.3f:Random.Range(.94f,1.04f);combatAudio.PlayOneShot(heavy?heavySlash:slash,.7f);}
        public void Dodge(){movementAudio.pitch=1;movementAudio.PlayOneShot(dodge,.5f);}
        public void Impact(Vector3 position,Vector3 direction,bool heavy,bool parried)
        {
            ImpactCount++;freezeUntil=Mathf.Max(freezeUntil,Time.unscaledTime+(parried?.065f:heavy?.055f:.032f));
            Game.CameraRig.Impulse(parried?.09f:heavy?.10f:.045f);
            combatAudio.pitch=1;combatAudio.PlayOneShot(parried?parry:impact,parried?1:.8f);
            if(!sparks.isPlaying)sparks.Play();
            int count=parried?22:heavy?15:8;
            for(int i=0;i<count;i++)
            {
                var emit=new ParticleSystem.EmitParams { position=position,velocity=(Random.onUnitSphere+direction*.6f)*(parried?3:2),startLifetime=Random.Range(.12f,.32f),startSize=Random.Range(.018f,.035f),startColor=parried?new Color(1,.89f,.57f):new Color(1,.67f,.30f) };
                sparks.Emit(emit,1);
            }
        }
        void Update()
        {
            if(!Game)return;
            bool paused=Game.Mode!=GameMode.Playing;
            movementAudio.mute=paused;combatAudio.mute=paused;
        }
        public void ResetFeedback(){freezeUntil=0;if(sparks)sparks.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);}
        void OnDestroy()
        {
            foreach(var clip in new[]{step,land,slash,heavySlash,impact,parry,dodge})if(clip)Destroy(clip);
            if(sparkMaterial)Destroy(sparkMaterial);
        }
    }
}
