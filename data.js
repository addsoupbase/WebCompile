const h = window[Symbol.for('[[HModule]]')]
export *as ReworkCSS from 'https://addsoupbase.com/reworkcss.js'

addEventListener('unhandledrejection', o => {
    let c = o.reason.cause
    c && console.error(o.reason.cause)
})
export function untemplate(str) {
    return str.replace(/(?<=[/^]?)(?:bun|dove)\./, '').replace(/(?<=\.)t(?=(?:css|html|js|xml)$)/, '')
}
export const REGEX = {
    __proto__: null,
    ignore: /^\./,
    template: /^(?:bun|dove)\..*?\.[\w-]|.\.t(?:js|html|css|xml)/,
    HTMLInjection: /<!--\$(?<isNative>!)?\{(?<code>.*?)\}-->/gs,
    comment: /\/\*.*?\*\//sg,
    textFile: /^text\/|application\/json|^image\/svg\+xml$/i,
    HTMLInjectionWithinComment: /^\$(?<isNative>!)?\{(?<code>.*?)\}$/s,
    HTMLInjectionWithinAttribute: /\$(?<isNative>!)?\{(?<code>.*?)\}|\<\!--\$\{(?<code>.*?)\}--\>/gs,
    JSInjection: /\/\*\$(?<isNative>!)?\{(?<code>.*?)\}\*\/|(?:--)?expression\s*\(\s*\/\*\$(?<isNative>!)?\{(?<code>.*?)\}\*\/\s*\)/gs // also for .css files
}
export function getRelativeURL(currentPath, targetPathRelative, rootName) {
    if (!Array.isArray(currentPath))
        currentPath = new URL(currentPath).pathname.slice(1).split('/')
    if (!Array.isArray(targetPathRelative))
        targetPathRelative = new URL(targetPathRelative).pathname.slice(1).split('/')
    if (currentPath[0] !== rootName || targetPathRelative[0] !== rootName)
        throw new RangeError("Path is outside root directory")
    currentPath = currentPath.slice(0, -1)
    let i = 1
    while (
        i < currentPath.length &&
        i < targetPathRelative.length &&
        currentPath[i] === targetPathRelative[i]
    ) ++i
    return '../'.repeat(currentPath.length - i) +
        targetPathRelative.slice(i).join('/') || './'
}
export const CSSRegex = {
    var: /(?:^|\b)var\s*\([^,)]+,([^)]+)\)/gs,
    function: /\w+\s*\([^,)]+(?:,([^)]+))*\)/gis,
    size: /^(?:(max|min)-)?(width|height)$/,
    minMax: /^(min|max|fit)-content$/,
    anim: /^animation(?:-(?!composition|timeline|range(?:-(?:end-start))?)[\w-]*\w)?$/,
    grid: /^((?:inline-)?grid)$/,
    inlineBlock: /^(padding|margin)-(inline|block)$/,
    marker: /::marker/g,
    mask: /^filter|initial-letter|mask(?:-(?:clip|composite|image|origin|position|size))?$/,
    maskOther: /^mask-border(?:-(?:outset|repeat|slice|source|width))?$/,
    expressionCSS: /--expression\s*\(\s*\/\*\$\{(.*?)\}\*\/\s*\)/gs,
    inlineCSS: /--inline\s*\(\s*(['"]?)(.*?)\1\s*\)/gs,
    imageSet: /(?<!-webkit-)image-set(?=\()/g,
    is: /:is(?=\()/g,
    legacyPseudoElements: /:(:(?:before|after|first-(?:line|letter)))/g,
    state: /:state\((?:--)?([\w-]+)\)/g,
    textSelectable: /:_text-selectable/g,
    text: /:_text(?!-)/g,
    unclickable: /:_unclickable/g,
    clickable: /:_clickable/g,
    placeholder: /::(placeholder)/g,
    place: /^place-(items|self|content)$/i,
    selection: /::(selection)/g,
    fileSelectorButton: /::file-selector-button/g,
    backdrop: /::(backdrop)/g,
    anyLink: /:(any-link)/g,
    autofill: /:(autofill)/g,
    focusVisible: /:focus-visible/g,
    fullscreen: /:fullscreen/g,
    placeholderShown: /:placeholder-shown/g,
    userXvalid: /:user-(in)?valid/g,
    heading: /:heading\b/g,
    env: /(?<![\w-])env(?=\s*\()/g,
    writingModeSize: /^((?:min|max)-)?(logical|box)-size$/i
}
export async function getParentHandle(handle) {
    let { root } = TREE
    let segments = (await root.resolve(handle)).slice(0, -1).filter(Boolean)
    let h = root
    for (let p of segments) h = await h.getDirectoryHandle(p)
    return h
}
export const TREE = {
    root: null,
    /**
     * Files
     * @type {Map<String, FileSystemFileHandle>}
     */
    files: new Map,
    /**
     * Directories
     * @type {Map<String, FileSystemDirectoryHandle>}
     */
    dirs: new Map,
    /**
     * All template files (bun.\*.js, dove.\*.js)
     * @type {Map<String, FileSystemFileHandle>}
     */
    template: new Map,
    /**
     * List of directories and files that are being watched by other files
     * @type {Map<String, Set<FileSystemHandle>>}
     */
    observables: new Map,
    // these 2 files run hooks before/after each template is evaluated
    befores: new Map,
    afters: new Map
    // Only this file is contained within the same or higher directory as the template file
    // Make sure to evaluate UP the directory tree to find the closest before/after file
    // first
    // example:
/*
    - let T be a/b/before.js
    - let A be a/b/before.js
    - let B be a/before.js
    - let C be a/b/d/before.js
    - let D be a/b/d/e/before.js
    the order will go A -> B 
    and D & C will not be called because they are deeper or in a different parent directory
    The file will be called with the same context as the template file, so it can access the same GLOBAL declared variables
    and maybe do some processing beforehand

    Example: 
        var thing = 'red' // before.js

        color: var(--c-thing); // file.tcss

        <p title="${thing}">hi</p> // file.thtml

        let a /\*${'=' + thing}*\/ // file.tjs

    so basically like event bubbling
    maybe add something like stopPropagation in the future
*/,
    async path(handle) {
        let path = [this.root.name, (await this.root.resolve(handle)).join('/') || ''].join('/')
        if (handle === this.root) return path
        if (handle instanceof FileSystemDirectoryHandle) path += '/'
        if (this.files.has(path) || this.dirs.has(path)) return path
        return null
    },
    get(path) {
        let o = this.files.get(path) || this.dirs.get(path)
        if (o) return o.handle
        throw ReferenceError(`Path not found: ${path}`)
    }
}
for (let reg of [REGEX, CSSRegex]) for (let i in reg) {
    let r = reg[i]
    if (r.flags.includes('g')) Object.defineProperty(reg, i, {
        get() {
            r.lastIndex = 0
            return r
        }
    })
}
const baseURLInput = document.getElementById('server')
let base
    ; (baseURLInput.onchange = () => base = new URL(baseURLInput.validity.valid ? (baseURLInput.value || baseURLInput.placeholder) : baseURLInput.placeholder))()
export { base as base }
const blobCache = new WeakMap
Object.defineProperties(Blob.prototype, {
    toString: {
        value() {
            // Just use this to synchronously convert a blob to a string
            let cached = blobCache.get(this)
            if (typeof cached === 'string') return cached
            let xhr = new XMLHttpRequest
            let url = URL.createObjectURL(this)
            try {
                xhr.open('GET', url, false)
                xhr.send()
                let text = xhr.responseText
                blobCache.set(this, text)
                return text
            }
            finally {
                URL.revokeObjectURL(url)
            }
        }
    },
    toDataURL: {
        value(embeddingContext) {
            embeddingContext = String(embeddingContext)
            let reader = new FileReader
            if (!REGEX.textFile.test(this.type))
                // NEEDS to convert to Base64 for non-text formats
                // Cannot assume it can be safely be encoded into a URI component
                return new Promise((resolve, reject) => {
                    reader.onload = () => resolve(reader.result)
                    reader.onerror = () => reject(reader.error)
                    reader.readAsDataURL(this)
                })
            return Promise.all([
                new Promise((onload, onerror) => {
                    reader.onload = () => onload(reader.result)
                    reader.onerror = () => onerror(reader.error)
                    reader.readAsDataURL(this)
                }),
                this.text()
            ]).then(({ 0: dataURL, 1: text }) => {
                try {
                    let escaped = encodeURI(text)
                    switch (embeddingContext.toLowerCase()) {
                        case 'html':
                            escaped = escaped.replace(/["']/g, percentEncode)
                            break
                        case 'css':
                            escaped = escaped.replace(/["')]/g, percentEncode)
                            break
                    }
                    var encoded = `data:${this.type},${escaped.replace(/#/g, percentEncode)}`
                }
                catch (e) {
                    if (e.name === 'URIError') return dataURL
                    throw e
                }
                // Base64 output can be larger than encodeURIComponent
                if (encoded.length < dataURL.length) return encoded
                return dataURL
            })
        }
    }
})
function percentEncode(char) {
    return `%${char.charCodeAt().toString(16)}`
}
const handler = {}
const revokes = new Map
class Context extends function () {
    let { proxy, revoke } = Proxy.revocable(Object.create(Context.prototype), handler)
    // revokes.set(proxy, revoke)
    return proxy
} {
    #path
    #rootName
    resolve(path) {
        if (path.startsWith('~/')) path = new URL(path.slice(2), base).pathname.slice(1)
        // ^ before i knew that /path was different than ./path
        else path = new URL(path, this.#path).pathname.slice(1)
        if (!path.startsWith(this.#rootName)) path = `${this.#rootName}/${path}`
        return path
    }
    #exists(path) {
        return TREE.files.has(path) || TREE.dirs.has(path)
    }
    exists(path) {
        path = new URL(path, new URL(this.#path, base)).pathname.slice(1)
        return this.#exists(path)
    }
    watch(path) {
        // mainly useful to be called in the template script
        // if requesting files are conditionally requested
        path = this.resolve(path)
        if (untemplate(this.#path.pathname.slice(1)) === untemplate(path)) throw ReferenceError(`A file may not watch itself.`, { cause: path })
        if (!this.#exists(path)) throw ReferenceError(`Path not found: ${path}`, { cause: this.#path.toString() })
        TREE.observables.getOrInsert(path, new Set)
            .add(this.#path.pathname.slice(1))
    }
    async #getFile(path) {
        let file = await this.#get(path)
        if (file instanceof File) return file
        throw TypeError(`Path is not a file: ${path}`)
    }
    async #get(path) {
        let p = path
        path = this.resolve(path)
        let handle = TREE.files.get(path) || TREE.dirs.get(path)
        this.watch(p) // if path not found watch will throw here
        handle = handle.handle
        if (handle instanceof FileSystemFileHandle) handle = await handle.getFile()
        return handle
    }
    async DataURL(path, embedContext) {
        let file = await this.#get(path)
        if (!(file instanceof Blob)) throw TypeError(`Cannot convert a directory to a dataURL: ${path}`)
        return file.toDataURL(embedContext)
    }
    async InlineFile(path) {
        let file = await this.#getFile(path)
        return await file.text()
    }
    async InlineDirectory(path) {
        let dir = await this.#get(path)
        if (!(dir instanceof FileSystemDirectoryHandle)) throw TypeError(`Path is not a directory: ${path}`)
        return (await Array.fromAsync(dir.keys())).sort()
    }
    async GetImageInfo(path) {
        let file = await this.#getFile(path)
        let src = URL.createObjectURL(file)
        let img = new Image
        try {
            img.src = src
            await img.decode()
            return {
                width: img.naturalWidth,
                height: img.naturalHeight,
                type: file.type
            }
        }
        finally {
            URL.revokeObjectURL(src)
        }
    }
    async GetAudioInfo(path) {
        let file = await this.#getFile(path)
        let src = URL.createObjectURL(file)
        let audio = new Audio
        try {
            audio.preload = 'metadata'
            audio.src = src
            audio.load()
            await h.until(audio, 'loadedmetadata', 'error')
            return {
                duration: audio.duration,
                type: file.type
            }
        }
        finally {
            URL.revokeObjectURL(src)
        }
    }
    async GetVideoInfo(path) {
        let file = await this.#getFile(path)
        let src = URL.createObjectURL(file)
        let video = document.createElement('video')
        try {
            video.preload = 'metadata'
            video.src = src
            video.load()
            await h.until(video, 'loadedmetadata', 'error')
            return {
                width: video.videoWidth,
                height: video.videoHeight,
                duration: video.duration,
                type: file.type
            }
        }
        finally {
            URL.revokeObjectURL(src)
        }
    }
    async GetFileInfo(path) {
        return await this.#getFile(path)
    }
    document = null
    html(strings, ...subs) {
        if (typeof strings === 'string') return escapeHTML(strings)
        return escapeHTMLTagged(strings, ...subs)
    }
    escapeHTML = escapeHTML
    escapeHTMLTagged = escapeHTMLTagged
    uneval = uneval
    constructor(path, rootName) {
        super()
        this.#path = path
        this.#rootName = this.rootName = rootName
        this.path = path.pathname.slice(1).split('/').slice(1).join('/')
        this.fileName = path.pathname.split('/').at(-1)
    }
    [Symbol.dispose]() {
        revokes.get(this)()
        revokes.delete(this)
    }
    async minify(text, type, settings) {
        if (arguments.length === 1) {
            let file = await this.InlineFile(text)
            return this.minify(await file.text(), file.type)
        }
        switch (type.toLowerCase()) {
            case 'text/javascript':
            case 'js':
                let o = Terser.minify_sync(text, { ...settings, compress: { drop_debugger: false, ...settings?.compress }, format: { semicolons: true, ...settings?.format }, })
                return o
            case 'text/css':
            case 'css':
                let sheet = text
                if (typeof sheet === 'string') sheet = ReworkCSS.parse(sheet)
                return ReworkCSS.stringify(sheet, { ...settings, compress: true })
            case 'text/html':
            case 'html':
                // this one is async!
                return HTMLMinifier.minify(text, { decodeEntities: true, collapseBooleanAttributes: true, keepClosingSlash: false, removeAttributeQuotes: true, removeComments: true, removeScriptTypeAttributes: true, removeStyleLinkTypeAttributes: true, ...settings })
        }
        throw TypeError(`Unsupported mime type "${type}"`, { cause: this.#path })
    }
    async eval(code, path, isNative) {
        code = code.trim()
        if (code.startsWith('return')) code = code.slice('return'.length)
        return evaluateCode(code, this)
    }
}
Context.prototype[Symbol.unscopables] = Object.freeze({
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
})
export async function CreateContext(path, rootName) {
    let context = new Context(path, rootName)
    let p = path.pathname.slice(1)
    let myDirectory = new URL('./', path).pathname.slice(1)
    let befores = [...TREE.befores].sort((a, b) => b[0].length - a[0].length)
    for (let [, { handle }] of befores) if (p.startsWith(myDirectory)) {
        let file = await handle.getFile()
        await context.eval(await file.text())
    }
    for (let n of TREE.observables.values()) n.delete(path)
    return context
}
import *as acorn from 'https://cdn.jsdelivr.net/npm/acorn@8.19.0/+esm'
import *as astring from 'https://cdn.jsdelivr.net/npm/astring@1.9.0/+esm'
let lastExpressionName = '$_'
function resetCompletion() {
    return {
        type: 'ExpressionStatement',
        expression: {
            type: 'AssignmentExpression',
            operator: '=',
            left: {
                type: 'Identifier',
                name: lastExpressionName
            },
            right: {
                type: 'UnaryExpression',
                operator: 'void',
                prefix: true,
                argument: {
                    type: 'Literal',
                    value: 0
                }
            }
        }
    }
}

function resetBefore(node) {
    return {
        type: 'BlockStatement',
        body: [
            resetCompletion(),
            node
        ]
    }
}

function transform(node) {
    switch (node.type) {
        case 'ExpressionStatement':
            node.expression = {
                type: 'AssignmentExpression',
                operator: '=',
                left: {
                    type: 'Identifier',
                    name: lastExpressionName
                },
                right: node.expression
            }

            return node

        case 'Program':
        case 'BlockStatement':
            node.body = node.body.map(transform)
            return node

        case 'IfStatement':
            node.consequent = transform(node.consequent)

            if (node.alternate)
                node.alternate = transform(node.alternate)

            return resetBefore(node)

        case 'WhileStatement':
        case 'DoWhileStatement':
        case 'ForStatement':
        case 'ForInStatement':
        case 'ForOfStatement':
        case 'WithStatement':
            node.body = transform(node.body)
            return resetBefore(node)

        case 'SwitchStatement':
            for (let item of node.cases)
                item.consequent = item.consequent.map(transform)

            return resetBefore(node)

        case 'TryStatement':
            node.block = transform(node.block)
            node.block.body.unshift(resetCompletion())

            if (node.handler) {
                node.handler.body = transform(node.handler.body)
                node.handler.body.body.unshift(resetCompletion())
            }

            return node

        case 'LabeledStatement': {
            let original = node.body
            let body = transform(original)

            if (body.type === 'BlockStatement' &&
                original.type !== 'BlockStatement') {
                node.body = body.body.pop()
                body.body.push(node)
                return body
            }

            node.body = body
            return node
        }

        default:
            return node
    }
}
function transformTopLevelVars(ast) {
    ast.body = ast.body.flatMap(function (node) {
        if (node.type !== 'VariableDeclaration' || node.kind !== 'var')
            return [node]

        return node.declarations.map(function (decl) {
            if (decl.id.type !== 'Identifier')
                throw SyntaxError('Destructuring var declarations are unsupported')

            return {
                type: 'ExpressionStatement',
                expression: {
                    type: 'AssignmentExpression',
                    operator: '=',
                    left: {
                        type: 'MemberExpression',
                        object: { type: 'ThisExpression' },
                        property: decl.id,
                        computed: false,
                        optional: false
                    },
                    right: decl.init || {
                        type: 'UnaryExpression',
                        operator: 'void',
                        prefix: true,
                        argument: { type: 'Literal', value: 0 }
                    }
                }
            }
        })
    })

    return ast
}
export function compile(code) {
    let ast = acorn.parse(code, {
        ecmaVersion: 'latest',
        sourceType: 'script',
        allowAwaitOutsideFunction: true,
        allowReturnOutsideFunction: true
    })
    transform(ast)
    transformTopLevelVars(ast)
    let out = `${astring.generate(ast).trim()}
return ${lastExpressionName}
var ${lastExpressionName}`.trimStart()
    return out
}
let dummyElement
export function escapeHTML(s) {
    (dummyElement ??= document.createElement('p')).textContent = s;
    return dummyElement.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}
export function escapeHTMLTagged(strings, ...subs) {
    let out = ''
    for (let i = 0, n = strings.length, { length } = subs; i < n; ++i)
        out += `${strings[i]}${i < length ? escapeHTML(subs[i]) : ''}`
    return out
}
export function uneval(o) {
    // if (all.has(o)) return '(' + all.get(o) + ')'
    if (Array.isArray(o)) {
        let arr = []
        for (let i = 0, l = o.length; i < l; ++i) {
            if (i in o) arr.push(uneval(o[i]))
            else arr.push('')
        }
        return `[${arr.join(',')}]`
    }
    if (o === null) return 'null'
    if (typeof document !== 'undefined' && o instanceof HTMLAllCollection) return 'document.all'
    if (o instanceof WeakMap || o instanceof WeakSet) return `new ${o.constructor.name}`
    if (o instanceof RegExp)
        return `/${o.source}/${o.flags}`
    if (o instanceof Map) {
        if (!o.size) return `new Map`
        return `new Map([${Array.from(o, uneval)}])`
    }
    if (o instanceof Set) {
        if (!o.size) return `new Set`
        return `new Set([${Array.from(o, uneval)}])`
    }
    switch (typeof o) {
        case 'number': {
            if (o !== o) return '0/0'
            if (o === 1 / 0) return '1/0'
            if (o === -1 / 0) return '-1/0'
            if (Object.is(o, -0)) return '-0'
            let str = o.toString()
            if (!Number.isInteger(o)) return str.slice(str[0] === '0')
            if (o.toExponential().length < str.length) return o.toExponential()
            for (let { 0: radix, 1: prefix } of [[2, '0b'], [8, '0o'], [16, '0x']]) {
                let variant = (o < 0 ? '-' : '') + prefix + Math.abs(o).toString(radix)
                if (variant.length < str.length) str = variant
            }
            return str
        }
        default: return String(o)
        case 'bigint': return o + 'n'
        case 'function':
            if (globalThis[o.name] === o) return o.name
            o = o.toString()
            if (o.startsWith('class')) return o
            return (/^(?:async\s+)?function|=>.*(?:\{.*\})?$/s.test(o) ? o : 'function ' + o)
        case 'object': {
            return '{' + (Object.getPrototypeOf(o) === null ? '__proto__:null,' : '') + Reflect.ownKeys(Object(o)).map(key => {
                let out = ''
                let descriptor = Object.getOwnPropertyDescriptor(o, key)
                if (descriptor.set || descriptor.get) {
                    let s = []
                    let k = uneval(key)
                    descriptor.set && s.push(`${descriptor.set}`.replace(/^function /, `set ${k}`).replace(descriptor.set.name, ''))
                    descriptor.get && s.push(`${descriptor.get}`.replace(/^function /, `get ${k}`).replace(descriptor.get.name, ''))
                    return s.join(',')
                }
                let val = o[key]
                if (val === o) return ''
                if (typeof val === 'function') {
                    let v = val.toString()
                    if ((!/=>.*(?:\{.*\})?$/s.test(v) && !val.hasOwnProperty('prototype') && !v.endsWith('{ [native code] }')) || /^(?:Async)?GeneratorFunction$/.test(val.constructor.name)) {
                        // method syntax
                        return v
                    }
                }
                if (typeof key === 'symbol') out = `[${uneval(key)}]`
                else if (key === '__proto__') out = `['__proto__']`
                else out = `${/^[\p{ID_Continue}$]+$/u.test(key) ? key : uneval(key)}`
                return out + `:${uneval(val)}`
            }).filter(o => o !== '').join(',') + '}'
        }
        case 'string': return JSON.stringify(o)
        case 'undefined': return 'void 0'
        case 'symbol': {
            const syms = Object.getOwnPropertyNames(Symbol).filter(o => typeof Symbol[o] === 'symbol').map(o => Symbol[o])
            let desc = o.description
            if (syms.includes(o)) return desc
            let key = Symbol.keyFor(o)
            if (typeof key === 'string') return `Symbol.for(${uneval(key)})`
            return `Symbol(${desc == null ? '' : uneval(`${desc}`)})`
        }
    }
}
const cachedFunctions = new Map
export async function evaluateCode(code, context) {
    let result = await createFunction(code.trim(), context).call(context)
    let text = ''
    if (result != null) {
        if (typeof result === 'string') text = result
        else if (result.toJSON) text = JSON.stringify(result)
        else if (result.constructor === Object || Array.isArray(result)) text = uneval(result)
        else {
            text = String(result)
        }
    }
    return text
}
function createFunction(code, context) {
    let out = cachedFunctions.get(code)
    if (out) return out
    code = `${/*context.node ? `with(this.node)` : */''}with(this)return(async()=>{'use strict';try{${compile(code)}
;}catch(e){e.cause='Evaluating '+this.path;throw e}})()`
    if (cachedFunctions.size > 100) cachedFunctions.clear()
    out = Function(code)
    cachedFunctions.set(code, out)
    return out
}
window.tree = TREE