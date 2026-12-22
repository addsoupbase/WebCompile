!function (document) {
    var script = document.querySelector('script')
    var style = script.previousElementSibling
    var str = ''
    var unsupported = typeof CustomElementRegistry != 'function'
    if (unsupported) str += '.WebComponent{display:none !important}'
    if ('noModule' in script) str += '.nomodule{display:none !important}'
    str && (style.textContent += str)
    style.removeAttribute('media')
    addEventListener('error', function (err) {
        if (/\/webcomponents\/(\w[\w-]+)\.js(?:\?.*)?$/.test(err.filename)) {
            var name = RegExp.$1
            if (!unsupported && !customElements.get(name)) {
                var all = document.querySelectorAll(name)
                for (var i = 0, l = all.length; i < l; ++i) {
                    var el = a[i]
                    var owner = el.closest('.WebComponent')
                    owner && (owner.style.setProperty('display', 'none', 'important'))
                }
            }
        }
    })
}(document)