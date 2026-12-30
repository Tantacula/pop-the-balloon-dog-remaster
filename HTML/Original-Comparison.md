# Pop! gameplay comparison with the original Windows game

The browser version runs locally. JavaScript handles movement and object triggers. At build time, the tools read movement tables and timers from `src/Original/Pop.exe`, level layouts from `Win/levels.dat`, and frame sequences and sound events from `src/Original/media.dat`. The HTML folder contains all the resulting data. Open [index.html](index.html) to play.

One tick in the original lasts about 66 ms. The browser uses that timing for game events and draws intermediate poses between keyframes for smoother motion.

## Movement and balloons

The browser also accepts taps and mouse clicks. It translates a direction
on the screen into up to two ordinary turns followed by a jump. Holding
repeats jumps in that direction. Camera rotation and zoom change how the
game reads your aim, while movement and hazards keep their original timing.

| Event | Original behavior reproduced in the browser |
| --- | --- |
| Level entrance | The camera starts in place. The dog and starting balloon appear on the first frame. In the default view, the other balloons descend 340 units over 34 intervals spanning 35 frames. In a straight overhead view the board stays still. |
| Turn | Two turning poses follow the initial pose, then the dog stands facing the new direction. Four ticks elapse from the start of the turn to the next command. |
| Jump | Counting from zero, the dog lands on tick 10 when jumping away from the viewer and tick 9 when jumping toward the viewer. Holding Up while jumping away gives subsequent landings on ticks 17, 24 and 31. When jumping toward the viewer, the original engine updates the dog twice in one tick. The browser shows the intermediate pose between ticks. |
| Bark | A bark lasts eight ticks. On the fourth tick, objects within their respective ranges receive the signal, including objects behind the dog and on diagonals. |
| Starting balloon | During the first jump it pops, showing frames 393 and 394 in order. The dog cannot return to it. |
| Green balloon | On landing, the vertical displacement per tick is 3, 3, −2, −2, −2, −1 and 1 units. The balloon ends at its original height. |
| Yellow balloon | It stays still for three ticks, then sinks for 30. Jump off in time and it rises again. Stay on it and the dog falls with it. |
| Red balloon | It pops immediately, turns the dog to face the arrow and launches it two cells. Flight takes 10 ticks toward the viewer or 11 away. Burning matches can hit the dog in midair. |
| Miss or death | Jumping into empty space, falling off a support, a cat attack and the dog bursting each have their own sequence. The level restarts automatically. |
| Finish | The second star balloon sinks, then rises with the dog for 50 ticks. The rest of the board stays in place. |
| Next level | Colored balloons fill the screen in bands. When the others pop, the balloons forming the level number remain. The original 18 × 13 grid extends to the window edges. The digit masks and two 50-tick intervals come from the EXE. |
| Ending | After level 87 the dog appears on the Moon. Three barks play and three congratulatory messages appear in sequence. The text stays steady when the system's reduced motion setting is on. |

## Objects and hazards

The game checks the range along each grid axis separately. A radius of two includes a cell two steps away on both axes.

| Object | Trigger and effect |
| --- | --- |
| Cat | Attacks when the dog lands on its balloon or one of its four neighbors along the grid axes. Diagonals are safe. After a red balloon bounce, the landing cell counts. A bark within two cells makes the cat harmless before it disappears. |
| Porcupine | A bark within one cell or a flash from nearby matches startles it. It punctures its own balloon and the four adjacent balloons along the axes, leaving diagonals intact. |
| Tack | Landing directly on it pops the dog. |
| Beehive | After 75 idle ticks a small swarm emerges with a radius of one. A bark within two cells calls a large swarm that the dog cannot escape simply by moving away. Both animations are dangerous during their last 18 ticks. |
| Matches | A bark within one cell starts ignition. The first flash scares nearby cats and porcupines. After 30 ticks the fire spreads to adjacent matches and firecrackers. |
| Firecracker | Landing on it triggers an immediate explosion. A normal landing on a neighboring balloon, including a diagonal, or fire from matches lights the fuse. The blast comes 75 ticks later and covers a 5 × 5 square. |
| Battery | Cycles through existing balloons two cells away in the four grid directions. The strike occurs on ticks 7, 5, 5 and 5 of the respective animations. Sound and impact have separate markers. |
| Saw | Each step moves the blade 1.3 vertical screen units. Crossing into the next cell toward the viewer adds a step. Reversing discards excess travel. Collision positions update on whole ticks while the image moves smoothly. |
| Paired platforms | Bark on a platform to teleport. Nearby cats and fuses can trigger at the exit. On level 46, barking from the platform can scare the cat across the gap in advance. |

