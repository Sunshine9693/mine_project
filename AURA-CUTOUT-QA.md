# Cutout quality and speed QA

The cutout engine now uses a pinned fixed-512 BiRefNet lite model, explicit ImageNet input normalization, sigmoid alpha, bounded guided-matte refinement and soft-edge color decontamination. Hardware WebGPU is preferred; CPU is the fallback. Output dimensions and existing transparency are preserved. A completed cutout is reused for the same selected image and discarded when another image is selected.

## Actual model checks

- On the Transformers.js cats-on-sofa fixture, the previously retained background sample at `(148, 302)` changed from alpha 136 to 0. Foreground samples at `(100, 220)` and `(450, 180)` remained alpha 255. PNG downloads and soft alpha values were verified.
- A 1920×2889 portrait/hair fixture retained its original dimensions, foreground and soft-edge pixels. The guided matte preserves confident transparent gaps rather than filling them during smoothing.
- WebGPU and GPU-disabled CPU runs both produced valid cutouts. Unsupported/failed GPU execution can fall back to CPU. Invalid/non-finite model masks are rejected.
- Browser checks passed new-image cache invalidation, cached repeat without another worker request, cancellation with the preceding result preserved, PNG export and 390px layout.

## Measured samples on this machine

| Case | Time |
| --- | --- |
| First setup/download and first cutout, fresh cache | about 60–77 seconds |
| New cutout after model is ready, cats, WebGPU | about 8.6 seconds |
| New 1920×2889 portrait after model is ready, WebGPU | about 11 seconds |
| New cutout after model is ready, cats, CPU | about 14 seconds |
| Repeat of the same selected image, UI cache | 66 ms; no new worker request |

The earlier lower-quality ORMBG model measured about 6.2 seconds on a warm cats run, so the new quality model is not uniformly faster than that model. Speed improvements come from hardware acceleration relative to CPU, session reuse and skipping redundant inference. Initial model setup/download is not represented by the cached-repeat timing. Actual times depend on device, browser and network.

Validation: 75 backend tests, 26 frontend service tests, production build/lint and browser tests with real segmentation models. The image-processing UI checks use local files; the local cutout operation does not send those photos to the AI/chat backend.

Results are cleaner on the tested patch case, not a guarantee of perfect separation for every image. Fine hair, reflected background colors and low-contrast boundaries can still need touch-up.
