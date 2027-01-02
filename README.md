hi so basically it's just like a template thing
in html files you can do stuff like
```html
<div>File output of example.txt: <samp><!--${escapeHTML(await InlineFile("example.txt"))}--></samp></div>
```
or do it in attribute
```html
<div title="${title}">Hello idk</div>
```

or in js/css
```js
let foo /*${
" = " + uneval(
await InlineDirectory("./")
)
}*/
// list files here
```
and it auto minifies and corrects css properties for support, for example:
```css
    body > :heading {
        place-self: center;
    }
```
becomes:
```css
body>:is(h1,h2,h3,h4,h5,h6){justify-self:center;align-self:center}
```

This is really made for me so a lot of stuff is hard coded

I'll add detecting file deletion later
