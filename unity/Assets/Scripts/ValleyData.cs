using System;
using UnityEngine;

namespace AshenCrown
{
    [Serializable] public class Point { public float x, y; public Vector3 Position => new Vector3(x / 20f, 0, y / 20f); }
    [Serializable] public class Bloodline
    {
        public string id, name, title, blurb, passive, passiveDesc, accent;
        public Modifiers mods;
        public Color Accent { get { return ColorUtility.TryParseHtmlString(accent, out var c) ? c : Color.white; } }
    }
    [Serializable] public class Modifiers
    {
        public float hp = 1, stamina = 1, fp = 1, speed = 1, damage = 1, defense, staminaRegen = 1, hpRegen, runeGain = 1;
        public float dodgeCost = 1, iframes = 1;
    }
    [Serializable] public class Strike { public float damage, windup, active, recovery, stamina, reach, arc; }
    [Serializable] public class Armament
    {
        public string id, name, type, blurb; public float slow, reach; public Strike light, heavy;
        public bool Ranged => id == "flintlock" || id == "repeater" || id == "blunderbuss" || id == "handcannon";
    }
    [Serializable] public class House : Point { public float w, d, h, roofH; public int id, style; public string wallColor, roofColor; }
    [Serializable] public class Resident : Point { public string id, name, title, greet, give, after; }
    [Serializable] public class Stone : Point { public string id, name, regionId, regionName; }
    [Serializable] public class SentinelCamp : Point { public int id; }
    [Serializable] public class WardenSpot : Point { public string id, name, kind, region; }
    [Serializable] public class Region : Point { public string id, name, biome, tint; public float r; }
    [Serializable] public class Route { public float width; public Point[] pts; }
    [Serializable] public class River { public string name; public float width; public Point[] points; }
    [Serializable] public class Lake : Point { public string name; public float rx, ry, level; }
    [Serializable] public class Bridge : Point { public string id; public float w, d, angle, level; }
    [Serializable] public class ValleyContent
    {
        public Bloodline[] races; public Armament[] weapons; public Region[] regions;
        public Point villageStart, guide, monolith, godflame, portal;
        public House[] houses; public Resident[] npcs; public Stone[] waystones;
        public SentinelCamp[] camps; public WardenSpot[] fieldBosses;
        public Point[] hollowSpawns; public Route[] mapRoads; public River river; public Lake[] lakes; public Bridge[] bridges;
        public static ValleyContent Load()
        {
            var text = Resources.Load<TextAsset>("Data/valley");
            if (!text) throw new InvalidOperationException("Missing exported valley content. Run .dev/export-unity-content.js.");
            return JsonUtility.FromJson<ValleyContent>(text.text);
        }
    }
}
