# Current realtime architecture

The browser owns the complete realtime path:

1. `Webcam.svelte` acquires a user-facing 1280×720 stream and mirrors only its display.
2. `FaceLandmarkerService` runs the MediaPipe float16 Face Landmarker v1 in `VIDEO` mode.
3. MediaPipe returns 478 landmarks, 52 optional blendshapes, and (when enabled) a facial matrix.
4. Rendering uses landmarks 0–467 with 468 canonical UVs and 880 runtime triangles.
5. `CharacterRenderer` projects normalized landmarks into the fixed Three.js camera frustum and
   updates one dynamic face-shell geometry.

## Projection invariants

- The video uses `object-cover`; renderer crop math must remain equivalent.
- X is mirrored in renderer space with `0.5 - landmark.x`.
- Y is converted to Three.js coordinates with `-(landmark.y - 0.5)`.
- Z uses the MediaPipe sign inversion and the camera-ray depth correction
  `(cameraDistance - z) / cameraDistance`.
- Runtime topology is the 880-triangle list in `FaceTriangulation.ts`. The canonical OBJ has 898
  faces and is only the source of UV coordinates.

## Privacy boundary

Webcam frames and live landmarks never leave the browser. The backend is used only to submit and
inspect AI image-generation jobs that require the FAL secret.

## Performance baseline

Run the app with the browser performance panel for at least 30 seconds and record:

- MediaPipe result rate and render FPS.
- Median and p95 main-thread frame duration.
- `renderer.info.memory.textures` and `.geometries`.
- Results after 20 character swaps.

Release targets are near 60 FPS on a modern desktop, at least 30 FPS on the slower reference
device, no more than 10% regression from the measured baseline, and stable GPU counts after swaps.

The deterministic projection microbenchmark (`pnpm benchmark`) measured 0.0018 ms per
468-landmark projection frame on the development Apple Silicon machine on 2026-09-08, well below
its 1 ms regression budget. Camera inference, WebGL frame pacing, and GPU counts remain
device/browser measurements and should be recorded with the steps above before each release.
