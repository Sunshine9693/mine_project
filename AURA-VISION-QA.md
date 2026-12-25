# AURA Vision live QA

Tested through the signed-in production UI at `/vision` with a disposable QA account. No application API responses or model outputs were mocked in the full live run. Test uploads were deleted afterwards.

| Feature | Test | Result |
| --- | --- | --- |
| Upload validation | Text file submitted to image input | Rejected with supported-format message |
| OCR | Synthetic invoice image with QA-7386 and 4200 INR | Both values read correctly |
| Screenshot explanation | Screenshot containing undefined `.map()` error | Error and relevant code issue identified |
| Scene analysis | Transformers.js documentation cats fixture | Cats and scene described |
| Classification | Same photograph | Cat/animal classification returned |
| Search by image | Actual Google Lens request via SerpAPI | 23 source-linked visual matches |
| Object highlighting | Actual local DETR model | Cats, remotes and couch detected; annotated PNG downloaded |
| Background removal | Actual local ORMBG model | Transparent PNG downloaded; 184,704 low-alpha and 99,569 high-alpha pixels at 640×480 |
| Image replacement | New photograph after invoice analysis | Previous analysis cleared |
| Mobile width | 390-pixel viewport | No horizontal overflow or uncaught page errors |

## Fixes from the run

- Completed results originally remained below the mobile viewport. The relevant result panel now scrolls into view, respecting reduced-motion settings.
- Invalid analysis modes (including inherited object-property names and non-string modes) and non-text questions now return 400 before an AI request.
- Superseded processed-image Blob URLs are revoked. Remaining image URLs are released when leaving Vision.
- Background results and highlighted-object results have distinct labels; old detection labels clear after a background operation.
- Local processing has a Cancel control. Canceling unlocks the uploader, stops the worker and preserves the preceding result. Progress switches from download percentage to processing once the model loads; failures clear stale progress text.

Validation includes 75 backend tests, 21 frontend service tests, production build/lint, and browser regressions for automatic scrolling, resource cleanup and cancellation.

## Quality and runtime limits

The table records the initial ORMBG release. That version retained pink background remnants on the cats-on-a-sofa fixture. Full-precision ORMBG did not materially improve it, and a 1024px BiRefNet trial exceeded browser memory. The current cutout implementation instead uses a fixed-512 BiRefNet export, guided matte refinement and hardware acceleration with CPU fallback. It removes the tested sofa patch while preserving sampled foreground and soft edges. Fine hair and complex edges remain image-dependent; transparent output alone is not a guarantee of perfect segmentation. First model setup/download must be distinguished from repeated-image processing. See [VISION-SETUP.md](VISION-SETUP.md) for the current model and processing behavior.
