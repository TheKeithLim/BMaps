# ArcaneTable VTT (BMaps)

A self-contained, single-file **D&D 5e Virtual Tabletop** built with HTML5 Canvas and vanilla JavaScript — zero build tools or backend servers required.

## Live App
Once GitHub Pages is enabled on this repository, open:
- `https://thekeithlim.github.io/BMaps/`

## Key Features
- **Map Import & Strictly Square 5ft Grid**: Upload PNG/JPG/WebP battlemaps (or `.dd2vtt` / `.uvtt` Universal VTT files) with a built-in *Sunken Keep* sample dungeon and Roll20-style drag-box **Align to Grid**.
- **Tokens, Waypoints & DMG 5/10/5 Ruler**: Player and monster tokens (`1×1`–`4×4`) with avatars, HP bars, status effects, 5e vision/light/Darkvision, waypoint movement, and alternating 5/10/5 diagonal distance measurement. Squares entered inside a **Difficult Terrain** ground effect count double in the ruler and token-move readouts.
- **Textured Walls, Doors & Windows**: Vector walls, lockable oak/iron doors, clear glass windows (openable like transparent doors), and opaque shuttered windows with adjustable thickness and auto-carving.
- **2D Raycasting, Shared Lighting & 3-Tier Fog of War**: Real-time line of sight, global Bright Light vs. Darkness, shared light sources + map light fixtures, grayscale Darkvision, and DM Reveal Map / Draw Fog / Reset Fog tools (brush & polygon).
- **Multi-Scene Prep & Dual-Screen / Online Sync**: Roll20-style Multi-Scene tabs with a `LIVE` player ribbon, local **Player TV** pop-out, WebRTC **Online Rooms** (1-click Join Links for phones/tablets/laptops), and portable **JSON Session / Campaign** export & import. The DM table is **autosaved every 2 minutes** in the browser (IndexedDB) and offered back with *Restore Last Session?* on the next load.

