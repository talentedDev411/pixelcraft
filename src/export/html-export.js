// Export the design as a standalone HTML file.
//
// Two CSS delivery modes, both requested for this feature:
//   • inline  — every element carries its geometry + look in a style="" attr
//   • style   — one shared <style> block holds the rules, per-element classes
//               carry only the values that differ
//
// In practice the document is a hybrid, and that is deliberate: the geometry
// (x/y/width/height, per-element transform, text size, padding, radius) is
// unique per element so it belongs inline on the node; the shared rules that
// are identical across elements (.element is absolutely positioned, the text
// flex-centres, images fill their box, the ghost layer is pinned) belong once
// in the <style> tag. The selector picker below switches which set the shared
// rules travel in — "Inline CSS" keeps them out of a <style> tag and folds
// them into each element's style attribute instead.
//
// The output references no external file: uploaded images and recoloured SVGs
// are already data URLs in the model, and fonts fall back to the system stack.

import { radiusCss, paddingCss, transformCss } from '@/core/constants.js';
import { getCanvasSize } from '@/core/state.js';
import { recolorSvg } from '@/canvas/svg-render.js';

/** CSS rules identical for every element. Shared by all pages in the file. */
const SHARED_RULES = `
  .page { position:relative; overflow:hidden; margin:0 auto; }
  .element { position:absolute; box-sizing:border-box; }
  .text-element {
    padding:8px; word-break:break-word; min-width:40px; min-height:20px;
    display:flex; align-items:center; justify-content:center;
    line-height:1.3; white-space:pre-wrap; text-align:center;
  }
  .element > img { display:block; width:100%; height:100%; }
  .svg-ghost-layer { position:absolute; inset:0; }
  .svg-ghost-layer img { display:block; width:100%; height:100%; }
`.trim();

/** The same shared rules, folded into style="" attributes per element. */
function sharedDeclsFor(el) {
    const base = 'position:absolute;box-sizing:border-box;';
    if (el.type === 'text') {
        return base +
            'padding:8px;word-break:break-word;min-width:40px;min-height:20px;' +
            'display:flex;align-items:center;justify-content:center;' +
            'line-height:1.3;white-space:pre-wrap;text-align:center;';
    }
    return base;
}

