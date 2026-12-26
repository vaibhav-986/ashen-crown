using UnityEngine;

namespace AshenCrown
{
    public sealed class EnemyAgent : MonoBehaviour
    {
        public AshenGame Game;
        public string Id, DisplayName;
        public float Health, MaxHealth, Damage=16;
        public bool Alive=>Health>0;
        public bool Sentinel, King, Warden;
        public CharacterView View { get; private set; }
        public bool Staggered=>staggerTime>0;
        CharacterController controller;
        Vector3 home,pushDirection;
        float attackTimer,cooldown,vertical,staggerTime,deathTime;
        bool struck;
        readonly Strike attack=new Strike { windup=.5f,active=.12f,recovery=.23f };
        public void Initialize(string race,Vector3 position,float health)
        {
            home=position;transform.position=position;MaxHealth=Health=health;
            controller=gameObject.AddComponent<CharacterController>();controller.radius=.30f;controller.stepOffset=.30f;controller.slopeLimit=48;
            View=gameObject.AddComponent<CharacterView>();View.Load(race);
            controller.height=View.Height;controller.center=Vector3.up*View.Height*.5f;
            gameObject.layer=8;foreach(var child in GetComponentsInChildren<Transform>())child.gameObject.layer=8;
        }
        public void Stagger(float seconds)
        {
            if(!Alive)return;staggerTime=Mathf.Max(staggerTime,seconds);attackTimer=0;cooldown=Mathf.Max(cooldown,.35f);
            pushDirection=transform.position-Game.Player.transform.position;pushDirection.y=0;pushDirection.Normalize();
            View.Action("HitReact",Mathf.Min(.38f,seconds));
        }
        public void Hurt(float damage,bool heavy=false)
        {
            if(!Alive)return;Health=Mathf.Max(0,Health-damage);
            if(!Alive)
            {
                controller.enabled=false;deathTime=.55f;attackTimer=0;View.Action("HitReact",.45f);Game.OnEnemyKilled(this);
            }
            else if(!King&&!Warden||heavy)Stagger(heavy?.32f:.16f);
        }
        void Update()
        {
            if(!Game)return;
            bool playing=Game.Mode==GameMode.Playing;float dt=Game.SimulationDelta;
            View.Freeze(!playing||dt<=0);
            if(!playing||dt<=0)return;
            if(!Alive)
            {
                deathTime-=dt;float fall=Mathf.Clamp01(1-deathTime/.55f);
                View.Model.transform.localRotation=Quaternion.Euler(-fall*78,0,fall*12);
                View.Model.transform.localPosition=Vector3.down*fall*.18f;
                if(deathTime<=0)gameObject.SetActive(false);return;
            }
            cooldown-=dt;
            if(staggerTime>0){staggerTime=Mathf.Max(0,staggerTime-dt);Move(pushDirection*.65f,dt);return;}
            Vector3 delta=Game.Player.transform.position-transform.position;delta.y=0;float distance=delta.magnitude;
            if(attackTimer>0)
            {
                attackTimer=Mathf.Max(0,attackTimer-dt);
                float age=.85f-attackTimer;View.ActionProgress(MotionRules.AttackPose(age,attack));Move(Vector3.zero,dt);
                if(!struck&&age>=attack.windup)
                {
                    struck=true;if(distance<2.25f&&MotionRules.Frontal(transform.forward,delta))Game.Player.TakeDamage(Damage,transform.position,this);
                }
                if(attackTimer<=0)cooldown=King?.7f:1.35f;
            }
            else if(distance<(King?22:12)&&Vector3.Distance(transform.position,home)<22)
            {
                if(distance>.05f)transform.rotation=Quaternion.RotateTowards(transform.rotation,Quaternion.LookRotation(delta),dt*170);
                if(distance>1.7f)
                {
                    Vector3 move=delta.normalized*(King?2.4f:1.65f);
                    if(Physics.SphereCast(transform.position+Vector3.up*.8f,.24f,move.normalized,out var obstacle,.85f,~(1<<8),QueryTriggerInteraction.Ignore))move=Vector3.Cross(Vector3.up,obstacle.normal).normalized*1.2f;
                    Move(move,dt);View.Play("Walk",1.1f);
                }
                else if(cooldown<=0){attackTimer=.85f;struck=false;View.Action("AttackHeavy",.85f);}
                else {Move(Vector3.zero,dt);View.Play("Idle");}
            }
            else
            {
                Vector3 returnHome=home-transform.position;returnHome.y=0;
                if(returnHome.magnitude>1){transform.rotation=Quaternion.RotateTowards(transform.rotation,Quaternion.LookRotation(returnHome),dt*170);Move(returnHome.normalized,dt);View.Play("Walk",.75f);}
                else {Move(Vector3.zero,dt);View.Play("Idle");}
            }
        }
        void Move(Vector3 motion,float dt)
        {
            if(controller.isGrounded&&vertical<0)vertical=-2;vertical-=17*dt;
            controller.Move((motion+Vector3.up*vertical)*dt);
        }
    }
}
