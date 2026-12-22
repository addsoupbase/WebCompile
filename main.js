import 'https://addsoupbase.com/h.js'
import start from './watch.js'
const h = window[Symbol.for('[[HModule]]')]
// const supportsFSOberver = typeof FileSystemObserver === 'function'
// if (!supportsFSOberver) await import('./fso_fallback.js')
const upload = document.getElementById('upload')
const controller = new AbortController
h.delegate(upload, {
    async click() {
        let handle
        handle = await showDirectoryPicker({ id: 614, mode: 'readwrite', multiple: true, startIn: 'documents' })
        while (!await handle.queryPermission({ mode: 'readwrite' })) await handle.requestPermission('readwrite')
        await start(handle)
    }
}, o => o.matches('button'), controller)