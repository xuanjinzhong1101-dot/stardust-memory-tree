# Video reference implementation

- Repository: `https://github.com/Octy-10/xmas`
- Revision: `deff137e8b685b7d1ee5474b39a9918697b7b837`
- Author: 十月, credited in `LICENSE`.
- `source.html`: upstream `src/page.html`, SHA-256 `86747d842ccbfc277b3ff08d3a90eb32f401cc4a49ca5c5d14ef38fb5b35c493`.
- `runtime.js`: upstream `src/runtime.js`, SHA-256 `e742fb63536b8652d797fc5124f2d277f409efc87441b7f18093ce19381c541f`.

These files are unmodified vendor sources. `scripts/build-video.mjs` applies the
local adaptations and generates the HTTP page, offline page and local assets.
No sharing server is configured in this local installation.

`scripts/media-patches.mjs` adds the local album bridge, transactional edits and
held-only video playback. The album UI and performance controller are maintained
separately in `js/video-media.js`, `css/video-media.css` and `js/video-performance.js`.

`scripts/story-patches.mjs` adds a gated night-sky opening, textured card flips
and focus/star notifications. `js/video-story.js`, `js/video-story-editor.js` and
`css/video-story.css` implement creator settings, chapters, notes/voice and finale.

The embedded MediaPipe code and models keep their Apache-2.0 license. Embedded
fonts (Long Cang, Pinyon Script, Archivo and Noto Sans SC) keep their SIL Open
Font License 1.1. The upstream MIT license does not replace those licenses.
