using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;

namespace AshenCrown
{
    [Serializable] public sealed class PilgrimageSave
    {
        public int version=1,level=1,runes,tears=3;
        public string race="human",weapon="longsword",ending="";
        public float checkpointX=2.25f,checkpointZ=111;
        public bool malva,guide,kingAwake,kingDefeated;
        public List<string> slain=new List<string>(),stones=new List<string>(),gifts=new List<string>(),memories=new List<string>();
        public Vector3 Checkpoint=>new Vector3(checkpointX,0,checkpointZ);
        public int Sentinels=>slain.FindAll(s=>s.StartsWith("sentinel-")).Count;
        static string qaDirectory;
        public static void UseQaDirectory(string directory){qaDirectory=directory;}
        public static string SavePath=>Path.Combine(qaDirectory??Application.persistentDataPath,"unity-pilgrimage-v1.json");
        public static bool Exists=>File.Exists(SavePath)||File.Exists(SavePath+".bak");
        public bool Validate(ValleyContent content)
        {
            return version==1 && Array.Exists(content.races,r=>r.id==race) && Array.Exists(content.weapons,w=>w.id==weapon)
                && !float.IsNaN(checkpointX)&&!float.IsNaN(checkpointZ)&&Mathf.Abs(checkpointX)<305&&Mathf.Abs(checkpointZ)<305
                && level>=1&&level<=200&&runes>=0&&tears>=0&&tears<=10&&slain!=null&&stones!=null&&gifts!=null&&memories!=null;
        }
        public static PilgrimageSave Load(ValleyContent content)
        {
            foreach(var path in new[]{SavePath,SavePath+".bak"})
            {
                try { if(!File.Exists(path))continue;var data=JsonUtility.FromJson<PilgrimageSave>(File.ReadAllText(path));if(data!=null&&data.Validate(content))return data; }
                catch(Exception e){Debug.LogWarning("Could not load Unity save: "+e.Message);}
            }
            return null;
        }
        public void Write()
        {
            Directory.CreateDirectory(Path.GetDirectoryName(SavePath));
            string temporary=SavePath+".tmp";File.WriteAllText(temporary,JsonUtility.ToJson(this,true));
            if(File.Exists(SavePath))File.Replace(temporary,SavePath,SavePath+".bak");else File.Move(temporary,SavePath);
        }
    }
}
