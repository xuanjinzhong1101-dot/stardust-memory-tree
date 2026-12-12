# Stardust Memory Tree

A customized interactive memory gift maintained by `xuanjinzhong1101-dot`.

Features include a personalized night-sky opening, gesture-controlled particle
tree, editable photo and Live video album, ordered chapters, card-back notes and
voice recordings, and a final letter or video at the tree topper.

This repository distributes the application, not private photos or personal gifts.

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

After deployment:
https://xuanjinzhong1101-dot.github.io/stardust-memory-tree/

## Privacy

Albums and settings are stored in the current browser and origin. They do not
automatically appear on the public demo. Exported gift HTML files contain actual
personal media and messages; they are not encrypted and should not be committed
to this public repository.

## License and Attribution

This customized edition builds on open-source rendering components and retains
their notices. See `LICENSE`, `THIRD_PARTY_NOTICES.md` and
`vendor/video-tree/UPSTREAM.md`.
