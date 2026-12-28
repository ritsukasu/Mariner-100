# <img src="public/favicon.svg" width="24" height="24" alt=""> Mariner 100

A concept dive watch you take apart by scrolling. I modeled it in Blender and built the site with React Three Fiber.

**[Live site](https://ritsukasu.github.io/Mariner-100/)**

![Mariner 100 with an emerald bezel and steel bracelet](docs/preview.jpg)

## What it does

- Scrolling moves the camera around the bezel, the crown and the movement
- The watch splits into eight labeled layers
- The bezel clicks 120 times per turn and only goes one way
- The seconds hand, rotor and balance wheel all run
- The crown pulls out to two stops: turn it to set the date, then the time
- **Inspect** lets you rotate it, turn on the lume and change the bezel and dial colors

## Built with

React 19, Three.js, React Three Fiber, anime.js, Zustand, Lenis, Vite, Blender

## Run it

You need Node.js 22.

```bash
npm install
npm run dev
```

`npm run build` puts the finished site in `dist/`.

## Deploy

1. Push to the `main` branch on GitHub.
2. Open **Settings > Pages** and set **Source** to **GitHub Actions**.

After that, every push to `main` updates the site.

## Folders

```
src/scene/       camera, lights, effects, part labels
src/watch/       watch parts, materials, bracelet
src/timeline/    scroll keyframes
src/ui/          text and controls
public/models/   the packed .glb the site loads
blender/         .blend file, model script, fonts
```

## Change the watch

Open `blender/mariner-100.blend` in Blender 4.5 or newer. To rebuild the model from the script and pack it for the site:

```bash
blender --background --python blender/build_mariner100.py -- --out mariner-100.glb
npm run pack-model -- mariner-100.glb
```

## Author

Made by **Ryan Valencia** ([@ritsukasu](https://github.com/ritsukasu)).

This is a concept, not a real product. Fonts are Syne and JetBrains Mono, both under the SIL Open Font License.
