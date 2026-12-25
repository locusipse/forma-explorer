# Viewer behavior

Forma Explorer displays the product and its architecture in drill-in, network and feature thread views. Navigation preserves a selection only while the selected item remains visible. The panel shows the product when nothing is selected. Evaluation summaries distinguish current failures from results on an older graph.

The viewer reads graph-view version 1, query results and notes from the serving origin. Adding a note requires an explicit user action. Invalid graphs display the server's diagnostics. A node's links to other projects show their state in the panel and on the drawing, and open the [linked graph](../prototype/README.md#linked-projects) read-only. See the [viewer guide](../README.md) for the views and response cases.

The D3 viewer opens on product overview. See the [navigation guide](../prototype/README.md) and [observation contract](../prototype/observed-sequences.md) for diagram projections, revision binding, coverage and live refresh. A project without Centurion evidence still supports navigation and graph inspection.
