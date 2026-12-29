# Slimeworld

**[Play in your browser](https://slimeworld-fnr.pages.dev/)** · [Watch 27 seconds of gameplay](preview/below-the-ridge.mp4) · [First trip and controls](#first-trip) · [Build from source](#rebuild)

**One HTML file. 1.4 MB. About 800 KB with gzip.**

Walk from a glacial lake into a mountain, listen for water in the dark, then dig your own way back to daylight. Slimeworld is a single-player wilderness game built with [Slime 0.0.8](https://github.com/robzilla1738/slime). That one file contains the code that grows the forest, sculpts the deer hair by hair and synthesizes the sound of a pick striking rock.

![A stag and a doe on the lakeshore at sunrise, captured in Slimeworld](preview/hart.jpg)

[Inside the mine](preview/spring.jpg) · [Beyond the valley](preview/ranges.jpg) · [Overlook without the HUD](preview/overlook.jpg) · [Sunset](preview/sunset.jpg) · [Moonlight](preview/moonlight.jpg)

**Play offline.** Open [dist/index.html](dist/index.html) on GitHub and select **Download raw file**. Open the file in Chrome, Firefox or Safari with hardware-accelerated WebGL 2. Click the landscape to look around and start audio.

## What fits in 800 KB?

The most revealing number is **43 KB**. That’s the size of the compiled [botanical painter](botany.slime). At startup it paints conifers, aspen, branches, shrubs, grass and flowers onto eight 1,024 × 1,024 tiles. Arranged in a 4 × 2 texture atlas, those pixels occupy **32 MiB**, roughly **779 times** the size of the program that drew them.

| Inside the game | Approximate size or count |
| --- | ---: |
| [Complete offline game](dist/index.html) | 1.44 MB |
| Same file compressed with gzip | 800 KB |
| Main WebAssembly module | 901 KB |
| Animal sculptor | 416 KB |
| Audio engine | 436 KB |
| Botanical painter | 43 KB |
| Slime source, including tests | 1.9 MB |
| Slime files and lines | 121 files · 53,500 lines |
| GPU entry points written in Slime | 8 vertex · 11 fragment |
| Automated tests | 155 |
| External game engines | 0 |
| Textures, models or audio clips fetched at runtime | 0 |

The four WebAssembly modules are embedded in the HTML in compressed form, which is why the file is smaller than their sum. The gzip figure is a download estimate. Running the game also takes memory for generated geometry, textures, sound and the world around you.

<details>
<summary>Reproduce the measurements</summary>

Run these commands from the repository root. The Python snippet measures the modules directly inside the shipped HTML. Compression can vary slightly by gzip version.

```sh
wc -c < dist/index.html
gzip -9nc dist/index.html | wc -c
git ls-files '*.slime' | wc -l
git ls-files -z '*.slime' | xargs -0 cat | wc -lc
git ls-files -z '*.slime' | xargs -0 cat | grep -c '^test "'
python3 - <<'PYTHON'
import base64, gzip, re
from pathlib import Path

html = Path("dist/index.html").read_text()
for name, data in re.findall(r'<script id="([^"]+)" type="application/wasm">([^<]+)', html):
    print(name, len(gzip.decompress(base64.b64decode(data))), "bytes")
PYTHON
```

The atlas uses four bytes per pixel. Eight tiles × 1,024 × 1,024 × 4 gives 33,554,432 bytes before the GPU generates smaller copies for distant views.

</details>

## How Slime builds the world

### Follow a deer from the CPU to the GPU

No animal is stored in the file. When the game opens, a [sculptor](fauna/src/lib.slime) lays muscle over a [skeleton](anatomy/src/deer.slime), draws one [seamless hide](fauna/src/hull.slime) around it and grows [twelve points of antler](fauna/src/antler.slime). Then it makes [lighter versions](fauna/src/reduce.slime) for animals further away.

From then on the [simulation](src/wildlife.slime) decides what a deer wants and the [motion module](motion/src/lib.slime) decides what every bone does about it. A hoof [stays where it was put](motion/src/legs.slime) until the stride moves on. The [GPU code](shaders/src/creature.slime) bends the hide around the bones, lays shells of fur over it and draws single guard hairs along the outline. A cave spider has [its own way of walking](motion/src/crawl.slime) on eight planted feet.

The [build](build.sh) compiles all of this to WebAssembly and translates Slime shaders to GLSL ES for WebGL 2. A [JavaScript adapter](web/host.mjs) connects them to the browser. Several animals close by share a fixed budget of fur, and the picture gives up a little sharpness when frames arrive late.

### Walk for 5,680 years

Start at the lake and head due east. The coordinates wrap after about **825 million kilometres**. At the [default walking speed](sandbox/src/lib.slime) of 4.6 metres per second, that trip would take roughly 5,680 years on level ground without a single stop.

The trick is keeping two sets of coordinates. [Integer region addresses](src/frontier.slime) track which 384-metre patch of wilderness you’re in. The camera and pick work in local metres, so you can still aim at a narrow ledge far from home.

### Hit a rock, then dig beneath it

Break a boulder and the game [cuts the solid into Voronoi fragments](src/fracture.slime). Each piece gets its own shape and trajectory. Dig into the ground below and the change persists. A [shared calculation](sandbox/src/volume.slime) tells the renderer, the pick and a flying spear where solid rock ends and air begins.

You can dig two tunnels directly above one another and leave a thin floor between them. One of the [simulation tests](sandbox/src/lib.slime), “two levels of excavation keep a roof”, does exactly that. It checks that the rock stops a projectile, reloads the world, then breaks through and checks the same shot again.

### Hear the mountain close around you

Press **B**, then **3**, and walk down the timbered passage. Listen as [birds, wind and water](acoustics/src/nature.slime) fade and [dripping rock](acoustics/src/nature/deep.slime) takes over. Strike the wall, then walk back outside and strike a boulder. The [audio engine](acoustics/src/space.slime) carries every sound along its own path to each ear and answers with the echo of the place you stand in. Nothing is recorded: footsteps, animal calls and a campfire that crackles on the side you placed it are all computed while you play.

## First trip

Press **B**, then **3** for Frostpine. Hold **W** for about seven seconds to walk straight down the [timbered passage](preview/adit.jpg) to the spring. Turn around to walk back out. You can also press **B**, then **7** to travel directly to the chamber.

To cut your own way down, press **R** to return to the overlook. Press **G** for creative mode, select the pick with **1**, look down and hold **Z**. Look level and keep mining to [open a side tunnel](preview/excavation.jpg). Look up to break through the roof. Press **B** to see your work in amber. Press **F** and hold **Space** to fly back up a clear shaft, or use **R** to return to the surface. Press **G** again for survival play.

![The spring in the mountain beneath Frostpine](preview/spring.jpg)

To start building, walk up to a pine or aspen and hold the left mouse button on its trunk. One tree yields four logs. Press **E**, then **1** to turn one log into four boards. Close the backpack with **E**, press **3** and aim at the shoreline. Right-click to start a dock. Aim at the side of a board to extend it or the top to stack another piece.

Press **F** and hold **Space** to rise above the treetops. Try **T** to change the light, **H** for an unobstructed view and **R** to return to the lake with your work intact.

| Action | Desktop |
| --- | --- |
| Walk or swim, sprint, jump | WASD, Shift, Space |
| Sneak, quiet enough to approach animals | Hold C on the ground |
| Dive, rise | Hold C or swim forward looking down, Space |
| Climb out onto a jetty, rock or bank | Space, facing the edge from the water |
| Look | Mouse or arrow keys |
| Strike, harvest, dig or recover a piece | Hold left mouse or Z |
| Guard with the pick in slot 1 | Hold right mouse or X |
| Throw a spear | Hold V to aim, then release |
| Eat a ration | J |
| Place the selected material | Right mouse or X |
| Select from the current belt or cycle through every piece | 1–7 or scroll |
| Switch between building materials and camp equipment | Q |
| Open or close the backpack | E |
| Change backpack tab | Left and right arrows or click |
| Make an item | 1–5 on a recipe tab, click a row or use up/down and Enter |
| Make all available batches | Shift with a recipe shortcut or click All |
| Open the local map and travel | B, then 1–9 or select a destination |
| Enter or leave the mine on foot | Walk through the opening in Frostpine |
| Open a placed crate | Aim at it and press E |
| Toggle flight, rise, descend | F, Space, C |
| Toggle unlimited building supplies and damage protection | G |
| Change time, hide interface and tool, toggle audio | T, H, M |
| Set the volume of the whole game, the ambience and the animals | Escape or P, then **Sound** |
| Return to the overlook | R |
| Pause or resume, open controls | Escape or P, / |

On a touchscreen, use the left stick to walk, drag the view to look, and tap a material in the bottom row. Use **Mine** to strike or harvest. The right action changes from **Guard** to **Place** when you select a building piece. Hold **Spear** on the ground and release to throw. Tap **Sneak** to walk quietly and tap it again to stand up. In the water, hold **Down** to dive and **Up** to rise or climb out. Tap the arrow on the belt to switch rows. The map, backpack and pause menu are at the top.

Walk into deep water and you swim. Your tools are put away until you stand again. Look where you want to go once you are under, or let go to drift back up. One breath lasts about forty seconds, less when you sprint, and an air gauge appears below your health while you are down. Running out costs health a little at a time.

## Travel and harvests

The [map](preview/relief.jpg) shows terrain, forests and buildings in the current region. North is up. The gold pointer shows your position and heading. The first six destinations are biomes in the starting valley. Walk, fly or tunnel across a region boundary to continue into the next region.

| Map key | Region | What to look for |
| --- | --- | --- |
| 1 | [Lakeshore](preview/overlook.jpg) | Starting pier, pine groves and granite along the water |
| 2 | [Amberwood](preview/amberwood.jpg) | Golden aspens, falling leaves and extra resin |
| 3 | [Frostpine](preview/frostpine.jpg) | Snowy ridges and iron-rich boulders |
| 4 | [Sunsteppe](preview/sunsteppe.jpg) | Sandstone bluffs, agave and iron-rich boulders |
| 5 | [Bloomfell](preview/bloomfell.jpg) | Flower meadows, drifting petals and extra fibre |
| 6 | [Cedarfen](preview/cedarfen.jpg) | Marsh channels, fireflies after dark, extra fibre and resin |
| 7 | [Deepvault](preview/spring.jpg) | The chamber below Frostpine, with a spring, crystal spires and cave spiders |
| 8 | [The Veil](preview/veil.jpg) | A caldera lit by the aurora, with ash wolves near the lake |
| 9 | [Backcountry](preview/ranges.jpg) | Return to the last backcountry region or scout another one from there |

Trees yield logs and resin, boulders yield granite and iron ore, and digging yields earth and fibre. Rich deposits yield three units of their secondary material. Dismantling a piece you placed recovers that piece without bonus resources.

Below ground, the [map](preview/cavemap.jpg) shows a horizontal slice at your height. Turquoise marks open passages at this depth. Blue-grey shows caves higher or lower. Amber marks [new openings you dug](preview/tunnelmap.jpg). The marker near the mine points out the exit. Use lanterns to mark a return route when exploring [deeper passages](preview/limestone.jpg).

The pick follows the exposed surface in any direction. Buried rock yields granite and sometimes ore. A tunnel can pass above another without destroying its ceiling. The intervening rock blocks movement and spears until you break through.

## Wildlife and combat

You start with three rations. Sprinting and swimming increase hunger. Eat with **J** to stay fed and recover health. A fall from height also costs health. At zero health you return to the lake with your gear, losing one ration if you have more than one.

Red deer, wolves, boar, bears, foxes and hares go about their day whether or not you are there. They feed, drink, rest, sleep at their own hours, take cover from storms and hunt each other. They see you sooner in the open, in daylight and when you move fast, hear your steps and smell you downwind. An animal that has noticed you raises its head first, then grows restless, then runs. Stay low and against the wind to get close.

A blow to the chest or head does the most harm. A wounded animal bleeds, tires and can be followed. Hold the strike on a carcass to butcher it. One that floats in deep water has to be pushed ashore first. A stag feeds you for longer than a hare, and other animals may find the carcass before you do.

Every attacker warns you. Wolves growl and circle for several seconds before the first of them comes in. A campfire keeps them away, so light one before dark, or turn and fight. They wait on the shore while you swim and leave when one of them falls. Boar and rutting stags threaten, then charge in a straight line you can step out of. A bear's first charge is a bluff. Ash wolves live in the Veil and spiders underground.

- Select the pick with **1**. Face an attacker and hold **right mouse** or **X** to [guard](preview/guard.jpg). A frontal block absorbs 68% of incoming damage. Raise the pick in the last 0.36 seconds before impact to parry, then strike while the attacker is stunned.
- Hold **V** to draw a spear. Aim above distant targets to account for the drop. Releasing spends one board and one granite. Walk up to a lodged spear to recover the board before it disappears.
- Release the attack button after a fight. Press again to start digging.

## Set up camp

1. Open **B** and choose **3**. Mine two boulders in Frostpine for six iron ore. Press **R** to return to the overlook.
2. In the [backpack](preview/backpack.jpg), choose **Camp**. Make a campfire and a workbench. Crafting a placeable selects it. Close the backpack, look down and right-click to place the workbench.
3. Use the second belt to select the campfire with **2** and place it nearby. Keep both stations within five metres.
4. Choose **Craft** and use **All** on iron ingots. In **Gear**, make the tempered pick and builder kit. Both equip automatically. Check **Stock** for your supplies.

| Tab | Recipe | Cost | Output or effect |
| --- | --- | --- | --- |
| Craft | Boards | 1 log | 4 boards |
| Craft | Stone bricks | 2 granite | 2 bricks |
| Craft | Lantern | 2 boards, 1 resin | Portable light to place |
| Craft | Cord | 3 fibre | 2 cord |
| Craft | Iron ingot | 2 ore, 1 log | Smelt at a campfire |
| Camp | Campfire | 2 logs, 3 granite | Smelting and firelight, and it keeps wolves away |
| Camp | Workbench | 4 boards, 1 log | Gear crafting |
| Camp | Rail fence | 1 log, 2 boards | 3 sections that connect on level ground |
| Camp | Timber crate | 4 boards, 1 cord | Storage for one material stack |
| Camp | Flower box | 2 boards, 2 fibre | A planted flower box |
| Gear | Tempered pick | 2 ingots, 1 log | 35% less time per break |
| Gear | Trail boots | 2 cord, 2 resin | 25% faster on foot |
| Gear | Builder kit | 1 ingot, 3 boards | Extend reach from 6.5 m to 10 m |
| Gear | Glider | 3 cord, 4 boards | Hold jump while falling to glide |

Open **Crate** in the backpack near a timber crate. Select one of your materials to put it inside. Use **One** or **All** to set how much to transfer. Select **Take** to withdraw it. Empty the crate before breaking it. Aim directly at one to choose between adjacent crates.

With **G** active, placement and throwing cost no materials and survival damage is disabled. Recipes and automated stations still use supplies.

## Automate a workshop

Aim at a station and open **E → Mill**. Place crates within three metres of the station to supply materials and collect finished goods. Choose a job, use **Next** to select an output crate and start the job. A full output crate or missing input stalls the job without wasting ingredients.

For a working cord supply, place a flower box and workbench near two empty crates. Set the flower box to produce fibre in the first crate. Set the workbench to make cord and direct its output to the second crate. The workbench takes fibre from the first crate as it becomes available.

Flower boxes also produce resin. Workbenches can make boards, cord, fences and crates. Campfires can smelt ingots, fire bricks or make lanterns. Jobs keep their progress when you save and run only while you play in that region.

## Breaking and harvesting

Hold the left mouse button, **Z** or the **Mine** touch control. The hand pivots at the grip, with the steel tip meeting the reticle on contact. Releasing early returns the arm from its current pose. Granite, stone brick, logs and standing trees take two strokes. The first leaves a visible chip. The finishing stroke credits your inventory. Boards, lanterns and earth take a single stroke.

- Walk down and to the right from the starting overlook. Aim at a large boulder just above the lake to collect one granite. The surrounding gravel stays in place.
- To see the fibres separate, aim low on the pine trunk to the right of the overlook. Its crown falls away from you. Each tree gives four logs.
- Hold the tool to dismantle adjoining building pieces. Release and press again to excavate the newly exposed ground. Holding on soil continues digging.
- Release early, switch targets, change tools or open the backpack to cancel an unfinished strike. Pressing mine and place together cancels both until you release them.

Fences separate at their rails and workbenches split into boards and legs. The split pieces, dust, sparks and falling trunks are temporary effects. They can’t damage you or yield more materials. The browser’s reduced-motion setting disables the swings, the camera movement from steps and impacts, lightning flashes, and the drift of clouds, leaves and water. Trees still fall, animals and birds still move, and every sound stays.

## Light, weather and motion

The sun follows a daily arc. The high peaks cast shadows across the lake as the sun goes down. Lower mist gathers over the water and a separate cloud layer drifts across the slopes. Local and distant shadow maps follow the light. The lake reflects a second view of the scenery and uses the terrain depth for refraction, colour and the moving bands of light on the bottom.

Under water, red fades first and everything far away sinks into blue-green. The shore and the sky draw together into a bright window overhead, and the surface around it mirrors the bed. Ripples gather the sun into beams that turn with the hour.

Deer, wolves, boar, bears, foxes and hares each have their own skeleton, gaits and coat. Their ears turn to what they hear, their feet hold on to slopes and their fur parts around the nose and eyes. Sunlit ground throws its colour up at them, and they shade the ground in turn.

Trees grow in clusters. Walk close enough to see branching trunks, exposed roots and separate sprays of needles. Swim or strike the waterline to send ripples across the lake. Ducks, and any animal that wades or swims, leave a wake to match their size.

## World and saves

The game generates 384-metre regions on demand. It keeps coordinates local so the pick and camera remain precise even after a very long journey. The signed 32-bit region coordinates wrap about 825 million kilometres from the start in each direction. Crossing into another region can cause a brief pause while it loads. There is no fixed edge to walk into.

The surface and the caves below it share terrain, collision and saves. The natural passages vary in width, height and direction. You can cut new shafts, rooms and branches through the surrounding rock down to bedrock about 382 metres below sea level. Digging does not simulate water flowing into new cavities. The Veil loads separately.

A region holds up to 4,096 building pieces and about 49,000 separate vertical excavation intervals. A stroke cuts several neighbouring columns. Overlapping intervals merge. Building pieces use one-metre cells and stop at region boundaries. Your inventory, gear, health, hunger and time follow you. Storms go by the date, so one that is overhead when you leave is still there when you open the save again. Animals are still about where you left them for two hours of game time, and a carcass lies there until it rots. After that, others move in.

The game saves to IndexedDB when you build, craft, move items, travel or pause, and every ten seconds during play. Reopen the same address in the same browser profile to resume. Older worlds migrate to the new regions while preserving construction sites and recorded harvests. Depleted boulders and stored crate contents are saved separately from changes to the ground. A local file and a local server have separate saves. The number of regions you can save depends on browser storage. Private browsing and storage restrictions can prevent persistent saves.

![Moonlight at the landing with the interface hidden](preview/moonlight.jpg)

## Slime source

- [src/lib.slime](src/lib.slime) drives the frame loop, camera, time, input, quality scaling and save snapshots.
- [sandbox/src/lib.slime](sandbox/src/lib.slime) implements movement, collisions, targeting, digging, inventory, construction, crafting, save validation and simulation tests.
- [src/frontier.slime](src/frontier.slime) generates the surface, translates coordinates across boundaries and stores region addresses.
- [sandbox/src/volume.slime](sandbox/src/volume.slime) stores excavation intervals, traces rays and finds floors and ceilings. [src/stratum.slime](src/stratum.slime) generates the gallery network and builds the rock mesh from the same samples. [src/shaft.slime](src/shaft.slime) constructs the timber entrance.
- [src/wildlife.slime](src/wildlife.slime) runs the animals, survival and close combat, with one file for each concern in [src/wildlife](src/wildlife). [src/hunt.slime](src/hunt.slime) drives spear throwing.
- [anatomy](anatomy/src/lib.slime) holds the skeletons, [fauna](fauna/src/lib.slime) sculpts the animals around them in background threads and [motion](motion/src/lib.slime) poses every bone. [src/herd.slime](src/herd.slime) decides which animals to draw and how finely.
- [src/life.slime](src/life.slime) keeps the birds, fish and insects around you. [src/bird.slime](src/bird.slime) builds the birds and [src/critter.slime](src/critter.slime) the rest. [src/weather.slime](src/weather.slime) moves one weather front over all of them, and [src/body.slime](src/body.slime) turns your steps into the movement of the view.
- [src/arms.slime](src/arms.slime) swims with both of your hands. [src/water.slime](src/water.slime) keeps the bubbles, the dust of the lake and the drops that a splash throws up, and [src/wake.slime](src/wake.slime) follows every body that moves through the lake.
- [src/valley.slime](src/valley.slime), [src/mesh.slime](src/mesh.slime) and [botany.slime](botany.slime) generate the land, structures, vegetation, plant textures, material maps, flock geometry and harvest effects.
- [src/fracture.slime](src/fracture.slime) clips Voronoi cells to each solid, then advances the resulting fragments against the terrain and building surfaces. The mesh code animates the tree hinge and draws the individual fracture faces.
- [shaders/src/lib.slime](shaders/src/lib.slime) contains the GPU programs for the sky, landscape, shadows, materials, water, lighting, pick motion, impact marks and airborne dust. [creature.slime](shaders/src/creature.slime) draws hides, fur and eyes, and [shaders/light](shaders/light/src/lib.slime) holds the light that all surfaces share.
- [src/pick.slime](src/pick.slime), [src/hud.slime](src/hud.slime) and [src/paint.slime](src/paint.slime) construct the tool, interface and drawing commands.
- [src/atlas.slime](src/atlas.slime) shades the interactive relief map. [src/pack.slime](src/pack.slime) and [src/panels.slime](src/panels.slime) draw the recipe book, inventory and storage controls. [src/levels.slime](src/levels.slime) sets the volumes.
- [src/sound.slime](src/sound.slime) reports each sound as a cue at a place in the world and describes the listener's surroundings once a frame. [cues/src/lib.slime](cues/src/lib.slime) defines both.
- [acoustics](acoustics/src/) is a separate WebAssembly module that plays on the browser's audio thread. [foley.slime](acoustics/src/foley.slime) builds footsteps, tools, trees, splashes, fire and breath from resonances and grains, [nature](acoustics/src/nature/) makes wind, rain, thunder, open water, birds and insects, [space.slime](acoustics/src/space.slime) places every source around the head and returns the echoes of valley, forest and cave, and [master.slime](acoustics/src/master.slime) keeps the mix below full scale.

The [web](web/) directory contains the HTML page and JavaScript adapter for WebAssembly memory, WebGL 2, Canvas 2D, browser events, IndexedDB and Web Audio. Slime compiles the simulation and asset generators to WebAssembly and emits GLSL ES for the GPU. The game needs no external engine, downloaded models, art files or audio samples. The screenshots and gameplay recording are only used in this guide.

## Run locally

Open **dist/index.html** directly, or serve it from the root of this repository to give your saves a stable browser address.

```fish
python3 -m http.server 4289 --bind 127.0.0.1 --directory dist
```

Visit [Slimeworld on localhost](http://127.0.0.1:4289/). To reopen a saved world, use the same address and browser profile.

## Rebuild

The build needs [Slime 0.0.8](https://github.com/robzilla1738/slime), Clang, wasm-ld, Node.js and a POSIX shell. Put the compiler on your PATH or set SLIME to its absolute path. The build also recognizes a sibling slime-v008 checkout with a release binary.

```fish
sh build.sh
```

The result is [dist/index.html](dist/index.html). To run the tests with Slime on your PATH, allow extra stack space for the terrain arrays in the native JIT.

```fish
ulimit -s 65520
for package in . sandbox motion fauna anatomy acoustics
    slime test $package --backend jit --no-record
end
```

## Deployment

Each push to `main` runs the [deployment workflow](.github/workflows/deploy.yml). GitHub Actions builds the game from source with Slime 0.0.8 and publishes `dist/` to [Cloudflare Pages](https://slimeworld-fnr.pages.dev/). The checked-in offline copy is separate. Run `sh build.sh` and commit `dist/index.html` to refresh that download.

The workflow uses the `CLOUDFLARE_ACCOUNT_ID` repository variable and the `CLOUDFLARE_API_TOKEN` Actions secret. The token needs Cloudflare Pages Edit on the hosting account.
