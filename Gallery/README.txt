Pop! models and animation

Open Gallery.html in a browser with WebGL 2. Keep the Gallery and HTML
folders side by side when moving them. The viewer runs locally with sound
off and leaves your game progress untouched.

Updating all three views

Save your edits in Blender and close PopWide. Open PowerShell in this
Gallery folder and run

    ..\build-art.cmd

From the repository root, use .\build-art.cmd instead. Wait for "Art ready"
and press Ctrl+F5 in the gallery and game. The command renders Windows
frames, exports browser geometry, rebuilds the viewer and checks the results.
The first run also builds a local render cache. Later builds render only
the changed Blender projects. Use --force to rebuild all sheets or --check
to test without installing the outputs. See ../wide-src/WEB.md for tools.

Edit Game Poses.blend for the dog in both games. Balloon Rig.blend and
Balloon Dog.blend are separate gallery projects for the rig and base views.
Their changes affect those previews. The game uses its own frame numbers
and timing. The build reads the saved projects and leaves them intact.

Viewing the current game

The Game tab loads geometry, poses, rules and animation directly from the
HTML folder. Refresh the page after updating the game. Choose an action
and direction, or select Model or pose at the bottom of the list to inspect
a single game model or pose.

Press Space to pause or resume and the arrow keys to step through game
frames. Use the slider to stop between frames. Drag to rotate the model,
scroll to zoom and press R to restore the game view. The speed menu goes
down to 0.1×. Copy the page address to return to the selected animation.

Under Animals and devices, choose Beehive · entrance to inspect the opening.
To check the flight area, choose Beehive · swarm (3 × 3) or Beehive · angry
swarm (5 × 5), move the slider halfway and click Top. These scenes show
every cell in range. Actual levels may have gaps. The models are Hive.glb,
Bees.glb and Swarm.glb in World/GLB.

Battery · charging shows short sparks between the wire tips. In Battery ·
discharge, select one of four directions. Set the speed to 0.1× or press
Space and step through the frames with the arrow keys. Top and Side show
how the strike reaches the balloon two cells away. World/Models/Battery.blend
contains all 12 poses. World/GLB contains Battery.glb, Discharge.glb and
four directional Strike-*.glb files.

Comparing frames and inspecting Blender models

Frame comparison shows 498 image pairs. Use the overlay slider to place
the original over the PopWide frame. Blender models lets you inspect
individual parts of the selected pose. Both tabs use saved renders and
Blender exports.

Choose a motion from the list. Use the playback button or Space to start
and stop, and the arrow keys to step through frames. Drag with a mouse or
finger to rotate. Scroll or pinch to zoom. Right-drag to pan. Double-click
or use the view reset button to restore the camera. The controls on the
right let you enable automatic rotation, show the grid or isolate a part.
For frames 129–148 you can examine the dog and machine together or separately.

The model list starts with four base views of the dog, the star field and
seven skeletal animations. Of the 498 game frames in the main groups, 474
have Blender geometry. The other 24 are labeled flat images of text and
decorative graphics. Models load from Viewer/Geometry. WebGL colors,
transparency and highlights may differ from Cycles renders.

World/Models contains Blender scenes. World/GLB contains individual models
for use in a game engine. See World/README.txt for objects and effects.

Balloon dog for the current game

Balloon Dog.blend contains four base views with separate legs, ears,
muzzle and tail. Choose the base views in Blender models to inspect them.

Game Poses.blend contains 292 3D poses with stepped shape keys. Frames
81–337 and 341–375 match the resource IDs in Pop! Press Space to preview
them. Clips.csv lists 28 sequences. The preview runs at 12 fps. The game
engine sets the actual timing during play.

The standard jump has four sequences of 17 poses in Game Poses.blend.
Frames 258–274, 278–294, 298–314 and 318–334 match the gallery numbers.
From above, the front paws reach in the direction of travel and the hind
legs stretch back. Depth was reconstructed from the original flat frames.
Edit the shape key for the numbered pose in Game Poses.blend.
Keep all 14 parts, their names, vertex order and ring topology. The
browser uses these rings to interpolate between neighboring poses.

The original sprites provided the part positions. Depth and motion between
views were adjusted by hand for the game camera. Every pose has two 3D eyes
on the muzzle. Only the collar ring connects the head and shoulders. From
above, the eyes sit at equal distances from the muzzle's centerline. The
ears and paws mirror each other at rest. In motion, each follows the path
of its counterpart in the old sprite. The browser interpolates the shape
of each part between adjacent poses.

During assembly, frames 129–148 combine the dog with the machine. Frames
338–340 show latex fragments from World/Models/Burst.blend. Game Poses.blend
leaves those three frame numbers empty.

Rigged dog for independent animation

Balloon Rig.blend contains an editable model with 14 solid parts and 11
bones. Select the Pop armature in Blender, open Dope Sheet → Action Editor
and choose an action. Press Numpad 0 to toggle the camera view. Enable
Overlays to see the bones. The material uses Cycles for highlights, contact
shadows and light passing through the balloons.

Balloon Dog.glb is the portable version of the rig for a game engine. In
Blender the dog faces −Y with Z up. The glTF export uses standard glTF axes
and includes a glossy PBR material. Set up transparency and lighting in
the engine to match the Cycles look.

Seven independent actions at 24 fps

Idle     1–49    Standing and wagging the tail
Hop      1–25    Jump with a rise of 0.4 m
Bark     1–25    Barking
Trot     1–21    Trotting in place
Tumble   1–33    Somersault with a rise of 0.58 m
Sit      1–49    Sitting down and standing up
Turn     1–29    Turning 90 degrees

The Root bone controls jump height and rotation. The game engine can move
the dog horizontally across the board. The last frame of each looping
action repeats the first. Skip one of those frames when looping.

Frame references and outputs

Frames.csv describes the 16 generated dog sheets. Each row on a sheet has
four 432 × 432 pixel cells, with the origin at top left. The sheet number
is its first frame. Columns ending in Px use rendered pixels. X and Y use
original game units at three pixels per unit. The anchors in ../wide-src/
balloons place each pose on its original sprite. The Windows build uses
the sheets internally to create ../Win/Pop.art.

The browser reads ../HTML/poses.js and ../HTML/meshes.js. The viewer
loads exported meshes from Viewer/Geometry. Edit the .blend projects
and rebuild to keep these outputs synchronized. The games run without
Blender or the Gallery folder.
