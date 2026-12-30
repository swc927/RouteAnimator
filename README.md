# Route Animator by SWC

A simple in browser tool that lets anyone upload a map image that already has a coloured route line then trace and animate the route with a glowing moving highlight. You can export a WebM video or download a single file embed to drop into any website.

## How it works

1. Upload a map image that has a clear route line of one colour.
2. Pick the route colour by clicking on the map or set it manually.
3. Click the start and finish points on the route.
4. The app builds a colour mask and runs A star pathfinding across only those pixels to find a route from start to finish.
5. The pixel path is simplified into a neat polyline then animated with a dash like reveal and glow.
6. Export as video or download an embeddable HTML that replays the animation on your site.

No external servers or libraries are required.


## New customisation

You now get:
- Mode select. Reveal from start or Traveller that moves a window along the path with a configurable tail length.
- Tail length for Traveller mode.
- Glow intensity multiplier.
- Dual colour stroke with optional blend from A to B.
- Head marker customisation. Size, pulsing on off and optional arrowhead.
- Loop on off with delay and easing selection.
- Background dim percent on top of the blur control.
- Path smoothing epsilon.
- Scrub slider to preview any frame without playing.
- Save and load a local preset for all settings.

## Tool update

Add a slower route animation preset with a subtler glow.
