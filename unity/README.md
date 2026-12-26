# Ashen Crown — Native Unity Edition

This folder is a native Unity 6.4 project for **Ashen Crown: The Unbroken Dawn**. It does not run in Chrome and does not embed the browser game.

## What is native

- Six Blender-authored, rigged and animated bloodlines: Human, Elf, Dwarf, Orc, Fae and Draconid.
- Human and Elf models begin from the CC0 MakeHuman anatomy mesh. Elf ears and proportions, and all race-specific clothing and features, are authored by the local Blender generator.
- Draconids have a reptilian muzzle, horns, cranial scales, claws, dorsal spines and an animated tail rather than a recolored human silhouette.
- Unity `Terrain` with a 1025×1025 heightfield, 1024 terrain blending, 2K photographed CC0 PBR materials, dense long-distance grass, rivers, lakes, woodland, boulders, distant ridges and soft-shadowed lighting.
- Cinematic graphics: filmic HDR tone mapping, half-resolution contact occlusion, restrained bloom, moving cloud skies, warm sun/cool shadows, wind-reactive two-sided foliage, clustered meadow grass/wildflowers, and refractive depth-aware river water. The default uses 4× MSAA, four shadow cascades, 125 m shadows and a 1.65× LOD bias. **F8** or the pause-menu graphics button switches to a lighter Balanced preset.
- Native third-person movement, camera collision, sprinting, jumping, dodge invulnerability, parry, melee/ranged attacks, enemy pursuit and target lock.
- Native title/creation screens, HUD, map, journal, armament selection, dialogue, story objectives, waystones, checkpoints, saving, death return and two endings.
- The existing web version remains untouched in the project root.

## Open and test

1. Activate a free **Unity Personal** license in Unity Hub.
2. Add/open the `unity` folder of this repository with Unity **6000.4.8f1**.
3. Open `Assets/Scenes/AshenCrown.unity` after the first import.
4. Press **Play**.

The scene is intentionally empty: `AshenGame` boots the deterministic world at runtime. This keeps generated terrain and vegetation out of a huge binary scene file.

## Build Windows app

From a licensed Unity editor, run **Ashen Crown → Build Windows** if the menu is available, or execute:

```powershell
& "<path-to-Unity-6000.4.8f1>/Editor/Unity.exe" `
  -batchmode -nographics -quit `
  -projectPath "<path-to-repo>/unity" `
  -executeMethod AshenCrown.Editor.AshenBuild.ValidateAndBuild `
  -logFile "<path-to-repo>/unity-build.log"
```

The standalone app is written to `Builds/AshenCrownAtmospheric/AshenCrown.exe`.
The previous `Builds/AshenCrownCinematic/` and `Builds/AshenCrownUnity/` apps are retained as fallbacks.
Builds preserve the existing scene instead of replacing open scene edits.

## Controls

| Input | Action |
|---|---|
| WASD / arrows | Move camera-relative |
| Shift / Alt | Sprint / walk |
| Mouse | Orbit camera |
| Wheel | Camera distance |
| Left click / J | Light attack |
| Right click / K | Heavy attack |
| Space | Jump |
| Z / Q | Dodge |
| B | Parry |
| L / E | Lock target / cycle target |
| F | Speak, rest, light waystone, touch Godflame |
| R | Drink Crimson Tear |
| T | Godflame pulse |
| N | Journal and armaments |
| Tab | Valley map |
| Esc | Pause or close panel |
| F8 | Switch Cinematic / Balanced graphics |

## Graphics pipeline

The graphics refresh stays on Unity's Built-in Render Pipeline, with no new packages or downloads.
`GraphicsAssets.Prepare` retains runtime terrain/detail shaders **and instancing variants**, and converts the existing CC0 roughness
maps into linear-data smoothness masks and albedo-alpha textures. The original JPEG sources remain intact.
The Unity Terrain heightfield/collider remains authoritative; 256 camera-culled mesh patches render that
same surface through the explicit `ValleyGround` PBR shader. This avoids the unreliable runtime-only
terrain draw/instancing path responsible for the earlier flat or missing ground.
Trees use two-sided wind-reactive leaves without duplicate back-face triangles and a nearer distant LOD.

`CinematicRenderer` applies contact occlusion, bloom, a filmic highlight shoulder, restrained sharpening
and vignette **before** the gameplay UI is drawn. Temporary render targets are released every frame.
Balanced keeps tone mapping but skips occlusion/bloom, reduces shadow distance/MSAA and draws fewer
nearby meadow patches. Quality preferences are independent of pilgrimage saves.

Shaders live in `Assets/Resources/Shaders/`; meadow clusters are GPU-instanced and camera-culled.
These are real-time stylized graphics, not Blender prerenders, ray tracing or photorealistic scans.

For a build beside the old app, add `-ashenBuildOutput <absolute-executable-path>` to the Unity build
command. Graphics acceptance uses the **real Windows app**:

```powershell
& "../Builds/AshenCrownCinematic/AshenCrown.exe" -ashenGraphicsQa `
  -qaOutput "<new-output-directory>" `
  -screen-width 1600 -screen-height 900 -screen-fullscreen 0
```

