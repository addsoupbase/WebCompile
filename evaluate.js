import parseCSSFile from './cssparsing.js'
import { untemplate, getRelativeURL, REGEX, base, TREE, VM, uneval, escapeHTML, escapeHTMLTagged, CSSRegex } from './data.js'
/*const revokers = new WeakMap
const unscopables = Object.freeze({
    __proto__: null,
    arguments: true,
    NaN: true,
    undefined: true,
    eval,
    window,
    Math,
    globalThis,
    Set,
    Map,
    WeakSet,
    WeakMap,
    parseInt,
    Infinity,
    parseFloat,
    URL,
    URLSearchParams,
    Array,
    Object,
    Reflect,
    Number,
    String,
    BigInt,
    Promise,
    Function,
    WeakRef,
    FinalizationRegistry
})*/
const MINIFIED = `/*M*/`
/*function MakeProxy() {
    let { proxy, revoke } = Proxy.revocable(Object.create(Context.prototype), Context.handler)
    revokers.set(proxy, revoke)
    return proxy
}
class Context extends MakeProxy {
    // #scopes = new Set
    // AddEnvironment(other) {
    //     this.#scopes.add(other)
    // }
    static handler = {
        set(t, p, v, r) {
            if (!(p in Context.prototype)) return Reflect.set(t, p, v, r)
        },
        // has() { }
    }
    #path
    type = 'unknown'
    node = null
    get path() {
        let o = this.#path.pathname
        if (o[0] === '/') o = o.slice(1)
        return o
    }
    get fileName() {
        return this.path.split('/').at(-1)
    }
    get document() {
        return this.node?.ownerDocument || document
    }
    #resolve(path) {
        if (path.startsWith('~/')) path = new URL(path.slice(2), base).pathname.slice(1)
        else path = new URL(path, this.#path).pathname.slice(1)
        if (!path.startsWith(this.#rootName)) path = `${this.#rootName}/${path}`
        return path
    }
    watch(path) {
        // mainly useful to be called in the template script
        // if requesting files are conditionally requested
        path = this.#resolve(path)
        if (!this.#exists(path)) throw ReferenceError(`Path not found: ${path}`)
        TREE.observables.getOrInsert(path, new Set)
            .add(this.path)
    }
    async get(path) {
        let p = path
        path = this.#resolve(path)
        let handle = TREE.files.get(path) || TREE.dirs.get(path)
        this.watch(p)
        handle = handle.handle
        if (handle instanceof FileSystemFileHandle) handle = await handle.getFile()
        return handle
    }
    async getFile(path) {
        let out = await this.get(path)
        if (out instanceof File) return out
        throw TypeError(`Path is not a file: ${path}`)
    }
    async dataURL(path, embedContext) {
        let file = await this.get(path)
        if (!(file instanceof Blob)) throw TypeError(`Cannot convert a directory to a dataURL: ${path}`)
        return file.toDataURL(embedContext)
    }
    async inline(path) {
        let out = await this.get(path)
        if (out instanceof Blob) out = out.text()
        else out = (await Array.fromAsync(out.keys())).sort()
        return out
    }
    #echoed = null
    echoEnd() {
        this.#cursor = this.#echoed = null
    }
    toString() {
        return this.#echoed || ''
    }
    #cursor = null
    #echo(str) {
        switch (this.type) {
            case 'document': {
                let range = this.document.createRange()
                range.selectNode(this.#cursor ??= this.node)
                let frag = range.createContextualFragment(str),
                    last = frag.lastChild
                this.#cursor.parentNode.insertBefore(frag, this.#cursor.nextSibling)
                this.#cursor = last ?? this.#cursor
            }
                break
            default:
                this.#echoed += str
        }
    }
    echo(string = '') {
        this.#echo(string)
        return ''
    }
    #exists(path) {
        return TREE.files.has(path) || TREE.dirs.has(path)
    }
    exists(path) {
        path = new URL(path, new URL(this.#path, base)).pathname.slice(1)
        return this.#exists(path)
    }
    html(strings, ...subs) {
        if (typeof strings === 'string') return escapeHTML(strings)
        return escapeHTMLTagged(strings, ...subs)
    }
    #rootName
    get root() { return this.#rootName }
    constructor(file, path, rootName) {
        super()
        this.#rootName = rootName
        this.#path = path
        for (let n of TREE.observables.values()) n.delete(this.path)
        // reset any listening files, they might change in the next call
    }
}*/
/*let elementUnscopables = Element.prototype[Symbol.unscopables]
for (let i in elementUnscopables) delete elementUnscopables[i]
Object.assign(elementUnscopables, Context.prototype[Symbol.unscopables] = unscopables)
Object.assign(Context.prototype, {
    [Symbol.unscopables]: unscopables,
    uneval
})*/
async function GenericReplacement(sourceCode, context, regex, path) {
    for (let match of sourceCode.matchAll(regex)) {
        let full = match[0],
            code = match.groups?.code ?? match[1],
            isNative = !!match.groups.isNative
        if (sourceCode.includes(full)) {
            let result = await context._eval(code, path, isNative)
            sourceCode = sourceCode.replaceAll(full, () => result)
        }
    }
    return sourceCode
}
async function MultilineCommentInjection(sourceCode, context, path) {
    return await GenericReplacement(sourceCode, context, REGEX.JSInjection, path)
}
async function CSSInjectionScript({ code, context, path }) {
    if (code.startsWith(MINIFIED)) return code
    let templatingAppliedText = await GenericReplacement(code, context, CSSRegex.expressionCSS)
    // ^ first replace property: --expression(/*${ ... }*/);
    templatingAppliedText = (await MultilineCommentInjection(templatingAppliedText, context, path))
        // ^ then replace /*${ ... }*/
        .replaceAll(REGEX.comment, '')
    // comments can break the ReworkCSS parser
    let out = await parseCSSFile(templatingAppliedText, path, context)
    return out && MINIFIED + out.replace(/;(?=})/g, '')
}
async function JSScript({ code, context, path, sourceType = 'classic' }) {
    if (code.startsWith(MINIFIED) || code === '') return code
    let txt = await MultilineCommentInjection(code, context, path)
    let out = Terser.minify_sync(txt, { compress: { drop_debugger: true }, format: { semicolons: true }, module: sourceType === 'module' }).code
        .replace(/;$/, '')
    return out && MINIFIED + out
}
export async function parseFile(file, path, type, rootName) {
    using context = await VM(path, rootName)
    let sourceCode = await file.text()
    switch (file.type) {
        case 'text/css':
            // context.type = 'css'
            sourceCode = await CSSInjectionScript({ code: sourceCode, context, path })
            break
        case 'text/javascript':
            // context.type = 'javascript'
            sourceCode = await JSScript({ code: sourceCode, context, path })
            break
        case 'text/html':
            // case 'application/xml':
            // case 'text/xml':
            // context.type = 'document'
            sourceCode = await parseHTMLFile(sourceCode, path, context, file.type)
            break
    }
    return sourceCode
}
function filter(n) {
    return n instanceof HTMLTemplateElement ||
        n.parentElement?.closest('template') instanceof HTMLTemplateElement ?
        NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
}
function* createNodeIterator(root, whatToShow, filter) {
    let iterator = document.createNodeIterator(root, whatToShow, filter),
        node
    while (node = iterator.nextNode()) yield node
}
// const removeWhiteSpaceElements = new Set('video object picture'.split(' '))
async function parseHTMLFile(code, path, context, type) {
    let page,
        baseElement
    /* try {
         // in xhr page.baseURI is that of the request URL
         let xhr = new XMLHttpRequest
         xhr.open('GET', path)
         xhr.setRequestHeader('Cache-Control', 'no-store')
         xhr.overrideMimeType(type)
         xhr.responseType = 'document'
         xhr.send()
         page = await new Promise((resolve, reject) => {
             xhr.onload = () => {
                 if (xhr.status === 200) resolve(xhr.response)
                 else reject()
             }
             xhr.onerror = () => reject()
         })
     }
     // ^ unreliable
     catch (e) {
         console.warn(e)*/
    page = new DOMParser().parseFromString(code, type)
    baseElement = page.createElement('base')
    baseElement.href = path
    page.head.prepend(baseElement)
    context.document = page
    //  }
    for (let node of createNodeIterator(page,
        NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_COMMENT,
        filter)) {
        // context.type = 'document'
        switch (node.nodeType) {
            case Node.ELEMENT_NODE: {
                const isTitleElement = node instanceof HTMLTitleElement
                if (node.hasAttributes()) {
                    for (let attrName of node.getAttributeNames()) {
                        let value = node.getAttribute(attrName)
                        if (attrName.startsWith('on')) {
                            // context.type = 'attribute-javascript'
                            value = await JSScript({ code: value, context, path })
                            // handle inline events
                        }
                        else if (attrName === 'data-inline') {
                            value = await context.DataURL(value)
                            node.removeAttribute('data-inline')
                            attrName = 'src'
                        }
                        else if (attrName === 'style') {
                            let sheet = `*{${node.getAttribute('style')}}`
                            // context.type = 'inline-css'
                            let text = (await CSSInjectionScript({
                                code: sheet,
                                context,
                                path
                            })).slice(2 + MINIFIED.length, -1)
                            value = text
                        }
                        else for (let { 0: fullValue, groups: { code } } of value.matchAll(REGEX.HTMLInjectionWithinAttribute)) {
                            if (value.includes(fullValue)) {
                                let attr = context.attr = node.getAttributeNode(attrName)
                                // context.type = 'attribute'
                                let v = await context._eval(code, path)
                                attr.value = value = value.replaceAll(fullValue, () => v)
                            }
                        }
                        node.setAttribute(attrName, value)
                    }
                }
                if (isTitleElement) {
                    let value = node.textContent
                    for (let { 0: fullValue, groups: { code } } of node.textContent.matchAll(REGEX.HTMLInjectionWithinAttribute)) {
                        if (value.includes(fullValue)) {
                            let v = await context._eval(code, path)
                            node.textContent = value = value.replaceAll(fullValue, () => v)
                        }
                    }
                }
                switch (true) {
                    case node instanceof HTMLHeadElement || node instanceof HTMLHtmlElement || node instanceof HTMLBodyElement:
                        clean(node)
                        break
                    case node instanceof HTMLAnchorElement: {
                        if (node.matches('a[rel~="noreferrer"]:not([referrerpolicy~="no-referrer"])')) node.setAttribute('referrerpolicy', (node.getAttribute('referrerpolicy') || '').split(' ').concat('no-referrer').join(' '))
                    }
                        break
                    case node instanceof HTMLImageElement: {
                        if (node.hasAttribute('src')) {
                            let src = new URL(node.src)
                            if (src.origin === path.origin) {
                                let meta = await context.GetImageInfo(node.getAttribute('src'))
                                node.setAttribute('width', meta.width)
                                node.setAttribute('height', meta.height)
                            }
                        }
                    }
                        break
                    case node instanceof HTMLScriptElement: {
                        // let isSvgScript = node instanceof SVGScriptElement
                        if (node.matches(
                            // isSvgScript ? ':where([href]:not([href=""])):where(:not([type]))'
                            // : 
                            '[src]:not([src=""])[rel~="inline"]:where(:not([type]),[type="module"])'
                        )) {
                            let rel = node.getAttribute('rel').split(' ').filter(o => o !== 'inline').join(' ').trim()
                            if (rel) node.setAttribute('rel', rel)
                            else node.removeAttribute('rel')
                            let src = new URL(node.src)
                            if (src.origin === path.origin) {
                                src = src.pathname.slice(1).split('/').slice(1).join('/')
                                let text = await context.InlineFile(src)
                                node.removeAttribute('src')
                                // context.type = 'document'
                                node.text = await JSScript({
                                    code: text,
                                    context,
                                    path: src,
                                    sourceType: node.getAttribute('type') || 'classic'
                                })
                            }
                            else console.warn(`Cannot inline an external script: ${src}`)
                            // ^ don't trigger a network request for an external script
                        }
                        else if (node.src) node.text = ''
                        // ^ inline code is invalid if src
                        else if (node.type.endsWith('json')) try { node.text = JSON.stringify(JSON.parse(node.text)) } catch { }
                        // ^ data blocks (JSONLD)
                        else if (!node.type || node.type === 'module') {
                            node.text = await JSScript({ code: node.text, context, path, sourceType: node.getAttribute('type') || 'classic' })
                        }
                        // ^ script
                    }
                        break
                    case node instanceof HTMLStyleElement: {
                        // context.type = 'css'
                        node.textContent = await CSSInjectionScript({
                            code: node.textContent,
                            context,
                            path
                        })
                    }
                    case node instanceof HTMLLinkElement: {
                        if (node.matches('link[rel~="stylesheet"][rel~="inline"][href]')) {
                            let rel = node.getAttribute('rel').split(' ').filter(o => o !== 'inline').join(' ').trim()
                            rel ? node.setAttribute('rel', rel) : node.removeAttribute('rel')
                            let style = page.createElement('style')
                            node.getAttributeNames().forEach(attr => style.setAttribute(attr, node.getAttribute(attr)))
                            // save attr
                            let src = new URL(node.href)
                            if (src.origin !== path.origin) console.warn(`Cannot inline external stylesheet: ${src}`)
                            // ^ again don't fetch crossorigin
                            else {
                                /*let code = await context.InlineFile(`~/${src.pathname.replace(RegExp(`^${RegExp.escape(`${context.rootName}`)}`), '').split('/').slice(1).join('/')}`)*/
                                let code = await context.InlineFile(node.getAttribute('href'))
                                let replaced = new Set
                                for (let urls of code.matchAll(/(?:url|--inline)\s*\((['"]?)(?<url>[^)]*?)\1\s*\)|@import\s*(?<q>['"])(?<url>.+?)\k<q>/sig)) {
                                    let { url } = urls.groups
                                    if (!url.startsWith('data:') && !replaced.has(url)) {
                                        let absolute = new URL(url, node.href)
                                        if (absolute.origin !== path.origin) continue
                                        let truePath = getRelativeURL(path, absolute, context.rootName)
                                        code = code.replaceAll(url, () => truePath)
                                    }
                                    replaced.add(url)
                                }
                                style.textContent = code
                                node.replaceWith(style)
                            }
                        }
                    }
                        break
                }
                // if (node.matches(`:not(pre,code,textarea,script,style,noscript,template,xmp,plaintext)`)) clean(node)
            }
                break
            // case Node.TEXT_NODE: {
            // }
            case Node.COMMENT_NODE:
                if (REGEX.HTMLInjectionWithinComment.test(node.textContent)) {
                    let code = RegExp.$2,
                        isNative = RegExp.$1
                    let range = document.createRange()
                    node.parentNode?.nodeType === Node.ELEMENT_NODE && range.selectNode(node.parentNode)
                    let r = await context._eval(code, path, isNative)
                    let result = range.createContextualFragment(r)
                    if (result.childNodes.length) node.replaceWith(result)
                    else node.remove()
                }
                break
        }
    }
    await injectOtherStuff(page)
    baseElement?.remove()
    return (await HTMLMinifier.minify(`${page.doctype ? `<!doctype ${page.doctype.name}>` : ''}${page.documentElement.outerHTML}`, {
        decodeEntities: true,
        collapseBooleanAttributes: true,
        keepClosingSlash: false,
        removeAttributeQuotes: true,
        // collapseWhitespace: true,
        removeOptionalTags: true,
        removeComments: true,
        removeScriptTypeAttributes: true,
        removeStyleLinkTypeAttributes: true
    })).trim()
}
function clean(element) {
    if (element instanceof HTMLHeadElement || (element.children.length && [].every.call(element.childNodes, o => o.nodeType === Node.ELEMENT_NODE || (o.nodeType === Node.TEXT_NODE && !o.textContent.trim())))) {
        element.replaceChildren(...[].filter.call(element.childNodes, o => o.nodeType === Node.ELEMENT_NODE || o.nodeType === Node.COMMENT_NODE))
    }
}
let html = await fetch('./injection.html').then(o => o.text())
async function injectOtherStuff(page) {
    let el = page.querySelector('style,script:where(:not([type]),[type="module"])')
    if (el) el.insertAdjacentHTML('beforebegin', html)
    else (page.head || page.body || page.documentElement).insertAdjacentHTML('beforeend', html)
    page.querySelector('meta[http-equiv="content-language"]')?.remove()
    page.querySelectorAll('meta[http-equiv="content-type"],meta[charset]').
        forEach(o => page.head.prepend(o))
    // ^ these need to be in the first 1024 bytes
}