/* Arch Dev Tools 源码注释 · Gamma 会话历史、恢复与界面。 · SHA-256 81b3c98a5bfd7749e3ce833e3e1bd9dfc6e43ff03f9253891a2f3fbbfa170aff */
(() => {
    'use strict';
    const svgNamespace = 'http://www.w3.org/2000/svg';
    const htmlTags = new Set('a address article aside b bdi blockquote br button caption code dd del details div dl dt em figcaption figure footer h1 h2 h3 h4 h5 h6 header hr i img ins kbd li mark ol p pre s samp section small span strong sub summary sup table tbody td th thead tfoot tr u ul var wbr'.split(' '));
    const svgTags = new Set('svg g path rect circle ellipse line polyline polygon title desc'.split(' '));
    const attributes = new Set('class title alt type role hidden disabled open href width height viewBox preserveAspectRatio d fill fill-rule fill-opacity stroke stroke-width stroke-linecap stroke-linejoin stroke-opacity transform points x y x1 y1 x2 y2 cx cy r rx ry colspan rowspan start value loading decoding dir lang'.split(' '));
    const inlineStyles = new Set('align-items align-self background-color border-color border-style border-width border-radius color column-gap display flex flex-direction flex-grow flex-shrink flex-wrap font-family font-size font-style font-variant-numeric font-weight gap height justify-content letter-spacing line-height list-style-type margin margin-block margin-bottom margin-inline margin-left margin-right margin-top max-height max-width min-width object-fit opacity overflow overflow-wrap padding padding-block padding-bottom padding-inline padding-left padding-right padding-top row-gap text-align text-decoration text-indent vertical-align white-space width word-break'.split(' '));
    const safeImage = /^data:image\/(?:png|jpeg|gif|webp|svg\+xml);base64,[a-z0-9+/=\s]+$/i;
    const safeLink = /^(?:https?:\/\/[^/\s]|\/(?!\/)|#)/i;
    const safeValue = value => !/(?:url|image-set|expression)\s*\(/i.test(value);
    const allowedAttr = name => attributes.has(name) || /^aria-[a-z]+(?:-[a-z]+)*$/.test(name) ||
        /^data-(?:model-id|multi-formatted|arch-added|[a-z0-9-]+)$/.test(name);
    const voidTags = new Set(['br','hr','img','wbr']);

    function capture(node) {
        if (node.nodeType === Node.TEXT_NODE) return node.data;
        if (node.nodeType !== Node.ELEMENT_NODE || node.dataset?.historyTransient) return null;
        const svg = node.namespaceURI === svgNamespace && svgTags.has(node.localName);
        const tag = svg || htmlTags.has(node.localName) ? node.localName : 'span';
        const attrs = {};
        for (const {name,value} of node.attributes) {
            if (allowedAttr(name) && (name !== 'href' || tag === 'a' && safeLink.test(value))) attrs[name] = value;
        }
        const style = {};
        for (const key of Array.from(node.style || [])) {
            const value = node.style.getPropertyValue(key);
            if (inlineStyles.has(key) && safeValue(value)) style[key] = [value, node.style.getPropertyPriority(key)];
        }
        return {
            tag, attrs, style, ...(svg ? {svg:true} : {}),
            ...(tag === 'img' ? {src:node.getAttribute('src')} : {}),
            ...(typeof node.archRawText === 'string' ? {raw:node.archRawText} : {}),
            ...(node.archCreatedObjects ? {objects:node.archCreatedObjects} : {}),
            ...(node.archAgentReplay ? {agent:node.archAgentReplay} : {}),
            children: voidTags.has(tag) ? [] : [...node.childNodes].map(capture).filter(item => item !== null)
        };
    }

    function restore(snapshot) {
        if (typeof snapshot === 'string') return document.createTextNode(snapshot);
        if (!snapshot || typeof snapshot.tag !== 'string') throw new Error('历史展示格式无效');
        // Version 1 used the same tag strings for SVG nodes without a namespace field.
        const svg = svgTags.has(snapshot.tag) && (snapshot.svg || ['svg','path'].includes(snapshot.tag));
        const tag = svg || htmlTags.has(snapshot.tag) ? snapshot.tag : 'span';
        const node = svg ? document.createElementNS(svgNamespace, tag) : document.createElement(tag);
        for (const [name, value] of Object.entries(snapshot.attrs || {})) {
            if (!allowedAttr(name) || (name === 'href' && (tag !== 'a' || !safeLink.test(value)))) continue;
            node.setAttribute(name, String(value));
        }
        for (const [key, setting] of Object.entries(snapshot.style || {})) {
            const [value, priority] = Array.isArray(setting) ? setting : [setting, ''];
            if (inlineStyles.has(key) && typeof value === 'string' && safeValue(value))
                node.style.setProperty(key, value, priority === 'important' ? priority : '');
        }
        if (tag === 'img' && safeImage.test(snapshot.src || '')) node.src = snapshot.src;
        if (typeof snapshot.raw === 'string') node.archRawText = snapshot.raw;
        if (Array.isArray(snapshot.objects)) node.archCreatedObjects = snapshot.objects;
        if (snapshot.agent && typeof snapshot.agent === 'object') node.archAgentReplay = snapshot.agent;
        if (!voidTags.has(tag))
            for (const child of snapshot.children || []) node.appendChild(restore(child));
        return node;
    }

    function imageData(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(new Error('历史图片读取失败'));
            reader.readAsDataURL(blob);
        });
    }

    async function preserveImages(snapshot) {
        if (!snapshot || typeof snapshot === 'string') return;
        if (snapshot.tag === 'img' && /^blob:/.test(snapshot.src || '')) {
            const response = await fetch(snapshot.src);
            if (!response.ok) throw new Error('历史图片读取失败');
            snapshot.src = await imageData(await response.blob());
        }
        await Promise.all((snapshot.children || []).map(preserveImages));
    }

    window.ArchGammaHistory = Object.freeze({capture, restore, imageData, preserveImages});
})();
