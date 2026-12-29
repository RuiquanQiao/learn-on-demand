# Brand

**按需学习 · Learn on Demand.** The Chinese and English names say the same thing and belong to one brand. The taglines are 「碎片化摄入，系统化存放」 and "Learned in fragments, kept as a system". Names and taglines are defined in `app/brand.js`.

**The mark.** The L is the spine and the shelf of a book. The D is the piece placed on it when a question is asked. Together they are the initials of *Learn* and *Demand*.

| File | Use |
| --- | --- |
| `symbol.svg` | Light backgrounds: ink `#1d2421`, vermilion `#d0402a` |
| `symbol-on-dark.svg` | Dark backgrounds: white, light vermilion `#f0694d` |
| `symbol-one-colour.svg` | One-colour printing |
| `icon.svg` | Browser tab and app icon, with wider strokes for 16 px |

- The symbol is drawn on a 26 × 26 grid. At 26 px and its multiples every straight edge falls on a whole pixel. Below 20 px use `icon.svg`.
- Keep clear space of at least 7 units (the width of the L's upright) on all sides.
- Do not change the proportions, rotate the mark, or use other colours for the D. Vermilion belongs to the brand; learning states and course themes use other colours.
- The shapes in `app/Brand.jsx` and the icon in `app/index.html` are the same as these files; `test/style.test.mjs` checks this.
