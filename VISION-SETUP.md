# AURA Vision

Open `/vision`, or select AURA Vision from the dashboard, sidebar or assistant.

## Tools

- Describe scene & objects, OCR, screenshot/error explanation, image classification and optional image questions use the existing image-capable `OPENROUTER_MODEL` (or `OPENROUTER_VISION_MODEL`). Images are treated as reference data, not executable commands.
- Find visual matches uses real Google Lens results through the existing `SEARCH_API_KEY` for SerpAPI. The server uploads a resized image to SerpAPI's Image API, then searches with its temporary image ID. It does not create a public AURA image URL. Search results link to original websites and may include products, prices or visually similar objects. Similarity does not establish exact product identity.
- Remove background uses the fixed-512 BiRefNet lite export `shozebDev/birefnet-lite-512-onnx` (MIT), pinned to revision `a1ef059c89d8982b4b5f801915024d8e2d55ea87`. Credit: Zheng Peng et al., BiRefNet, and the 512 ONNX export author. Its documented RGB/ImageNet normalization and sigmoid matte are applied explicitly. A bounded guided matte and soft-edge color cleanup reduce background patches and color spill; original dimensions and existing transparency are preserved.
- Cutouts use hardware WebGPU when available and fall back to CPU if unavailable or unsuccessful. Model sessions are reused across images. Repeating background removal for the same selected image reuses its completed PNG; selecting another image clears that cache. First model setup/download is separate from repeated-image processing and can take longer. Local processing can be canceled without losing the previous result.
- Highlight objects runs `Xenova/detr-resnet-50` locally and draws common-object detections above 65% confidence. Its pinned Apache-2.0 model distribution is unchanged. Resulting PNGs can be downloaded. Detection classes, fine hair, complex edges and OCR have accuracy limits.

No new keys are needed if the existing vision-capable AI model and SerpAPI subscription are enabled. Lens usage consumes the configured search provider quota. Provider failures and limits are shown to the user, rather than replacing them with invented matches.

## Image handling

Accepts PNG/JPEG/WebP up to 3 MB. Cloud copies are resized to at most 1,280 pixels on the longest side and below 470 KB to fit the Image API's 500 KB limit. Local image tools use the selected original. Analysis/search uploads reuse the existing owned attachment store, expire after 24 hours when unbound, and can be deleted in Memory & files. Local edits do not upload the original image.

Background removal and object boxes are local inference tools, not a face identification system. Photo enhancement is reserved for a later update and is not shown as an available tool.

References: [SerpAPI Image API](https://serpapi.com/image-api), [Google Lens API](https://serpapi.com/google-lens-api), [fixed-512 BiRefNet export](https://huggingface.co/shozebDev/birefnet-lite-512-onnx), [BiRefNet base model](https://huggingface.co/ZhengPeng7/BiRefNet_lite), [DETR model](https://huggingface.co/Xenova/detr-resnet-50).
