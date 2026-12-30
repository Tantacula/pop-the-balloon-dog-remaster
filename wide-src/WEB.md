# Building and testing the browser game

## Updating game and gallery artwork

Run these commands from the project root in PowerShell. All 22 editable Blender projects are in Git. For a normal art update, save your changes in Blender, close PopWide and run

    .\build-art.cmd

Wait for **Art ready**, then reload `Gallery/Gallery.html` and `HTML/index.html` with Ctrl+F5. The gallery works offline. A browser reads the exported previews and game files. Saving a project in Blender alone does not trigger a build.

### Tools

- Windows, Python 3.10 or later, Node.js 24 and Chrome installed under `Program Files`. The palette and fuse exporters use a separate headless browser profile with muted audio.
- Blender 5.2 (tested with 5.2.6). Set `$env:BLENDER` to the full path of `blender.exe` if it is outside PATH and the standard install locations.
- Visual Studio 2019 Build Tools with x86 C++, MASM and the Windows SDK for the sprite compiler and embedded fuse resource.

The first run renders the Windows sheets. Subsequent runs reuse verified sheets in `wide-src/check/art-render` when the project and renderer are unchanged. Use `.\build-art.cmd --force` to render every sheet. Use `.\build-art.cmd --check` to run the build and tests without installing the results. Both options can be combined.

The builder works on temporary copies under `wide-src/check`, disables Blender script auto-execution, and checks that the original models stayed unchanged. A failed export stops before installation. If Windows locks a file during installation, the builder rolls back files it already replaced. The command leaves the repository index alone. Review the saved projects and generated files together before committing.

| Editable project | Where the result appears |
| --- | --- |
| `Gallery/Game Poses.blend` | Dog poses in both games and the gallery. Preserve the 14 named parts, shape key vertex order and frame IDs. |
| `Gallery/World/Models/*.blend` | Objects, effects and screen artwork. Edit the numbered collections in scene 01. Scene 02 references those collections. Keep the parent objects, sprite properties, part names and sheet bounds. |
| `Gallery/Balloon Rig.blend` | The separate rig preview and `Gallery/Balloon Dog.glb`. |
| `Gallery/Balloon Dog.blend` | Four base views in the gallery. |

The games still use the original animation timing, resource IDs, layout anchors and gameplay rules. Blender supplies the editable geometry and poses. WebGL uses object colors, named materials, packed moon imagery and its own lighting. It interpolates dog profiles and swarm flight keys. Cycles renders the Windows sheets. Game logic controls the duration of a bark, jump or discharge. Keep the model's part names and topology compatible with the runtime when editing it.

The build updates `Win/Pop.art`, the browser geometry and data, editor palette, gallery frames, GLB downloads and model previews. When the atlas format or baked fuse changes, it also updates `wide-src/fuse.bin` and `Win/PopHD.dll`. Use `node build.mjs` separately to refresh the Pages output. Playing either game or building the site from the checked-in assets requires no Blender installation.

## Individual developer checks

Use the common art command above to update all targets. The commands below run individual exporters and tests. Some checks require local recordings as described below.

```
blender --background --factory-startup --disable-autoexec --python-exit-code 1 -P wide-src/webbuild.py
python wide-src/render_music.py
blender --background --factory-startup --disable-autoexec --python-exit-code 1 -P wide-src/verify_joints.py
blender --background --factory-startup --disable-autoexec --python-exit-code 1 -P wide-src/verify_dog_rig.py
node wide-src/web_test.cjs
node wide-src/check_morph.cjs
node wide-src/playthrough.cjs
node wide-src/web_browser.cjs scan
node wide-src/web_browser.cjs models default
node wide-src/web_browser.cjs compare default
node wide-src/web_browser.cjs jump default
node wide-src/web_browser.cjs controls default
node wide-src/web_browser.cjs mobile default
node wide-src/web_browser.cjs routes default
node wide-src/web_browser.cjs progress default
node wide-src/web_browser.cjs
node wide-src/web_browser.cjs sound
node wide-src/web_browser.cjs sound edge
node wide-src/web_browser.cjs mp3 default
node wide-src/web_browser.cjs mp3 edge default
node wide-src/web_browser.cjs pace
node wide-src/web_browser.cjs pace default fullhd
```

