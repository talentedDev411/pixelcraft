// SVG recolouring — pure string/data-URL work with no DOM access.
//
// Kept out of canvas.js on purpose: canvas.js pulls in the DOM shell (dom.js
// queries the document at module scope), so anything that imports it needs a
// browser. The HTML exporter and any headless caller need the recoloured data
// URL without a DOM, which is why this lives on its own.

/**
 * Resolve gradient stops from the element model.
 * Supports both the new gradientStops array and legacy 2-color gradientColor.
 * Returns an array of { color, position, opacity } objects, or [] if no gradient.
 */
function resolveGradientStops(el) {
    // New multi-stop model
    if (el.gradientStops && el.gradientStops.length > 0) {
        return el.gradientStops.map(s => ({
            color: s.color,
            position: s.position,
            opacity: s.opacity ?? 1,
        }));
    }
    // Legacy 2-color model
    if (el.gradientColor) {
        const opacity = (el.gradientOpacity ?? 100) / 100;
        return [
            { color: el.fillColor || '#231f20', position: 0, opacity: 1 },
            { color: el.gradientColor, position: 100, opacity },
        ];
    }
    return [];
}

/**
 * Take an SVG element model and return a transformed data URL.
 * Handles: fill color replacement (all formats), gradient injection,
 * stroke-width + stroke color, and SVG-based blur filters (separate X/Y).
 * For the ghost layer, pass { blurX, blurY } to override the element's blur.
 */
export function recolorSvg(el, ghostBlur) {
    if (!el.src) return el.src;

    const fillColor = el.fillColor || '#231f20';
    const bx = ghostBlur ? (ghostBlur.blurX || 0) : (el.blurX || 0);
    const by = ghostBlur ? (ghostBlur.blurY || 0) : (el.blurY || 0);
    const hasFill = fillColor !== '#231f20';
    const hasStroke = (el.strokeWidth || 0) > 0;
    // Resolve gradient stops: use gradientStops array if available,
    // else fall back to legacy 2-color gradientColor model
    const stops = resolveGradientStops(el);
    const hasGradient = stops.length > 0;
    const hasBlur = bx > 0 || by > 0;

    if (!hasFill && !hasStroke && !hasGradient && !hasBlur) return el.src;

    try {
        let svg = decodeURIComponent(el.src.split(',')[1]);

        // Strip XML declarations
        svg = svg.replace(/<\?xml[^?]*\?>\s*/g, '');

        // ── Fill replacement (all formats) ──
        if (hasFill || hasGradient) {
            // Style blocks: fill:#hex  or  fill: #hex
            svg = svg.replace(/fill:\s*#[0-9a-fA-F]{3,8}/g, 'fill:' + fillColor);
            // Inline fill attributes: fill="#hex" or fill="color(...)" or fill="rgb(...)"
            svg = svg.replace(/fill="([^"]*)"/g, (m, val) => {
                if (val === 'none' || val.startsWith('url(')) return m;
                return 'fill="' + fillColor + '"';
            });
        }

        // ── Gradient injection (N stops) ──
        if (hasGradient) {
            const gType = el.gradientType || 'linear';
            const angle = el.gradientAngle || 0;
            let gradDef = '';

            if (gType === 'radial') {
                gradDef = '<radialGradient id="ebGrad" cx="50%" cy="50%" r="50%">' +
                    stops.map(s => '<stop offset="' + s.position + '%" stop-color="' + s.color + '" stop-opacity="' + s.opacity.toFixed(2) + '"/>').join('') +
                    '</radialGradient>';
            } else {
                // linear (conic falls back to linear since SVG has no conicGradient)
                // linear: convert angle to x1,y1,x2,y2
                const rad = (angle - 90) * Math.PI / 180;
                const x1 = (0.5 + 0.5 * Math.cos(rad + Math.PI)).toFixed(3);
                const y1 = (0.5 + 0.5 * Math.sin(rad + Math.PI)).toFixed(3);
                const x2 = (0.5 + 0.5 * Math.cos(rad)).toFixed(3);
                const y2 = (0.5 + 0.5 * Math.sin(rad)).toFixed(3);
                gradDef = '<linearGradient id="ebGrad" x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '">' +
                    stops.map(s => '<stop offset="' + s.position + '%" stop-color="' + s.color + '" stop-opacity="' + s.opacity.toFixed(2) + '"/>').join('') +
                    '</linearGradient>';
            }

            // Inject into existing <defs> or create one
            if (/<defs[\s>]/.test(svg)) {
                svg = svg.replace(/<defs[\s>]/, '<defs>' + gradDef);
            } else {
                svg = svg.replace(/(<svg[^>]*>)/, '$1<defs>' + gradDef + '</defs>');
            }

            // Replace fills on shape elements with gradient reference
            svg = svg.replace(/(<(?:path|circle|rect|line|polygon|polyline|text|use)[^>]*?)fill="[^"]*"/g, '$1fill="url(#ebGrad)"');
        }

        // ── Stroke injection (stroke-width + stroke color) ──
        if (hasStroke) {
            svg = svg.replace(/(<(?:path|circle|rect|line|polygon|polyline)[^>]*?)(\/??>)/g, (m, pre, close) => {
                let r = pre;
                if (!/stroke-width/.test(r)) r += ' stroke-width="' + el.strokeWidth + '"';
                if (!/stroke="/.test(r)) r += ' stroke="' + fillColor + '"';
                return r + close;
            });
        }

        // ── Blur filter injection (SVG feGaussianBlur for separate X/Y) ──
        if (hasBlur) {
            const filterDef = '<filter id="ebBlur"><feGaussianBlur stdDeviation="' + bx + ' ' + by + '"/></filter>';

            if (/<defs[\s>]/.test(svg)) {
                svg = svg.replace(/<defs[\s>]/, '<defs>' + filterDef);
            } else {
                svg = svg.replace(/(<svg[^>]*>)/, '$1<defs>' + filterDef + '</defs>');
            }

            // Apply filter to all shape elements
            svg = svg.replace(/(<(?:path|circle|rect|line|polygon|polyline|text|use)[^>]*?)(\/??>)/g, (m, pre, close) => {
                if (/filter=/.test(pre)) return m;
                return pre + ' filter="url(#ebBlur)"' + close;
            });
        }

        return 'data:image/svg+xml,' + encodeURIComponent(svg);
    } catch (_) {
        return el.src;
    }
}
