# STORMGLASS

An atmospheric 3D elemental dungeon crawler from Dirty Boy Devs. Bend water, fire,
air, and earth through a shared particle simulation, redirect physical flows through
ancient machinery, and combine elemental states to fracture the Keeper of the Glass.

## Play

- [Play the current 3D build](https://kylefriesmarketing.github.io/stormglass/play-3d.html)
- [Play the classic 2D prototype](https://kylefriesmarketing.github.io/stormglass/classic.html)

The 3D build is fully static and ships its Three.js runtime locally.

## 3D controls

- WASD / arrows: move relative to the camera
- Mouse: freely aim at long range
- Left mouse: continuously shape the selected element
- Hold and release right mouse: charged focus burst
- Space: dash; Shift: sprint
- 1–4: select water, fire, air, or earth
- Mouse wheel: camera distance; Q: swap casting shoulder; R: recenter view
- C: toggle free-flight camera; Q/E move vertically while flying
- CTL: show clickable/touch movement and casting controls

Pointer-lock failure is non-fatal: drag aiming and the on-screen controls remain available.

## The dungeon run

Clear three escalating guardian chambers—the Flooded Vestibule, Cinder Gallery, and
Pressure Crypt—while dodging timed surges, furnace vents, and pressure gusts. Each
cleared chamber offers one of three run-changing bindings. Then conduct the western
wheel, kindle the furnace, guide pale steam into the cyan north-gate intake, and fight
the two-phase Keeper using compound reactions such as Thermal Shock, Heavy Mud, Clay
Break, and Firestorm.

Optional elemental shrines grant permanent-for-the-run masteries. Defeated Glasslings
drop healing Stormglass relics. Victories award persistent Stormglass currency; rank
bonuses strengthen maximum body and focus on later descents.

## Persistence

- `stormglass-save`: tutorial state, best clear, and current instrument progress
- `stormglass-legacy`: total Stormglass, runs, wins, best time, and derived rank

## Development and verification

The game has no runtime server dependency. `build-hosting.mjs` packages the static game
for Sites hosting. Regression checks cover the 3D entity/update contract that previously
caused controls to appear dead on the first frame, input fallbacks, pressure-flow reach,
chamber gates, rewards, persistence, assets, and the hosting worker.

```powershell
C:\Users\kylef\tools\node\node.exe build-hosting.mjs
C:\Users\kylef\tools\node\node.exe test/runtime-3d-smoke.mjs
C:\Users\kylef\tools\node\node.exe test/runtime-smoke.mjs
```

“the snow globe — somebody put weather in there. somebody taught it to fight.”

*a DIRTY BOY DEVS game*