The browser tests expect Chrome in `Program Files`. The `sound edge` variant uses Edge from `Program Files (x86)`. Tests run with a separate profile and `--mute-audio`, communicate with the browser through a pipe and save frames in `wide-src/check`.

- `sound` measures the music and effects outputs before muting. It checks pause behavior and whether settings survive a reload.
- The route test sends normal commands to the game logic at 1/60-second intervals. It checks that all 87 levels have a route to the finish, trying waits and detours around moving traps.
- `compare` checks the main menu, F1–F7, the transition between the first two levels, the cat's reaction, overhead models and the victory screen.
- `scan` opens the page at the beginning of the title sequence.
- `pace` checks continuous jumps while holding Up and decodes all seven music tracks. It uses software rendering by default. Use `default fullhd` for Chrome's normal settings at 1920 × 1080.

To measure the original game's timing again, run these commands in PowerShell.

```
.\wide-src\build.cmd --timing
python wide-src/native_test.py timing
python wide-src/rule_probe.py win red yellow miss sawb kity-bark
python wide-src/rule_probe.py cat-left cat-right cat-up cat-down cat-corner cat-nw cat-ne cat-se cat-far level5
python wide-src/rule_probe.py tack porc batt fire bhiv matc matc-bark volt volt-late volt-after volt-west volt-east volt-south
python wide-src/rule_probe.py swarm-near swarm-far dflt-near dflt-near-cat dflt-near-fire hot-red hot-exit fuse-long
node wide-src/native_compare.cjs
node wide-src/web_browser.cjs contacts default
.\wide-src\test-audio.cmd
node wide-src/check_effects.cjs
```

The `--timing` build in `wide-src/check/timing` runs on a temporary data copy without MIDI. Its mixer logs events silently. The separate `test-audio.cmd` test uses XAudio2 with the output voice set to zero volume. The game's own volume stays unchanged.

## Rechecking the campaign and interactions

All automated Windows game launches use `test_desktop.py`. It creates a separate Win32 desktop without switching the display to it. If creation fails, the test stops before opening a window. Each run gets a temporary copy of the data.

Use these commands to check previously recorded results in the local `wide-src/check` folder.

    python -B wide-src/campaign.py verify
    node wide-src/match_routes.cjs
    node wide-src/test_overlaps.cjs
    node wide-src/native_compare.cjs
    node wide-src/web_browser.cjs routes default

Each command in `check/routes.json` records the tick, action and cell before the action. Routes use the regular game controls. `match_routes` compares commands against `check/campaign/native.json` and replays the levels in JavaScript. In `results.tsv`, exit time runs from the first board frame to the signal that starts the finish balloon's ascent. Windows reruns may vary because the engine randomizes some initial phases.

To collect fresh measurements in the Windows engine, run the following commands.

    .\wide-src\build.cmd --campaign
    python -B wide-src/campaign.py
    python -B wide-src/overlaps.py
    python -B wide-src/measure_saws.py

The `--campaign` build goes only to `check/campaign`. A test timer speeds up waits and sound events go to a log. The engine from `src/Original/Pop.exe` runs the game rules. To test a single level, specify its number, as in `python -B wide-src/campaign.py 46`. By default, new playthrough logs go to `rerun.json`.

The `record` mode in `playthrough.cjs` searches for routes again and replaces `check/routes.json`. To tune pauses between commands on a new route, run `node wide-src/match_routes.cjs variants 7` followed by `python -B wide-src/campaign.py match 7`. The second command updates the reference recording for level 7. Use `campaign.py` with `record` to save a normal run without tuning.

## Editor and level files

`Win/levels.dat` is an archive with a directory at the end. Its final two 32-bit integers give the directory offset and entry count. The `startgame` entry maps level IDs `l001` through `l087` to a selection of model IDs from `p001` through `p099`. Model and level numbers can differ. Inside each model, `CMod` declares objects and `Brn_` supplies parameters. Two letters encode the first balloon index and two digits encode the second. `webbuild.py` extracts these records into `GAMEDATA.levels` in `HTML/gameData.js`.

