# Viewer behavior

Forma Explorer displays the product and its architecture in drill-in, network and feature thread views. Navigation preserves a selection only while the selected item remains visible. The panel shows the product when nothing is selected. Evaluation summaries distinguish current failures from results on an older graph.

The viewer reads graph-view version 1, query results and notes from the serving origin. The inbox lists the project's drops and change sets. A change set opens before and after, with each stated part linked to its lines in the drop and each inferred part marked. Adding a note, dropping a text and answering a change set each require an explicit user action. An answer repeats the hash of the change set that was read, and one that changed since is shown again instead of answered. Invalid graphs display the server's diagnostics. See the [viewer guide](../README.md) for the views and response cases.

The D3 viewer opens on product overview. See the [navigation guide](../prototype/README.md) and [observation contract](../prototype/observed-sequences.md) for diagram projections, revision binding, coverage and live refresh. A project without Centurion evidence still supports navigation and graph inspection.