/** Escape a value for use inside a double-quoted HTML attribute. */
function attr(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

/**
 * Build the CSS declarations that place and style one element.
 * These are the per-element values, emitted inline on the node in both modes.
 */
function elementDecls(el) {
    let css =
        `left:${el.x}px;top:${el.y}px;width:${el.width}px;height:${el.height}px;`;

    if (el.type === 'text') {
        css += `font-size:${el.fontSize}px;`;
        css += `font-weight:${el.fontWeight || '400'};`;
        css += `font-family:'${el.fontFamily}',sans-serif;`;

        if (el.textGradient) {
            // Gradient text: clip the painted background to the glyphs.
            css += `background-image:${el.textGradient};`;
            css += 'background-clip:text;-webkit-background-clip:text;';
            css += '-webkit-text-fill-color:transparent;color:transparent;';
        } else {
            css += `color:${el.color};`;
            if (el.bgGradient) {
                css += `background-image:${el.bgGradient};`;
                css += 'background-clip:border-box;-webkit-background-clip:border-box;';
                css += 'background-color:transparent;';
            } else {
                css += 'background-image:none;';
                css += `background-color:${el.bgColor || 'transparent'};`;
            }
        }

        if (el.textShadow && el.textShadow !== 'none') {
            css += `text-shadow:${el.textShadow};`;
        }
        css += `border-radius:${radiusCss(el)};`;
        css += `padding:${paddingCss(el)};`;
        css += `transform:${transformCss(el)};`;
    } else if (el.type === 'image' || el.type === 'svg') {
        // Images/SVGs paint via their child <img>, which the shared rules
        // stretch to the box; object-fit honours the element's crop mode.
        css += `transform:${transformCss(el)};`;
    } else if (el.type === 'container') {
        css += `background:${el.bgGradient || el.bgColor || 'transparent'};`;
        css += `border:${el.border || 'none'};`;
        css += `border-radius:${radiusCss(el)};`;
        css += `box-shadow:${el.boxShadow || 'none'};`;
        css += `opacity:${el.opacity ?? '1'};`;
        css += `transform:${transformCss(el)};`;
    }
    return css;
}

/**
 * Serialize one element to an HTML string.
 *
 * @param {object} el        element model
 * @param {boolean} inlineCss  true → fold the shared rules into style="";
 *                             false → emit only per-element values inline and
 *                             let the <style> tag supply the shared rules
 */
function elementToHtml(el, inlineCss) {
    const style = (inlineCss ? sharedDeclsFor(el) : '') + elementDecls(el);
    const open = `<div class="element ${el.type}-element" style="${attr(style)}">`;

    if (el.type === 'text') {
        // Element content only — never the selection chrome that lives in the
        // live DOM (handles / #btnImageControls / FAB).
        return `${open}${escapeHtml(el.content || '')}</div>`;
    }

    if (el.type === 'image' || el.type === 'svg') {
        const imgStyle = `object-fit:${el.fitMode || 'fill'};` +
            (inlineCss ? 'display:block;width:100%;height:100%;' : '');
        const src = el.type === 'svg' ? recolorSvg(el) : el.src;
        let html = `<img src="${attr(src)}" style="${attr(imgStyle)}" alt="">`;

        const ghostOpacity = el.ghostOpacity || 0;
        if (el.type === 'svg' && ghostOpacity > 0) {
            const ghostStyle = `opacity:${ghostOpacity};` +
                `transform:translate(${el.ghostOffsetX || 0}px,${el.ghostOffsetY || 0}px);` +
                (inlineCss ? 'position:absolute;inset:0;' : '');
            const ghostSrc = recolorSvg(el, { blurX: el.ghostBlurX, blurY: el.ghostBlurY });
            html += `<div class="svg-ghost-layer" style="${attr(ghostStyle)}">` +
                `<img src="${attr(ghostSrc)}" style="${attr(imgStyle)}" alt=""></div>`;
        }
        return open + html + '</div>';
    }

    return open + '</div>';
}

/** Escape text for an HTML text node. */
function escapeHtml(text) {
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

/**
 * Build the complete standalone HTML document for a set of pages.
 *
 * @param {Array}  pages      page models (may include the active page)
 * @param {string} cssMode    'style' (shared rules in a <style> tag, the
 *                            default) or 'inline' (rules folded per element)
 */
export function buildHtmlDocument(pages, cssMode = 'style') {
    const inlineCss = cssMode === 'inline';
    const { width, height } = getCanvasSize();

    const pagesHtml = pages.map(page => {
        const bg = page.bgGradient || page.bgColor || 'transparent';
        const pageStyle = `width:${width}px;height:${height}px;background:${bg};`;
        const inner = page.elements.map(el => elementToHtml(el, inlineCss)).join('\n');
        return `  <div class="page" style="${attr(pageStyle)}">\n${inner}\n  </div>`;
    }).join('\n');

    const styleBlock = inlineCss ? '' :
        `  <style>\n${SHARED_RULES.split('\n').map(l => '    ' + l).join('\n')}\n  </style>\n`;

    const title = 'Design export';
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
${styleBlock}</head>
<body style="margin:0;padding:24px;background:#f3f4f6;">
${pagesHtml}
</body>
</html>
`;
}

/** Serialize the given pages and trigger a browser download of the .html. */
export function exportHtml(pages, cssMode = 'style') {
    const html = buildHtmlDocument(pages, cssMode);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `design-${Date.now()}.html`;
    link.click();
    URL.revokeObjectURL(url);
    return html;
}