The editor and both games exchange one plain text `.poplvl` file per level. The file name supplies the level name. The first line is `POP! 1`. Each following line contains one record with single spaces between fields. Use ASCII with LF or CRLF line endings and a maximum file size of 16 KiB. Coordinates are integers from 0 to 49. X increases to the left and Y increases downward.

    POP! 1
    music 5
    s 6 1 2
    g 5 1
    r 4 1 2
    e 2 1
    g 4 2 tack

- An optional second line `music N` selects track 1 through 5 or 0 for no music. The default is 1. The writer omits the default for compatibility with earlier readers. Campaign copies use the track determined by the level number. Tracks 1 and 4 share the original recording.
- `s` marks the start and `r` a red balloon. Both take a direction after X and Y. On the editor grid, 0 means up, 1 down, 2 right and 3 left.
- `e` marks the finish, `y` a yellow balloon and `g` a green balloon. A green balloon may carry one object from `tack`, `kity`, `porc`, `bhiv`, `fire`, `batt`, `matc` or `dflt`.
- `sawb X Y U V` defines a saw path along one axis. Both endpoints require unoccupied green or yellow balloons.
- Place exactly one start and one finish. Use either two teleporters or none. Version 1 allows 200 supports and 110 objects, including up to 10 saws.

`HTML/level-file.js` and `wide-src/custom.cpp` validate the same format. The loader accepts layout data and a track number. It never runs scripts or MOD commands from the file. Exporting level 79 skips an unused tack at (5,5) with no supporting balloon. The source data stays intact. The editor passes a test copy to a new tab in the fragment of a local URL. This works offline without local storage.

`PopWide.exe --open` shows a file picker. Given a `.poplvl` path, the loader creates a separate session folder under `Win`. It builds a temporary archive from the local `levels.dat` with only `l001` and `iwin` in the level list. The game then shows the normal ending after the first win. For a custom session the loader sets the archive and save names before entering the main Pop! code. Normal sessions use `levels.dat` and `savegame.dat`.

Run the test build checks in this order.

    .\wide-src\build.cmd --timing
    node wide-src/test_level_format.cjs
    node wide-src/web_browser.cjs editor default
    python wide-src/test_levels.py custom campaign download silent

The last command runs a copy without MIDI and logs mixer events. The `download` mode reads the last file downloaded by the editor test. Run `node wide-src/web_browser.cjs palette default` to rebuild icons from the 3D models. The editor uses the resulting `HTML/ui/palette.png` without WebGL.

## Firecracker fuse

In the browser, `burn` is the fraction of `rules.fuse` ticks elapsed from ignition to explosion. The shader shortens the cord on model 386 while the spark follows its axis. The path comes from rings of the Fuse part in `Gallery/World/Models/Firecracker.blend` exported to `meshes.js`.

In PopWide the original counter starts the `lit_` sequence. The `fuse.py` script expands it into 75 ticks named `fu00` through `fu74`, preserving the original frames and sound commands. `PopHD.dll` selects the fuse appearance by frame name so multiple firecrackers can burn at once. Regular builds use the prepared `wide-src/fuse.bin`.

The common art build bakes 75 WebGL frames into `wide-src/fuse.bin`. To inspect the path without updating files, run `node wide-src/web_browser.cjs fuse default`. This check saves three views in `wide-src/check/fuse.png`.

## Sound effects

Regular builds use the existing MP3 files. To convert the effects again from `src/Original/media.dat`, install FFmpeg with libmp3lame and ffprobe. Run these commands from the project root. The first overwrites the generated effects.

```
python wide-src/convert_effects.py
python wide-src/webbuild.py --data-only
.\wide-src\build.cmd --release
```

`PopFX.dat` contains graphics, definitions and identifiers for 25 effects. The legacy loader receives an eight-byte ID in a compatible wrapper in place of PCM data. The original logical resource names stay intact. The recordings in `Win/audio` are mono MP3s at 22,050 Hz and 64 kbps.

