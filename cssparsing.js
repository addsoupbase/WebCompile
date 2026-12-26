
import { CSSRegex, REGEX, ReworkCSS } from './data.js'
const css = window[Symbol.for('[[CSSModule]]')]
export default parseCSSFile
function splitCSSValues(value) {
    const result = [], stack = []
    const pairs = { ')': '(', ']': '[', '}': '{' }
    let quote = '', start = 0

    for (let i = 0; i < value.length; ++i) {
        const c = value[i]

        if (c === '\\') {
            const escape = /^[\da-f]{1,6}(?:\r\n|[ \t\n\r\f])?/i
                .exec(value.slice(i + 1))

            i += escape ? escape[0].length : 1
            continue
        }

        if (quote) {
            if (c === quote) quote = ''
            continue
        }

        if (c === '"' || c === "'")
            quote = c
        else if ('([{'.includes(c))
            stack.push(c)
        else if (pairs[c] === stack.at(-1) && stack.length)
            stack.pop()
        else if (!stack.length && /[ \t\n\r\f]/.test(c)) {
            if (i > start)
                result.push(value.slice(start, i))

            start = i + 1
        }
    }

    if (start < value.length)
        result.push(value.slice(start))

    return result
}
async function parseCSSFile(code, path, context) {
    code = code.replace(/var\s*\(\s*--c-(\w[\w-]*)\s*\)/gis, (_, match) => {
        match = match.split('-').map((o, i) => i === 0 ? o : o[0].toUpperCase() + o.slice(1)).join('')
        if (!context.originalKeys.has(match)) {
            let handle = context.context.getProp(context.context.global, match)
            let value = context.context.dump(handle)
            handle.dispose()
            if (value == null) throw ReferenceError(`Can't find variable: ${match}`)
            return value
        }
        throw ReferenceError(`Variable collides: ${match}`)
        // return e[0]
    })

    let sheet = ReworkCSS.parse(code, {
        source: path.toString()
    })
    let { stylesheet } = sheet
    // ...
    const seen = new WeakSet
    for (let rule of stylesheet.rules) if (!seen.has(rule)) {
        seen.add(rule)
        switch (rule.type) {
            case 'rule': {
                await handleRule(rule, stylesheet.rules)
            }
                break
            case 'keyframes': {
                for (let keyframe of rule.keyframes) await handleRule(keyframe, stylesheet.rules)
            }
                break
            case 'supports': {
                let { supports } = rule
                // if (supports.includes('(browser: ') || supports.includes('(platform: ')) 
                let platforms = supports.replace(/(?:browser|platform):\s*(\w+)/g, (_, o) => {
                    switch (o.toLowerCase()) {
                        case 'ios':
                            return `-webkit-touch-callout: none`
                        case 'macos':
                        case 'macintosh':
                            return `not (-webkit-touch-callout: none)) and (-apple-pay-button-style: black)`
                        case 'chromium':
                        case 'chrome':
                        case 'edge':
                        case 'brave':
                        case 'opera':
                        case 'blink':
                            return `-webkit-box-reflect: inherit`
                        case 'safari':
                        case 'webkit':
                            return `-apple-pay-button-style: black`
                        case 'firefox':
                        case 'gecko':
                            return `-moz-force-broken-image-icon: 1`
                    }
                })
                rule.supports = platforms
                for (let k of rule.rules) await handleRule(k, rule.rules)
            }
            // default: debugger
        }
    }
    let out = ReworkCSS.stringify(sheet, { compress: true })
    for (let match of out.matchAll(CSSRegex.inlineCSS)) {
        let m = match[0]
        let src = match[2]
        let txt = await context.DataURL(src, 'css')
        out = out.replace(m, `url("${txt}")`)
        if (out.includes(m)) throw Error(`More than 1 inline of same file: ${m}`, { cause: path.toString() })
    }
    return out
}
async function handleRule(rule, rules) {
    if (rule.type !== 'rule') {
        switch (rule.type) {
            case 'keyframes':
                for (let r of rule.keyframes) lookRules(r, rule.keyframes)
                break
        }
    }
    else lookRules(rule, rules)
    function lookRules(rule, rules) {
        // Selector bit:
        const index = rules.indexOf(rule)
        if (rule.selectors) {

            let addedSelectors = fixSelector(rule, rules, index)
            addedSelectors.forEach(newSelectors => {
                // Original selector might have changed but no new rules added
                // so this loop doesn't always run
                let clone = structuredClone(rule)
                clone.selectors = newSelectors
                rules.splice(index, 0, clone)
            })

        }
        // Declaration bit:
        fixDeclarations(rule.declarations, rule)
    }
}
const needsWebkitPrefix = new Set([
    'mask-repeat'
])
const needsMsPrefix = new Set([
    'zoom',
    '--user-select'
])
const needsMozPrefix = new Set([

])
let dashed = /^--/
function recommendations(dec, rule) {
    // not required to work
    let { type, property, value } = dec
    if (property.startsWith('background-position') && type === 'keyframe') console.warn('Do not animate background-position')
}
function fixDeclarations(declarations, rule) {
    const seen = new WeakSet
    function clone(n) {
        let clone = structuredClone(dec)
        seen.add(clone)
        if (Array.isArray(n)) {
            if (0 in n) clone.property = n[0]
            if (1 in n) clone.value = n[1]
        }
        else {
            if ('prop' in n) n.property = n.prop
            Object.assign(clone, n)
        }
        return clone
    }
    function insertBeforeAll(...stuff) {
        for (let n of stuff) insertBefore(n)
    }
    function insertAll(...stuff) {
        for (let n of stuff) insert(n)
    }
    function insert(n) {
        let c = clone(n)
        declarations.push(c)
        return c
    }
    function insertBefore(n) {
        let c = clone(n)
        declarations.splice(declarations.indexOf(dec), 0, c)
        return c
    }
    for (var dec of declarations) // keep it on the outer scope
        if (!seen.has(dec)) {
            seen.add(dec)
            recommendations(dec, rule)
            let { property: prop, value } = dec
            dec.value = value.replace(/(?<!\\)\n/g, '')
            let fixed = css.correctProp(prop, value).slice(1)
            fixed.forEach(p => {
                if (!declarations.some(o => o.property === p))
                    insert([p])
            })
            if (needsWebkitPrefix.has(prop)) insertBefore([`-webkit-${prop.replace(dashed, '')}`])
            if (needsMsPrefix.has(prop)) insertBefore([`-ms-${prop.replace(dashed, '')}`])
            if (needsMozPrefix.has(prop)) insertBefore([`-moz-${prop.replace(dashed, '')}`])
            // properties sect:
            switch (true) {
                case CSSRegex.inlineBlock.test(prop): {
                    let box = RegExp.$1,
                        axis = RegExp.$2
                    let start = `${box}-${axis === 'inline' ? 'start' : 'before'}`,
                        end = `${box}-${axis === 'inline' ? 'end' : 'after'}`
                    insertBeforeAll(
                        [`${box}-${axis}-start`,],
                        [`${box}-${axis}-end`,],
                        [`-webkit-${start}`,],
                        [`-webkit-${end}`,],
                        [`-moz-${start}`,],
                        [`-moz-${end}`,])
                }
                case CSSRegex.anim.test(prop):
                    insertBefore([`-webkit-${prop}`])
                    break
                case prop === '--scrollbar-color':
                case prop === '--scrollbar-thumb-color':
                    insertBefore([`-ms-scrollbar-${prop.includes('thumb') ? 'face' : 'base'}-color`])
                    break
                case prop === 'position-visibility':
                    if (value === 'anchor-valid') insertBefore([, 'anchors-valid'])
                    else if (value === 'anchor-visible') insertBefore([, 'anchors-visible'])
                    break
                case prop === 'scrollbar-width':
                    if (value === 'thin') insertBefore(['--scrollbar-width', '7px'])
                    else if (value === 'none') insertBefore(['--scrollbar-width', '0'])
                    break
                case prop === 'position':
                    if (value === 'sticky')
                        insertBefore([, '-webkit-sticky'])
                    break
                case prop === 'image-rendering': {
                    if (value === 'pixelated' || value === 'var(--crisp-edges)') {
                        insertBeforeAll(
                            ['-ms-interpolation-mode', 'nearest-neighbor'],
                            [, '-moz-crisp-edges'],
                            [, '-webkit-optimize-contrast'])
                    }
                    else if (value === 'auto')
                        insertBefore(['-ms-interpolation-mode', 'bicubic'])
                }
                    break
                case CSSRegex.place.test(prop): {
                    let axis = RegExp.$1
                    dec.property = `align-${axis}`
                    insert([`justify-${axis}`])
                }
                    break
                case CSSRegex.size.test(prop): {
                    if (value === 'stretch' || value.replace(/\s/g, '') === 'var(--stretch)') insertBefore([, '-webkit-fill-available'])
                    else {
                        let match = value.match(CSSRegex.minMax)
                        if (match)
                            switch (match[1]) {
                                case 'min':
                                    insertBeforeAll(
                                        [, '-webkit-' + value,],
                                        [, '-moz-' + value],
                                        [, 'intrinsic'])
                                    break
                                case 'max':
                                case 'fit':
                                    insertBeforeAll(
                                        [, '-webkit-' + value],
                                        [, '-moz-' + value],
                                        [, 'intrinsic'])
                                    break
                            }
                    }
                }
                    break
                case CSSRegex.mask.test(prop): {
                    insertBefore([`-webkit-${prop}`])
                }
                    break
                case CSSRegex.writingModeSize.test(prop): {
                    let limit = RegExp.$1
                    let sizing = RegExp.$2
                    let width = null,
                        height = null
                    if (value.search(CSSRegex.var) === 0) {
                        width = value.match(CSSRegex.var)[0]
                        value = value.replace(CSSRegex.var, '').trim()
                    }
                    else {
                        let v = splitCSSValues(value)
                        width = v[0]
                        value = v[1]
                    }
                    if (value) height = value
                    else height = width
                    if (sizing === 'logical') {
                        insertBeforeAll(
                            [`-webkit-${limit}logical-width`, width],
                            [`-webkit-${limit}logical-height`, height]
                        )
                        dec.property = 'inline-size'
                    }
                    else {
                        dec.property = `${limit}height`
                        dec.value = height
                        insertBeforeAll([`${limit}width`, width])
                    }
                }
                    break
                case CSSRegex.maskOther.test(prop):
                    insertBefore([`-webkit-${prop.replace('border', 'box-image')}`])
                    break
            }
            // values sect: 
            switch (true) {
                case CSSRegex.imageSet.test(value): {
                    // if(value.includes('heartbullet'))debugger
                    insertBefore([, value.replace(CSSRegex.imageSet, '-webkit-image-set').replaceAll('\n', '')])
                }
                    break
                case CSSRegex.env.test(value): {
                    insertBefore([, value.replace(CSSRegex.env, 'constant')])
                }
            }
        }
}
const simpleSelectors = {
    userXvalid: ':-moz-ui-$1valid',
    placeholder: ':-moz-placeholder-shown',
    anyLink: [':-webkit-$1', ':-moz-$1'],
    focusVisible: ':-moz-focusring',
    autofill: ':-webkit-$1',
    backdrop: ['::-webkit-$1'],
    fileSelectorButton: ['::-webkit-file-upload-button'],
    selection: '::-moz-$1',
    placeholder: ['::-webkit-input-$1', '::-ms-input-$1', '::-moz-input-$1'],
    is: ':matches',
    // heading: ':is(h1,h2,h3,h4,h5,h6)',
    marker: '::-moz-list-bullet',
    state: ':--$1',
}
const replaceSelectors = {
    clickable: ':is([role="button"],[role="link"],[role="tab"],[role="checkbox"],[role="radio"],select,summary,[tabindex],label:where(:has(input,select,textarea,button),[for]),area,a,button,input:where([type="button"],[type="checkbox"],[type="date"],[type="datetime-local"],[type="file"],[type="image"],[type="month"],[type="radio"],[type="submit"],[type="time"],[type="week"],[type="color"]))',
    unclickable: ':is([disabled],[readonly],[aria-disabled="true"])',
    text: 'p,h1,h2,h3,h4,h5,h6,span,code,em,i,b,strong,small,label,aside,q,blockquote',
    textSelectable: ':is([contenteditable],h1,h2,h3,h4,h5,h6,p,span,aside,abbr,b,bdi,bdo,big,blockquote,caption,center,cite,code,data,del,ins,figcaption,i,input:where(:not([type]),[type="color"],[type="email"],[type="password"],[type="number"],[type="search"],[type="tel"],[type="text"],[type="url"]),kbd,legend,li,marquee,pre,q,s,small,sub,sup,strong,textarea,time,u,mark)'
}
function doSelectors(selectors, out, selector, i, group) {
    function modify(selectors, selector) {
        selectors[i] = selector
    }
    for (let key in group) {
        let regex = CSSRegex[key]
        let replacement = group[key]
        if (regex.test(selector)) {
            if (Array.isArray(replacement))
                replacement.forEach(replacement => {
                    if (group === simpleSelectors) {
                        let clone = selectors.slice()
                        out.push(clone)
                        modify(clone, selector.replace(regex, replacement))
                    }
                    else debugger
                })
            else {
                if (group === simpleSelectors) {
                    let clone = selectors.slice()
                    out.push(clone)
                    modify(clone, selector.replace(regex, replacement))
                }
                else if (group === replaceSelectors) {
                    modify(selectors, selector.replace(regex, replacement))
                }
                else debugger
            }
        }
    }
}
function fixSelector(rule, rules, index) {
    let { selectors } = rule
    selectors.forEach((selector, i) => {
        selectors[i] = selector.replace(CSSRegex.legacyPseudoElements, '$1')
            .replace(CSSRegex.heading, ':is(h1,h2,h3,h4,h5,h6)')
        // ^ use something like :before instead of ::before
    })
    let out = []
    selectors.forEach((selector, i) => {
        [simpleSelectors, replaceSelectors]
            .forEach(o => doSelectors(selectors, out, selector, i, o))
    })
    return out
}