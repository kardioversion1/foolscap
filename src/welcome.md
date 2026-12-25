# Welcome to Foolscap

Foolscap opens Markdown files and sets them like a printed page. Read here, press **Edit** to change the text, or press **Both** to see the two side by side. Double-click any paragraph to jump straight to it in the editor.

This page is a scratch copy, so change anything you like.

## Make it yours

Press **Aa** at the top right to change the theme, typefaces, text size, line length and colors. Everything updates as you drag.

- [x] Open Foolscap
- [ ] Pick a theme
- [ ] Open a folder of notes from the sidebar
- [ ] Click one of these boxes, and the file itself changes

When it is ready to share, press **Export** for PDF, Word, a web page or the printer.

## What it can show

> [!TIP]
> Drag a `.md` file or a whole folder onto the window to open it. Paste a screenshot while editing, and the picture is saved in an `assets` folder beside your document.

Tables line up properly:

| Type this | To get this |
| --- | --- |
| `**bold**` | **bold** |
| `*italic*` | *italic* |
| `[link](https://example.com)` | [link](https://example.com) |
| `- [ ] task` | a checkbox you can click |
| `> [!WARNING]` | a colored warning box |

Code gets color and a copy button:

```python
def oxygen_minutes(psi, factor, flow, reserve=200):
    """Minutes left in a cylinder at a given flow."""
    return (psi - reserve) * factor / flow
```

Diagrams are drawn from text:

```mermaid
flowchart LR
  A[Write] --> B{Looks right?}
  B -->|Yes| C[Export PDF]
  B -->|Not yet| A
```

So is mathematics, inline like $E = mc^2$ or on its own line:

$$
\bar{x} = \frac{1}{n}\sum_{i=1}^{n} x_i
$$

### Notes and quotes

> A quotation sits quietly to one side.

Footnotes collect at the end of the page.[^1]

[^1]: Foolscap is an old size of writing paper, named after the jester's cap in its watermark.
