# Foolscap

A Markdown reader and editor for Mac and Windows that sets your notes like a printed page.

![Foolscap with the editor, the page and the appearance panel open](screenshot.png)

- Read, edit, or do both side by side, with the two panes scrolling together
- Tabs, a folder sidebar, an outline, and search
- Tables, clickable checklists, colored code, Mermaid diagrams, equations, footnotes and callouts
- Eight themes, plus your own colors, typefaces, spacing and CSS
- Export to PDF, Word or a web page, print, or copy with formatting

## Install

Download the file for your computer from [Releases](https://github.com/kardioversion1/foolscap/releases/latest).

- **Mac:** open the `.dmg` and drag Foolscap to Applications. The app isn't signed with an Apple developer certificate, so macOS blocks it the first time. Go to System Settings > Privacy & Security and click **Open Anyway**.
- **Windows:** run the installer. If SmartScreen appears, click **More info**, then **Run anyway**.

## Run from source

```sh
npm install
npm start
```

## Package

```sh
npm run build
node package.mjs darwin-arm64 darwin-x64 win32-x64
```

Packages land in `dist/`. The Mac app needs at least an ad-hoc signature to open: `codesign --force --deep --sign - dist/Foolscap-darwin-arm64/Foolscap.app`. The Windows installer is built with `makensis build/installer.nsi`.

## Where things are

| File | What it does |
| --- | --- |
| `src/main.js` | Windows, menus, reading and writing files |
| `src/app.js` | Tabs, sidebar, appearance panel, exports |
| `src/render.js` | Markdown to page |
| `src/word.js` | Page to Word document |
| `src/editor.js` | The text editor and formatting commands |
| `src/themes.mjs` | Themes, typefaces and default settings |
| `src/reader.css` | How the page is styled |
| `test/smoke.mjs` | Opens the packaged app and checks that it works |

## Releases

Raise `version` in `package.json` and push to `main`. GitHub builds the installers, opens each one on a Mac or Windows machine to check it, and posts them under Releases.

## License

[MIT](LICENSE). Bundled open-source work is listed in [LICENSES.txt](LICENSES.txt).
