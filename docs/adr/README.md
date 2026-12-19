# 0001 — Separate static viewer

The application can ship independently of the Go CLI. Keep the model, graph validation, API and notes in Forma. Build this repository into dist and pass that directory to the server through `--page`. This preserves the server's same-origin checks and allows operators to select a compatible build.

The initial import preserves the viewer directory history from [Forma at 676f113](https://github.com/locusipse/forma/tree/676f113bb3b8849355ae0d2a2a636899209b42df/viewer). Updates to the API require fixture coordination between the repositories.
