# Knowledge Graph

[Feature guide](../../docs/product/views.md#knowledge-graph) · [SDK](../../sdk/README.md#reads) · [Task](../eyqi-explore-a-graph-of-linked-notes.md)

## Explore the whole workspace

Open **Knowledge Graph** in **Views** to see **All notes** with no selection. The layout follows [Obsidian’s graph](https://obsidian.md/help/plugins/graph). Larger nodes have more referring notes. Hover to highlight direct connections. Zoom in to reveal more names. Drag a node to see its neighbors move.

Select a node or search by name or workspace path. Dragging the background pans the map. A click on the background in **All notes** clears the selection and preserves zoom. **Local** shows the selected note and its direct connections.

Only **Links** opens or closes the panel. It starts closed. An open panel with no selection stays blank. Choosing a note or clearing the selection keeps the same space for the map.

## Find the reason for a link

A backlink comes from a note that links to the selection. An outgoing link starts in the selected note. If a plan mentions Kyoto twice, it contributes one connection and two passages. Open either passage in its source. Use **Back** to return to the same selection and position in the graph.

Follow [Space link rules](../../docs/product/notes.md#internal-note-links). A name in plain text or a code example creates no connection. Keep unresolved targets separate. An isolated note remains searchable. Distinguish an empty list from an unfinished scan or an unreadable source.

The view combines note paths from `sources` with occurrences from `links`. Refresh the graph and passages together after edits, moves and undo. Open a passage with its source revision and range so a change cannot redirect it to unrelated text. Exploring connections changes neither notes nor change history.

## Try the offline prototype

1. On the [whole map](mockup.html#all), open **Links**. Select **Places/Kyoto** and open the second passage under **Trip to Kyoto**. Use **Back**, then click the background. The panel stays open and empty.
2. Close **Links**. Press `/` and type `Kyoto` to choose **Archive/Kyoto**. The map keeps its width. Open the panel again to read the links.
3. Try the [120-note example](mockup.html#large). Use **Graph settings** to color notes by folder, hide isolated notes or open notes directly on click.

The **Demo** menu includes [an isolated note](mockup.html#isolated), [an unresolved link](mockup.html#missing), [incomplete results](mockup.html#partial), [a changed source](mockup.html#changed) and [many mentions](mockup.html#many). The prototype simulates source text, changes and navigation locally.
