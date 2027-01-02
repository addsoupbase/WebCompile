import { REGEX, getText, base, TREE, untemplate, getParentHandle, fileMetadataCache } from './data.js'
import { parseFile } from './evaluate.js'
export const observer = new FileSystemObserver(async e => {
    for (let change of e)
        handleChange(change)
})

const detectedOS = navigator.userAgentData?.platform ||
    navigator.userAgent.match(/Linux|Mac OS|Windows/)?.[0]
    || null
const autoDetectElement = document.getElementById('AutoDetect')
if (!detectedOS) autoDetectElement.remove()
else autoDetectElement.textContent += ` (${detectedOS})`

/**
 * Evaluates a template file and writes to the output file
 * @param {URL} path 
 * @param {FileSystemFileHandle} readHandle 
 * @param {String} name 
 */
async function liquify(path) {
    if (path[0] === '/') path = path.substring(1)
    console.time(path)
    let readHandle = TREE.files.get(path)?.handle
    if (!readHandle) throw ReferenceError(`Path not found: ${path}`)
    let file = await readHandle.getFile()
    let type = file.type
    let text = await parseFile(file, new URL(path, base), type, root.name)
    let outPath = untemplate(path.split('/').at(-1))
    let parentFolder = await getParentHandle(readHandle)
    if (await getText(new URL(outPath, new URL(path, base))) !== text) {
        let writeHandle = await parentFolder.getFileHandle(outPath, { create: true })
        // only write f it changed
        let writer = await writeHandle.createWritable({ keepExistingData: false, mode: detectedOS === 'Windows' ? 'siloed' : 'exclusive' })
        try {
            await writer.write(text)
            await writer.close()
            console.log(`Wrote to ${outPath}`)
        }
        catch (e) {
            await writer.abort()
            throw e
        }
        finally {
            console.timeEnd(path)
        }
    }
    else console.timeEnd(path)
}

const trigger = new class Listener {
    async modified(path, handle) {
        // console.time(path)
        let notifyThese = TREE.observables.get(path.pathname.slice(1))
        if (REGEX.template.test(handle.name)) await liquify(path.pathname)
        if (notifyThese)
            for (let path of notifyThese) {
                // files that were watching this one
                await liquify(new URL(path, base).pathname)
            }
        // console.timeEnd(path)
    }
    async appeared(path, handle) {
        let parent = await getParentHandle(handle)
        // console.time(path)
        let o = TREE.observables.get(await TREE.path(parent))
        // update directory entries
        addHandle({ path: path.pathname, handle })
        if (o) for (let template of o) await liquify(template)
        // console.timeEnd(path)
    }
    async disappeared() {

    }
    async moved() {

    }
}

async function handleChange(change) {
    if (change.relativePathComponents.some(o => REGEX.ignore.test(o))) return
    // let path = change.relativePathComponents.join('/')
    if (change.type === 'modified') {
        let url = new URL([root.name].concat(change.relativePathComponents).join('/'), base)
        let path = url.pathname.substring(1)
        getText.cache.delete(path)
        fileMetadataCache.delete(path)
        console.log(`Modified:`, url + '')
        await trigger.modified(
            url,
            change.changedHandle
        )
    }
    else if (change.type === 'appeared') {
        if (await TREE.path(change.changedHandle)) {
            change.type = 'modified'
            // sometimes it says appeared when actually just modified
            return await handleChange(change)
        }
        let url = new URL([root.name].concat(change.relativePathComponents).join('/'), base)
        console.log(`Appeared:`, url + '')
        let path = url.pathname.substring(1)
        getText.cache.delete(path)
        fileMetadataCache.delete(path)
        await trigger.appeared(
            url,
            change.changedHandle
        )
    }
}

let root = null
async function start(rootDir) {
    TREE.root = root = rootDir
    let progress = document.getElementById('progress')
    let meter = document.getElementById('meter')
    try {
        progress.style.display = 'block'
        if (!(root instanceof FileSystemDirectoryHandle)) throw TypeError('Parameter must be a directory handle')
        await observer.observe(root, { recursive: true })
        for await (let e of traverse(root))
            addHandle(e)
        for (let [path, handle] of TREE.template) {
            let p = await root.resolve(handle)
            await liquify(new URL([root.name].concat(p).join('/'), base).pathname)
        }
    }
    finally {
        meter.style.display = 'none'
    }
}
function addHandle(e) {
    let { handle, path } = e
    if (path[0] === '/') path = path.substring(1)
    path = encodeURI([root.name, path || ''].join('/'))
    if (!path.split('/').some(o => REGEX.ignore.test(o))) {
        console.log(`Add ${path}`)
        if (handle instanceof FileSystemDirectoryHandle) TREE.dirs.set(path, e)
        else {
            if (/^(before|after)\.js$/.test(handle.name)) {
                TREE[RegExp.$1 + 's'].set(path, e)
            }
            else {
                TREE.files.set(path, e)
                if (REGEX.template.test(handle.name)) TREE.template.set(path, handle)
            }
        }
    }
}
export default start
export async function* traverse(handle, root = handle) {
    if (root === handle) yield { handle, path: `` }
    for await (let [key, value] of handle.entries()) {
        let isDir = value instanceof FileSystemDirectoryHandle
        yield {
            handle: value,
            path: (await root.resolve(value)).join('/') + (isDir ? '/' : '')
        }
        if (isDir) yield* traverse(value, root)
    }
}