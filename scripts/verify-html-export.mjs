import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
    // state.js is DOM-free and defaults the canvas to 500x500, so the
    // serializer runs cleanly in Node with no stubbing.
    const { buildHtmlDocument } = await server.ssrLoadModule('/src/export/html-export.js');

    const textEl = {
        id: 't1', type: 'text', x: 40, y: 30, width: 300, height: 90,
        content: 'Hello <world> & "friends"',
        fontSize: 28, fontWeight: '700', fontFamily: 'Inter',
        color: '#111827', bgColor: 'transparent', textShadow: '2px 2px 4px rgba(0,0,0,0.3)',
        borderRadius: { tl: 4, tr: 4, br: 4, bl: 4 },
        padding: { top: 10, right: 12, bottom: 10, left: 12 },
        rotation: 15, skewX: 0, skewY: 0,
    };
    const imgEl = {
        id: 'i1', type: 'image', x: 120, y: 200, width: 200, height: 150,
        src: 'data:image/png;base64,AAAA', fitMode: 'cover',
        rotation: -8, skewX: 0, skewY: 0,
    };
    const svgEl = {
        id: 's1', type: 'svg', x: 20, y: 380, width: 100, height: 100,
        src: 'data:image/svg+xml,%3Csvg%3E%3C/svg%3E',
        fillColor: '#ff0000', strokeWidth: 2, blurX: 3, blurY: 3,
        ghostOpacity: 0.5, ghostOffsetX: 6, ghostOffsetY: 6, ghostBlurX: 2, ghostBlurY: 2,
        fitMode: 'fill', rotation: 0, skewX: 0, skewY: 0,
    };
    const pages = [
        { bgColor: '#ffffff', elements: [textEl, imgEl] },
        { bgColor: '#000000', bgGradient: 'linear-gradient(90deg,#000,#333)', elements: [svgEl] },
    ];

    const failures = [];
    const check = (name, cond) => { if (!cond) failures.push(name); };

    for (const mode of ['style', 'inline']) {
        const html = buildHtmlDocument(pages, mode);
        const p = `mode=${mode}`;

        check(`${p} doctype`, html.startsWith('<!DOCTYPE html>'));
        check(`${p} style-tag presence`, mode === 'inline' ? !html.includes('<style>') : html.includes('<style>'));
        check(`${p} two pages`, (html.match(/class="page"/g) || []).length === 2);
        check(`${p} three elements`, (html.match(/class="element /g) || []).length === 3);

        check(`${p} text inline geom`, html.includes('left:40px;top:30px;width:300px;height:90px;'));
        check(`${p} page canvas size`, html.includes('width:500px;height:500px;'));
        check(`${p} text rotation`, html.includes('transform:rotate(15deg) skewX(0deg) skewY(0deg);'));
        check(`${p} text padding`, html.includes('padding:10px 12px 10px 12px;'));
        check(`${p} image fit`, html.includes('object-fit:cover;'));
        check(`${p} page gradient`, html.includes('background:linear-gradient(90deg,#000,#333);'));

        check(`${p} escapes angle bracket`, html.includes('&lt;world&gt;'));
        check(`${p} escapes ampersand`, html.includes('Hello &lt;world&gt; &amp; "friends"'));
        check(`${p} escapes quotes in title`, html.includes('<title>Design export</title>'));
        check(`${p} no fab chrome`, !html.includes('btnImageControls') && !html.includes('resize-handle'));
        check(`${p} no selected class`, !html.includes('selected'));

        check(`${p} svg blur baked`, html.includes('ebBlur'));
        check(`${p} ghost layer`, html.includes('class="svg-ghost-layer"'));
        check(`${p} ghost opacity`, html.includes('opacity:0.5;'));

        if (mode === 'inline') {
            check(`${p} inline text flex`, html.includes('display:flex;align-items:center;justify-content:center;'));
        }
    }

    if (failures.length) {
        console.log('FAILURES:\n - ' + failures.join('\n - '));
        process.exitCode = 1;
    } else {
        console.log('ALL CHECKS PASSED');
        const styleDoc = buildHtmlDocument(pages, 'style');
        console.log('style-mode doc length:', styleDoc.length, 'bytes');
        console.log('inline-mode doc length:', buildHtmlDocument(pages, 'inline').length, 'bytes');
        console.log('--- sample: first element markup (style mode) ---');
        console.log(styleDoc.split('\n').find(l => l.includes('class="element ')));
    }
} finally {
    await server.close();
}
