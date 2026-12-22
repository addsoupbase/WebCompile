'use strict'
!function () {
    async function* traverse(handle) {
        for await (let [key, value] of handle.entries()) {
            if (value instanceof FileSystemDirectoryEntry) yield* traverse(value)
            else yield value
        }
    }
    class FileSystemObserver {
        #callback
        #watching = new Set
        #lastModified = new WeakSet
        #recursive
        static async #poll(observer) {
            let callback = observer.#callback
            let watching = Array.from(callback.#watching)
            let order = []
            let lastModifiedMap = observer.#lastModified
            for (let handle of watching) {
                if (handle instanceof FileSystemFileHandle)
                    await scan(handle)
                else for await (let handle of traverse(handle)) await scan(handle)
            }
            async function scan(handle) {
                let file = await handle.getFile()
                let lastModified = lastModifiedMap.get(file)
                if (lastModified) {
                    if (file.lastModified > lastModified)
                        order.push({ type: 'changed', handle })
                }
                else {
                    lastModifiedMap.set(file, file.lastModified)
                    order.push({ type: 'appeared', handle })
                }
            }

        }
        constructor(callback) {
            this.#callback = callback
            setInterval(FileSystemObserver.#poll, 500, this)
        }
        #add(file) {
            this.#lastModified.set(file, file.lastModified)
        }
        async observe(handle, options) {
            options = Object(options)
            this.#recursive = !!options.recursive
            if (handle instanceof FileSystemHandle) {
                this.#watching.add(handle)
                if (handle instanceof FileSystemFileHandle) {
                    this.#add(await handle.getFile())
                }
                else if (handle instanceof FileSystemDirectoryHandle) {
                    for await (let handle of traverse(handle))
                        this.#add(await handle.getFile())
                }
                return
            }
            throw TypeError(`Failed to execute 'observe' on 'FileSystemObserver': parameter 1 is not of type 'FileSystemHandle'.`)
        }
    }
}()