`mp3_bank.h` stores the start of the first audio frame, encoder delay and original duration. `PopHD.dll` decodes each file once with `minimp3.h` (lieff/minimp3, CC0) and passes immutable buffers to XAudio2. The command `build.cmd --release` writes `PopWide.exe`, `PopHD.dll` and `Wide_8.dll` to `check/release`. Install them with the matching `PopFX.dat` and `audio` folder. The current playable build is in `Win`.

The browser embeds the same MP3s in `gameData.js` and limits playback to the original duration. The `mp3` tests and `check_effects.cjs` compare the decoded signal with the original at 11,025 Hz. The latter reads buffers created by `test-audio.cmd`.

To check the path from game events to the actual mixer, build the test DLL and run it without MIDI. The test creates a temporary copy. The `--test` build mutes the output channel.

```
.\wide-src\build.cmd --test
python wide-src/native_test.py mp3
```

## Comparing the original game and the browser version

`rule_probe.py` inserts short test layouts with known coordinates into a copy of `levels.dat`. The game logs timing and resource IDs. `native_compare.cjs` compares the rendered IDs against the same actions in JavaScript. Because the cat's reaction delay varies, the comparison starts with its first frightened pose. Attack tests cover nine positions starting at landing. The level 5 check starts with the first jump and includes the arrow balloon bounce.

The `contacts` mode creates two comparison sheets in `check`, `web-paw-contact.png` and `web-blade-tilt.png`. It uses original images from `check/original` with coordinates from game data. The comparison needs reference traces in `wide-src/check/timing`. Run the timing commands above to regenerate them. A dropped frame in the diagnostic build under heavy system load can also cause a mismatch.

One tick lasts about 66 ms. A turn has two intermediate frames and takes four ticks before the next command. A bark takes eight ticks. Holding Up repeats frames 282–288 every seven ticks for the upper-right direction. Releasing Up plays frames 289–294. With frame 278 at tick zero, the first landing comes at tick 10, followed by ticks 17, 24 and 31.

Run `python wide-src/webbuild.py --data-only` to extract game tables, animations, effects and interface assets again without Blender. The `rules` function in `webbuild.py` reads step, turn, sinking and needle motion tables, saw speed, discharge coordinates and event counters directly from `src/Original/Pop.exe`. The addresses apply only to this EXE version. See the [gameplay comparison](../HTML/Original-Comparison.md).

### Browser assets

`webbuild.py` generates `gameData.js`, `meshes.js`, `poses.js` and the `ui` folder. Music is built separately. `render_music.py` reads the original files in `Win/midi` and writes `HTML/music.js`. Use `--sf2` with an SF2 path to change the sound bank. Set executable paths with `--synth` and `--ffmpeg`. The output contains stereo Opus audio with identical recordings stored once. Players can run the browser game without the build tools.

Static objects use 14 bytes per vertex. Repeated geometry and index blocks share storage. Each dog pose stores the center and two axes of each of 224 rings. The browser rebuilds the parts' profiles in a single dynamic buffer. The head and eyes rotate in a shared coordinate frame. During a tumble the eyes follow an arc around the muzzle's cross section. The collar ring touches the head and shoulders. Use `verify_joints.py` and `check_morph.cjs` to check these details.

The browser reads the printed triangles from `Balloons.blend`. It turns the arrow and its matching latex boundary together so the direction remains visible when the camera moves. The `models` test checks five viewing angles. The shard positions and depths come from `Burst.blend`.

`boardPoint` and `boardRotation` in `HTML/scene.js` define the projection. The original screen steps are (−123, 23) and (100, 54). All models share the board's surface normal. The dog uses the center of the four paws and a supporting ellipsoid with semiaxes 43, 51 and 43. The tips of the supporting paws move toward the top of the balloon and press slightly into the latex. `web_test.cjs` checks contact against the balloon mesh triangles.

