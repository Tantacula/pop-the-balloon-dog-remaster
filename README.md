# POP! The Balloon Dog Puzzle Game Remaster

**[Play Pop! in your browser](https://tantacula.github.io/pop-the-balloon-dog-remaster/)**

This remaster of the 1998 puzzle game features enhanced graphics on Windows.
The web version includes a level editor and a 3D camera you can rotate.

## Windows

Run **Win/PopWide.exe**. Press F1 to play and F9 to switch graphics. Keep 
the DLLs, data, audio and MIDI folders with the game. Progress and registration
settings stay local to each installation.

## Browser and editor

Open **HTML/index.html** in a browser with WebGL 2. Tap or click a neighboring
balloon to turn and jump. Aim near a balloon or farther along a row to jump
one space in that direction. Hold to keep jumping.

- **Touch** — Slide to adjust your aim and lift to jump. Tap the gold button
  with the dog and sound waves at the bottom left to bark.
  Use the upper-right stick to rotate the camera, pinch to zoom and tap the
  curved arrow beside the stick to reset the view.
- **Mouse** — Right-click to bark. Drag to rotate the camera and scroll to zoom.
- **Keyboard** — Turn with Left and Right, jump with Up and bark with Space.
  Press R or Home to reset the camera angle and zoom.

Open **How to play** in the main menu for illustrated controls.

Choose **Level editor** or open **HTML/editor.html**. Download a level as a
**.poplvl** file and open it from **Choose a level** in the game. On Windows,
drop it onto **PopWide.exe** or use **Win/Open level.cmd**.

## Guides

- [Windows setup and custom levels](Win/Getting-Started.txt)
- [Browser controls and level editor](HTML/Controls.txt)
- [Gameplay comparison with the original](HTML/Original-Comparison.md)
- [Build and test instructions](wide-src/WEB.md)

## Blender models and gallery

Open [Gallery/Gallery.html](Gallery/Gallery.html) locally to view the game
animations, compare frames and inspect the Blender models. Git includes
all 22 source projects and the offline viewer. GitHub Pages serves the
game and editor only.

After saving a model in Blender, close PopWide and run **.\build-art.cmd**
from the project root in PowerShell. Wait for **Art ready**, then reload
the game and gallery with Ctrl+F5. The [build guide](wide-src/WEB.md)
lists the tools and options. See the [dog animation guide](Gallery/README.txt)
and [world model guide](Gallery/World/README.txt) for the editable files.

## GitHub Pages

Run **node build.mjs** from this folder with Node.js 24. No package install is
needed. The generated **dist/index.html** and **dist/editor.html** work under
a repository subpath and from disk. The site uses only the HTML version.

Set **Settings → Pages → Source** to **GitHub Actions** once. Each push to
**main** automatically publishes the game and editor after a successful
build. Pull requests only check the build. To republish manually, open
**Actions → Build and publish the web game → Run workflow** and select **main**.
[GitHub Pages workflow guide](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
