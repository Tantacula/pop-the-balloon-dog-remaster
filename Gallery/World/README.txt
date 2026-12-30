Pop! artwork for PopWide

Viewing the artwork

Open Gallery.html in the parent folder and choose Frame comparison.
Each pair shows the original game on the left and the updated Pop.art
on the right. The list contains 57 groups, including effects, menu
variants and dog poses. Enter a number from 22 to 519, pause with Space
and step through frames with the arrow keys. Links below the frames open
individual PNGs and model files. In Blender models you can rotate a pose,
pause playback, display the grid and isolate parts. Keep Gallery.html
together with the World and Viewer folders.

Use the overlay slider in Gallery.html to adjust the opacity of the
original frame over the new image on the right. To examine the cat's
reaction in Blender, open scene 03 • Bark response in Models/Kitty.blend.
The cat flinches, crouches against the balloon, stretches and flies up.
Only its tail and hind legs remain visible in the last frame. The game
adds a short delay before the reaction. Repeated poses are intentional.

Blender projects and exports

Models contains 19 standalone Blender projects. In each project, scene 01
shows all models and scene 02 • Timeline plays the frames in sequence.
Select the second scene at the upper right and press Space. Timeline
markers identify the resources. To edit a model, open the first scene,
expand the numbered collection and select a part. Use Cycles and F12 to
check the material. The saved views match the game camera. Other angles
can reveal approximations in depth and shape. Some effects deliberately
use strongly compressed or stretched geometry.

Scenes.csv lists the project, timeline position, resource ID, part count,
face count and GLB file name where available. GLB contains 35 files with
models and representative poses for import into a game engine. The export
scale is 1 cm per board unit. The files use simplified PBR materials.
Lighting, transparency and highlights will vary between engines. Use the
resource number to select a phase and direction. Objects switch between
individual 3D poses. The parent folder contains a separate rig for the dog
with seven smooth animations.

Frame index

22–33       Battery — housing, terminals and electrical discharges
34–59       Hive and Swarm — hive, small 3 × 3 swarm and large 5 × 5 swarm
69–80       Deflator — machine, lamp, spring, hose and funnel
129–148     Landing — platform under the dog, four views of five phases each
338–340     Burst — scattering orange latex fragments
376–377     Balloons — star-covered finish balloon
378–384     Menu — 3D F1–F7 keys
385–391     Firecracker — firecracker, sparks, flash and fragments
392, 509    Balloons — green and yellow balloons
393–394, 476–477, 506–507    Burst — balloon fragments scattering in 3D
411–438     Kitty and Cyclone — cat, blink, tail and whirlwind with paws
439–450     Matches — four matches with string, sparks and flames
451         Menu — frame made of 52 round balloons
455         Moon — Moon with the game texture and procedural detail
460–467     Porcupine — porcupine and quills
472–475     Balloons — four red balloons. The arrow and red latex share
            a boundary on the same surface with no gap.
483–495     Blades — circular saw, tack and highlight
497–502     Title and Finale — inflatable lettering and its fragments

Help contains illustrations for the credits, hints, instructions and
announcement. Menu, Balloons and Burst include extra transition, vibration
and popping frames. Stars has a separate 128 × 128 model with positions
from resource 520 for use in 3D. PopWide still draws its star field
separately from the sprite set.

Pop.art contains 498 images. Of these, 202 use scenes from World, including
20 composites with the dog. Another 272 frames show the dog alone. The
remaining 24 contain text and logos. Lettering is drawn separately using
Jester font outlines and the publishers' original splash screens. The
original engine controls frame timing in the game. Changing the preview
speed in the gallery or Blender only affects playback there.

Rebuilding the artwork

Edit the mesh objects in the numbered collections of scene 01. Scene 02
instances those same collections. Preserve the frame numbers, parent
objects, part names and sprite bounds. Keep each pose inside its sheet
cell. Use Object Color to edit the pigment used by the game. Keep textures
packed in the project. The browser has its own materials and lighting.

Save the .blend and close PopWide. In PowerShell from Gallery/World run

    ..\..\build-art.cmd

Wait for "Art ready", then reload the gallery and browser game with
Ctrl+F5. The build reads the saved scenes, regenerates Scenes.csv and GLB
previews, renders the Windows sheets and exports game and viewer geometry.
See ../../wide-src/WEB.md for requirements and optional checks.

Frames contains the 498 assembled PNGs, including lettering and composite
poses. Divide PNG dimensions by three for placement on the game board.
The columns in layout.tsv give the ID, name, original width and height,
and the origin and size of the visible rectangle. Each PNG includes three
transparent pixels of padding on each side, so subtract one game unit
from each origin coordinate.
