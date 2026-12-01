# Blender pipeline for CapriGuard

The dashboard renders a detailed procedural farm by default. If you author
better models in Blender, the app picks them up automatically — no code
changes needed.

## Option A — use the built-in generator (no Blender needed)

Not required: the procedural goats/owner/clouds/barn in
`client/src/three/` already render a full farm.

## Option B — generate GLBs with Blender

Install [Blender](https://www.blender.org/download/) (3.6+), then:

```bash
cd Capriguard/blender
blender --background --python export_goat_farm.py
```

This writes `goat.glb`, `owner.glb`, `cloud.glb`, `barn.glb` into
`client/public/models/`. Start (or restart) the Vite dev server and the
dashboard swaps each procedural model for your Blender version automatically
(detected via a `HEAD` request on `/models/<name>.glb`).

## Option C — export your own .blend scene

1. In Blender, organise your objects into top-level collections named
   exactly: `Goat`, `Owner`, `Cloud`, `Barn`.
2. Export:

   ```bash
   blender my_farm.blend --background --python export_goat_farm.py -- --use-scene
   ```

Each collection is exported to its matching `.glb`.

## Model conventions

| Slot | Origin at | Facing | Scale |
|---|---|---|---|
| `goat.glb` | ground, between the hooves | +Y forward (head toward +Y) | ~1.7 units tall; runtime scales 0.85–1.25 per goat |
| `owner.glb` | ground, between the feet | +Y forward | ~1.9 units tall; walks a patrol loop |
| `cloud.glb` | cloud centre | any | placed 8–12 units up, scaled 2–4 |
| `barn.glb` | ground centre | door toward +Y | replaces the procedural barn |

Status lighting: the goat GLB gets an emissive tint (green/amber/red/grey)
applied to every mesh, so keep materials simple. The goat ID label is added
by the dashboard, not the model.

Performance: keep each GLB under ~50k triangles. The scene renders 30 goats,
so instancing-friendly low-poly models are best.
