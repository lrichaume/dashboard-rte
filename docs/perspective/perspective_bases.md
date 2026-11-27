
# JavaScript Installation and Module Structure

Perspective is designed for flexibility, allowing developers to pick and choose
which modules they need. The main modules are:

- `@perspective-dev/client`
  The data engine library, as both a browser ES6 and Node.js module. Provides a
  WebAssembly, WebWorker (browser) and Process (node.js) runtime.

- `@perspective-dev/viewer`
  A user-configurable visualization widget, bundled as a
  [Web Component](https://www.webcomponents.org/introduction). This module
  includes the core data engine module as a dependency.

`<perspective-viewer>` by itself only implements a trivial debug renderer, which
prints the currently configured `view()` as a CSV. Plugin modules are packaged
separately and must be imported individually.

- `@perspective-dev/viewer-datagrid`
  A custom high-performance data-grid component based on HTML `<table>`.

- `@perspective-dev/viewer-charts`
  A set of charting components base on WebGL.

When imported after `@perspective-dev/viewer`, the plugin modules will register
themselves automatically, and the renderers they export will be available in the
`plugin` dropdown in the `<perspective-viewer>` UI.

## Browser

Perspective's WebAssembly data engine is available via NPM in the same package
as its Node.js counterpart, `@perspective-dev/client`. The Perspective Viewer UI
(which has no Node.js component) must be installed separately:

```bash
$ npm add @perspective-dev/client @perspective-dev/viewer
```

By itself, `@perspective-dev/viewer` does not provide any visualizations, only
the UI framework. Perspective _Plugins_ provide visualizations and must be
installed separately. All Plugins are optional - but a `<perspective-viewer>`
without Plugins would be rather boring!

```bash
$ npm add @perspective-dev/viewer-charts @perspective-dev/viewer-datagrid
```


# JavaScript - Importing with or without a bundler

Perspective requires the browser to have access to Perspective's `.wasm`
binaries _in addition_ to the bundled `.js` files, and as a result the build
process requires a few extra steps. Perspective's NPM releases come with
multiple prebuilt configurations.

## ESM builds with a bundler

The recommended builds for production use are packaged as ES Modules and require
a _bootstrapping_ step in order to acquire the `.wasm` binaries and initialize
Perspective's JavaScript with them. Because they have no hard-coded dependencies
on the `.wasm` paths, they are ideal for use with JavaScript bundlers such as
ESBuild, Rollup, Vite or Webpack.

ESM builds must be _bootstrapped_ with their `.wasm` binaries to initialize. The
`wasm` binaries can be found in their respective `dist/wasm` directories.

```javascript
import perspective_viewer from "@perspective-dev/viewer";
import perspective from "@perspective-dev/client";

// TODO These paths must be provided by the bundler!
const SERVER_WASM = ... // "@perspective-dev/server/dist/wasm/perspective-server.wasm"
const CLIENT_WASM = ... // "@perspective-dev/viewer/dist/wasm/perspective-viewer.wasm"

await perspective_viewer.init({
    server: SERVER_WASM,
    viewer: CLIENT_WASM,
});

// Now Perspective API will work!
const worker = await perspective.worker();
const viewer = document.createElement("perspective-viewer");
```

The exact syntax will vary slightly depending on the bundler.

`@perspective-dev/client`, `@perspective-dev/viewer` and the virtual server
handlers share one page-wide registry of these binaries, published as the
internal `@perspective-dev/client/registry` module, so a bundler links it once.
Every Perspective package on a page must be the same release: `init()` throws
if packages from another release have also loaded, for example when a
dependency pins a different `@perspective-dev/client` version than your app.

### Memory64 (wasm64)

`@perspective-dev/server` also ships a WebAssembly Memory64 build of the engine,
`dist/wasm/perspective-server.memory64.wasm`, which raises the engine's heap
ceiling from 4GB to 16GB (at some engine performance cost). Register both
binaries as `server32` and `server64` _thunks_ and only the selected binary is
ever downloaded. The wasm64 binary is used whenever the browser supports
Memory64; registering a single `server` binary (as above) opts out.

```javascript
await perspective_viewer.init({
    server32: () => fetch(SERVER_WASM),
    server64: () => fetch(SERVER_WASM64),
    viewer: fetch(CLIENT_WASM),
});
```

### Vite

```javascript
import SERVER_WASM from "@perspective-dev/server/dist/wasm/perspective-server.wasm?url";
import CLIENT_WASM from "@perspective-dev/viewer/dist/wasm/perspective-viewer.wasm?url";

await perspective_viewer.init({
    server: fetch(SERVER_WASM),
    viewer: fetch(CLIENT_WASM),
});
```

You'll also need to target `esnext` in your `vite.config.js` in order to run the
`build` step:

```javascript
import { defineConfig } from "vite";
export default defineConfig({
    build: {
        target: "esnext",
    },
});
```


# React Component

We provide a React wrapper to prevent common issues and mistakes associated with
using the perspective-viewer web component in the context of React.

Before trying this example, please take a look at
[how to bootstrap perspective](./importing.md).

## `PerspectiveViewer`

A simple example using the `PerspectiveViewer` component:

```typescript
import React, { useCallback, useEffect, useRef } from "react";
import {
    PerspectiveViewer,
} from "@perspective-dev/react";
import perspective from "@perspective-dev/client";

function App() {
    const worker = useRef(null);

    useEffect(() => {
        (async () => {
            worker.current = await perspective.worker();
            const resp = await fetch("data.arrow");
            const arrow = await resp.arrayBuffer();
            await worker.current.table(arrow, { name: "my_table" });
        })();
    }, []);

    return (
            <PerspectiveViewer
                client={worker.current}
                config={{group_by: ["State"], columns: ["Sales"]}}
            />
    );
}
```



# Embedded analytics in a web application

<!-- description: Embed user-configurable, self-service analytics in your own web or React application with Perspective: a framework-free Web Component with drag-and-drop pivots, filters and charts, JSON save and restore, CSS theming, multi-panel dashboards, and an Apache-2.0 license. -->

Embedded analytics means giving your application's users a way to explore
_their_ data inside _your_ product — not a static chart you designed, and not a
link out to a separate BI tool. `<perspective-viewer>` is a component built for
that job.

- **A Web Component, not a platform.** It is one Custom Element with no
  framework dependency. It works in plain HTML and in React (via
  [`@perspective-dev/react`](../how_to/javascript/react.md)), Vue, Svelte and
  Angular through standard DOM APIs. There is no server to deploy unless you
  want one, and no iframe.
- **Self-service by default.** Users group, pivot, filter, sort, write
  computed columns and switch between data grid, charts and maps themselves.
- **State is JSON.** [`save()` and `restore()`](../how_to/javascript/save_restore.md)
  round-trip the entire configuration, so "saved views", shareable links and
  per-user defaults are a database column, not a feature to build.
- **Multi-panel dashboards.** One element can hold a tabbed, split layout of
  many panels with cross-panel global filters, saved and restored with
  `saveWorkspace()` and `restoreWorkspace()`.
- **Your brand.** [Themes](../how_to/javascript/theming.md) are CSS custom
  properties; several light and dark themes are included.
- **Your data path.** Load data in the browser, replicate it from your server,
  virtualize it server-side, or [point it at your database](./database_ui.md).
- **Apache-2.0.** No per-seat or per-deployment licensing, and no feature
  tier: pivoting, charts and server-side virtualization are all open source.

## React

```tsx
import * as React from "react";
import perspective from "@perspective-dev/client";
import { PerspectiveViewer } from "@perspective-dev/react";

const worker = await perspective.worker();
const table = worker.table(
    fetch("/api/orders.arrow").then((resp) => resp.arrayBuffer()),
);

export function OrdersReport({ saved, onChange }) {
    return (
        <PerspectiveViewer
            client={table}
            config={saved ?? { plugin: "Datagrid", group_by: ["Region"] }}
            onConfigUpdate={onChange}
        />
    );
}
```

WebAssembly initialization for your bundler is covered in
[Importing with or without a bundler](../how_to/javascript/importing.md); with
Next.js, load the component client-side only (`ssr: false`).


# Accessing the Perspective engine via a `Client` instance

An instance of a `Client` is needed to talk to a Perspective `Server`, of which
there are a few varieties available in JavaScript.

## Web Worker (Browser)

Perspective's Web Worker client is actually a `Client` and `Server` rolled into
one. Instantiating this `Client` will also create a _dedicated_ Perspective
`Server` in a Web Worker process.

To use it, you'll need to instantiate a Web Worker `perspective` engine via the
`worker()` method. This will create a new Web Worker (browser) and load the
WebAssembly binary. All calculation and data accumulation will occur in this
separate process.

```javascript
const client = await perspective.worker();
```

The `worker` symbol will expose the full `perspective` API for one managed Web
Worker process. You are free to create as many as your browser supports, but be
sure to keep track of the `worker` instances themselves, as you'll need them to
interact with your data in each instance.


# Data Architecture

Application developers can choose from
[Client (WebAssembly)](./architecture/client_only.md),
[Server (Python/Node)](./architecture/server_only.md) or
[Client/Server Replicated](./architecture/client_server.md) designs to bind
data, and a web application can use one or a mix of these designs as needed. By
serializing to Apache Arrow, tables are duplicated and synchronized across
runtimes efficiently.

Perspective is a multi-language platform. The examples in this section use
Python and JavaScript as an example, but the same general principles apply to
any `Client`/`Server` combination.

<img src="./architecture/architecture.svg" />


# Client-only

<img src="./architecture.sub1.svg" />

_For static datasets, datasets provided by the user, and simple server-less and
read-only web applications._

In this design, Perspective is run as a client Browser WebAssembly library, the
dataset is downloaded entirely to the client and all calculations and UI
interactions are performed locally. Interactive performance is very good, using
WebAssembly engine for near-native runtime plus WebWorker isolation for parallel
rendering within the browser. Operations like scrolling and creating new views
are responsive. However, the entire dataset must be downloaded to the client.
Perspective is not a typical browser component, and datset sizes of 1gb+ in
Apache Arrow format will load fine with good interactive performance!

Horizontal scaling is a non-issue, since here is no concurrent state to scale,
and only uses client-side computation via WebAssembly client. Client-only
perspective can support as many concurrent users as can download the web
application itself. Once the data is loaded, no server connection is needed and
all operations occur in the client browser, imparting no additional runtime cost
on the server beyond initial load. This also means updates and edits are local
to the browser client and will be lost when the page is refreshed, unless
otherwise persisted by your application.

As the client-only design starts with creating a client-side Perspective
`Table`, data can be provided by any standard web service in any Perspective
compatible format (JSON, CSV or Apache Arrow).

## Javascript client

```javascript
const worker = await perspective.worker();
const table = await worker.table(csv);

const viewer = document.createElement("perspective-viewer");
document.body.appendChild(viewer);
await viewer.load(table);
```


# Table

`Table` is Perspective's columnar data frame, analogous to a Pandas `DataFrame`
or Apache Arrow, supporting append & in-place updates, removal by index, and
update notifications.

A `Table` contains columns, each of which have a unique name, are strongly and
consistently typed, and contains rows of data conforming to the column's type.
Each column in a `Table` must have the same number of rows, though not every row
must contain data; null-values are used to indicate missing values in the
dataset. The schema of a `Table` is _immutable after creation_, which means the
column names and data types cannot be changed after the `Table` has been
created. Columns cannot be added or deleted after creation either, but a `View`
can be used to select an arbitrary set of columns from the `Table`.


# Schema and column types

The mapping of a `Table`'s column names to data types is referred to as a
`schema`. Each column has a unique name and a single data type, one of

-   `float`
-   `integer`
-   `boolean`
-   `date`
-   `datetime`
-   `string`

A `Table` schema is fixed at construction, either by explicitly passing a schema
dictionary to the `Client::table` method, or by passing _data_ to this method
from which the schema is _inferred_ (if CSV or JSON format) or inherited (if
Arrow).

## Arrow type mapping

Perspective's six column types are narrower than Arrow's type system, so Arrow
input is mapped on ingest:

| Arrow type | Perspective type |
| --- | --- |
| `int8`, `int16`, `int32`, `int64`, `uint8`, `uint16`, `uint32`, `uint64` | `integer` |
| `float`, `double` | `float` |
| `decimal`, `decimal128` | `float` |
| `bool` | `boolean` |
| `date32`, `date64` | `date` |
| `timestamp` | `datetime` |
| `time32`, `time64` | `integer` |
| `utf8`, `large_utf8`, `binary`, `dictionary`, `list`, `null` | `string` |

Two mappings are worth calling out:

- Arrow `decimal` columns become `float` — a `DECIMAL` value of `3.14` reads
  as `3.14`, not as its unscaled integer representation.
- Arrow `time32`/`time64` (a time-of-day with no date component) becomes
  `integer`, not `datetime`. Use a `timestamp` column for a true `datetime`.

Arrow types not listed above — including `decimal256` and the nested types —
are rejected with an error rather than silently coerced.

Arrow input is fully validated before its buffers are read. A malformed IPC
payload — bad offsets, out-of-range dictionary indices, inconsistent chunk
lengths — is rejected with an error rather than producing corrupt data.

## Type inference

When passing CSV or JSON data to the `Client::table` constructor, the type of
each column is inferred automatically. In some cases, the inference algorithm
may not return exactly what you'd like. For example, a column may be interpreted
as a `datetime` when you intended it to be a `string`, or a column may have no
values at all (yet), as it will be updated with values from a real-time data
source later on. In these cases, create a `table()` with a _schema_.

Once the `Table` has been created, further `Table::update` calls will perform
limited type _coercion_ based on the schema. While _coercion_ works similarly to
_inference_, in that input data may be parsed based on the expected column type,
`Table::update` will not _change_ the column's type further. For example, a
number literal `1234` would be _inferred_ as an `"integer"`, but _in the context
of an `Table::update` call on a known `"string"` column_, this will be parsed as
the _string_ `"1234"`.

## `date` and `datetime` inference

Various string representations of `date` and `datetime` format columns can be
_inferred_ as well _coerced_ from strings if they match one of Perspective's
internal known datetime parsing formats, for example
[ISO 8601](https://en.wikipedia.org/wiki/ISO_8601) (which is also the format
Perspective will _output_ these types for CSV).


# Loading data

A `Table` may also be created-or-updated by data in CSV,
[Apache Arrow](https://arrow.apache.org/), JSON row-oriented or JSON
column-oriented formats. In addition to these, `perspective-python` additionally
supports `pyarrow.Table`, `polars.DataFrame` and `pandas.DataFrame` objects
directly. These formats are otherwise identical to the built-in formats and
don't exhibit any additional support or type-awareness; e.g., `pandas.DataFrame`
support is _just_ `pyarrow.Table.from_pandas` piped into Perspective's Arrow
reader.

`Client::table` and `Table::update` perform _coercion_ on their input for all
input formats _except_ Arrow (which comes with its own schema and has no need
for coercion). `"date"` and `"datetime"` column types do not have native JSON
representations, so these column types _cannot_ be inferred from JSON input.
Instead, for columns of these types for JSON input, a `Table` must first be
constructed with a _schema_. Next, call `Table::update` with the JSON input -
Perspective's JSON reader may _coerce_ a `date` or `datetime` from these native
JSON types:

- `integer` as milliseconds-since-epoch.
- `string` as a any of Perspective's built-in date format formats.
- JavaScript `Date` and Python `datetime.date` and `datetime.datetime` are _not_
  supported directly. However, in JavaScript `Date` types are automatically
  coerced to correct `integer` timestamps by default when converted to JSON.

  
## Apache Arrow

The most efficient way to load data into Perspective, encoded as
[Apache Arrow IPC format](https://arrow.apache.org/docs/python/ipc.html). In
JavaScript:

```javascript
const resp = await fetch(
    "https://cdn.jsdelivr.net/npm/superstore-arrow/superstore.lz4.arrow",
);

const arrow = await resp.arrayBuffer();
```

Apache Arrow input do not support type coercion, preferring Arrow's internal
self-describing schema.

## CSV

Perspective relies on Apache Arrow's CSV parser, and as such uses mostly the
same column-type inference logic as Arrow itself would use for parsing CSV.


# Construct a Table

Examples of constructing an empty `Table` from a schema.

<div class="javascript">

JavaScript:

```javascript
var schema = {
    x: "integer",
    y: "string",
    z: "boolean",
};

const table2 = await worker.table(schema);
```

</div>
<div class="python">

Python:

```python
from datetime import date, datetime

schema = {
    "x": "integer",
    "y": "string",
    "z": "boolean",
}

table2 = perspective.table(schema)
```

</div>
<div class="rust">

Rust:

```rust
let data = TableData::Schema(vec![(" a".to_string(), ColumnType::FLOAT)]);
let options = TableInitOptions::default();
let table = client.table(data.into(), options).await?;
```

</div>


## Index and Limit

<div class="warning">`limit` cannot be used in conjunction with `index`.</div>

Initializing a `Table` with an `index` tells Perspective to treat a column, or
a combination of columns, as the primary key, allowing in-place updates of
rows. A column of any type can be used as an `index`. Indexed `Table` instances
allow:

-   In-place _updates_ whenever a new row shares an `index` values with an
    existing row
-   _Partial updates_ when a data batch omits some column.
-   _Removes_ to delete a row by `index`.

To create an indexed `Table`, provide the `index` property with a string column
name to be used as an index:

<div class="javascript">

JavaScript:

```javascript
const indexed_table = await perspective.table(data, { index: "a" });
```

</div>
<div class="python">

Python

```python
indexed_table = perspective.Table(data, index="a");
```

</div>

### Composite index

A list of column names keys each row by the combination of those columns'
values, in list order. A list of one column is the same as naming that column
directly, and an empty list is an error.

<div class="javascript">

JavaScript:

```javascript
const table = await perspective.table(data, { index: ["name", "sector"] });
await table.update([{ name: "AAPL", sector: "Tech", price: 1 }]);
await table.remove([["AAPL", "Tech"]]);
await table.get_index(); // ["name", "sector"]
```

</div>
<div class="python">

Python

```python
table = perspective.table(data, index=["name", "sector"])
table.update([{"name": "AAPL", "sector": "Tech", "price": 1}])
table.remove([["AAPL", "Tech"]])
table.get_index()  # ["name", "sector"]
```

</div>

A composite index differs from a single-column index in a few ways:

-   Every `update()` row must supply every index column, and an update which
    omits one is rejected. A partial update may still omit any other column.
-   `remove()` takes a list of keys, each a list of the index column values in
    index order, or an Arrow with one column per index column.
-   The `__INDEX__` column of an `update()`, and the `__ID__` and `__INDEX__`
    columns of a `View`, carry each key as a list of the index column values.
    `__INDEX__` is not supported in Arrow updates of a composite-indexed
    `Table`; include the index columns instead.
-   A `View` with no `sort` orders rows by the index columns in index order,
    with each column ordered by its own type and `null` first.
-   `vlookup("column", key1, key2, ...)` takes one key argument per index
    column.

Initializing a `Table` with a `limit` sets the total number of rows the `Table`
is allowed to have. When the `Table` is updated, and the resulting size of the
`Table` would exceed its `limit`, rows that exceed `limit` overwrite the oldest
rows in the `Table`. To create a `Table` with a `limit`, provide the `limit`
property with an integer indicating the maximum rows:

<div class="javascript">

JavaScript:

```javascript
const limit_table = await perspective.table(data, { limit: 1000 });
```

</div>
<div class="python">

Python:

```python
limit_table = perspective.Table(data, limit=1000);
```

</div>

## `page_to_disk`

By default a `Table` keeps its columns in memory. Initializing a `Table` with
`page_to_disk` backs its column data with on-disk storage instead, so the
`Table` can be larger than the memory available to the engine. It is otherwise
an ordinary `Table`: `index`, `update()`, views, aggregates, expressions and
Arrow round-trips all behave as they do in memory, and produce identical
results.

<div class="javascript">

JavaScript:

```javascript
const table = await perspective.table(arrow, { page_to_disk: true });
```

</div>
<div class="python">

Python:

```python
table = perspective.table(arrow, page_to_disk=True)
```

</div>

Where the data goes depends on the runtime:

| Runtime | Backing storage |
| --- | --- |
| Browser (WebAssembly, in a Web Worker) | The [Origin Private File System](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system) (OPFS) |
| Node.js (WebAssembly) | Files under the OS temp directory, via `node:fs` |
| Python and Rust (native) | Memory-mapped files under the OS temp directory |


# View

The [`View`] struct is Perspective's query and serialization interface. It
represents a query on the `Table`'s dataset and is always created from an
existing `Table` instance via the [`Table::view`] method.

[`View`]s are immutable with respect to the arguments provided to the
[`Table::view`] method; to change these parameters, you must create a new
[`View`] on the same [`Table`]. However, each [`View`] is _live_ with respect to
the [`Table`]'s data, and will (within a conflation window) update with the
latest state as its parent [`Table`] updates, including incrementally
recalculating all aggregates, pivots, filters, etc. [`View`] query parameters
are composable, in that each parameter works independently _and_ in conjunction
with each other, and there is no limit to the number of pivots, filters, etc.
which can be applied.

<div class="javascript">
<div class="warning">
The examples in this module are in JavaScript. See <a href="https://docs.rs/crate/perspective/latest"><code>perspective</code></a> docs for the Rust API.
</div>
</div>
<div class="python">
<div class="warning">
The examples in this module are in Python. See <a href="https://docs.rs/crate/perspective/latest"><code>perspective</code></a> docs for the Rust API.
</div>
</div>


# Deleting a `table()` or `view()`

Unlike standard JavaScript objects, Perspective objects such as `table()` and
`view()` store their associated data in the WebAssembly heap. Because of this,
as well as the current lack of a hook into the JavaScript runtime's garbage
collector from WebAssembly, the memory allocated to these Perspective objects
does not automatically get cleaned up when the object falls out of scope.

In order to prevent memory leaks and reclaim the memory associated with a
Perspective `table()` or `view()`, you must call the `delete()` method:

```javascript
await view.delete();

// This method will throw an exception if there are still `view()`s depending
// on this `table()`!
await table.delete();
```

Similarly, `<perspective-viewer>` Custom Elements do not delete the memory
allocated for the UI when they are removed from the DOM.

```javascript
await viewer.delete();
```


# `<perspective-viewer>` Custom Element library

`<perspective-viewer>` provides a complete graphical UI for configuring the
`perspective` library and formatting its output to the provided visualization
plugins.

Once imported and initialized in JavaScript, the `<perspective-viewer>` Web
Component will be available in any standard HTML on your site. A simple example:

```html
<perspective-viewer id="view1"></perspective-viewer>
<script type="module">
    import perspective from "@perspective-dev/client";
    import "@perspective-dev/viewer";

    const viewer = document.getElementById("view1");
    const worker = await perspective.worker();
    await worker.table(data, { name: "my_table" });

    await viewer.load(worker);
    await viewer.restore({ table: "my_table" });
</script>
```

`load()` binds the viewer to a `Client`, and `restore()` selects which of that
client's `Table`s to show via the `table` field. Because `load()` alone
selects no table, it does not render — the pair guarantees exactly one atomic
render.

Passing a `Table` directly is still supported as a legacy shorthand,

```javascript
await viewer.load(table);
```

... which is internally equivalent to:

```javascript
await viewer.load(await table.get_client());
await viewer.restore({ table: await table.get_name() });
```

<div class="warning">Always give your <code>Table</code> a <code>name</code>.
When <code>name</code> is omitted a random one is assigned, so the
<code>table</code> field in a token from <code>save()</code> will not match
the table after a page reload, and <code>restore()</code> will fail.</div>

## Attributes

`<perspective-viewer>` reads one HTML attribute, `theme`, which selects the
initial theme by the `--psp-theme-name` a loaded stylesheet declares. Every
other setting is applied through the JavaScript API, typically `restore()`,
and the viewer reflects the active theme back onto the same attribute when the
user picks one:

```html
<perspective-viewer theme="Pro Dark"></perspective-viewer>
```

```javascript
await viewer.restore({ columns: ["Sales", "Profit"], group_by: ["Region"] });
```

## Editor and tooling support

`@perspective-dev/viewer` ships a
[Custom Elements Manifest](https://github.com/webcomponents/custom-elements-manifest)
at `dist/custom-elements.json`, advertised by the `customElements` field of its
`package.json`. It enumerates the element's methods, static methods, events,
the `theme` attribute, slots, the `tab` shadow part and every theme CSS custom
property, so editors, Storybook and documentation generators that read the
manifest can offer completion and reference tables without any further setup.

## UI Features

The viewer provides an interactive side panel with:

- **Column list** - drag and drop columns to configure `group_by`, `split_by`,
  `sort`, and `filter` fields.
- **New Column** button - opens an expression editor for creating computed
  columns via the [expression language](../../explanation/view/config/expressions.md).
- **Plugin selector** - switch between the visualization plugins registered on
  the page. `@perspective-dev/viewer-datagrid` provides `Datagrid`;
  `@perspective-dev/viewer-charts` provides `X Bar`, `Y Bar`, `Y Line`,
  `Y Scatter`, `Y Area`, `X/Y Scatter`, `X/Y Line`, `Density`, `Treemap`,
  `Sunburst`, `Heatmap`, `Candlestick`, `OHLC`, `Map Scatter`, `Map Line` and
  `Map Density`.
- **Theme** selector - toggle between available themes.
- **Export** - download the current view as CSV or Arrow.
- **Copy** - copy the current view to the clipboard.
- **Reset** - restore the viewer to its default configuration.

## Methods

A `<perspective-viewer>` hosts one or more _panels_. Methods which address a
single panel take an options-dict with an optional `panel` id, defaulting to
the _active_ panel — e.g. `await viewer.save({ panel: "PANEL_ID_0" })`.

### Binding

| Method | Description |
|---|---|
| `load(client)` | Bind a `Client` (or, legacy, a `Table`) to the viewer |
| `eject(options?)` | Remove a `Client` and dispose every panel bound to it |
| `delete()` | Release the element's resources |
| `getClient(options?)` | Get a bound `Client` |
| `getTable(options?)` | Get a panel's `Table` |
| `getView(options?)` | Get a panel's `View` — `mode` selects `"live"` (default), `"clone"` or `"auto"` |
| `getViewConfig(options?)` | Get a panel's `ViewConfig` |

#### `View` lifecycle

By default `getView()` returns the panel's own _live_ `View`. The viewer owns
it: every config change replaces it, and auto-pause (the element scrolled out
of view, `display: none`, or a backgrounded tab) or `delete()` deletes it. Any
call on a live `View` can therefore fail with "View already deleted", even one
already in flight, and it must never be `delete()`d by the caller. While a
panel is auto-paused or has not rendered yet it has no live `View`, and
`getView()` rejects with `No View for panel "<name>"`; `setAutoPause(false)`
forces one to exist for every panel, at the cost of a live subscription each.

A reference that has to outlive the render lifecycle should not borrow the
viewer's `View` at all. `mode: "clone"` builds a new `View` from the panel's
effective config (the element's global filter included) which is independent
of rendering and pause, and which the caller owns and must `delete()`:

```javascript
for (const panel of viewer.getPanelNames()) {
    const view = await viewer.getView({ panel, mode: "clone" });
    const arrow = await view.to_arrow();
    await view.delete();
}
```

`mode: "auto"` returns the live `View` when one exists and a clone otherwise.
Ownership follows whichever was returned, so use it only where the caller
never deletes the result.

### Configuration

| Method | Description |
|---|---|
| `save(options?)` | Serialize one panel's configuration |
| `restore(config, options?)` | Apply a configuration to one panel |
| `saveWorkspace()` | Serialize the whole element — every panel, plus layout and global filters |
| `restoreWorkspace(config)` | Apply a workspace config update; absent fields are left unchanged |
| `reset(all?, options?)` | Reset configuration (pass `true` to also reset expressions) |
| `resetError()` | Clear the error overlay |

### Panels

| Method | Description |
|---|---|
| `addPanel(config)` | Add a panel, returning its generated id |
| `removePanel(id)` | Remove a panel |
| `getPanelNames()` | List panel ids |
| `getActivePanel()` / `setActivePanel(id)` | Get or set the active panel |

### Output

| Method | Description |
|---|---|
| `export(options?)` | Export a panel — see the export methods below |
| `download(options?)` | Export and download as a file |
| `copy(options?)` | Copy a panel to the clipboard |

`export()`, `download()` and `copy()` all take a `method`, one of `"csv"`,
`"json"`, `"ndjson"`, `"arrow"`, `"arrow-lz4"` or `"arrow-zstd"` — each with
`-all` and `-selected` variants (e.g. `"csv-selected"`, `"arrow-zstd-all"`) —
plus `"html"`, `"json-config"`, and `"plugin"`. The `"arrow-lz4"` and
`"arrow-zstd"` methods write the Arrow IPC stream with LZ4 or ZSTD body
compression.
The `"plugin"` method asks the plugin to render itself, which produces a PNG
for charts and text for the datagrid.
| `getSelection(options?)` / `setSelection(...)` | Get or set the selected region |
| `getEditPort(options?)` | Get a panel's edit port |
| `getRenderStats(options?)` | Get render timing statistics |

### Rendering and chrome

| Method | Description |
|---|---|
| `flush()` | Wait for any pending UI updates to complete |
| `resize(options?)` | Redraw, optionally at a `{dimensions: {width, height}}` size hint |
| `setAutoSize(bool)` / `setAutoPause(bool)` / `setThrottle(ms)` | Render policy |
| `toggleConfig(force?)` | Toggle the settings sidebar |
| `toggleColumnSettings(...)` | Toggle the column settings sidebar |
| `resetThemes(themes?)` | Re-detect or explicitly set available themes |
| `restyleElement()` | Re-read CSS and repaint |
| `getPlugin(name?)` / `getAllPlugins()` | Look up registered plugins |

The element class also has page-wide static methods:

| Method | Description |
|---|---|
| `registerPlugin(name)` | Register a plugin custom element |
| `setPluginConfigDefaults(defaults, options?)` / `setColumnConfigDefaults(defaults, options?)` | Replace plugins' `plugin_config` / `columns_config` defaults |
| `getPluginConfigDefaults()` / `getColumnConfigDefaults()` | Read the replaced defaults |

See [Saving and restoring UI state](./save_restore.md) for the `save`/`restore`
formats and the panel selector,
[Plugin render limits](./plugin_settings.md) for `getPlugin`, and
[Configuration defaults](./config_defaults.md) for the defaults methods.


# Loading data from a Table

Data can be loaded into `<perspective-viewer>` in the form of a `Table()` or a
`Promise<Table>` via the `load()` method.

```javascript
// Create a new worker, then a new table promise on that worker.
const worker = await perspective.worker();
const table = await worker.table(data);

// Bind a viewer element to this table.
await viewer.load(table);
```

## Sharing a `Table` between multiple `<perspective-viewer>`s

Multiple `<perspective-viewer>`s can share a `table()` by passing the `table()`
into the `load()` method of each viewer. Each `perspective-viewer` will update
when the underlying `table()` is updated, but `table.delete()` will fail until
all `perspective-viewer` instances referencing it are also deleted:

```javascript
const viewer1 = document.getElementById("viewer1");
const viewer2 = document.getElementById("viewer2");

// Create a new WebWorker
const worker = await perspective.worker();

// Create a table in this worker
const table = await worker.table(data);

// Load the same table in 2 different <perspective-viewer> elements
await viewer1.load(table);
await viewer2.load(table);

// Both `viewer1` and `viewer2` will reflect this update
await table.update([{ x: 5, y: "e", z: true }]);
```

## Loading from a virtual `Table`

Loading a virtual (server-only) `Table` works just like loading a local/Web
Worker `Table` — just pass the virtual `Table` to `viewer.load()`. In the
browser:

```javascript
const elem = document.getElementsByTagName("perspective-viewer")[0];

// Bind to the server's worker instead of instantiating a Web Worker.
const websocket = await perspective.websocket(
    window.location.origin.replace("http", "ws")
);

// Bind the viewer to the preloaded data source.  `table` and `view` objects
// live on the server.
const server_table = await websocket.open_table("table_one");
await elem.load(server_table);
```

Alternatively, data can be _cloned_ from a server-side virtual `Table` into a
client-side WebAssembly `Table`. The browser clone will be synced via delta
updates transferred via Apache Arrow IPC format, but local `View`s created will
be calculated locally on the client browser.

```javascript
const worker = await perspective.worker();
const server_view = await server_table.view();
const client_table = worker.table(server_view);
await elem.load(client_table);
```

`<perspective-viewer>` instances bound in this way are otherwise no different
than `<perspective-viewer>`s which rely on a Web Worker, and can even share a
host application with Web Worker-bound `table()`s. The same `promise`-based API
is used to communicate with the server-instantiated `view()`, only in this case
it is over a websocket.

## Nested columns

Perspective's data model is flat, so nested Arrow and JSON values are
normalized on ingest, controlled by three `Table` options.

`struct_flatten` applies to Arrow `struct` columns and to JSON objects.
`"pivot"` (the default) hoists each field into its own dotted column, so
`{ s: { a: 1 } }` becomes a column `s.a`. `"stringify"` keeps the whole value
as JSON text in a single string column, with datetimes as epoch milliseconds;
`"stringify_formatted"` writes them as the text `to_json` emits under
`formatted`.

`map_flatten` applies to Arrow `map` columns. `"pivot"` makes a map `m` one
column `m.<key>` per distinct key in the batch, with a null where a row lacks
the key, and `"stringify"` or `"stringify_formatted"` keeps the map as JSON
text. When unset it follows `struct_flatten`. JSON has no map type, so JSON objects always follow
`struct_flatten`.

`list_flatten` applies to Arrow `list` columns and JSON arrays. `"zip"` (the
default) expands a row into one row per element, repeating its siblings, and
requires sibling lists in a row to agree in length. `"cartesian"` expands to
the product of the lists' lengths. `"stringify"` keeps each list as a JSON
array in a string column, with datetimes and dates as epoch milliseconds, as
in `to_json`; `"stringify_formatted"` writes them as the text `to_json` emits
under `formatted`.

The options compose from the outside in: a list inside a stringified struct
stays inside its JSON text, a struct inside an expanded list is stringified
once per element row, and a struct under a pivoted map is stringified once per
key column when `struct_flatten` is `"stringify"` and `map_flatten` is
`"pivot"`.

```javascript
const table = await worker.table(
    [{ id: 1, m: { a: 1, b: 2 } }, { id: 2, m: { b: 3 } }],
    { struct_flatten: "pivot" },
);

// { id: [1, 2], "m.a": [1, null], "m.b": [2, 3] }
await (await table.view()).to_columns();
```

# Glossary

<!-- description: Definitions of the terms used by Perspective and by data grid, pivot table and streaming analytics tools generally: Table, View, group by, split by, virtual server, replicated and server-only modes, virtual scrolling, Apache Arrow, WebAssembly and Memory64. -->

Short definitions of the terms used throughout this guide.

## Data grid

A scrollable, sortable table of rows and columns rendered in a user interface.
Perspective's data grid, the
[Datagrid plugin](https://www.npmjs.com/package/@perspective-dev/viewer-datagrid),
is _virtualized_: it renders only the visible cells, so its cost is independent
of the number of rows.

## Pivot table

A table which groups rows by one or more columns (row pivots), optionally
splits them across the distinct values of other columns (column pivots), and
shows an aggregate in each cell. In Perspective, row pivots are `group_by` and
column pivots are `split_by`. See
[Grouping and Pivots](./explanation/view/config/grouping_and_pivots.md).

## Streaming pivot table

A pivot table whose groups and aggregates are updated incrementally as rows
are inserted, updated or removed, rather than recomputed. See
[Streaming pivot tables](./use_cases/streaming_pivot_table.md).

## `Table`

Perspective's columnar, typed data store. A [`Table`](./explanation/table.md)
is created from a schema or a dataset (Apache Arrow, CSV, JSON, or a DataFrame
in Python), and modified with `update()`, `remove()`, `clear()` and
`replace()`.

## `View`

A continuous query over a `Table`: a combination of `group_by`, `split_by`,
`columns`, `aggregates`, `filter`, `sort` and `expressions`. A
[`View`](./explanation/view.md) stays current as its `Table` changes and
notifies `on_update` subscribers.

## `group_by`

The columns whose distinct values become the rows of a pivot. Multiple levels
form an expandable tree with subtotals.

## `split_by`

The columns whose distinct values become the column headers of a pivot.

## Aggregate

The function which reduces a group's values to one cell — `sum`, `avg`,
`count`, `distinct count`, `median`, `weighted mean`, `first`, `last` and
others. Chosen per column.

## Expression column

A computed column defined in Perspective's
[expression language](./explanation/view/config/expressions.md), based on
ExprTK. Expressions are evaluated column-wise inside the engine and can be
grouped, filtered, sorted and aggregated like stored columns.

## Index

A `Table` option naming a primary key column. Updates to an indexed table
replace the row with the matching key (and may be partial); without an index,
updates append. See [`index` and `limit`](./explanation/table/options.md).

## Limit

A `Table` option which keeps only the most recent _n_ rows, for rolling
windows over unbounded streams.

## `page_to_disk`

A `Table` option which backs the table's columns with on-disk storage — the
Origin Private File System in the browser, memory-mapped files natively — so
a `Table` can exceed the engine's memory. See
[`page_to_disk`](./explanation/table/options.md#page_to_disk).

## `<perspective-viewer>`

The Web Component (Custom Element) providing Perspective's user interface:
configuration panel, plugins, themes, multi-panel layout and save/restore.

## Plugin

A visualization hosted by `<perspective-viewer>` — the Datagrid, or one of
the WebGL charts (bar, line, area, scatter, heatmap, treemap, sunburst,
candlestick, OHLC, maps).

## Panel

One view inside a `<perspective-viewer>`: a plugin showing one `View` of one
`Table`, with its own configuration and `title`. A viewer holds one or more
panels, arranged by its layout.

## Workspace

The whole state of a multi-panel `<perspective-viewer>` — every panel, the
layout, derived tables, master/detail roles and the palette — as saved by
`saveWorkspace()` and applied by `restoreWorkspace()`. See
[Saving and restoring UI state](./how_to/javascript/save_restore.md#multi-panel-viewers).

## Layout

The arrangement of a viewer's panels into a dashboard grid: nested
`split-layout` rows and columns whose cells are `tab-layout` stacks of panels.
See [Arranging panels](./how_to/javascript/layout.md).

## Master/detail

Linked panels: selecting a row in a _master_ panel cross-filters every
_detail_ panel through the viewer's `global_filters`. See
[Master/detail cross-filtering](./how_to/javascript/layout.md#masterdetail-cross-filtering).

## Derived table

A `Table` built from a `View` of another table — a pivoted, filtered or
aggregated copy that panels can bind by name and that stays current as its
source changes. See [Derived `Table`s](./explanation/derived_table.md).

## Palette

Named colors, palettes and gradients shared by every panel of a workspace, as
`--psp-user--*` CSS custom properties referenced from column styles. See
[Colors, palettes and gradients](./how_to/javascript/save_restore.md#colors-palettes-and-gradients).

## Client, Server

A `Server` owns tables and executes queries. A `Client` is a handle to a
`Server`, whether that server is in the same process, in a Web Worker, or
across a WebSocket. The API is the same in every case.

## Client-only mode

The engine runs in the browser as WebAssembly in a Web Worker; no server is
involved. See [Client-only](./explanation/architecture/client_only.md).

## Client/server replicated mode

A server owns the authoritative `Table`; each browser keeps a synchronized
copy and queries it locally. See
[Client/Server replicated](./explanation/architecture/client_server.md).

## Server-only mode

Queries run on the server and the browser receives only the rows it is
displaying. See [Server only](./explanation/architecture/server_only.md).

## Virtual server

An implementation of Perspective's protocol over an external query engine,
such as DuckDB, ClickHouse, PostgreSQL or Polars, which translates view
configurations into that engine's native queries. See
[Virtual Servers](./explanation/virtual_servers.md).

## Virtual scrolling

Rendering only the rows and columns currently in the viewport, and fetching
more as the user scrolls.

## Apache Arrow

A language-independent columnar memory format. It is Perspective's preferred
interchange format: it loads without parsing and preserves types.

## WebAssembly

A portable binary instruction format which runs at near-native speed in
browsers. Perspective's C++ query engine and Rust UI are both compiled to
WebAssembly.

## Memory64

A WebAssembly extension for 64-bit memory addressing. Perspective ships an
optional Memory64 engine build which raises the in-browser heap limit from
4GB to 16GB.


# FAQ

<!-- description: Answers to common questions about installing, bundling, configuring and troubleshooting Perspective, the WebAssembly data grid, pivot table and charting component, in JavaScript, Python and Jupyter. -->


### How do I use Perspective with Vite, Webpack, or esbuild?

Perspective no longer exports bundler plugins. Instead, you must manually
bootstrap the WASM binaries using your bundler's asset handling. See
[Importing with or without a bundler](./how_to/javascript/importing.md) for
complete examples for Vite, Webpack, esbuild and CDN usage. Prebuilt _inline_
bundles (with the WebAssembly embedded in the `.js`) are no longer published.

<!-- _Related: [#1734](https://github.com/perspective-dev/perspective/issues/1734),
[#2725](https://github.com/perspective-dev/perspective/issues/2725),
[#857](https://github.com/perspective-dev/perspective/issues/857),
[#1497](https://github.com/perspective-dev/perspective/issues/1497),
[#1655](https://github.com/perspective-dev/perspective/issues/1655)_ -->

## Framework Integration

### How do I use Perspective with React?

Perspective provides a dedicated
[React component](./how_to/javascript/react.md). You must also still initialize
Perspective's WebAssembly as per your bundler — see
[Importing with or without a bundler](./how_to/javascript/importing.md).

<!-- _Related: [#865](https://github.com/perspective-dev/perspective/issues/865),
[#931](https://github.com/perspective-dev/perspective/issues/931),
[#3023](https://github.com/perspective-dev/perspective/discussions/3023)_ -->


### What data formats does Perspective accept?

Perspective accepts (see [Loading data](./explanation/table/loading_data.md)):

- **JavaScript**: JSON (row-oriented or column-oriented objects), NDJSON, CSV
  strings, Apache Arrow `ArrayBuffer`
- **Python**: `dict`, `list`, `pandas.DataFrame`, `polars.DataFrame`,
  `pyarrow.Table`, NDJSON, CSV strings, Apache Arrow bytes

<!-- _Related: [#929](https://github.com/perspective-dev/perspective/issues/929),
[#2524](https://github.com/perspective-dev/perspective/issues/2524)_ -->


### CSV update fails but CSV creation works

When updating a table created with a schema, ensure the CSV column names and
types match the schema exactly. Mismatched column names or types will cause
update failures.

<!-- _Related: [#2524](https://github.com/perspective-dev/perspective/issues/2524)_ -->