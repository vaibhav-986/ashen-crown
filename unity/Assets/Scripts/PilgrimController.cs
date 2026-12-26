using UnityEngine;

namespace AshenCrown
{
    [RequireComponent(typeof(CharacterController))]
    public sealed class PilgrimController : MonoBehaviour
    {
        public CharacterView View { get; private set; }
        public Bloodline Race { get; private set; }
        public Armament Weapon { get; private set; }
        public float Health, Stamina, Focus;
        public float MaxHealth=>140*(Race?.mods.hp??1)+(Game?.Save?.level??1)*7;
        public float MaxStamina=>105*(Race?.mods.stamina??1);
        public float MaxFocus=>80*(Race?.mods.fp??1);
        public float Speed { get; private set; }
        public float AttackRemaining { get; private set; }
        public bool Invulnerable=>dodgeInvulnerability>0;
        public bool Grounded=>controller.isGrounded;
        public bool Sprinting { get; private set; }
        public bool Parrying=>parryTime>0;
        public bool Dodging=>dodgeTime>0;
        public Vector3 PlanarVelocity=>velocity;
        public int AttackCount { get; private set; }
        public int ParryCount { get; private set; }
        public int JumpCount { get; private set; }
        public AshenGame Game { get; set; }
        public Vector2? TestInput;
        public bool? TestSprint,TestWalk;
        CharacterController controller;
        Vector3 velocity,dodgeDirection,desiredDirection;
        float vertical,dodgeTime,dodgeInvulnerability,parryTime,parryCooldown,attackAge;
        float lastGrounded=-100,jumpQueuedUntil=-100,actionQueuedUntil=-100,hurtTime,landTime,counterUntil=-100;
        float lastAttack=-100,footstepDistance;
        MotionAction queuedAction;
        bool hit,heavy,wasGrounded;
        GameObject weaponObject;
        void Awake()
        {
            controller=GetComponent<CharacterController>();controller.radius=.25f;controller.height=1.8f;controller.center=Vector3.up*.9f;controller.stepOffset=.32f;controller.slopeLimit=48;controller.skinWidth=.035f;
            View=gameObject.AddComponent<CharacterView>();
        }
        public void Configure(Bloodline race,Armament weapon)
        {
            Race=race;View.Load(race.id);controller.height=View.Height;controller.center=Vector3.up*View.Height*.5f;
            Equip(weapon);Health=MaxHealth;Stamina=MaxStamina;Focus=MaxFocus;ResetMotion();
        }
        public void Equip(Armament weapon)
        {
            Weapon=weapon;if(weaponObject){weaponObject.SetActive(false);Destroy(weaponObject);}
            if(!View.RightHand)return;
            weaponObject=new GameObject(weapon.name);weaponObject.transform.SetParent(View.RightHand,false);
            Vector3 boneScale=View.RightHand.lossyScale;
            weaponObject.transform.localScale=new Vector3(1/Mathf.Max(.0001f,Mathf.Abs(boneScale.x)),1/Mathf.Max(.0001f,Mathf.Abs(boneScale.y)),1/Mathf.Max(.0001f,Mathf.Abs(boneScale.z)));
            weaponObject.transform.localRotation=Quaternion.Euler(0,0,180);
            ArmamentFinish.Build(weaponObject.transform,weapon);
        }
        public void ClearInputBuffer(){queuedAction=MotionAction.None;jumpQueuedUntil=actionQueuedUntil=-100;}
        public void ResetMotion()
        {
            velocity=Vector3.zero;vertical=0;Speed=0;Sprinting=false;
            dodgeTime=dodgeInvulnerability=parryTime=parryCooldown=AttackRemaining=hurtTime=landTime=0;
            lastGrounded=jumpQueuedUntil=actionQueuedUntil=counterUntil=lastAttack=-100;
            queuedAction=MotionAction.None;footstepDistance=0;wasGrounded=false;
            View.Freeze(false);View.Play("Idle",1,true);
        }
        public void Teleport(Vector3 p)
        {
            controller.enabled=false;transform.position=p;controller.enabled=true;ResetMotion();
            if(Game&&Game.CameraRig)Game.CameraRig.ResetPosition();
        }
        public void QueueAction(MotionAction action)
        {
            if(action==MotionAction.Jump)jumpQueuedUntil=Time.time+MotionRules.InputBuffer;
            else{queuedAction=action;actionQueuedUntil=Time.time+MotionRules.InputBuffer;}
        }
        public bool Jump()
        {
            if((!controller.isGrounded&&Time.time-lastGrounded>MotionRules.CoyoteTime)||vertical>0||dodgeTime>0||AttackRemaining>0||hurtTime>0)return false;
            vertical=5.5f;lastGrounded=-100;jumpQueuedUntil=-100;JumpCount++;
            View.Action("Jump",.34f);return true;
        }
        public bool Attack(bool charged)
        {
            var strike=charged?Weapon.heavy:Weapon.light;
            if(AttackRemaining>.001f||Stamina<strike.stamina||dodgeTime>0||hurtTime>0||!controller.isGrounded)return false;
            heavy=charged;Stamina-=strike.stamina;attackAge=0;hit=false;
            AttackRemaining=strike.windup+strike.active+strike.recovery;
            bool alternate=Time.time-lastAttack<1.1f&&AttackCount%2==1;
            string animation=charged?"AttackHeavy":alternate?"AttackAlt":"Attack";
            View.Action(animation,AttackRemaining);AttackCount++;lastAttack=Time.time;
            if(Game.LockTarget&&Game.LockTarget.Alive)
            {
                Vector3 face=Game.LockTarget.transform.position-transform.position;face.y=0;
                if(face.sqrMagnitude>.01f)transform.rotation=Quaternion.LookRotation(face);
            }
            Game.Feedback.Swing(charged,Weapon.Ranged);return true;
        }
        public bool Dodge()
        {
            float cost=24*Race.mods.dodgeCost;
            if(dodgeTime>0||Stamina<cost||hurtTime>0||!controller.isGrounded)return false;
            // A committed strike can be cancelled during recovery, not windup/impact.
            if(AttackRemaining>0&&attackAge<WeaponStrike.windup+WeaponStrike.active)return false;
            AttackRemaining=0;parryTime=0;Stamina-=cost;
            dodgeTime=.38f;dodgeInvulnerability=Mathf.Min(.38f,.24f*Race.mods.iframes);
            dodgeDirection=desiredDirection.sqrMagnitude>.05f?desiredDirection.normalized:transform.forward;
            View.Action("Dodge",dodgeTime);Game.Feedback.Dodge();return true;
        }
        public bool Parry()
        {
            if(parryCooldown>0||Stamina<18||dodgeTime>0||hurtTime>0||AttackRemaining>0||!controller.isGrounded)return false;
            Stamina-=18;parryTime=.22f;parryCooldown=.85f;View.Action("Parry",.36f);return true;
        }
        Strike WeaponStrike=>heavy?Weapon.heavy:Weapon.light;
        public void TakeDamage(float damage,Vector3 origin,EnemyAgent attacker=null)
        {
            if(Game.Mode!=GameMode.Playing||Invulnerable||hurtTime>.12f)return;
            if(parryTime>0&&attacker&&MotionRules.Frontal(transform.forward,origin-transform.position))
            {
                parryTime=0;ParryCount++;counterUntil=Time.time+2.4f;
                Stamina=Mathf.Min(MaxStamina,Stamina+12);attacker.Stagger(1.05f);
                Game.Feedback.Impact(transform.position+transform.forward*.6f+Vector3.up,transform.forward,true,true);
                Game.Notify("PARRY · next hit deals +50% damage",1.7f);return;
            }
            Health=Mathf.Max(0,Health-damage*(1-Race.mods.defense));Game.HitFlash=.16f;
            AttackRemaining=0;queuedAction=MotionAction.None;parryTime=0;hurtTime=.24f;
            View.Action("HitReact",hurtTime);Game.CameraRig.Impulse(.13f);
            if(Health<=0)Game.Die();
        }
        void ReadInput()
        {
            if(TestInput.HasValue)return; // QA input must not mix with desktop keyboard/mouse events.
            if(Input.GetKeyDown(KeyCode.Space))QueueAction(MotionAction.Jump);
            if(Input.GetKeyDown(KeyCode.Z)||Input.GetKeyDown(KeyCode.Q))QueueAction(MotionAction.Dodge);
            if(Input.GetMouseButtonDown(0)||Input.GetKeyDown(KeyCode.J))QueueAction(MotionAction.LightAttack);
            if(Input.GetMouseButtonDown(1)||Input.GetKeyDown(KeyCode.K))QueueAction(MotionAction.HeavyAttack);
            if(Input.GetKeyDown(KeyCode.B))QueueAction(MotionAction.Parry);
        }
        void ConsumeBufferedAction()
        {
            bool consumed=false;
            switch(queuedAction)
            {
                case MotionAction.LightAttack:consumed=Attack(false);break;
                case MotionAction.HeavyAttack:consumed=Attack(true);break;
                case MotionAction.Dodge:consumed=Dodge();break;
                case MotionAction.Parry:consumed=Parry();break;
            }
            if(consumed)queuedAction=MotionAction.None;
        }
        void Update()
        {
            if(Game==null||Race==null)return;
            if(Game.Mode!=GameMode.Playing)
            {
                Speed=0;Sprinting=false;queuedAction=MotionAction.None;jumpQueuedUntil=-100;View.Freeze(Game.Mode!=GameMode.Creation&&Game.Mode!=GameMode.Title);return;
            }
            ReadInput();float dt=Game.SimulationDelta;View.Freeze(dt<=0);if(dt<=0)return;
            bool grounded=controller.isGrounded;
            if(grounded&&vertical<=0)lastGrounded=Time.time;
            parryCooldown=Mathf.Max(0,parryCooldown-dt);parryTime=Mathf.Max(0,parryTime-dt);
            hurtTime=Mathf.Max(0,hurtTime-dt);landTime=Mathf.Max(0,landTime-dt);
            dodgeInvulnerability=Mathf.Max(0,dodgeInvulnerability-dt);
            Vector2 input=TestInput??new Vector2((Input.GetKey(KeyCode.D)||Input.GetKey(KeyCode.RightArrow)?1:0)-(Input.GetKey(KeyCode.A)||Input.GetKey(KeyCode.LeftArrow)?1:0),(Input.GetKey(KeyCode.W)||Input.GetKey(KeyCode.UpArrow)?1:0)-(Input.GetKey(KeyCode.S)||Input.GetKey(KeyCode.DownArrow)?1:0));
            input=Vector2.ClampMagnitude(input,1);
            Vector3 forward=Game.Camera.transform.forward;forward.y=0;
            if(forward.sqrMagnitude<.001f)forward=transform.forward;forward.Normalize();
            desiredDirection=forward*input.y+Vector3.Cross(Vector3.up,forward)*input.x;
            if(jumpQueuedUntil>=Time.time)Jump();
            // An input valid at the start of this frame still gets a chance when
            // recovery ends inside it. Do not drop it before advancing the attack.
            if(!MotionRules.BufferAlive(actionQueuedUntil,Time.time,dt))
            {
                if(TestInput.HasValue&&queuedAction!=MotionAction.None)Debug.Log("MOTION_BUFFER_EXPIRED remaining="+AttackRemaining+" grounded="+Grounded+" stamina="+Stamina);
                queuedAction=MotionAction.None;
            }
            ConsumeBufferedAction();
            if(Input.GetKeyDown(KeyCode.R)&&Game.Save.tears>0&&Health<MaxHealth){Game.Save.tears--;Health=Mathf.Min(MaxHealth,Health+75);Game.Notify("Crimson Tear consumed");Game.Store();}
            if(Input.GetKeyDown(KeyCode.T)&&Focus>=24){Focus-=24;foreach(var e in Game.Enemies)if(e.Alive&&Vector3.Distance(e.transform.position,transform.position)<5)e.Hurt(32);Game.Notify("Godflame pulse");}
            bool walk=TestWalk??(Input.GetKey(KeyCode.LeftAlt)||Input.GetKey(KeyCode.RightAlt));
            Sprinting=(TestSprint??(Input.GetKey(KeyCode.LeftShift)||Input.GetKey(KeyCode.RightShift)))&&!walk&&Stamina>1&&input.sqrMagnitude>.1f&&grounded&&AttackRemaining<=0&&dodgeTime<=0&&parryTime<=0&&hurtTime<=0;
            float scale=Race.mods.speed*(1-Weapon.slow),pace=(Sprinting?5.8f:walk?1.55f:3.3f)*scale;
            if(Game.LockTarget){Vector3 local=transform.InverseTransformDirection(desiredDirection);if(local.z<-.2f)pace*=.72f;else if(Mathf.Abs(local.x)>.5f)pace*=.86f;}
            if(AttackRemaining>0)pace*=.18f;if(parryTime>0||hurtTime>0)pace*=.1f;
            Vector3 previousVelocity=velocity;
            float acceleration=grounded?(desiredDirection.sqrMagnitude>.01f?14:22):5;
            if(Vector3.Dot(velocity,desiredDirection)<0)acceleration*=1.4f;
            velocity=Vector3.MoveTowards(velocity,desiredDirection*pace,acceleration*dt);
            Vector3 faceDirection=Game.LockTarget&&Game.LockTarget.Alive?Game.LockTarget.transform.position-transform.position:desiredDirection;
            faceDirection.y=0;
            if(faceDirection.sqrMagnitude>.01f&&AttackRemaining<=0&&dodgeTime<=0)transform.rotation=Quaternion.RotateTowards(transform.rotation,Quaternion.LookRotation(faceDirection),dt*(Game.LockTarget?480:620));
            if(grounded&&vertical<0)vertical=-2;vertical-=17*dt;
            Vector3 motion=velocity;
            if(dodgeTime>0){dodgeTime=Mathf.Max(0,dodgeTime-dt);float progress=1-dodgeTime/.38f;motion=dodgeDirection*Mathf.Lerp(8.2f,3.4f,progress);}
            // A short authored lunge sells impact without turning attacks into teleports.
            if(AttackRemaining>0&&!Weapon.Ranged&&attackAge<WeaponStrike.windup+WeaponStrike.active&&attackAge>=WeaponStrike.windup*.55f)motion+=transform.forward*(heavy?1.3f:.9f);
            Vector3 before=transform.position;float fallingSpeed=vertical;
            var collision=controller.Move((motion+Vector3.up*vertical)*dt);
            if((collision&CollisionFlags.Above)!=0&&vertical>0)vertical=0;
            Vector3 actual=transform.position-before;actual.y=0;Speed=actual.magnitude/Mathf.Max(.001f,dt);
            // Feed actual displacement back to locomotion after hitting a wall.
            if((collision&CollisionFlags.Sides)!=0&&dodgeTime<=0)velocity=actual/dt;
            bool landed=controller.isGrounded&&!wasGrounded&&fallingSpeed<-3.8f;
            if(landed){landTime=.18f;Game.CameraRig.Impulse(Mathf.Clamp(Mathf.Abs(fallingSpeed)*.006f,.025f,.08f));Game.Feedback.Footstep(true);View.Action("Land",landTime);}
            wasGrounded=controller.isGrounded;
            if(Mathf.Abs(transform.position.x)>305||Mathf.Abs(transform.position.z)>305||transform.position.y<-5)Teleport(Game.World.OnGround(Game.Save.Checkpoint,.25f));
            if(Sprinting)Stamina=Mathf.Max(0,Stamina-17*dt);else if(AttackRemaining<=0&&dodgeTime<=0&&parryTime<=0)Stamina=Mathf.Min(MaxStamina,Stamina+24*Race.mods.staminaRegen*dt);
            Focus=Mathf.Min(MaxFocus,Focus+3*dt);Health=Mathf.Min(MaxHealth,Health+Race.mods.hpRegen*dt);
            if(AttackRemaining>0)
            {
                var strike=WeaponStrike;attackAge+=dt;AttackRemaining=Mathf.Max(0,AttackRemaining-dt);
                if(View.CurrentAnimation=="Attack")
                {
                    float pose=attackAge<strike.windup?.5f*attackAge/Mathf.Max(.001f,strike.windup):.5f+.5f*(attackAge-strike.windup)/Mathf.Max(.001f,strike.active+strike.recovery);
                    View.ActionProgress(pose);
                }
                else View.ActionProgress(MotionRules.AttackPose(attackAge,strike));
                if(!hit&&attackAge>=strike.windup){hit=true;ResolveHit(strike);}
                if(AttackRemaining<=0)ConsumeBufferedAction();
            }
            else if(hurtTime>0||dodgeTime>0||parryTime>0||landTime>0){}
            else if(!controller.isGrounded){if(vertical>1)View.Play("Jump");else View.Play("Fall");}
            else View.Locomotion(transform.InverseTransformDirection(actual/dt),scale,Game.LockTarget!=null,dt);
            Vector3 localAcceleration=transform.InverseTransformDirection((velocity-previousVelocity)/Mathf.Max(.001f,dt));
            Vector3 localVelocity=transform.InverseTransformDirection(velocity);
            View.Lean(AttackRemaining>0||!grounded?0:Speed*.6f+localAcceleration.z*.12f,-localAcceleration.x*.25f-localVelocity.x*.5f,dt);
            if(controller.isGrounded&&dodgeTime<=0&&AttackRemaining<=0&&Speed>.6f)
            {
                footstepDistance+=actual.magnitude;float stepLength=Sprinting?1.4f:walk?.75f:1.05f;
                if(footstepDistance>=stepLength){footstepDistance%=stepLength;Game.Feedback.Footstep(false);}
            }
            else footstepDistance=0;
        }
        void ResolveHit(Strike strike)
        {
            float range=Weapon.Ranged?22:Mathf.Clamp(strike.reach/35,1.5f,3.4f);
            bool counter=counterUntil>=Time.time,connected=false;
            foreach(var enemy in Game.Enemies)
            {
                if(!enemy||!enemy.Alive)continue;Vector3 delta=enemy.transform.position-transform.position;delta.y=0;
                if(delta.magnitude>range||Vector3.Angle(transform.forward,delta)>(Weapon.Ranged?14:Mathf.Max(20,strike.arc*Mathf.Rad2Deg*.5f)))continue;
                Vector3 start=transform.position+Vector3.up,target=enemy.transform.position+Vector3.up;
                if(Physics.Linecast(start,target,out var block,~0,QueryTriggerInteraction.Ignore)&&block.collider.GetComponentInParent<EnemyAgent>()!=enemy)continue;
                enemy.Hurt(strike.damage*Race.mods.damage*(1+Game.Save.level*.04f)*(counter?1.5f:1),heavy);
                if(!connected)Game.Feedback.Impact(enemy.transform.position+Vector3.up,delta.normalized,heavy,false);
                connected=true;if(Weapon.Ranged)break;
            }
            if(connected&&counter)counterUntil=-100;
        }
    }
}
