using UnityEngine;

namespace AshenCrown
{
    public enum MotionAction { None, LightAttack, HeavyAttack, Dodge, Parry, Jump }

    // Kept independent of scene objects so the timing/geometry rules can be checked.
    public static class MotionRules
    {
        public const float InputBuffer = .18f, CoyoteTime = .12f;
        public static bool BufferAlive(float deadline,float now,float delta)=>deadline>=now-Mathf.Max(0,delta);
        public static float Damping(float sharpness, float delta) => 1-Mathf.Exp(-sharpness*Mathf.Max(0,delta));
        public static bool Frontal(Vector3 forward,Vector3 incoming)
        {
            incoming.y=0;forward.y=0;
            return incoming.sqrMagnitude>.0001f && Vector3.Dot(forward.normalized,incoming.normalized)>.25f;
        }
        public static float AttackPose(float age,Strike strike)
        {
            // Authored heavy/alternate clips finish their downswing at 60%.
            if(age<strike.windup)return .60f*Mathf.Clamp01(age/Mathf.Max(.001f,strike.windup));
            if(age<strike.windup+strike.active)return .60f+.12f*Mathf.Clamp01((age-strike.windup)/Mathf.Max(.001f,strike.active));
            return .72f+.28f*Mathf.Clamp01((age-strike.windup-strike.active)/Mathf.Max(.001f,strike.recovery));
        }
    }
}