The game resolves direct contact with a tack, active saw, electrical strike or other lethal hazard before a neighboring cat attacks. For an immediate red balloon bounce, it checks cats and fuses at the landing point. A cat can still attack at the finish, and a nearby firecracker can ignite. A flash from matches leaves a fright animation already in progress running from its current frame.

## Recorded test results

- The comparison covered all 87 layouts, 3,642 balloons and 1,040 objects. At least one route reached the finish on every level in both the browser and a diagnostic Windows build. The routes contained 2,210 commands. Exit signals differed by at most two ticks. The local test files are `wide-src/check/campaign/results.tsv` and `wide-src/check/routes.json`.
- Tests compared 172 jump and bounce poses across four directions, 5,275 saw samples over six segments, starting positions for 72 blades and 20 combinations of events. For random delays the tests checked the outcome and the allowed timing range. The routes cover a subset of possible action sequences.
- On six short layouts, the resource IDs drawn in the browser matched the Windows engine log on all 176 sampled ticks. Because the cat's reaction delay varies, that comparison starts at its first frightened pose. The last two rows below cover additional checks.
- Chrome tests covered opening a local file, the menu, the transition from level 1 to 2, the overhead view, camera reset, the victory screen and rendering models for every level. At 1920 × 1080, holding Up produced the first four landings at 0.660, 1.122, 1.584 and 2.046 seconds of game time.
- Tests in Chrome and Edge measured music and effects separately. All 25 MP3s were checked for decoding and signal onset against the original WAV files. On Windows, all 25 effects finished without logged errors or dropouts. Speaker output was muted.

| Windows recording | Frames compared | Matching ticks |
| --- | --- | --- |
| Continuous jumps to the finish | Jumps, landings and the starting balloon popping | 38 of 38 |
| Red balloon | Burst, flight and landing | 25 of 25 |
| Missed balloon | Start of fall and flailing legs | 35 of 35 |
| Yellow balloon | Wait, sinking and start of fall | 51 of 51 |
| Saw | Jump and dog bursting on contact | 14 of 14 |
| Cat | Response to barking and disappearance | 13 of 13 |
| Nearby cat | Four axial directions, four diagonals and a distance of two cells | 135 of 135 |
| Level 5 | Continuous jumps, red balloon bounce and cat attack | 50 of 50 |

## Remaining differences

- The browser adds 3D models, intermediate frames, a wider view and a movable camera. Objects sit at the center of their supports. The dog's position depends on all four paws, and the supporting paws follow the curve of the balloon. Pose IDs can be compared directly. Rendered pixels can differ.
- Windows picks some delays at random. The browser derives some trap phases and delays from the level and coordinates. Starting phases, the order of simultaneous events and behavior at tick boundaries can differ. The browser has its own input handling and camera smoothing.
- The main menu is in English. Choosing an entry pops the other balloons. The browser retains F1–F7. Players can select completed levels and the next unlocked one. Custom levels leave campaign progress unchanged. Players can skip the transition and adjust music and effects separately.
- The browser saves progress and volume in local storage and plays local stereo recordings of the original MIDI files. PopWide has separate settings and saves.
- PopWide reads MP3 effects from `Win/audio`. The browser includes the same recordings in `gameData.js`. MP3 uses lossy compression. The original WAV files remain in `src/Original/media.dat`.

See the [build and test guide](../wide-src/WEB.md) to repeat the checks.
