# AURA Vision

Open `/vision`, or select AURA Vision from the dashboard, sidebar or assistant.

## Tools

- Describe scene & objects, OCR, screenshot/error explanation, image classification and optional image questions use the existing image-capable `OPENROUTER_MODEL` (or `OPENROUTER_VISION_MODEL`). Images are treated as reference data, not executable commands.
- Find visual matches uses real Google Lens results through the existing `SEARCH_API_KEY` for SerpAPI. The server uploads a resized image to SerpAPI's Image API, then searches with its temporary image ID. It does not create a public AURA image URL. Search results link to original websites and may include products, prices or visually similar objects. Similarity does not establish exact product identity.
- Remove background runs `onnx-community/ormbg-ONNX` locally. Highlight objects runs `Xenova/detr-resnet-50` locally and draws common-object detections above 65% confidence. Both models are pinned to specific revisions and use their Apache-2.0 model distributions. First use downloads model files. Local processing can be canceled without losing the previous result. The resulting PNG can be downloaded. Detection classes, mask edges, complex backgrounds and OCR have accuracy limits.

No new keys are needed if the existing vision-capable AI model and SerpAPI subscription are enabled. Lens usage consumes the configured search provider quota. Provider failures and limits are shown to the user, rather than replacing them with invented matches.

## Image handling

Accepts PNG/JPEG/WebP up to 3 MB. Cloud copies are resized to at most 1,280 pixels on the longest side and below 470 KB to fit the Image API's 500 KB limit. Local image tools use the selected original. Analysis/search uploads reuse the existing owned attachment store, expire after 24 hours when unbound, and can be deleted in Memory & files. Local edits do not upload the original image.

Background removal and object boxes are local inference tools, not a face identification system. Photo enhancement is reserved for a later update and is not shown as an available tool.

References: [SerpAPI Image API](https://serpapi.com/image-api), [Google Lens API](https://serpapi.com/google-lens-api), [ORMBG model](https://huggingface.co/onnx-community/ormbg-ONNX), [DETR model](https://huggingface.co/Xenova/detr-resnet-50).
