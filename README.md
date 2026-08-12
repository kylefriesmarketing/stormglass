# STORMGLASS

A coupled-material wizard game built for the Dirty Boy Devs house. Conduct water, fire,
air and earth through one persistent courtyard simulation. Matter is conserved; the arena
keeps the consequences.

## Play

Serve this folder with any static web server, or open `index.html` directly.

- WASD / arrows: move and jump
- 1–4: select water, fire, air or earth
- Drag: pull and accelerate the selected material
- Circle: create a vortex
- Fast release: throw gathered matter
- M: mute
- ?: controls

Touch controls and pointer casting are included.

## The vertical slice

Route the hanging cistern through the mill, carry a brazier flame into the furnace,
boil water into steam pressure, lift the old gate, and defeat its clay keeper using the
same materials you displaced along the way.

## Persistence

Local save key: `stormglass-save`

```js
{
  started: true,
  runs: 0,
  completed: false,
  bestTime: null,
  mute: false
}
```

## Project rules

- Static browser game; no build step and no runtime dependencies.
- Synthesized WebAudio only.
- Canvas rendering with DOM HUD and accessible controls.
- Reduced-motion preference disables camera shake and high-intensity flashes.
- `window.__stormglass` exposes a small diagnostic surface for verification.

“the snow globe — somebody put weather in there. somebody taught it to fight.”

*a DIRTY BOY DEVS game*