The driver enters character creation and gameplay, captures the village, river, woodland and Ring,
checks movement, both presets and nonblank image content, and writes `graphics-qa.json`. QA uses an isolated save directory,
never writes quality preferences, and continues rendering when the terminal takes focus.
A nonzero exit code or nonempty `failures` array means it failed; captures must also be inspected visually.

## Atmospheric art pass

The original art direction now covers the whole native scene rather than only a post-process preset:

- Jointed slate roofs, weathered plaster/masonry, open shutters, iron fittings, round gate arches,
  drum columns and chipped waystones (`ArchitectureKit`, `EnvironmentFinish`).
- Curved trees with alpha-tested compound-leaf textures, wind, matched shadows and LOD crossfades;
  fine curved grass blades, ferns, green-stemmed wildflowers and restrained scattered debris.
- Triplanar cliff materials, muted moss/earth pigments, layered overcast skies, capped height haze
  and quieter river refraction, reflections and shoreline foam.
- Six distinct bloodline palettes with original cloth/leather/skin/metal microdetail and ten
  individually modeled weapons. Existing clothing, FBXs, bones, clips and save data remain intact.
- Serif headings, compact translucent HUD, clearer creation menus and atmospheric world-backed panels.

These are original procedural meshes/textures plus the existing CC0 sources: no assets or locations
are copied from a commercial game. This is an indie-scale real-time art pass, not an AAA asset recreation.

The build runs `ArtValidation.Run` for deterministic mesh and shader-import checks. Full visual
acceptance runs the actual Windows player and captures all six races plus village/gate/ruins/woodland/river:

```powershell
& "../Builds/AshenCrownAtmospheric/AshenCrown.exe" -ashenArtQa `
  -qaOutput "<new-output-directory>" `
  -screen-width 1600 -screen-height 900 -screen-fullscreen 0
```

The output directory must be new or empty. `art-qa.json` records real framebuffer image checks,
material/clip/skinning checks and runtime errors; exit codes 2/3 mean failure/timeout. Saves and quality
preferences remain isolated. Baked skin geometry is measured in controller-local metres, accounting
for the FBX hierarchy rather than assuming every renderer-local vertex uses metres.

## Source assets and rebuilds

- Editable race sources: `../unity-art/*.blend`
- Character generator, content exporter and texture preparation: development
  scripts, not included in this repository (the generated assets they produce
  are committed under `Assets/Resources/`).
- Runtime sources: `Assets/Scripts/`
- Sources/checksums: `Assets/Resources/Textures/SOURCES.json`

The MakeHuman core mesh and Poly Haven surface textures are CC0 1.0. The generated clothes, horns, scales, tail, hairstyles, animation, architecture, tree meshes, UI and gameplay code are original project work.

## Movement and combat polish

The native controller now includes:

- Speed-weighted idle/walk/jog/sprint blending, acceleration and braking, and modest body lean.
- Dedicated backstep/strafe, jump/fall/landing, dodge, parry, hit-reaction and heavy/alternate attack clips for every bloodline.
- A 180 ms action buffer, 120 ms jump coyote window, and attack recovery chaining (including a bounded frame-boundary grace so lower frame rates do not swallow the next strike).
- Directional parries (not all-angle invulnerability), attacker stagger and a single +50% counter hit.
- Short, bounded dodge invulnerability, committed attack windups, and recovery-only dodge cancellation.
- Collision-aware camera pull-in/eased release, sprint FOV, movement look-ahead and restrained impact impulses.
- Distance-based footsteps, landing/weapon sounds, small pooled sparks and brief hit pauses.

Motion sources live in `Assets/Resources/Characters/Motion/`; the build rebases their bone curves into runtime `.anim` clips under `Assets/Resources/Characters/MotionClips/` so Unity's animation-only root stripping cannot break the bindings. The original character FBXs and Blender sources are unchanged. Editable motion copies are in `../unity-art/motion/`. Rebuild only these packs with:

```powershell
& "<path-to-Blender>/blender.exe" --background --factory-startup --disable-autoexec --python "<path-to-dev-scripts>/animate-unity-characters.py"
```

The Windows build invokes `MotionValidation.Run`: timing/geometry checks plus animation-curve binding checks against all six original rigs. To exercise the actual Windows app, pass `-ashenQa -qaRace human -qaOutput <new-output-directory>` (also test `draconid`). This driver performs movement, sprint/braking, jumping, chained/heavy attacks (including three repeated chains at 30 FPS), frontal/rear parries, counter damage, dodge expiry, camera obstruction and save round-trip checks, and captures rendered frames. QA redirects saves to an isolated subdirectory **before gameplay**, never replacing the player's real save slot. A nonzero exit code or a nonempty `failures` array means the run failed.

These are authored stylized animation improvements, not motion capture or AAA-quality assets.

## Save location

The Unity version uses its own validated, versioned JSON save in `Application.persistentDataPath`. It does not overwrite browser local storage. A previous snapshot is retained as `.bak` when a save is replaced.
