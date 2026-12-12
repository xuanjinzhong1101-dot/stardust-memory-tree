# Stardust Memory Tree

[中文](README.md) · [Try the Demo](https://xuanjinzhong1101-dot.github.io/stardust-memory-tree/) · [Open Offline Edition](https://xuanjinzhong1101-dot.github.io/stardust-memory-tree/offline.html)

**Turn photos, short clips and things you want to say into a Christmas memory gift.**

Pick up a card to view a photo or play a Live video. Flip it to read a note or hear
a voice message, browse ordered chapters, and open a final letter at the tree topper.
The demo works with mouse or touch; a webcam is optional.

![Actual app: tree, scatter, Live video, card flip and personalized opening](assets/demo.gif)

The recording uses synthetic demo material, not a private album.

## Highlights

- Editable photo/video album: add, preview, replace, delete and caption.
- Live cards: the held clip loops muted; releasing it pauses playback.
- Personal notes and optional voice recordings on the back of each card.
- Recipient name, custom opening, ordered chapters and a final letter or video.
- Hand gestures, mouse and touch controls.
- Browser-local storage and self-contained offline gift exports.
- A 60 FPS render scheduler, adaptive resolution and one playing video at a time.

“Live” describes the short-video interaction, not native iPhone Live Photo parsing.

## Run

Open `index.html` for the standalone offline version, or launch a local server:

```sh
python -m http.server 8000 --bind 127.0.0.1
```

On Windows, `Start-ChristmasTree.cmd` starts the server in the background.
Use `http://127.0.0.1:8000/`.

## Build

Node.js 22 or newer is required. No npm installation is needed for the default build:

```sh
node scripts/build-video.mjs
node scripts/prepare-pages.mjs
```

Enable **Settings → Pages → Source → GitHub Actions** to deploy the clean
`dist/pages/` directory with the provided workflow.

The public demo is already available at
https://xuanjinzhong1101-dot.github.io/stardust-memory-tree/.

## Privacy

Albums and settings are stored in the current browser and origin. They do not
automatically appear on the public demo. Exported gift HTML files contain actual
personal media and messages; they are not encrypted and should not be committed
to this public repository.

## License and Attribution

This customized edition is maintained by `xuanjinzhong1101-dot`, with AI-assisted
development. It builds on existing open-source rendering components, not a
from-scratch engine. Their notices remain in `LICENSE`, `THIRD_PARTY_NOTICES.md`
and `vendor/video-tree/UPSTREAM.md`.

Bug reports and device compatibility feedback are welcome via
[Issues](https://github.com/xuanjinzhong1101-dot/stardust-memory-tree/issues/new/choose).
Please remove private media from reports. If the project is useful, a Star helps
you find it again.
