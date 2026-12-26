using UnityEngine;

namespace AshenCrown
{
    [RequireComponent(typeof(Camera))]
    public sealed class PilgrimCamera : MonoBehaviour
    {
        public PilgrimController Target;
        public EnemyAgent LockTarget;
        public float Yaw=180,Pitch=16,Distance=4.8f;
        public bool TestOrbit;
        public float CollisionDistance { get; private set; }
        Camera cameraComponent;
        Vector3 focus,focusVelocity;
        float collisionVelocity,focusYaw,focusPitch,shake,shakeUntil;
        bool reset=true;
        readonly RaycastHit[] collisions=new RaycastHit[32];
        public void Initialize(PilgrimController target)
        {
            Target=target;cameraComponent=GetComponent<Camera>();cameraComponent.fieldOfView=62;
            cameraComponent.nearClipPlane=.08f;cameraComponent.farClipPlane=900;cameraComponent.allowHDR=true;cameraComponent.allowMSAA=true;
            gameObject.AddComponent<AudioListener>();gameObject.AddComponent<CinematicRenderer>();ResetPosition();
        }
        public void ResetPosition(){reset=true;focusVelocity=Vector3.zero;collisionVelocity=0;shake=0;}
        public void Impulse(float strength)
        {
            shake=Mathf.Max(shake,Mathf.Clamp(strength,0,.15f));shakeUntil=Time.unscaledTime+.19f;
        }
        float ClearDistance(Vector3 origin,Vector3 direction,float distance)
        {
            int count=Physics.SphereCastNonAlloc(origin,.24f,direction,collisions,distance,~(1<<8),QueryTriggerInteraction.Ignore);
            float nearest=distance;
            for(int i=0;i<count;i++)
            {
                var hit=collisions[i];if(!hit.collider||hit.collider.transform.IsChildOf(Target.transform))continue;
                nearest=Mathf.Min(nearest,Mathf.Max(.32f,hit.distance-.12f));
            }
            return nearest;
        }
        void LateUpdate()
        {
            if(!Target)return;
            float dt=Mathf.Min(Time.unscaledDeltaTime,.05f);bool play=Target.Game.Mode==GameMode.Playing;
            if(play&&!TestOrbit)
            {
                if(Cursor.lockState==CursorLockMode.Locked)
                {
                    Yaw+=Input.GetAxisRaw("Mouse X")*3.1f;
                    Pitch=Mathf.Clamp(Pitch-Input.GetAxisRaw("Mouse Y")*2.3f,-12,66);
                }
                Distance=Mathf.Clamp(Distance-Input.mouseScrollDelta.y*.55f,2.25f,8.7f);
            }
            bool locked=play&&LockTarget&&LockTarget.Alive;
            if(locked&&!TestOrbit)
            {
                Vector3 delta=LockTarget.transform.position-Target.transform.position;
                float lockYaw=Mathf.Atan2(delta.x,delta.z)*Mathf.Rad2Deg;
                Yaw=Mathf.LerpAngle(Yaw,lockYaw,MotionRules.Damping(6,dt));
            }
            Vector3 wantedFocus=Target.transform.position+Vector3.up*(Target.View.Height*.70f);
            if(play)
            {
                Vector3 lead=Target.PlanarVelocity*.055f;lead.y=0;wantedFocus+=Vector3.ClampMagnitude(lead,.35f);
            }
            if(reset)
            {
                focus=wantedFocus;focusYaw=Yaw;focusPitch=Pitch;CollisionDistance=Distance;reset=false;
            }
            // Stabilize jump/terrain height, while keeping horizontal tracking responsive.
            Vector3 smoothed=Vector3.SmoothDamp(focus,wantedFocus,ref focusVelocity,.065f,Mathf.Infinity,dt);
            focus=smoothed;
            focusYaw=Mathf.LerpAngle(focusYaw,Yaw,MotionRules.Damping(28,dt));
            focusPitch=Mathf.Lerp(focusPitch,Pitch,MotionRules.Damping(24,dt));
            Quaternion orbit=Quaternion.Euler(focusPitch,focusYaw,0);
            Vector3 back=-(orbit*Vector3.forward);
            float wantedDistance=Distance;
            if(locked)wantedDistance+=Mathf.Clamp(Vector3.Distance(Target.transform.position,LockTarget.transform.position)*.06f,0,.8f);
            float clear=ClearDistance(focus,back,wantedDistance);
            // Snap inward before penetrating a wall; ease outward to avoid camera popping.
            if(clear<CollisionDistance){CollisionDistance=clear;collisionVelocity=0;}
            else CollisionDistance=Mathf.SmoothDamp(CollisionDistance,clear,ref collisionVelocity,.19f,Mathf.Infinity,dt);
            Vector3 position=focus+back*CollisionDistance;
            Vector3 look=focus;
            if(locked)look=Vector3.Lerp(focus,LockTarget.transform.position+Vector3.up*(LockTarget.View.Height*.55f),.32f);
            if(play&&shakeUntil>Time.unscaledTime)
            {
                float envelope=Mathf.Clamp01((shakeUntil-Time.unscaledTime)/.19f);
                Vector3 offset=orbit*new Vector3((Mathf.PerlinNoise(Time.unscaledTime*37,4)-.5f)*2,(Mathf.PerlinNoise(8,Time.unscaledTime*41)-.5f)*2,0)*shake*envelope;
                // An impulse must never push a close camera through its obstruction.
                if(CollisionDistance>.7f&&ClearDistance(position,offset.normalized,offset.magnitude)>=offset.magnitude)position+=offset;
            }
            else shake=0;
            transform.position=position;
            Vector3 facing=look-position;if(facing.sqrMagnitude>.0001f)transform.rotation=Quaternion.LookRotation(facing,Vector3.up);
            float fov=62+(play&&Target.Sprinting?5:0)+(locked?1.5f:0);
            cameraComponent.fieldOfView=Mathf.Lerp(cameraComponent.fieldOfView,fov,MotionRules.Damping(5,dt));
        }
    }
}
