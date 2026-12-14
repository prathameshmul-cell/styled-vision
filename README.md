# AI Eyewear Advisor — prototype

A browser-based prototype for opticians. It uses MediaPipe Face Landmarker to estimate facial proportions locally and suggests eyewear styles.

## Run locally
Because this uses ES modules, open it through a local web server rather than `file://`.

With Python installed:
```bash
python -m http.server 8000
```
Then open `http://localhost:8000` in a browser.

For camera access on a real Android device, deploy over HTTPS. Camera access is generally blocked on insecure origins other than localhost.

## Deploy free
1. Create a GitHub repository and upload these files.
2. Import the repository into Cloudflare Pages.
3. Choose no framework / static site.
4. Set the build command to empty and output directory to `/`.
5. Deploy. Add a custom domain later if you own one.

## Current prototype scope
- Camera capture and photo upload.
- MediaPipe facial landmark detection in the browser.
- Heuristic face-shape estimate.
- Separate spectacle and sunglasses style suggestions.
- Local shop-name branding saved in the current browser.
- Print-friendly report.
- PWA manifest and service worker.

## Not implemented yet
- Real shop accounts and central admin dashboard.
- Licence activation / device binding.
- Separate tenant URLs and centrally managed branding.
- Frame catalogue matching for each shop.
- Verified face-shape model or calibrated confidence score.
- Full offline model caching.
- Production security, accessibility and device/browser testing.

## Accuracy note
Face-shape categories are subjective style conventions, not medical or scientific diagnoses. The current classification uses simple proportions and is an experimental heuristic. It must be tested with varied faces, lighting, camera angles and devices before commercial use. It does not assess prescription, lens type, frame dimensions, bridge fit or physical comfort.

## Privacy
This prototype does not send customer photos to an application server or save them to a database. The browser downloads the MediaPipe library and model from public CDNs / Google-hosted model storage. The shop name is stored locally in browser localStorage.
