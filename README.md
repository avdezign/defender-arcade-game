# DEFENDER — Classic Arcade Space Shooter

A complete, playable retro 1980s arcade space shooter inspired by the 1981 classic **DEFENDER**, built with HTML5 Canvas, vanilla JavaScript, CSS, and an original Web Audio API synthesizer—featuring original pixel-art assets, original retro electronic audio, full-width wrap-around scanner radar, authentic spacecraft inertia, humanoid abduction and mid-air rescue mechanics, all six enemy archetypes, progressive waves, local high-score persistence, and gamepad support.

---

## How to Run the Game

### Option 1: Standalone macOS Application (`Defender-macOS.zip` / `Defender.app`)
Download `Defender-macOS.zip` from the Releases page (or extract it), then double-click `Defender.app` (or drag it into `/Applications`) to launch the native macOS desktop app with its custom retro icon, native menu bar (`Game`, `View -> Toggle Full Screen`), and persistent `UserDefaults` storage for high scores, settings, and keybindings.

### Option 2: Standalone Single-File HTML (`defender-standalone.html`)
Download and open `defender-standalone.html` directly in any modern desktop browser (Chrome, Firefox, Safari, Edge). No web server, build step, or internet connection is required.

### Option 3: Play Online (GitHub Pages) / Local Browser (`index.html`)
Play `index.html` directly in your browser (including live via **GitHub Pages** once enabled in repository settings), **or** serve the folder locally:
```bash
python3 -m http.server 8765
# Then open http://localhost:8765/index.html
```

---

## Controls

All keyboard bindings can be customized in **CONTROLS** from the Title or Pause screen, and the live control reference bar at the bottom updates automatically.

| Action | Default Key | Gamepad |
| --- | --- | --- |
| Move Up / Down | `ArrowUp` / `ArrowDown` | Left Stick / D-Pad Up & Down |
| Turn & Thrust Left / Right | `ArrowLeft` / `ArrowRight` | Left Stick / D-Pad Left & Right |
| Thrust (Current Facing) | `Left Shift` | Right Trigger (`RT`) |
| Reverse 180° | `R` | Left Bumper (`LB`) |
| Fire Laser | `Space` | `A` / `X` / `RB` |
| Smart Bomb | `B` | `B` / Left Trigger (`LT`) |
| Hyperspace | `H` | `Y` |
| Pause / Resume | `P` | `Start` |
| Fullscreen | `F` | — |
| Toggle Mute | `M` | — |

---

## Gameplay & Scoring

- **Full-Width Radar**: Displays the entire looping planetary map (`4800px` wide) centered on your camera bracket, showing terrain, humanoids, Landers (highlighted when carrying a captive), Mutants, Baiters, Bombers, Pods, Swarmers, and incoming warp-in formations.
- **Humanoid Rescue**: Ten humanoids patrol the surface. If a Lander grabs one, destroy the Lander before it reaches the top of the screen (or it transforms into a Mutant). Catch falling humanoids mid-air with your ship and gently touch down on the planetary surface for **+500 points**. Dropping a humanoid from high altitude is fatal.
- **Planet Destruction**: If all 10 humanoids perish, the planet shatters into deep space and all remaining Landers mutate! The planet is restored every 5th wave.
- **Extra Rewards**:
  - **+1 Spacecraft** every **2,000 points** (starts with 10 spacecraft).
  - **+1 Smart Bomb** every **10,000 points** (starts with 3 Smart Bombs).
  - **Wave Survival Bonus**: `min(500, wave * 100)` points per surviving humanoid at wave end.

| Target / Action | Points |
| --- | ---: |
| Lander | 150 |
| Mutant | 150 |
| Baiter | 200 |
| Bomber | 250 |
| Pod (releases Swarmers when shot) | 1,000 |
| Swarmer | 150 |
| Catch & Return Humanoid | 500 |
| Wave Survival Bonus (per humanoid) | 100–500 |

---

## Project Structure

```text
Defender Game/
├── Defender.app/                # Standalone native macOS application bundle
├── index.html                   # Main browser entry point
├── defender-standalone.html     # Self-contained single-file HTML build
├── styles.css                   # Arcade cabinet UI, responsive scaling, CRT scanlines
├── README.md                    # Documentation & modification guide
├── src/
│   ├── constants.js             # Physics, scoring, wave scaling, default keybindings
│   ├── math.js                  # Wrap-around world coordinates & collision helpers
│   ├── sprites-data.js          # Original pixel-art sprite grids, palettes, 5x7 font
│   ├── sprites.js               # Offscreen sprite canvas cache & pixel text renderer
│   ├── storage.js               # localStorage persistence (Top 10 scores, audio, keys)
│   ├── audio.js                 # Web Audio API synth SFX & retro soundtrack sequencer
│   ├── input.js                 # Keyboard & Gamepad input manager
│   ├── terrain.js               # Seamless periodic procedural planetary mountains
│   ├── particles.js             # Explosions, shockwaves, thrust sparks, popups
│   ├── entities.js              # Entity factories (Player, Humanoids, Enemies, Shots)
│   ├── ai.js                    # Enemy AI behaviors for all 6 alien types
│   ├── radar.js                 # Full-width wrap-around scanner renderer
│   ├── renderer.js              # Canvas 2D playfield, starfield, HUD, wave summary
│   ├── game.js                  # Fixed-timestep simulation & game state machine
│   ├── ui.js                    # Title, High Scores, Controls, Sound, Pause, Game Over
│   └── main.js                  # Bootstrapping, rAF loop, fullscreen, auto-pause
├── assets/
│   ├── sprites/                 # Exported PNG sprite sheets & individual sprite PNGs
│   └── audio/                   # Exported 16-bit PCM WAV SFX & soundtrack files
├── macos/
│   ├── DefenderApp.swift        # Native AppKit + WebKit macOS desktop wrapper
│   └── make-icon.js             # Generates multi-resolution macOS AppIcon PNGs
├── scripts/
│   ├── generate-assets.js       # Generates PNGs in assets/sprites/ & WAVs in assets/audio/
│   ├── build-standalone.js      # Bundles index.html + CSS + JS into defender-standalone.html
│   └── build-macos-app.sh       # Compiles & packages Defender.app (icon, Swift binary, signing)
└── tests/
    └── simulation.test.js       # Automated Node tests for physics, AI, rescue, waves, scoring
```

---

## Modifying the Game

1. **Tune Physics, Scoring, or Wave Difficulty**:
   Edit `src/constants.js` (`PLAYER`, `HUMANOID`, `SCORE_VALUES`, `REWARDS`, `ENEMY_SPECS`, `getWaveConfig`).
2. **Edit or Add Pixel-Art Sprites**:
   Update the character matrices and color palettes in `src/sprites-data.js`.
3. **Modify Sound Effects or Music**:
   Adjust synthesizer parameters, frequencies, or step sequences (`BASS_SEQ`, `ARP_SEQ`) in `src/audio.js`.
4. **Add or Customize Enemy AI**:
   Add a spec in `src/constants.js`, sprite frames in `src/sprites-data.js`, and update logic in `src/ai.js`.
5. **Regenerate Exported Assets, Standalone HTML & macOS App**:
   After editing `src/` or `styles.css`, run:
   ```bash
   node scripts/generate-assets.js
   node scripts/build-standalone.js
   ./scripts/build-macos-app.sh
   ```
6. **Run Automated Gameplay Tests**:
   ```bash
   node tests/simulation.test.js
   ```