The saw retains the tilt and roll measured from the silhouette axes of frames 483–492. Orientation changes smoothly in board coordinates while the blade spins about its own axis. After a camera rotation the browser selects visible objects before sending geometry to WebGL.

## Hive and swarm

`Hive.blend` and `Swarm.blend` supply the hive opening, bee shapes and flight keys. The exporter maps the bee positions back to grid coordinates using the board projection and keeps two wing poses for runtime interpolation. Preserve the seven parts of each bee in collection order.

    blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P wide-src/verify_hives.py
    node wide-src/web_browser.cjs live swarm default
    node wide-src/web_test.cjs
    python -B wide-src/test_swarm.py

The last check requires the `--campaign` build. It tests axial and diagonal hits, the limits of both swarms and jumping after barking.

## Repository and release builds

The repository root is the project root. Git tracks the Windows and browser games in `Win` and `HTML`, sources and tests in `wide-src`, four inputs in `src/Original` and the Gallery projects, viewer and generated previews. The Windows build reads `Pop.exe` and `ZGFX_8.DLL`. Converters use `media.dat` and `campaign.py` checks levels against `levels.dat`.

Settings, saves, personal levels, the root `Original` and `Promo` folders, render caches and the results in `wide-src/check` stay local. When adding files to the repository, update `.gitignore`. For browser runtime assets, also update `webFiles` in `build.mjs`.

### Windows

Distribute `Win/Pop.art` and `Win/PopHD.dll` together. The current DLL reads both PHD5 and PHD6. Older DLLs cannot read PHD6. The sprite compiler compresses each frame independently using reversible pixel prediction and Windows XPRESS Huffman compression. It decodes and compares every frame before writing it. The game loads individual frames into its existing cache on demand. No additional libraries need to be distributed.

Use Python 3 and Visual Studio 2019 Build Tools with C++, x86, MASM and the Windows SDK. To build into `wide-src/check/release`, run this command from the project root.

    .\wide-src\build.cmd --release

Omitting `--release` updates the binaries in `Win`. The build uses prepared graphics and sounds. Rendering models again requires the local Blender sources in `Gallery`.

### GitHub Pages

With Node.js 24, run the following command from the project root.

    node build.mjs

On Windows, `wide-src\build-pages.cmd` runs the same command. The site in `dist` opens from disk and works under a server subpath. Only the browser game and editor go into the site. GitHub Actions builds and publishes the site on every push to `main`. Pull requests only check the build. You can also run the workflow manually on `main` to republish the site.

Run the release checks from the project root.

    node wide-src/web_browser.cjs pages default
    python -B wide-src/test_release.py

The second command checks the Git file list, compares file contents and launches a copy of `PopWide.exe` on a separate desktop. It uses the test library from `wide-src/check/timing` and omits MIDI to keep the run silent.

## Gallery

Open the local `Gallery/Gallery.html`. The Game tab loads `gameData.js`, `meshes.js`, `poses.js`, `scene.js` and `puzzle.js` directly from the neighboring `HTML` folder. `Gallery/Viewer/live.js` provides sample scenes and playback controls. Refresh the page to see updated game assets. Frame comparisons and Blender model previews have a separate update process.

After the [common art build](#updating-game-and-gallery-artwork), check the viewer with

    node wide-src/gallery-test.cjs
    node wide-src/web_browser.cjs gallery default all

`export_gallery.py` reads 19 projects under `Gallery/World/Models` and three dog projects. It evaluates modifiers and shape keys on the saved scenes before extracting vertices. It records bone matrices for seven skeletal actions. Each balloon in the rig is bound entirely to its own bone. The exporter leaves the `.blend` files unchanged.

`Gallery/Viewer/Geometry` holds the catalog and compressed geometry. The viewer loads only the data needed for the selected animation. WebGL source files and styles live in `Gallery/Viewer`. Page markup comes from `wide-src/gallery.html`. The `all` test renders all 710 model states and checks pixels, links, layers and mode switching.

See the [dog animation guide](../Gallery/README.txt) and [world model guide](../Gallery/World/README.txt) for file locations, frame numbers and Blender commands.
