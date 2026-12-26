using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace AshenCrown
{
    public enum GameMode { Title, Creation, Playing, Paused, Journal, Map, Ending, Dead }
    public sealed class AshenGame : MonoBehaviour
    {
        public ValleyWorld World { get; private set; }
        public ValleyContent Content { get; private set; }
        public PilgrimController Player { get; private set; }
        public Camera Camera { get; private set; }
        public PilgrimCamera CameraRig { get; private set; }
        public PilgrimageSave Save { get; private set; }
        public CombatFeedback Feedback { get; private set; }
        public CinematicRenderer Graphics { get; private set; }
        public float SimulationDelta=>Feedback&&Feedback.HitPauseActive?0:Time.deltaTime;
        public GameMode Mode { get; private set; }
        public readonly List<EnemyAgent> Enemies=new List<EnemyAgent>();
        public EnemyAgent LockTarget { get; private set; }
        public float HitFlash;
        public bool SuppressSaves;
        int raceIndex,weaponIndex,journalTab;
        string notice="",dialogueTitle="",dialogueText="";
        float noticeTime,autoSave,dialogueTime,deadTime;
        Texture2D pixel;
        GUIStyle title,heading,body,button,small,center,objective;
        GUIStyle eyebrow,centeredEyebrow,section,subtitle,display,wordmark,entry,right,centeredSmall,meterLabel,selection,mapLabel;
        Font headingFont;
        Texture2D[] buttonSurfaces;
        static readonly Color uiInk=new Color(.075f,.080f,.083f);
        static readonly Color uiBronze=new Color(.80f,.69f,.51f);
        static readonly Color uiBorder=new Color(.39f,.34f,.27f,.65f);
        static readonly Color uiText=new Color(.88f,.85f,.79f);
        static readonly Color uiMuted=new Color(.82f,.81f,.77f);
        static readonly Color uiHealth=new Color(.56f,.26f,.23f);
        static readonly Color uiStamina=new Color(.42f,.50f,.35f);
        static readonly Color uiFocus=new Color(.36f,.47f,.58f);
        static readonly Color mapPilgrim=new Color(180/255f,125/255f,57/255f);
        static readonly Color mapStone=new Color(73/255f,127/255f,181/255f);
        static readonly string[] journalTabs={"Story","Armaments","Waystones"};
        bool styles;
        EnemyAgent king;
        public static AshenGame Instance { get; private set; }

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void Boot()
        {
            if(FindAnyObjectByType<AshenGame>())return;
            new GameObject("Ashen Crown · Native Unity").AddComponent<AshenGame>();
        }
        void Awake()
        {
            Instance=this;DontDestroyOnLoad(gameObject);
            Application.targetFrameRate=90;QualitySettings.vSyncCount=1;
            pixel=new Texture2D(1,1);pixel.SetPixel(0,0,Color.white);pixel.Apply();
            Content=ValleyContent.Load();
            World=new GameObject("The Verdant Reach").AddComponent<ValleyWorld>();World.Build(Content);
            var playerObject=new GameObject("The Ashen Pilgrim");Player=playerObject.AddComponent<PilgrimController>();Player.Game=this;
            raceIndex=0;weaponIndex=0;Player.Configure(Content.races[raceIndex],Content.weapons[weaponIndex]);
            Player.Teleport(World.OnGround(Content.villageStart.Position,.2f));
            var cameraObject=new GameObject("Pilgrim Camera");Camera=cameraObject.AddComponent<Camera>();Camera.tag="MainCamera";CameraRig=cameraObject.AddComponent<PilgrimCamera>();CameraRig.Initialize(Player);Graphics=cameraObject.GetComponent<CinematicRenderer>();
            Feedback=gameObject.AddComponent<CombatFeedback>();Feedback.Game=this;
            SpawnResidents();
            ShowTitle();
        }
        void SpawnResidents()
        {
            string[] races={"human","elf","dwarf","fae"};int index=0;
            foreach(var npc in Content.npcs)
            {
                var root=new GameObject(npc.name+" · "+npc.title);root.transform.position=World.OnGround(npc.Position,.03f);
                root.transform.rotation=Quaternion.Euler(0,npc.x<0?65:-65,0);
                var view=root.AddComponent<CharacterView>();view.Load(races[index++%races.Length]);view.Play("Idle",.75f);
                var collider=root.AddComponent<CapsuleCollider>();collider.radius=.28f;collider.height=view.Height;collider.center=Vector3.up*view.Height*.5f;
            }
            var witness=new GameObject("The Last Witness");witness.transform.position=World.OnGround(Content.guide.Position,.03f);witness.transform.rotation=Quaternion.Euler(0,195,0);
            var witnessView=witness.AddComponent<CharacterView>();witnessView.Load("fae");witnessView.Play("Idle",.7f);
            var witnessCollider=witness.AddComponent<CapsuleCollider>();witnessCollider.radius=.28f;witnessCollider.height=witnessView.Height;witnessCollider.center=Vector3.up*witnessView.Height*.5f;
        }
        void ShowTitle()
        {
            Mode=GameMode.Title;Player.gameObject.SetActive(false);Cursor.lockState=CursorLockMode.None;Cursor.visible=true;
        }
        public void NewJourney()
        {
            Save=new PilgrimageSave();raceIndex=0;weaponIndex=0;Mode=GameMode.Creation;Player.gameObject.SetActive(true);RefreshPreview();
        }
        public void ContinueJourney()
        {
            Save=PilgrimageSave.Load(Content);if(Save==null){Notify("No valid Unity save found");return;}
            raceIndex=Array.FindIndex(Content.races,r=>r.id==Save.race);weaponIndex=Array.FindIndex(Content.weapons,w=>w.id==Save.weapon);
            raceIndex=Mathf.Max(0,raceIndex);weaponIndex=Mathf.Max(0,weaponIndex);
            BeginPlaying(true);
        }
        void RefreshPreview()
        {
            Player.Configure(Content.races[raceIndex],Content.weapons[weaponIndex]);
            Player.Teleport(World.OnGround(Content.villageStart.Position,.035f));
            Player.transform.rotation=Quaternion.identity;
            CameraRig.Yaw=160;CameraRig.Pitch=8;CameraRig.Distance=3.3f;
        }
        public void SelectBloodline(string id)
        {
            int found=Array.FindIndex(Content.races,r=>r.id==id);if(found>=0){raceIndex=found;RefreshPreview();}
        }
        public void SelectArmament(string id)
        {
            int found=Array.FindIndex(Content.weapons,w=>w.id==id);if(found>=0){weaponIndex=found;RefreshPreview();}
        }
        public void BeginPlaying(bool restored=false)
        {
            if(!restored){Save.race=Content.races[raceIndex].id;Save.weapon=Content.weapons[weaponIndex].id;Save.checkpointX=Content.villageStart.x/20;Save.checkpointZ=Content.villageStart.y/20;if(!SuppressSaves)Save.Write();}
            Time.timeScale=1;Feedback.ResetFeedback();
            Player.gameObject.SetActive(true);Player.Configure(Content.races[raceIndex],Content.weapons[weaponIndex]);Player.Teleport(World.OnGround(Save.Checkpoint,.25f));
            Player.transform.rotation=Quaternion.Euler(0,180,0);CameraRig.Yaw=180;CameraRig.Pitch=16;CameraRig.Distance=4.8f;CameraRig.ResetPosition();
            SpawnEnemies();Mode=GameMode.Playing;Cursor.lockState=CursorLockMode.Locked;Cursor.visible=false;
            dialogueTitle="";dialogueText="";Notify(restored?"Pilgrimage restored":"The road remembers your first step");
        }
        void SpawnEnemies()
        {
            foreach(var enemy in Enemies)if(enemy)Destroy(enemy.gameObject);Enemies.Clear();LockTarget=null;CameraRig.LockTarget=null;king=null;
            int index=0;
            foreach(var p in Content.hollowSpawns)
            {
                Vector3 position=World.OnGround(p.Position,.2f);SpawnEnemy("hollow-"+index,"Ash Hollow",index%3==0?"orc":"human",position,70,13);index++;
            }
            foreach(var camp in Content.camps)
            {
                string id="sentinel-"+camp.id;if(Save.slain.Contains(id))continue;
                var e=SpawnEnemy(id,new[]{"Edda, the Reed Blade","Orin, the Ember Shield","Sere, the Last Vigil"}[camp.id%3],camp.id==1?"elf":camp.id==2?"draconid":"human",World.OnGround(camp.Position,.2f),220,24);e.Sentinel=true;
            }
            foreach(var spot in Content.fieldBosses)
            {
                string id="warden-"+spot.id;if(Save.slain.Contains(id))continue;
                var e=SpawnEnemy(id,spot.name,spot.kind=="cindersaint"?"draconid":spot.kind=="voidwalker"?"fae":"orc",World.OnGround(spot.Position,.2f),310,28);e.Warden=true;
            }
            if(Save.kingAwake&&!Save.kingDefeated)SpawnKing();
        }
        EnemyAgent SpawnEnemy(string id,string display,string race,Vector3 position,float health,float damage)
        {
            var obj=new GameObject(display);var e=obj.AddComponent<EnemyAgent>();e.Game=this;e.Id=id;e.DisplayName=display;e.Damage=damage;
            e.Initialize(race,position,health);Enemies.Add(e);return e;
        }
        void SpawnKing()
        {
            if(king&&king.Alive)return;
            king=SpawnEnemy("hollow-king","The Hollow King","human",World.OnGround(Vector3.zero,.2f),620,36);king.King=true;king.transform.localScale=Vector3.one*1.16f;
            Dialogue("The Hollow King","You came to end the dawn. I have forgotten what morning costs, but my hands still remember the crown.",7);
        }
        public void OnEnemyKilled(EnemyAgent enemy)
        {
            if(LockTarget==enemy)SetLock(null);
            int reward=enemy.King?1600:enemy.Warden?500:enemy.Sentinel?450:45;Save.runes+=Mathf.RoundToInt(reward*Player.Race.mods.runeGain);
            if(enemy.Sentinel||enemy.Warden)if(!Save.slain.Contains(enemy.Id))Save.slain.Add(enemy.Id);
            if(enemy.Sentinel)Notify(enemy.DisplayName+" is remembered · "+Save.Sentinels+" / 3");
            else if(enemy.Warden)Notify(enemy.DisplayName+" falls · +"+reward+" runes");
            if(enemy.King){Save.kingDefeated=true;Mode=GameMode.Ending;Cursor.lockState=CursorLockMode.None;Cursor.visible=true;Dialogue("The Crown Falls Silent","For the first time in three hundred years, the dawn belongs to nobody.",12);}
            if(Save.runes>=Save.level*900){Save.runes-=Save.level*900;Save.level++;Notify("Pilgrim level "+Save.level+" · vitality and damage increased");}
            Store();
        }
        public void Die()
        {
            Mode=GameMode.Dead;deadTime=2.8f;Cursor.lockState=CursorLockMode.None;Cursor.visible=true;SetLock(null);Store();
        }
        public void Store()
        {
            if(Save==null||SuppressSaves)return;Save.race=Player.Race.id;Save.weapon=Player.Weapon.id;Save.Write();
        }
        void Update()
        {
            HitFlash=Mathf.Max(0,HitFlash-Time.unscaledDeltaTime);noticeTime-=Time.unscaledDeltaTime;dialogueTime-=Time.unscaledDeltaTime;
            if(Mode==GameMode.Dead)
            {
                deadTime-=Time.unscaledDeltaTime;if(deadTime<=0){Player.Health=Player.MaxHealth;Player.Stamina=Player.MaxStamina;Player.Focus=Player.MaxFocus;Player.Teleport(World.OnGround(Save.Checkpoint,.25f));Mode=GameMode.Playing;Cursor.lockState=CursorLockMode.Locked;Cursor.visible=false;SpawnEnemies();}
                return;
            }
            if(Input.GetKeyDown(KeyCode.F8)&&Graphics){Graphics.Toggle();Notify(Graphics.Cinematic?"Cinematic graphics":"Balanced graphics");}
            if(Input.GetKeyDown(KeyCode.Escape))
            {
                if(Mode==GameMode.Playing)SetMode(GameMode.Paused);else if(Mode==GameMode.Paused||Mode==GameMode.Journal||Mode==GameMode.Map)SetMode(GameMode.Playing);
            }
            if(Mode!=GameMode.Playing)return;
            autoSave+=Time.deltaTime;if(autoSave>15){autoSave=0;Store();}
            if(Input.GetKeyDown(KeyCode.N))SetMode(GameMode.Journal);
            if(Input.GetKeyDown(KeyCode.Tab))SetMode(GameMode.Map);
            if(Input.GetKeyDown(KeyCode.L))ToggleLock();
            if(Input.GetKeyDown(KeyCode.E)&&LockTarget)CycleLock();
            if(Input.GetKeyDown(KeyCode.F))Interact();
        }
        void SetMode(GameMode mode)
        {
            Player.ClearInputBuffer();
            if(mode==GameMode.Playing){Player.View.Freeze(false);Feedback.ResetFeedback();}
            Mode=mode;bool play=mode==GameMode.Playing;Time.timeScale=play?1:0;Cursor.lockState=play?CursorLockMode.Locked:CursorLockMode.None;Cursor.visible=!play;
        }
        void Interact()
        {
            Vector3 p=Player.transform.position;
            var npc=Content.npcs.OrderBy(n=>Vector3.Distance(p,n.Position)).FirstOrDefault();
            if(npc!=null&&Vector3.Distance(p,npc.Position)<3.2f)
            {
                if(npc.id=="alchemist")
                {
                    bool first=!Save.malva;Save.malva=true;Dialogue("Sister Malva",first?"You came back. Last time you asked me to remember your name. I could not. I can still remember your kindness. Go through the gate; the Last Witness knows what the crown is doing.":"A world is more than its sunrise. Find the memories the crown could not burn.",8);
                    if(first){Save.tears=Mathf.Min(5,Save.tears+1);Notify("Malva gives you a Crimson Tear");}
                }
                else
                {
                    Dialogue(npc.name,npc.greet,7);
                    if(!Save.gifts.Contains(npc.id)){Save.gifts.Add(npc.id);Save.runes+=120;Notify("A kindness remembered · +120 runes");}
                }
                Store();return;
            }
            if(Vector3.Distance(p,Content.guide.Position)<3.5f)
            {
                if(!Save.malva){Dialogue("The Last Witness","A promise begins in Hearthglen. Speak with Malva first.",6);return;}
                Save.guide=true;Dialogue("The Last Witness","Edda. Orin. Sere. Break their vigils, gather the names they surrendered, and touch the Godflame. The king will fight because the crown has forgotten how to let go.",9);Store();return;
            }
            var stone=Content.waystones.OrderBy(w=>Vector3.Distance(p,w.Position)).FirstOrDefault();
            if(stone!=null&&Vector3.Distance(p,stone.Position)<3.2f)
            {
                if(!Save.stones.Contains(stone.id)){Save.stones.Add(stone.id);Save.runes+=90;Notify(stone.name+" remembers you · +90 runes");}
                Save.checkpointX=stone.x/20;Save.checkpointZ=stone.y/20;Player.Health=Player.MaxHealth;Player.Stamina=Player.MaxStamina;Player.Focus=Player.MaxFocus;Store();return;
            }
            if(Vector3.Distance(p,Content.monolith.Position)<4)
            {
                Save.checkpointX=Content.monolith.x/20;Save.checkpointZ=Content.monolith.y/20;Player.Health=Player.MaxHealth;Player.Stamina=Player.MaxStamina;Player.Focus=Player.MaxFocus;Notify("The Monolith remembers this rest");Store();return;
            }
            if(Vector3.Distance(p,Content.godflame.Position)<4)
            {
                if(!Save.guide||Save.Sentinels<3){Dialogue("The Godflame",Save.guide?"Three names hold the gate. Return them all.":"The flame does not know you yet.",5);return;}
                if(!Save.kingAwake){Save.kingAwake=true;Store();SpawnKing();}else if(Save.kingDefeated)Mode=GameMode.Ending;return;
            }
            Notify("Nothing nearby answers");
        }
        string InteractionHint()
        {
            Vector3 p=Player.transform.position;
            if(Content.npcs.Any(n=>Vector3.Distance(p,n.Position)<3.2f))return "F · Speak";
            if(Vector3.Distance(p,Content.guide.Position)<3.5f)return "F · Speak to the Last Witness";
            if(Content.waystones.Any(w=>Vector3.Distance(p,w.Position)<3.2f))return "F · Light waystone and rest";
            if(Vector3.Distance(p,Content.monolith.Position)<4)return "F · Rest at the Monolith";
            if(Vector3.Distance(p,Content.godflame.Position)<4)return "F · Touch the Godflame";
            return "";
        }
        void ToggleLock()
        {
            if(LockTarget){SetLock(null);return;}
            var best=Enemies.Where(e=>e&&e.Alive&&Vector3.Distance(Player.transform.position,e.transform.position)<24).OrderBy(e=>Vector3.Angle(Camera.transform.forward,e.transform.position-Player.transform.position)+Vector3.Distance(Player.transform.position,e.transform.position)*.3f).FirstOrDefault();SetLock(best);
        }
        void CycleLock()
        {
            var viable=Enemies.Where(e=>e&&e.Alive&&Vector3.Distance(Player.transform.position,e.transform.position)<24).OrderBy(e=>Mathf.Atan2((e.transform.position-Player.transform.position).x,(e.transform.position-Player.transform.position).z)).ToList();
            if(viable.Count<2)return;int current=viable.IndexOf(LockTarget);SetLock(viable[(current+1)%viable.Count]);
        }
        void SetLock(EnemyAgent enemy){LockTarget=enemy;CameraRig.LockTarget=enemy;}
        string Objective()
        {
            if(!Save.malva)return "Speak to Sister Malva in Hearthglen Village";
            if(!Save.guide)return "Pass the Ashen Gate and find the Last Witness";
            if(Save.Sentinels<3)return "Return the erased names · Sentinels "+Save.Sentinels+" / 3";
            if(!Save.kingAwake)return "Touch the Godflame in the ancient ring";
            if(!Save.kingDefeated)return "Defeat the Hollow King";
            if(string.IsNullOrEmpty(Save.ending))return "Choose the fate of the crown";
            return "Explore the valley · the road is yours";
        }
        public void Notify(string text,float seconds=3){notice=text;noticeTime=seconds;}
        void Dialogue(string speaker,string text,float seconds){dialogueTitle=speaker;dialogueText=text;dialogueTime=seconds;}
        void OnApplicationQuit()=>Store();
        void OnApplicationFocus(bool focus){if(!focus)Store();}

        void Styles()
        {
            if(styles)return;styles=true;
            // OS font and three nine-slice button surfaces are built once, never during drawing.
            headingFont=Font.CreateDynamicFontFromOSFont(new[]{"Georgia","Cambria","Times New Roman"},64);
            if(!headingFont)headingFont=GUI.skin.label.font;
            title=new GUIStyle(GUI.skin.label){font=headingFont,fontSize=38,fontStyle=FontStyle.Normal,alignment=TextAnchor.MiddleCenter,normal={textColor=uiText}};
            wordmark=new GUIStyle(title){fontSize=60,alignment=TextAnchor.MiddleLeft};
            heading=new GUIStyle(title){fontSize=24,alignment=TextAnchor.UpperLeft,wordWrap=true};
            body=new GUIStyle(GUI.skin.label){fontSize=15,wordWrap=true,normal={textColor=uiText}};
            small=new GUIStyle(body){fontSize=12,normal={textColor=uiMuted}};
            center=new GUIStyle(body){alignment=TextAnchor.MiddleCenter};
            objective=new GUIStyle(center){fontSize=14};
            eyebrow=new GUIStyle(small){fontSize=11,fontStyle=FontStyle.Bold,normal={textColor=uiBronze}};
            centeredEyebrow=new GUIStyle(eyebrow){alignment=TextAnchor.MiddleCenter};
            section=new GUIStyle(heading){fontSize=19};
            subtitle=new GUIStyle(heading){fontSize=19,fontStyle=FontStyle.Italic,normal={textColor=uiMuted}};
            display=new GUIStyle(heading){fontSize=32,alignment=TextAnchor.MiddleCenter};
            entry=new GUIStyle(body){fontSize=17};
            right=new GUIStyle(small){alignment=TextAnchor.UpperRight};
            centeredSmall=new GUIStyle(small){alignment=TextAnchor.MiddleCenter};
            meterLabel=new GUIStyle(small){fontSize=11,normal={textColor=uiText}};
            mapLabel=new GUIStyle(small){normal={textColor=uiText}};
            buttonSurfaces=new Texture2D[3];
            Color[] surfaces={new Color(.14f,.14f,.14f,.94f),new Color(.22f,.20f,.17f,.98f),new Color(.27f,.23f,.18f,.98f)};
            for(int i=0;i<buttonSurfaces.Length;i++)
            {
                var texture=new Texture2D(3,3,TextureFormat.RGBA32,false){name="Ashen UI button "+i,filterMode=FilterMode.Point,wrapMode=TextureWrapMode.Clamp};
                Color edge=i==0?uiBorder:uiBronze;
                for(int y=0;y<3;y++)for(int x=0;x<3;x++)texture.SetPixel(x,y,x==1&&y==1?surfaces[i]:edge);
                texture.Apply();buttonSurfaces[i]=texture;
            }
            button=new GUIStyle(GUI.skin.button)
            {
                font=headingFont,fontSize=15,fontStyle=FontStyle.Normal,alignment=TextAnchor.MiddleCenter,
                fixedHeight=0,wordWrap=true,border=new RectOffset(1,1,1,1),padding=new RectOffset(12,12,6,6),
                normal={background=buttonSurfaces[0],textColor=uiText},
                hover={background=buttonSurfaces[1],textColor=Color.white},
                active={background=buttonSurfaces[2],textColor=Color.white},
                focused={background=buttonSurfaces[1],textColor=uiText},
                onNormal={background=buttonSurfaces[2],textColor=uiText},
                onHover={background=buttonSurfaces[1],textColor=Color.white},
                onActive={background=buttonSurfaces[2],textColor=Color.white},
                onFocused={background=buttonSurfaces[1],textColor=uiText}
            };
            selection=new GUIStyle(button){normal={background=buttonSurfaces[2],textColor=uiText}};
        }
        void Fill(Rect r,Color c)
        {
            Color previous=GUI.color;GUI.color=c;GUI.DrawTexture(r,pixel);GUI.color=previous;
        }
        bool Button(Rect r,string text)=>GUI.Button(r,text,button);
        void Panel(Rect r,float alpha=.88f)
        {
            Fill(r,new Color(uiInk.r,uiInk.g,uiInk.b,alpha));
            Fill(new Rect(r.x,r.y,r.width,1),uiBorder);Fill(new Rect(r.x,r.yMax-1,r.width,1),uiBorder);
            Fill(new Rect(r.x,r.y,1,r.height),uiBorder);Fill(new Rect(r.xMax-1,r.y,1,r.height),uiBorder);
            Fill(new Rect(r.x+1,r.y+1,Mathf.Min(38,r.width-2),1),uiBronze);
        }
        void Bar(Rect r,float value,float max,Color color,string label)
        {
            bool labeled=!string.IsNullOrEmpty(label);
            if(labeled)
            {
                GUI.Label(new Rect(r.x,r.y,r.width,16),label,meterLabel);
                GUI.Label(new Rect(r.x,r.y,r.width,16),Mathf.CeilToInt(value)+" / "+Mathf.CeilToInt(max),right);
            }
            Rect track=labeled?new Rect(r.x,r.y+17,r.width,Mathf.Max(4,r.height-17)):r;
            Fill(track,new Color(.025f,.028f,.03f,.85f));
            float amount=max>0?Mathf.Clamp01(value/max):0;
            Fill(new Rect(track.x+1,track.y+1,(track.width-2)*amount,Mathf.Max(1,track.height-2)),color);
            Fill(new Rect(track.x,track.yMax-1,track.width,1),uiBorder);
        }
        void OnGUI()
        {
            Styles();float sw=Screen.width,sh=Screen.height;
            if(Mode==GameMode.Title){DrawTitle(sw,sh);return;}
            if(Mode==GameMode.Creation){DrawCreation(sw,sh);return;}
            if(Save==null)return;
            DrawHud(sw,sh);
            if(Mode==GameMode.Paused)DrawPause(sw,sh);
            else if(Mode==GameMode.Journal)DrawJournal(sw,sh);
            else if(Mode==GameMode.Map)DrawMap(sw,sh);
            else if(Mode==GameMode.Ending)DrawEnding(sw,sh);
            else if(Mode==GameMode.Dead){Fill(new Rect(0,0,sw,sh),new Color(.09f,0,0,.63f));GUI.Label(new Rect(0,sh*.38f,sw,80),"YOU WERE REMEMBERED",title);GUI.Label(new Rect(0,sh*.49f,sw,40),"Returning to the last waystone…",center);}
            if(HitFlash>0)Fill(new Rect(0,0,sw,sh),new Color(.5f,.02f,.01f,HitFlash));
        }
        void DrawTitle(float sw,float sh)
        {
            // A translucent veil over the real valley; the horizon remains part of the title.
            Fill(new Rect(0,0,sw,sh),new Color(.055f,.060f,.065f,.24f));
            for(int i=0;i<16;i++)Fill(new Rect(i*sw*.038f,0,sw*.038f+1,sh),new Color(.04f,.043f,.047f,Mathf.Lerp(.30f,0,i/15f)));
            float x=sw*.10f,y=sh*.18f;
            GUI.Label(new Rect(x,y-28,420,22),"THE UNBROKEN DAWN",eyebrow);
            GUI.Label(new Rect(x,y,420,72),"ASHEN",wordmark);
            GUI.Label(new Rect(x,y+62,420,72),"CROWN",wordmark);
            Fill(new Rect(x+3,y+145,54,1),uiBronze);
            GUI.Label(new Rect(x,y+164,360,64),"Every dawn costs a memory.\nThis one will be different.",subtitle);
            float by=sh*.55f;
            if(Button(new Rect(x,by,294,44),"Begin a New Pilgrimage"))NewJourney();
            GUI.enabled=PilgrimageSave.Exists;
            if(Button(new Rect(x,by+54,294,44),"Continue the Pilgrimage"))ContinueJourney();
            GUI.enabled=true;
            if(Button(new Rect(x,by+108,294,44),"Leave the Valley"))Application.Quit();
            Fill(new Rect(0,sh-54,sw,54),new Color(uiInk.r,uiInk.g,uiInk.b,.46f));
            GUI.Label(new Rect(24,sh-37,660,24),"Native Windows build · Unity 6 · keyboard and mouse · Unity edition",small);
            GUI.Label(new Rect(sw-290,sh-37,266,24),"F8 · "+(Graphics&&Graphics.Cinematic?"Cinematic":"Balanced")+" graphics",right);
        }
        void DrawCreation(float sw,float sh)
        {
            Rect p=new Rect(20,20,Mathf.Min(364,sw*.30f),sh-40);Panel(p,.83f);
            var race=Content.races[raceIndex];var weapon=Content.weapons[weaponIndex];
            float x=p.x+22,w=p.width-44;
            GUI.Label(new Rect(x,p.y+19,w,20),"01 / CHOOSE YOUR BLOODLINE",eyebrow);
            GUI.Label(new Rect(x,p.y+47,w,32),race.name,heading);
            GUI.Label(new Rect(x,p.y+81,w,22),race.title,small);
            GUI.Label(new Rect(x,p.y+111,w,60),race.blurb,body);
            GUI.Label(new Rect(x,p.y+181,w,28),race.passive,section);
            GUI.Label(new Rect(x,p.y+214,w,48),race.passiveDesc,body);
            float y=p.y+272,colWidth=(w-10)/2;
            for(int i=0;i<Content.races.Length;i++)
            {
                var r=Content.races[i];
                if(GUI.Button(new Rect(x+(i%2)*(colWidth+10),y+(i/2)*43,colWidth,36),r.name,i==raceIndex?selection:button)){raceIndex=i;RefreshPreview();}
            }
            y=Mathf.Min(p.y+432,sh-282);
            Fill(new Rect(x,y-14,w,1),uiBorder);
            GUI.Label(new Rect(x,y,w,21),"02 / STARTING ARMAMENT",eyebrow);
            GUI.Label(new Rect(x,y+27,w,42),weapon.name+" · "+weapon.type,body);
            GUI.Label(new Rect(x,y+76,w,44),weapon.blurb,small);
            if(Button(new Rect(x,y+128,colWidth,38),"‹ Previous weapon")){weaponIndex=(weaponIndex-1+Content.weapons.Length)%Content.weapons.Length;RefreshPreview();}
            if(Button(new Rect(x+colWidth+10,y+128,colWidth,38),"Next weapon ›")){weaponIndex=(weaponIndex+1)%Content.weapons.Length;RefreshPreview();}
            if(Button(new Rect(x,p.yMax-60,w,42),"Enter the Verdant Reach"))BeginPlaying();
            GUI.Label(new Rect(sw-380,sh-74,354,52),"Drag the mouse in play · WASD to move\nF8 · Cinematic / Balanced graphics",right);
        }
        void DrawHud(float sw,float sh)
        {
            Panel(new Rect(18,18,256,102),.58f);
            Bar(new Rect(30,25,232,23),Player.Health,Player.MaxHealth,uiHealth,"HEALTH");
            Bar(new Rect(30,55,232,23),Player.Stamina,Player.MaxStamina,uiStamina,"STAMINA");
            Bar(new Rect(30,85,232,23),Player.Focus,Player.MaxFocus,uiFocus,"FOCUS");
            float ow=Mathf.Min(470,sw-650);
            Panel(new Rect(sw/2-ow/2,18,ow,65),.58f);
            GUI.Label(new Rect(sw/2-ow/2+14,24,ow-28,18),"THE UNBROKEN DAWN",centeredEyebrow);
            GUI.Label(new Rect(sw/2-ow/2+14,43,ow-28,35),Objective(),objective);
            Panel(new Rect(sw-304,18,286,61),.55f);
            GUI.Label(new Rect(sw-292,26,262,23),Player.Race.name+" · "+Player.Weapon.name,right);
            GUI.Label(new Rect(sw-292,51,262,22),"Level "+Save.level+" · "+Save.runes+" runes · "+Save.tears+" tears",right);
            Fill(new Rect(0,sh-58,sw,58),new Color(uiInk.r,uiInk.g,uiInk.b,.50f));
            GUI.Label(new Rect(24,sh-51,sw-292,22),"WASD move · Shift sprint · Alt walk · Space jump · J / click attack · K / right-click heavy",small);
            GUI.Label(new Rect(24,sh-30,sw-292,22),"Z / Q dodge · B parry · L lock · E cycle target · F interact · R tear · T Godflame",small);
            GUI.Label(new Rect(sw-278,sh-51,254,22),"N journal · Tab map · Esc pause",right);
            GUI.Label(new Rect(sw-278,sh-30,254,22),"F8 · "+(Graphics&&Graphics.Cinematic?"Cinematic":"Balanced")+" graphics",right);
            string hint=InteractionHint();
            if(hint!="")
            {
                float hw=Mathf.Min(370,sw-48);Panel(new Rect(sw/2-hw/2,sh-108,hw,35),.70f);
                GUI.Label(new Rect(sw/2-hw/2+10,sh-106,hw-20,31),hint,center);
            }
            if(LockTarget&&LockTarget.Alive)
            {
                Panel(new Rect(sw/2-170,98,340,47),.66f);
                GUI.Label(new Rect(sw/2-158,102,316,24),"Locked · "+LockTarget.DisplayName,center);
                Bar(new Rect(sw/2-156,133,312,6),LockTarget.Health,LockTarget.MaxHealth,uiHealth,"");
            }
            if(noticeTime>0)
            {
                float ny=dialogueTime>0?sh-296:sh*.70f,nw=Mathf.Min(520,sw-48);
                Panel(new Rect(sw/2-nw/2,ny,nw,40),.76f);
                GUI.Label(new Rect(sw/2-nw/2+12,ny+3,nw-24,34),notice,center);
            }
            if(dialogueTime>0)
            {
                float dw=Mathf.Min(708,sw-64);Rect d=new Rect(sw/2-dw/2,sh-244,dw,116);Panel(d,.90f);
                GUI.Label(new Rect(d.x+20,d.y+12,d.width-40,28),dialogueTitle,section);
                GUI.Label(new Rect(d.x+20,d.y+46,d.width-40,60),dialogueText,body);
            }
        }
        void DrawPause(float sw,float sh)
        {
            Fill(new Rect(0,0,sw,sh),new Color(.04f,.045f,.05f,.42f));
            Rect p=new Rect(sw/2-192,sh/2-200,384,400);Panel(p,.93f);
            GUI.Label(new Rect(p.x+28,p.y+20,p.width-56,20),"THE ROAD CAN WAIT",eyebrow);
            GUI.Label(new Rect(p.x+28,p.y+47,p.width-56,36),"Pilgrimage Paused",heading);
            if(Button(new Rect(p.x+28,p.y+96,p.width-56,40),"Return to the Road"))SetMode(GameMode.Playing);
            if(Button(new Rect(p.x+28,p.y+145,p.width-56,40),"Journal & Armaments")){journalTab=0;Mode=GameMode.Journal;}
            if(Button(new Rect(p.x+28,p.y+194,p.width-56,40),"Map of the Verdant Reach"))Mode=GameMode.Map;
            if(Button(new Rect(p.x+28,p.y+243,p.width-56,40),"Graphics: "+(Graphics&&Graphics.Cinematic?"Cinematic":"Balanced")+" · F8")&&Graphics)Graphics.Toggle();
            if(Button(new Rect(p.x+28,p.y+292,p.width-56,40),"Save and Leave")){Store();Time.timeScale=1;ShowTitle();}
            GUI.Label(new Rect(p.x+28,p.y+357,p.width-56,23),"Esc · return to the road",centeredSmall);
        }
        void DrawJournal(float sw,float sh)
        {
            Fill(new Rect(0,0,sw,sh),new Color(.04f,.045f,.05f,.43f));
            float pw=Mathf.Min(900,sw-80),ph=Mathf.Min(660,sh-80);
            Rect p=new Rect((sw-pw)/2,(sh-ph)/2,pw,ph);Panel(p,.94f);
            GUI.Label(new Rect(p.x+28,p.y+22,p.width-188,36),"The Pilgrim's Journal",heading);
            for(int i=0;i<3;i++)if(GUI.Button(new Rect(p.x+28+i*150,p.y+74,140,34),journalTabs[i],journalTab==i?selection:button))journalTab=i;
            Fill(new Rect(p.x+28,p.y+120,p.width-56,1),uiBorder);
            float y=p.y+138;
            if(journalTab==0)
            {
                GUI.Label(new Rect(p.x+30,y,p.width-60,42),Objective(),section);
                string story=!Save.malva?"A letter in your own handwriting says not to become the next king. Malva remembers your kindness, though neither of you remembers your name.":!Save.guide?"Malva sent you through the Ashen Gate. The Last Witness has kept the names the crown erased.":Save.Sentinels<3?"Edda, Orin and Sere surrendered their names to hold the dawn. End their vigils, but remember they were people before they became locks.":!Save.kingDefeated?"The three names return. The Godflame opens. Beneath the crown there is no god, only a tired person who has forgotten why morning mattered.":"The crown falls silent. What comes next belongs to nobody but the living.";
                GUI.Label(new Rect(p.x+30,y+58,p.width-60,124),story,entry);
                Fill(new Rect(p.x+30,y+204,p.width-60,1),uiBorder);
                GUI.Label(new Rect(p.x+30,y+226,p.width-60,28),"Road vows",section);
                GUI.Label(new Rect(p.x+30,y+267,p.width-60,108),"Waystones lit  "+Save.stones.Count+" / "+Content.waystones.Length+"\nSentinels remembered  "+Save.Sentinels+" / 3\nWardens defeated  "+Save.slain.Count(s=>s.StartsWith("warden-"))+" / 4",entry);
            }
            else if(journalTab==1)
            {
                GUI.Label(new Rect(p.x+30,y,p.width-60,28),"Collected armaments",section);
                GUI.Label(new Rect(p.x+30,y+34,p.width-60,22),"Equipped · "+Player.Weapon.name,small);
                float cy=y+73,cw=(p.width-72)/2;
                for(int i=0;i<Content.weapons.Length;i++)
                {
                    var w=Content.weapons[i];int col=i%2,row=i/2;
                    Rect r=new Rect(p.x+30+col*(cw+12),cy+row*52,cw,42);
                    if(GUI.Button(r,w.name,w.id==Player.Weapon.id?selection:button)){weaponIndex=i;Player.Equip(w);Save.weapon=w.id;Store();}
                }
            }
            else
            {
                GUI.Label(new Rect(p.x+30,y,p.width-60,28),"Remembered waystones",section);
                float cy=y+42,rowStep=Mathf.Min(43,(p.yMax-24-cy)/Mathf.Max(1,Content.waystones.Length));
                foreach(var w in Content.waystones)
                {
                    bool lit=Save.stones.Contains(w.id);GUI.enabled=lit;
                    if(Button(new Rect(p.x+30,cy,p.width-60,rowStep-5),(lit?"Lit · ":"Unlit · ")+w.name+" · "+w.regionName)&&lit){Player.Teleport(World.OnGround(w.Position,.25f));Save.checkpointX=w.x/20;Save.checkpointZ=w.y/20;Store();SetMode(GameMode.Playing);}
                    GUI.enabled=true;cy+=rowStep;
                }
            }
            if(Button(new Rect(p.xMax-146,p.y+22,118,34),"Close · Esc"))SetMode(GameMode.Playing);
        }
        void DrawMap(float sw,float sh)
        {
            Fill(new Rect(0,0,sw,sh),new Color(.04f,.045f,.05f,.43f));
            float size=Mathf.Min(sw-120,sh-192),left=(sw-size)/2,top=(sh-size)/2+10;
            Rect map=new Rect(left,top,size,size);Panel(new Rect(left-20,top-82,size+40,size+144),.94f);
            Fill(map,new Color(29/255f,32/255f,33/255f));
            Fill(new Rect(left,top,size,1),uiBorder);Fill(new Rect(left,top+size-1,size,1),uiBorder);
            GUI.Label(new Rect(left,top-65,size-116,20),"FIELD NOTES / THE VALLEY",eyebrow);
            GUI.Label(new Rect(left,top-42,size-116,34),"The Verdant Reach",heading);
            GUI.Label(new Rect(left+12,top+10,24,22),"N",mapLabel);
            foreach(var road in Content.mapRoads)
            {
                for(int i=1;i<road.pts.Length;i++)DrawLine(MapPoint(road.pts[i-1].Position,map),MapPoint(road.pts[i].Position,map),new Color(.40f,.38f,.33f),road.width>80?3:2);
            }
            if(Content.river?.points!=null)for(int i=1;i<Content.river.points.Length;i++)DrawLine(MapPoint(Content.river.points[i-1].Position,map),MapPoint(Content.river.points[i].Position,map),new Color(.28f,.36f,.40f),4);
            foreach(var h in Content.houses){Vector2 p=MapPoint(h.Position,map);Fill(new Rect(p.x-2,p.y-2,4,4),uiMuted);}
            foreach(var w in Content.waystones)if(Save.stones.Contains(w.id))
            {
                Vector2 p=MapPoint(w.Position,map);Fill(new Rect(p.x-4,p.y-4,8,8),mapStone);Fill(new Rect(p.x-2,p.y-2,4,4),uiInk);
            }
            Vector2 player=MapPoint(Player.transform.position,map);
            Fill(new Rect(player.x-8,player.y-8,16,16),uiInk);
            Fill(new Rect(player.x-6,player.y-2,12,4),mapPilgrim);Fill(new Rect(player.x-2,player.y-6,4,12),mapPilgrim);
            GUI.Label(new Rect(Mathf.Clamp(player.x+10,left+4,left+size-38),Mathf.Clamp(player.y-12,top+4,top+size-22),34,22),"You",mapLabel);
            float ly=top+size+15;
            Fill(new Rect(left+4,ly+5,10,4),mapPilgrim);Fill(new Rect(left+7,ly+2,4,10),mapPilgrim);
            GUI.Label(new Rect(left+22,ly,70,21),"You",small);
            Fill(new Rect(left+96,ly+3,8,8),mapStone);Fill(new Rect(left+98,ly+5,4,4),uiInk);
            GUI.Label(new Rect(left+114,ly,210,21),"Remembered waystones",small);
            Fill(new Rect(left+332,ly+5,4,4),uiMuted);GUI.Label(new Rect(left+347,ly,130,21),"Dwellings",small);
            GUI.Label(new Rect(left,ly+25,size,22),"Gold: you · Blue: remembered waystones · Tab / Esc: close",centeredSmall);
            if(Button(new Rect(left+size-94,top-46,94,34),"Close"))SetMode(GameMode.Playing);
        }
        Vector2 MapPoint(Vector3 p,Rect map)=>new Vector2(map.center.x+p.x/520*map.width,map.center.y-p.z/520*map.height);
        void DrawLine(Vector2 a,Vector2 b,Color color,float width)
        {
            Matrix4x4 old=GUI.matrix;float angle=Mathf.Atan2(b.y-a.y,b.x-a.x)*Mathf.Rad2Deg;float length=Vector2.Distance(a,b);GUIUtility.RotateAroundPivot(angle,a);Fill(new Rect(a.x,a.y-width/2,length,width),color);GUI.matrix=old;
        }
        void DrawEnding(float sw,float sh)
        {
            Fill(new Rect(0,0,sw,sh),new Color(.04f,.045f,.05f,.43f));
            float pw=Mathf.Min(640,sw-80);Rect p=new Rect((sw-pw)/2,sh/2-190,pw,380);Panel(p,.93f);
            GUI.Label(new Rect(p.x+30,p.y+22,p.width-60,23),"THE CROWN FALLS SILENT",centeredEyebrow);
            GUI.Label(new Rect(p.x+28,p.y+54,p.width-56,48),"AN UNWRITTEN MORNING",display);
            Fill(new Rect(p.center.x-27,p.y+111,54,1),uiBronze);
            GUI.Label(new Rect(p.x+40,p.y+135,p.width-80,72),"The crown lies quiet. You can break its last ember and return dawn to the living, or become its keeper and carry the cost knowingly.",center);
            float cw=(p.width-84)/2;
            if(Button(new Rect(p.x+28,p.y+230,cw,46),"Walk the Unwritten Road")){Save.ending="dawn";Store();SetMode(GameMode.Playing);Notify("The crown is broken. Dawn belongs to the living.",6);}
            if(Button(new Rect(p.center.x+14,p.y+230,cw,46),"Keep the Last Light")){Save.ending="keeper";Store();SetMode(GameMode.Playing);Notify("You keep the light, but no name is erased again.",6);}
            if(!string.IsNullOrEmpty(Save.ending)&&Button(new Rect(p.center.x-145,p.y+309,290,42),"Continue Exploring"))SetMode(GameMode.Playing);
        }
    }
}
